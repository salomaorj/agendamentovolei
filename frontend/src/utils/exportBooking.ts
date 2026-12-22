import { formatDateISO, formatDateShortPtBR, parseDateISO } from './date';

export interface ExportBookingInput {
  date: string; // YYYY-MM-DD
  startTime: string;
  endTime: string;
  classLevel: string;
  students: Array<{ _id?: string; name: string; externalCheckin?: boolean }>;
  externalCheckinStudentIds?: string[];
  waitlist?: Array<{ name: string }>;
}

export function getWeekdayPtBR(isoDate: string): string {
  const date = parseDateISO(isoDate);
  return new Intl.DateTimeFormat('pt-BR', { weekday: 'long' })
    .format(date)
    .toLowerCase();
}

export function formatBookingExportText(
  input: ExportBookingInput,
  referenceDate: Date = new Date(),
): string {
  const todayISO = formatDateISO(referenceDate);
  const weekday = getWeekdayPtBR(input.date);
  const dateBr = formatDateShortPtBR(input.date);

  const dateLine =
    input.date === todayISO
      ? `Treino de hoje, ${weekday}, ${dateBr}`
      : `Treino de ${weekday}, ${dateBr}`;

  const timeRange = input.endTime
    ? `${input.startTime} às ${input.endTime}`
    : input.startTime;
  const level = input.classLevel || 'Iniciante';
  const detailsLine = `Horário: ${timeRange} | Nível: ${level}`;

  const checkedInSet = new Set(input.externalCheckinStudentIds ?? []);
  const studentLines =
    input.students.length > 0
      ? input.students.map((student, index) => {
          const isCheckedIn = Boolean(
            student.externalCheckin ||
              (student._id && checkedInSet.has(student._id)),
          );
          const suffix = isCheckedIn ? ' - check-in feito' : '';
          return `${index + 1}. ${student.name}${suffix}`;
        })
      : ['Nenhum aluno inscrito'];

  const lines = [dateLine, detailsLine, ...studentLines];

  const waitlist = (input.waitlist ?? []).filter((w) => w.name?.trim());
  if (waitlist.length > 0) {
    lines.push(
      '',
      'Lista de espera:',
      ...waitlist.map((student, index) => `${index + 1}. ${student.name}`),
    );
  }

  return lines.join('\n');
}

export async function copyTextToClipboard(text: string): Promise<boolean> {
  if (
    typeof window !== 'undefined' &&
    window.isSecureContext &&
    navigator.clipboard?.writeText
  ) {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for browsers that reject Clipboard API
    }
  }

  if (typeof document === 'undefined') return false;

  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.setAttribute('readonly', '');
  textarea.style.position = 'fixed';
  textarea.style.top = '-9999px';
  textarea.style.left = '-9999px';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);

  try {
    textarea.focus();
    textarea.select();
    textarea.setSelectionRange(0, text.length);
    return document.execCommand('copy');
  } catch {
    return false;
  } finally {
    document.body.removeChild(textarea);
  }
}

export function downloadExportTextFile(
  text: string,
  input: Pick<ExportBookingInput, 'date' | 'startTime'>,
): void {
  const safeTime = (input.startTime || '00:00').replace(':', 'h');
  const filename = `treino-${input.date}-${safeTime}.txt`;
  const blob = new Blob([text], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);

  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
