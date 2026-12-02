import type { BookingStatus } from '../types';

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

export function formatDateLongPtBR(iso: string): string {
  const date = parseDateISO(iso);
  const formatted = new Intl.DateTimeFormat('pt-BR', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(date);
  return formatted.charAt(0).toUpperCase() + formatted.slice(1);
}

export function formatDateShortPtBR(iso: string): string {
  const [y, m, d] = iso.split('-');
  return `${d}/${m}/${y}`;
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

export function generateTimeOptions(
  startHour = 6,
  endHour = 22,
  stepMinutes = 30,
): string[] {
  const result: string[] = [];
  for (let mins = startHour * 60; mins <= endHour * 60; mins += stepMinutes) {
    result.push(minutesToTime(mins));
  }
  return result;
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
      return { label: 'Confirmado', severity: 'success' };
    case 'pending':
      return { label: 'Pendente', severity: 'warn' };
    case 'completed':
      return { label: 'Concluído', severity: 'info' };
    case 'cancelled':
      return { label: 'Cancelado', severity: 'danger' };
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
