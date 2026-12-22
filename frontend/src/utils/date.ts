import {
  WEEKDAY_OPTIONS,
  type BookingStatus,
  type ClassLevel,
  type RentalStatus,
} from '../types';

export const BEGINNER_LEVEL_GROUP: readonly ClassLevel[] = [
  'Iniciante',
  'Iniciante Plus',
];

export const ADVANCED_LEVEL_GROUP: readonly ClassLevel[] = [
  'Intermediário',
  'Intermediário Plus',
  'Avançado',
];

export function getRecommendedLevelsForStudent(
  level: ClassLevel | null | undefined,
): ClassLevel[] {
  switch (level) {
    case 'Iniciante':
    case 'Iniciante Plus':
      return [...BEGINNER_LEVEL_GROUP];
    case 'Intermediário':
    case 'Intermediário Plus':
    case 'Avançado':
      return [...ADVANCED_LEVEL_GROUP];
    default:
      return [];
  }
}

export function areLevelSelectionsEqual(
  a: readonly ClassLevel[],
  b: readonly ClassLevel[],
): boolean {
  if (a.length !== b.length) return false;
  const setB = new Set(b);
  return a.every((level) => setB.has(level));
}

export function isStudentLevelBlockedForClass(
  studentLevel: ClassLevel | null | undefined,
  classLevel: ClassLevel | null | undefined,
): boolean {
  if (!studentLevel || !classLevel) return false;
  return (
    BEGINNER_LEVEL_GROUP.includes(studentLevel) &&
    ADVANCED_LEVEL_GROUP.includes(classLevel)
  );
}

export function formatWeekdaysLabel(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  return sorted
    .map((d) => WEEKDAY_OPTIONS.find((opt) => opt.value === d)?.short ?? '')
    .filter(Boolean)
    .join(', ');
}

export function countRecurringDates(
  startISO: string,
  endISO: string,
  daysOfWeek: number[],
): number {
  if (daysOfWeek.length === 0 || endISO < startISO) return 0;
  const daySet = new Set(daysOfWeek);
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const endMs = Date.UTC(ey, em - 1, ed);
  let count = 0;
  while (cursor.getTime() <= endMs && count < 1000) {
    if (daySet.has(cursor.getUTCDay())) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
}

export function formatCurrencyBRL(value: number | null | undefined): string {
  const num = Number(value ?? 0);
  if (!Number.isFinite(num)) return 'R$ 0,00';
  return new Intl.NumberFormat('pt-BR', {
    style: 'currency',
    currency: 'BRL',
  }).format(num);
}

export function getRentalStatusMeta(status: RentalStatus): {
  label: string;
  severity: 'success' | 'warn' | 'info' | 'danger';
} {
  switch (status) {
    case 'available':
      return { label: 'Disponível', severity: 'info' };
    case 'reserved':
      return { label: 'Reservado', severity: 'success' };
    case 'cancelled':
      return { label: 'Cancelado', severity: 'danger' };
  }
}

export function formatDateISO(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function parseDateISO(iso: string): Date {
  const [y, m, d] = iso.split('-').map(Number);
  return new Date(y, (m || 1) - 1, d || 1);
}

export function addDaysISO(iso: string, days: number): string {
  const d = parseDateISO(iso);
  d.setDate(d.getDate() + days);
  return formatDateISO(d);
}

const brasiliaDateIsoFormatter = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'America/Sao_Paulo',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

export function getTodayBrasiliaISO(referenceDate: Date = new Date()): string {
  const parts = brasiliaDateIsoFormatter.formatToParts(referenceDate);
  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  return `${get('year')}-${get('month')}-${get('day')}`;
}

export type BookingPeriodMode = 'upcoming' | 'past';

export function sortBookingsForPeriod<
  T extends {
    date: string;
    startTime: string;
    court?: { displayOrder?: number; number?: number } | null;
  },
>(items: readonly T[], mode: BookingPeriodMode): T[] {
  const dateFactor = mode === 'past' ? -1 : 1;
  return [...items].sort((a, b) => {
    const dateDiff = a.date.localeCompare(b.date) * dateFactor;
    if (dateDiff !== 0) return dateDiff;

    const timeDiff = a.startTime.localeCompare(b.startTime);
    if (timeDiff !== 0) return timeDiff;

    const courtA = a.court?.displayOrder ?? a.court?.number ?? 0;
    const courtB = b.court?.displayOrder ?? b.court?.number ?? 0;
    return courtA - courtB;
  });
}

const ptBrLongDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  weekday: 'long',
  day: 'numeric',
  month: 'long',
  year: 'numeric',
});

const ptBrShortDateFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
});

const ptBrDayMonthFormatter = new Intl.DateTimeFormat('pt-BR', {
  day: '2-digit',
  month: '2-digit',
});

const ptBrHourMinuteFormatter = new Intl.DateTimeFormat('pt-BR', {
  hour: '2-digit',
  minute: '2-digit',
  hour12: false,
});

export function formatDateLongPtBR(iso: string): string {
  const date = parseDateISO(iso);
  if (Number.isNaN(date.getTime())) return iso;
  const formatted = ptBrLongDateFormatter.format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatDateShortPtBR(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const date = parseDateISO(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return ptBrShortDateFormatter.format(date);
}

export function formatDayMonthPtBR(iso: string): string {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(iso)) return iso;
  const date = parseDateISO(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return ptBrDayMonthFormatter.format(date);
}

const brasiliaShortDateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatBrasiliaDateTimeShort(
  timestamp: string | Date | null | undefined,
): string {
  if (!timestamp) return '—';
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '—';
  return brasiliaShortDateTimeFormatter.format(d);
}

const brasiliaFullDateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo',
  day: '2-digit',
  month: '2-digit',
  year: 'numeric',
  hour: '2-digit',
  minute: '2-digit',
});

export function formatBrasiliaDateTimeFull(
  timestamp: string | Date | null | undefined,
): string {
  if (!timestamp) return '—';
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '—';
  return brasiliaFullDateTimeFormatter.format(d);
}

export function isFutureTimestamp(
  timestamp: string | Date | null | undefined,
  nowMs: number = Date.now(),
): boolean {
  if (!timestamp) return false;
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp);
  return !Number.isNaN(d.getTime()) && d.getTime() > nowMs;
}

export function formatDateTimePtBR(timestamp: string | Date): string {
  const d = timestamp instanceof Date ? timestamp : new Date(timestamp);
  if (Number.isNaN(d.getTime())) return '—';
  return `${ptBrDayMonthFormatter.format(d)} às ${ptBrHourMinuteFormatter.format(d)}`;
}

export function timeToMinutes(time: string): number {
  const [h, m] = time.split(':').map(Number);
  return h * 60 + m;
}

export function minutesToTime(minutes: number): string {
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}`;
}

export function addOneHour(time: string): string {
  return minutesToTime(timeToMinutes(time) + 60);
}

export function generateTimeOptions(
  startHour = 6,
  endHour = 22,
  stepMinutes = 60,
): string[] {
  const result: string[] = [];
  for (let mins = startHour * 60; mins <= endHour * 60; mins += stepMinutes) {
    result.push(minutesToTime(mins));
  }
  return result;
}

export interface HourlySlotOption {
  label: string;
  startTime: string;
  endTime: string;
}

export function generateHourlySlots(
  openTime = '06:00',
  closeTime = '22:00',
): HourlySlotOption[] {
  const startHour = Math.ceil(timeToMinutes(openTime) / 60);
  const endHour = Math.floor(timeToMinutes(closeTime) / 60);
  const slots: HourlySlotOption[] = [];

  for (let h = startHour; h < endHour; h += 1) {
    const startTime = minutesToTime(h * 60);
    const endTime = minutesToTime((h + 1) * 60);
    slots.push({
      label: `${startTime} – ${endTime}`,
      startTime,
      endTime,
    });
  }

  return slots;
}

export function formatDurationLabel(startTime: string, endTime: string): string {
  const diff = timeToMinutes(endTime) - timeToMinutes(startTime);
  if (diff <= 0) return '—';
  const hours = Math.floor(diff / 60);
  const mins = diff % 60;
  if (hours > 0 && mins > 0) return `${hours}h${mins}min`;
  if (hours > 0) return `${hours}h`;
  return `${mins}min`;
}

export function getStatusMeta(status: BookingStatus): {
  label: string;
  severity: 'success' | 'warn' | 'info' | 'danger';
} {
  switch (status) {
    case 'confirmed':
      return { label: 'Confirmada', severity: 'success' };
    case 'pending':
      return { label: 'Pendente', severity: 'warn' };
    case 'completed':
      return { label: 'Concluída', severity: 'info' };
    case 'cancelled':
      return { label: 'Cancelada', severity: 'danger' };
  }
}

export function getClassLevelStyle(level?: string): {
  backgroundColor: string;
  color: string;
  borderColor: string;
} {
  switch (level) {
    case 'Iniciante':
      return {
        backgroundColor: '#e4f5ee',
        color: '#17664c',
        borderColor: '#9fd8c2',
      };
    case 'Iniciante Plus':
      return {
        backgroundColor: '#dff3f4',
        color: '#0f656b',
        borderColor: '#94d3d7',
      };
    case 'Intermediário':
      return {
        backgroundColor: '#e5eeff',
        color: '#1d4ed8',
        borderColor: '#a7c4fc',
      };
    case 'Intermediário Plus':
      return {
        backgroundColor: '#fff0dd',
        color: '#b55200',
        borderColor: '#f5c68a',
      };
    case 'Avançado':
      return {
        backgroundColor: '#efe7ff',
        color: '#6425cc',
        borderColor: '#c9b0f9',
      };
    default:
      return {
        backgroundColor: '#ece3d5',
        color: '#334e68',
        borderColor: '#d5c7b4',
      };
  }
}

export function getClassTypeStyle(classType?: string): {
  backgroundColor: string;
  color: string;
  borderColor: string;
} {
  switch (classType) {
    case 'Bate-bola':
      return {
        backgroundColor: '#fef3c7',
        color: '#92400e',
        borderColor: '#f5c68a',
      };
    case 'Aula':
    default:
      return {
        backgroundColor: '#eef4f8',
        color: '#1e4266',
        borderColor: '#c3d6e8',
      };
  }
}

export function hexToRgba(hex: string, alpha: number): string {
  const clean = hex.replace('#', '');
  if (clean.length !== 6) return `rgba(217, 98, 43, ${alpha})`;
  const r = parseInt(clean.slice(0, 2), 16);
  const g = parseInt(clean.slice(2, 4), 16);
  const b = parseInt(clean.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}
