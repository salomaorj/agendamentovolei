<script setup lang="ts">
import { computed, useTemplateRef } from 'vue';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import {
  MAX_STUDENTS_PER_CLASS,
  type Booking,
  type ClassLevel,
  type CourtDailySchedule,
} from '../../types';
import {
  formatBrasiliaDateTimeShort,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
  hexToRgba,
  isFutureTimestamp,
  minutesToTime,
  timeToMinutes,
} from '../../utils/date';

const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT = 84; // matches .time-axis-cell & .slot-cell height in style.css

const hours = Array.from(
  { length: END_HOUR - START_HOUR },
  (_, i) => START_HOUR + i,
);

const {
  courtSchedule,
  bookings,
  selectedLevel,
  isToday,
  nowHour,
  nowTotalMinutes,
  nowLabel,
  isAuthenticated,
  isAdmin,
  isStaff,
  isStudent,
  studentId,
} = defineProps<{
  courtSchedule: CourtDailySchedule;
  bookings: Booking[];
  selectedLevel: ClassLevel | null;
  isToday: boolean;
  nowHour: number;
  nowTotalMinutes: number;
  nowLabel: string;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  isStudent: boolean;
  studentId: string | null;
}>();

const emit = defineEmits<{
  slotClick: [courtSchedule: CourtDailySchedule, hour: number];
  bookingClick: [booking: Booking];
  clearLevelFilter: [];
}>();

const scheduleScrollRef = useTemplateRef<HTMLElement>('scheduleScrollRef');

const showCurrentTimeIndicator = computed(() => {
  if (!isToday) return false;
  return nowTotalMinutes >= START_HOUR * 60 && nowTotalMinutes <= END_HOUR * 60;
});

const currentTimeTopPx = computed(() => {
  const offsetMins = nowTotalMinutes - START_HOUR * 60;
  return Math.max(0, (offsetMins / 60) * HOUR_HEIGHT);
});

function getCurrentHourScrollTop(): number {
  const targetHour = Math.max(START_HOUR, Math.min(END_HOUR - 1, nowHour));
  return (targetHour - START_HOUR) * HOUR_HEIGHT;
}

function getScrollTop(): number {
  return scheduleScrollRef.value?.scrollTop ?? 0;
}

function scrollToPosition(top: number, behavior: ScrollBehavior = 'auto') {
  const container = scheduleScrollRef.value;
  if (!container) return;
  if (behavior === 'smooth') {
    container.scrollTo({ top, behavior: 'smooth' });
  } else {
    container.scrollTop = top;
  }
}

function scrollToCurrentHour(behavior: ScrollBehavior = 'auto') {
  scrollToPosition(getCurrentHourScrollTop(), behavior);
}

defineExpose({
  getScrollTop,
  scrollToPosition,
  scrollToCurrentHour,
});

function getEnrolledCount(booking: Booking): number {
  return booking.enrolledCount ?? booking.students?.length ?? 0;
}

function getWaitlistCount(booking: Booking): number {
  return booking.waitlistCount ?? booking.waitlist?.length ?? 0;
}

function isStudentEnrolled(booking: Booking): boolean {
  if (!studentId) return false;
  return (booking.students ?? []).some((s) => s._id === studentId);
}

function getStudentWaitlistPosition(booking: Booking): number {
  if (!studentId) return 0;
  const idx = (booking.waitlist ?? []).findIndex(
    (entry) => entry.student?._id === studentId,
  );
  return idx >= 0 ? idx + 1 : 0;
}

function isClassFull(booking: Booking): boolean {
  const max = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
  return getEnrolledCount(booking) >= max;
}

function getBookingStyle(booking: Booking, courtNumber: number) {
  const startMins = timeToMinutes(booking.startTime);
  const endMins = timeToMinutes(booking.endTime);
  const baseMins = START_HOUR * 60;

  const topPx = ((startMins - baseMins) / 60) * HOUR_HEIGHT + 3;
  const heightPx = Math.max(((endMins - startMins) / 60) * HOUR_HEIGHT - 6, 74);

  if (booking.status === 'cancelled') {
    return {
      top: `${topPx}px`,
      height: `${heightPx}px`,
      borderLeftColor: '#9aa5b1',
      backgroundColor: 'rgba(194, 59, 59, 0.08)',
    };
  }

  const enrolled = isStudent && isStudentEnrolled(booking);
  const waitlisted = isStudent && getStudentWaitlistPosition(booking) > 0;
  const full = isClassFull(booking);
  const color = enrolled
    ? '#1F7A5C'
    : waitlisted
      ? '#C87A19'
      : full
        ? '#C23B3B'
        : courtNumber === 1
          ? '#D9622B'
          : '#197B7D';

  return {
    top: `${topPx}px`,
    height: `${heightPx}px`,
    borderLeftColor: color,
    backgroundColor: hexToRgba(color, 0.11),
  };
}

function getStudentsPreview(booking: Booking): string {
  if (booking.status === 'cancelled') {
    return booking.cancellationReason
      ? `Motivo: ${booking.cancellationReason}`
      : 'Aula cancelada pela administração';
  }

  // Public visitors see ONLY spot counts, never student names
  if (!isAuthenticated) {
    const count = getEnrolledCount(booking);
    const max = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
    const free = Math.max(0, max - count);
    if (free === 0) {
      const wl = getWaitlistCount(booking);
      return wl > 0
        ? `Turma lotada · ${wl} na fila de espera`
        : 'Turma lotada · Fila de espera aberta';
    }
    return `${free} ${free === 1 ? 'vaga disponível' : 'vagas disponíveis'} · Entre para reservar`;
  }

  const list = booking.students ?? [];
  if (list.length === 0) {
    return isStudent
      ? 'Clique para reservar sua vaga'
      : 'Nenhum aluno inscrito ainda';
  }
  const shown = list.slice(0, 3).map((s) => s.name);
  const extra = list.length - shown.length;
  return extra > 0 ? `${shown.join(', ')} +${extra}` : shown.join(', ');
}

function getStatusDotColor(status: Booking['status']): string {
  switch (status) {
    case 'confirmed':
      return '#1F7A5C';
    case 'pending':
      return '#C87A19';
    case 'completed':
      return '#2B59C3';
    case 'cancelled':
      return '#C23B3B';
  }
}
</script>

<template>
  <div class="schedule-grid-wrapper" role="tabpanel">
    <div
      v-if="selectedLevel && bookings.length === 0"
      class="schedule-filter-banner"
    >
      <div class="filter-banner-text">
        <i class="pi pi-info-circle muted-icon" />
        <span>
          Nenhuma aula de
          <span class="level-pill" :style="getClassLevelStyle(selectedLevel)">
            {{ selectedLevel }}
          </span>
          na <strong>{{ courtSchedule.court.name }}</strong> neste dia.
        </span>
      </div>
      <Button
        id="btn-clear-level-filter"
        label="Mostrar todos os níveis"
        icon="pi pi-filter-slash"
        severity="secondary"
        text
        size="small"
        @click="emit('clearLevelFilter')"
      />
    </div>

    <!-- Active Court Header -->
    <div class="schedule-grid-header">
      <div class="schedule-corner">Hora</div>
      <div class="court-col-header">
        <div class="court-col-title">
          <div
            class="court-badge-num"
            :class="`court-${courtSchedule.court.number}`"
          >
            Q{{ courtSchedule.court.number }}
          </div>
          <div>
            <div class="court-name-heading">
              {{ courtSchedule.court.name }}
            </div>
            <div class="court-col-sub">
              {{ courtSchedule.court.surface }} ·
              {{ courtSchedule.court.openTime }}–{{
                courtSchedule.court.closeTime
              }}
            </div>
          </div>
        </div>
        <div class="court-tags-group">
          <Tag
            v-if="courtSchedule.court.status === 'maintenance'"
            value="Manutenção"
            severity="warn"
          />
          <Tag
            :value="courtSchedule.court.isCovered ? 'Coberta' : 'Ao ar livre'"
            severity="secondary"
          />
        </div>
      </div>
    </div>

    <!-- Scrollable Timeline Rows (auto-focused on current hour for today) -->
    <div ref="scheduleScrollRef" class="schedule-body-scroll">
      <div class="schedule-body">
        <div class="time-axis">
          <div
            v-for="hour in hours"
            :key="`axis-${hour}`"
            class="time-axis-cell"
            :class="{ 'is-current-hour': isToday && hour === nowHour }"
          >
            <span>{{ minutesToTime(hour * 60) }}</span>
            <span
              v-if="isToday && hour === nowHour"
              class="current-hour-tag tabular-nums"
            >
              {{ nowLabel }}
            </span>
          </div>
        </div>

        <div
          :key="`lane-${courtSchedule.court._id}`"
          class="court-lane"
          :class="{
            'is-maintenance': courtSchedule.court.status === 'maintenance',
          }"
        >
          <!-- Background 1-hour slots -->
          <div
            v-for="hour in hours"
            :key="`slot-${courtSchedule.court._id}-${hour}`"
            class="slot-cell"
            :class="{ 'is-readonly': !isAdmin }"
            :role="
              isAdmin && courtSchedule.court.status === 'available'
                ? 'button'
                : undefined
            "
            :tabindex="
              isAdmin && courtSchedule.court.status === 'available'
                ? 0
                : undefined
            "
            :aria-label="
              isAdmin && courtSchedule.court.status === 'available'
                ? `Criar aula em ${courtSchedule.court.name} das ${minutesToTime(hour * 60)} às ${minutesToTime((hour + 1) * 60)}`
                : undefined
            "
            @click="emit('slotClick', courtSchedule, hour)"
            @keydown.enter.self="
              isAdmin &&
              courtSchedule.court.status === 'available' &&
              emit('slotClick', courtSchedule, hour)
            "
            @keydown.space.self.prevent="
              isAdmin &&
              courtSchedule.court.status === 'available' &&
              emit('slotClick', courtSchedule, hour)
            "
          >
            <span
              v-if="isAdmin && courtSchedule.court.status === 'available'"
              class="slot-hint tabular-nums"
            >
              <i class="pi pi-plus-circle" aria-hidden="true" />
              Criar aula {{ minutesToTime(hour * 60) }} –
              {{ minutesToTime((hour + 1) * 60) }}
            </span>
          </div>

          <!-- Current Time Indicator Line (today, 06:00–22:00 Brasília) -->
          <div
            v-if="showCurrentTimeIndicator"
            class="current-time-line"
            :style="{ top: `${currentTimeTopPx}px` }"
            aria-hidden="true"
          />

          <!-- Maintenance banner if blocked -->
          <div
            v-if="courtSchedule.court.status === 'maintenance'"
            class="maintenance-overlay"
          >
            <i class="pi pi-wrench maintenance-icon" aria-hidden="true" />
            <div class="maintenance-title">
              {{ courtSchedule.court.name }} em Manutenção
            </div>
            <div class="maintenance-note">
              {{
                courtSchedule.court.maintenanceNote ||
                'Indisponível temporariamente para aulas.'
              }}
            </div>
          </div>

          <!-- Positioned Hourly Class Blocks -->
          <div
            v-for="booking in bookings"
            :key="booking._id"
            class="booking-block"
            :class="{ 'is-cancelled-block': booking.status === 'cancelled' }"
            :style="getBookingStyle(booking, courtSchedule.court.number)"
            role="button"
            tabindex="0"
            :aria-label="`Aula ${booking.classType || 'Aula'} ${booking.classLevel || 'Iniciante'} das ${booking.startTime} às ${booking.endTime} (${getEnrolledCount(booking)} de ${booking.maxStudents || MAX_STUDENTS_PER_CLASS} alunos)`"
            @click.stop="emit('bookingClick', booking)"
            @keydown.enter.self.stop="emit('bookingClick', booking)"
            @keydown.space.self.stop.prevent="emit('bookingClick', booking)"
          >
            <div class="booking-block-top">
              <div class="booking-block-primary">
                <span
                  class="booking-status-dot"
                  :style="{ background: getStatusDotColor(booking.status) }"
                  v-tooltip.top="getStatusMeta(booking.status).label"
                />

                <template v-if="booking.status === 'cancelled'">
                  <span class="booking-team-name cancelled-label">
                    <i class="pi pi-ban block-title-icon" aria-hidden="true" />
                    Aula Cancelada
                  </span>
                </template>
                <template v-else>
                  <span class="booking-team-name tabular-nums">
                    <i class="pi pi-users block-title-icon" aria-hidden="true" />
                    {{ getEnrolledCount(booking) }} /
                    {{ booking.maxStudents || MAX_STUDENTS_PER_CLASS }} alunos
                  </span>
                </template>
              </div>

              <span class="booking-time-pill time-range-nowrap">
                {{ booking.startTime }} – {{ booking.endTime }}
              </span>
            </div>

            <div class="booking-badges-row">
              <span
                class="level-pill"
                :style="getClassTypeStyle(booking.classType || 'Aula')"
              >
                {{ booking.classType || 'Aula' }}
              </span>
              <span
                class="level-pill"
                :style="getClassLevelStyle(booking.classLevel || 'Iniciante')"
              >
                {{ booking.classLevel || 'Iniciante' }}
              </span>
              <template v-if="booking.status !== 'cancelled'">
                <span
                  v-if="isStudent && isStudentEnrolled(booking)"
                  class="class-enrolled-pill"
                >
                  Inscrito ✓
                </span>
                <span
                  v-else-if="
                    isStudent && getStudentWaitlistPosition(booking) > 0
                  "
                  class="class-waitlist-pill tabular-nums"
                >
                  Fila #{{ getStudentWaitlistPosition(booking) }}
                </span>
                <span
                  v-else-if="isFutureTimestamp(booking.checkinOpensAt)"
                  class="checkin-locked-pill tabular-nums"
                >
                  <i class="pi pi-lock lock-icon" />
                  Abre
                  {{ formatBrasiliaDateTimeShort(booking.checkinOpensAt) }}
                </span>
                <span
                  v-else-if="isClassFull(booking)"
                  class="class-full-pill"
                >
                  {{
                    getWaitlistCount(booking) > 0
                      ? `Lotada · +${getWaitlistCount(booking)} fila`
                      : 'Lotada · Fila'
                  }}
                </span>
              </template>
            </div>

            <div class="booking-block-meta">
              <span class="booking-students-preview">
                {{ getStudentsPreview(booking) }}
              </span>
              <span
                v-if="isStaff && (booking.withdrawalHistory?.length ?? 0) > 0"
                class="booking-meta-extra withdrawal-count tabular-nums"
              >
                · {{ booking.withdrawalHistory?.length }}
                {{
                  booking.withdrawalHistory?.length === 1 ? 'saída' : 'saídas'
                }}
              </span>
              <span
                v-if="booking.status !== 'cancelled' && booking.coachName"
                class="booking-meta-extra"
              >
                · <i class="pi pi-user coach-icon" />
                {{ booking.coachName }}
              </span>
            </div>
          </div>
        </div>
      </div>
    </div>
  </div>
</template>

<style scoped>
.filter-banner-text {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.muted-icon {
  color: var(--ink-500);
}

.court-name-heading {
  font-weight: 700;
  font-size: 0.94rem;
}

.court-tags-group {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.maintenance-icon {
  font-size: 1.5rem;
  color: #c87a19;
  margin-bottom: 0.4rem;
}

.maintenance-title {
  font-weight: 700;
  color: var(--ink-900);
}

.maintenance-note {
  font-size: 0.82rem;
  color: var(--ink-500);
  margin-top: 0.2rem;
}

.cancelled-label {
  color: #a92626;
}

.block-title-icon {
  font-size: 0.74rem;
  margin-right: 0.2rem;
}

.lock-icon {
  font-size: 0.62rem;
}

.withdrawal-count {
  color: #9b1c1c;
  font-weight: 600;
}

.coach-icon {
  font-size: 0.68rem;
}
</style>
