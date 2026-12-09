import { bookingsApi, extractErrorMessage } from '../services/api';
import { MAX_STUDENTS_PER_CLASS, type Booking } from '../types';

export interface SingleEnrollmentResult {
  updated: Booking;
  wentToWaitlist: boolean;
}

export interface BatchEnrollmentFailure {
  studentId: string;
  studentName: string;
  reason: string;
}

export interface BatchEnrollmentResult {
  latestBooking: Booking | null;
  enrolledCount: number;
  waitlistedCount: number;
  failed: BatchEnrollmentFailure[];
}

export interface BatchEnrollmentToast {
  severity: 'success' | 'warn';
  summary: string;
  detail: string;
  life: number;
}

export interface LiveEnrollmentApi {
  addStudent: (bookingId: string, studentId: string) => Promise<Booking>;
  addStudentToWaitlist: (
    bookingId: string,
    studentId: string,
  ) => Promise<Booking>;
}

/**
 * Inserts a single student into a live class, falling back automatically between
 * enrolled list and waitlist if concurrent check-ins changed capacity mid-flight.
 */
export async function enrollOrWaitlistOnServer(
  targetBookingId: string,
  targetStudentId: string,
  preferWaitlist: boolean,
  api: LiveEnrollmentApi = bookingsApi,
): Promise<SingleEnrollmentResult> {
  if (preferWaitlist) {
    try {
      const updated = await api.addStudentToWaitlist(
        targetBookingId,
        targetStudentId,
      );
      return { updated, wentToWaitlist: true };
    } catch (err) {
      const msg = extractErrorMessage(err);
      if (msg.includes('vagas disponíveis')) {
        const updated = await api.addStudent(targetBookingId, targetStudentId);
        return { updated, wentToWaitlist: false };
      }
      throw err;
    }
  }

  try {
    const updated = await api.addStudent(targetBookingId, targetStudentId);
    return { updated, wentToWaitlist: false };
  } catch (err) {
    const msg = extractErrorMessage(err);
    if (msg.includes('limite máximo')) {
      const updated = await api.addStudentToWaitlist(
        targetBookingId,
        targetStudentId,
      );
      return { updated, wentToWaitlist: true };
    }
    throw err;
  }
}

/**
 * Inserts multiple students sequentially in selection order. Once the class hits
 * capacity, remaining selected students spill over to the waitlist automatically.
 * Partial failures (e.g. schedule conflict for one student) do not abort the rest.
 */
export async function enrollOrWaitlistBatch(params: {
  bookingId: string;
  studentIds: string[];
  initialIsFull: boolean;
  maxStudents?: number;
  studentNamesById?: Map<string, string>;
  api?: LiveEnrollmentApi;
}): Promise<BatchEnrollmentResult> {
  const {
    bookingId,
    studentIds,
    initialIsFull,
    maxStudents = MAX_STUDENTS_PER_CLASS,
    studentNamesById,
    api = bookingsApi,
  } = params;

  const uniqueIds = Array.from(new Set(studentIds));
  let currentlyFull = initialIsFull;
  let latestBooking: Booking | null = null;
  let enrolledCount = 0;
  let waitlistedCount = 0;
  const failed: BatchEnrollmentFailure[] = [];

  // shortcut: sequential per-student calls preserve exact waitlist order and reuse atomic endpoints; upgrade to a backend batch endpoint if staff routinely adds 10+ students over high-latency mobile networks
  for (const studentId of uniqueIds) {
    try {
      const { updated, wentToWaitlist } = await enrollOrWaitlistOnServer(
        bookingId,
        studentId,
        currentlyFull,
        api,
      );
      latestBooking = updated;
      if (wentToWaitlist) {
        waitlistedCount += 1;
      } else {
        enrolledCount += 1;
      }
      const effectiveMax = updated.maxStudents || maxStudents;
      currentlyFull = (updated.students?.length ?? 0) >= effectiveMax;
    } catch (err) {
      failed.push({
        studentId,
        studentName: studentNamesById?.get(studentId) ?? 'Aluno',
        reason: extractErrorMessage(err),
      });
    }
  }

  return { latestBooking, enrolledCount, waitlistedCount, failed };
}

export function buildOverflowPreviewText(
  remainingSpots: number,
  selectedCount: number,
): string {
  const overflowCount = selectedCount - remainingSpots;
  if (remainingSpots <= 0 || overflowCount <= 0) return '';

  const spotsPart =
    remainingSpots === 1 ? 'Resta 1 vaga' : `Restam ${remainingSpots} vagas`;
  const enrolledPart =
    remainingSpots === 1
      ? 'o 1º selecionado entra na aula'
      : `os ${remainingSpots} primeiros selecionados entram na aula`;
  const waitlistPart =
    overflowCount === 1
      ? '1 irá para a fila de espera'
      : `${overflowCount} irão para a fila de espera`;

  return `${spotsPart}: ${enrolledPart} e ${waitlistPart}.`;
}

export function buildBatchEnrollmentToast(
  result: BatchEnrollmentResult,
  maxStudents: number = MAX_STUDENTS_PER_CLASS,
): BatchEnrollmentToast | null {
  const { latestBooking, enrolledCount, waitlistedCount } = result;
  const totalAdded = enrolledCount + waitlistedCount;
  if (!latestBooking || totalAdded === 0) return null;

  const currentEnrolled = latestBooking.students?.length ?? 0;
  const currentWaitlist = latestBooking.waitlist?.length ?? waitlistedCount;

  if (enrolledCount > 0 && waitlistedCount > 0) {
    return {
      severity: 'warn',
      summary: `${totalAdded} alunos inseridos (${enrolledCount} na aula, ${waitlistedCount} na fila)`,
      detail: `Turma lotada (${currentEnrolled}/${maxStudents}) e ${currentWaitlist} na fila de espera.`,
      life: 4200,
    };
  }

  if (waitlistedCount > 0) {
    return {
      severity: 'warn',
      summary:
        waitlistedCount === 1
          ? 'Aluno inserido na fila de espera'
          : `${waitlistedCount} alunos inseridos na fila de espera`,
      detail:
        waitlistedCount === 1
          ? `Aula lotada — aluno adicionado na ${currentWaitlist}ª posição da fila.`
          : `Aula lotada — fila agora com ${currentWaitlist} alunos por ordem de chegada.`,
      life: 3800,
    };
  }

  return {
    severity: 'success',
    summary:
      enrolledCount === 1
        ? 'Aluno inserido na aula'
        : `${enrolledCount} alunos inseridos na aula`,
    detail: `Turma agora com ${currentEnrolled}/${maxStudents} alunos.`,
    life: 3200,
  };
}

export function formatBatchEnrollmentErrors(
  failed: BatchEnrollmentFailure[],
): string {
  if (failed.length === 0) return '';
  if (failed.length === 1) {
    const [item] = failed;
    return `${item.studentName}: ${item.reason}`;
  }
  return `Não foi possível inserir ${failed.length} alunos: ${failed
    .map((item) => `${item.studentName} (${item.reason})`)
    .join('; ')}.`;
}
