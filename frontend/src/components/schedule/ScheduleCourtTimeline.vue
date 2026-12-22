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
const START_MINUTES = START_HOUR * 60;
const END_MINUTES = END_HOUR * 60;
const SLOT_STEP_MINUTES = 30;
const SLOT_HEIGHT = 48; // matches .time-axis-cell & .slot-cell height in style.css
const HOUR_HEIGHT = SLOT_HEIGHT * 2;

const timeSlots = Array.from(
  { length: (END_MINUTES - START_MINUTES) / SLOT_STEP_MINUTES },
  (_, i) => START_MINUTES + i * SLOT_STEP_MINUTES,
);

const {
  courtSchedule,
  bookings,
  hiddenBookings,
  selectedLevels,
  isStudentDefaultFilter,
  isToday,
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
  hiddenBookings: Booking[];
  selectedLevels: ClassLevel[];
  isStudentDefaultFilter: boolean;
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
  slotClick: [courtSchedule: CourtDailySchedule, startMinutes: number];
  bookingClick: [booking: Booking];
  clearLevelFilter: [];
}>();

const scheduleScrollRef = useTemplateRef<HTMLElement>('scheduleScrollRef');

const currentSlotMinutes = computed(
  () => Math.floor(nowTotalMinutes / SLOT_STEP_MINUTES) * SLOT_STEP_MINUTES,
);

const showCurrentTimeIndicator = computed(() => {
  if (!isToday) return false;
  return nowTotalMinutes >= START_MINUTES && nowTotalMinutes <= END_MINUTES;
});

const currentTimeTopPx = computed(() => {
  const offsetMins = nowTotalMinutes - START_MINUTES;
  return Math.max(0, (offsetMins / 60) * HOUR_HEIGHT);
});

function getCurrentHourScrollTop(): number {
  const targetMinutes = Math.max(
    START_MINUTES,
    Math.min(END_MINUTES - SLOT_STEP_MINUTES, currentSlotMinutes.value),
  );
  return ((targetMinutes - START_MINUTES) / SLOT_STEP_MINUTES) * SLOT_HEIGHT;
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

function getCourtAccentColor(courtNumber: number): string {
  switch (courtNumber) {
    case 1:
      return '#D9622B';
    case 2:
      return '#197B7D';
    case 3:
      return '#2B59C3';
    case 4:
      return '#7C3AED';
    default:
      return '#197B7D';
  }
}

function getBookingStyle(booking: Booking, courtNumber: number) {
  const startMins = timeToMinutes(booking.startTime);
  const endMins = timeToMinutes(booking.endTime);

  const topPx = ((startMins - START_MINUTES) / 60) * HOUR_HEIGHT + 3;
  const heightPx = Math.max(((endMins - startMins) / 60) * HOUR_HEIGHT - 6, 42);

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
        : getCourtAccentColor(courtNumber);

  return {
    top: `${topPx}px`,
    height: `${heightPx}px`,
    borderLeftColor: color,
    backgroundColor: hexToRgba(color, 0.11),
  };
}

const showFilterBanner = computed(
  () =>
    selectedLevels.length > 0 &&
    (hiddenBookings.length > 0 || bookings.length === 0),
);

const displayHiddenBookings = computed<Booking[]>(() => {
  if (selectedLevels.length === 0 || hiddenBookings.length === 0) {
    return [];
  }
  const visibleRanges = bookings.map((b) => ({
    start: timeToMinutes(b.startTime),
    end: timeToMinutes(b.endTime),
  }));
  return hiddenBookings.filter((hidden) => {
    const hStart = timeToMinutes(hidden.startTime);
    const hEnd = timeToMinutes(hidden.endTime);
    return !visibleRanges.some((v) => hStart < v.end && hEnd > v.start);
  });
});

function getHiddenBookingStyle(booking: Booking) {
  const startMins = timeToMinutes(booking.startTime);
  const endMins = timeToMinutes(booking.endTime);
  const topPx = ((startMins - START_MINUTES) / 60) * HOUR_HEIGHT + 3;
  const heightPx = Math.max(((endMins - startMins) / 60) * HOUR_HEIGHT - 6, 42);
  return {
    top: `${topPx}px`,
    height: `${heightPx}px`,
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
    <div v-if="showFilterBanner" class="schedule-filter-banner">
      <div class="filter-banner-text">
        <i class="pi pi-info-circle muted-icon" aria-hidden="true" />
        <span>
          <template v-if="bookings.length === 0 && hiddenBookings.length > 0">
            Nenhuma aula de
            <span
              v-for="lvl in selectedLevels"
              :key="`empty-lvl-${lvl}`"
              class="level-pill banner-level-pill"
              :style="getClassLevelStyle(lvl)"
            >
              {{ lvl }}
            </span>
            na <strong>{{ courtSchedule.court.name }}</strong> neste dia. Há mais
            <strong>
              {{ hiddenBookings.length }}
              {{
                hiddenBookings.length === 1
                  ? 'aula de outro nível'
                  : 'aulas de outros níveis'
              }}
            </strong>
            nesta quadra.
          </template>
          <template v-else-if="bookings.length === 0">
            Nenhuma aula de
            <span
              v-for="lvl in selectedLevels"
              :key="`empty-lvl-${lvl}`"
              class="level-pill banner-level-pill"
              :style="getClassLevelStyle(lvl)"
            >
              {{ lvl }}
            </span>
            na <strong>{{ courtSchedule.court.name }}</strong> neste dia.
          </template>
          <template v-else>
            {{
              isStudentDefaultFilter
                ? 'Destacando aulas do seu nível'
                : 'Filtrando por'
            }}
            <span
              v-for="lvl in selectedLevels"
              :key="`active-lvl-${lvl}`"
              class="level-pill banner-level-pill"
              :style="getClassLevelStyle(lvl)"
            >
              {{ lvl }}
            </span>
            · Há mais
            <strong>
              {{ hiddenBookings.length }}
              {{
                hiddenBookings.length === 1
                  ? 'aula de outro nível'
                  : 'aulas de outros níveis'
              }}
            </strong>
            nesta quadra.
          </template>
        </span>
      </div>
      <Button
        id="btn-clear-level-filter"
        label="Ver todos os níveis"
        icon="pi pi-eye"
        severity="secondary"
        outlined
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
            v-for="slotMinutes in timeSlots"
            :key="`axis-${slotMinutes}`"
            class="time-axis-cell"
            :class="{
              'is-half-hour': slotMinutes % 60 !== 0,
              'is-current-hour': isToday && slotMinutes === currentSlotMinutes,
            }"
          >
            <span>{{ minutesToTime(slotMinutes) }}</span>
            <span
              v-if="isToday && slotMinutes === currentSlotMinutes"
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
          <!-- Background 30-minute slots -->
          <div
            v-for="slotMinutes in timeSlots"
            :key="`slot-${courtSchedule.court._id}-${slotMinutes}`"
            class="slot-cell"
            :class="{
              'is-readonly': !isAdmin,
              'is-half-hour': slotMinutes % 60 !== 0,
            }"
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
                ? `Criar aula em ${courtSchedule.court.name} das ${minutesToTime(slotMinutes)} às ${minutesToTime(Math.min(slotMinutes + 60, END_MINUTES))}`
                : undefined
            "
            @click="emit('slotClick', courtSchedule, slotMinutes)"
            @keydown.enter.self="
              isAdmin &&
              courtSchedule.court.status === 'available' &&
              emit('slotClick', courtSchedule, slotMinutes)
            "
            @keydown.space.self.prevent="
              isAdmin &&
              courtSchedule.court.status === 'available' &&
              emit('slotClick', courtSchedule, slotMinutes)
            "
          >
            <span
              v-if="isAdmin && courtSchedule.court.status === 'available'"
              class="slot-hint tabular-nums"
            >
              <i class="pi pi-plus-circle" aria-hidden="true" />
              Criar aula {{ minutesToTime(slotMinutes) }} –
              {{ minutesToTime(Math.min(slotMinutes + 60, END_MINUTES)) }}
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

          <!-- Subtle placeholders for hidden classes from other levels -->
          <div
            v-for="booking in displayHiddenBookings"
            :key="`hidden-${booking._id}`"
            class="booking-block-hidden"
            :style="getHiddenBookingStyle(booking)"
            role="button"
            tabindex="0"
            :aria-label="`Aula de outro nível (${booking.classLevel || 'Iniciante'}) das ${booking.startTime} às ${booking.endTime}. Clique para ver todos os níveis`"
            @click.stop="emit('clearLevelFilter')"
            @keydown.enter.self.stop="emit('clearLevelFilter')"
            @keydown.space.self.stop.prevent="emit('clearLevelFilter')"
          >
            <div class="hidden-block-top">
              <div class="hidden-block-label">
                <i class="pi pi-eye" aria-hidden="true" />
                <span>Aula de outro nível</span>
                <span
                  class="level-pill"
                  :style="getClassLevelStyle(booking.classLevel || 'Iniciante')"
                >
                  {{ booking.classLevel || 'Iniciante' }}
                </span>
              </div>
              <span class="booking-time-pill time-range-nowrap">
                {{ booking.startTime }} – {{ booking.endTime }}
              </span>
            </div>
            <div class="hidden-block-cta">
              <span>Clique aqui para ver todos os níveis</span>
              <i class="pi pi-arrow-right hidden-cta-icon" aria-hidden="true" />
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

.banner-level-pill {
  margin: 0 0.15rem;
  vertical-align: middle;
}

.booking-block-hidden {
  position: absolute;
  left: 8px;
  right: 8px;
  border-radius: 10px;
  padding: 0.45rem 0.75rem;
  border: 1.5px dashed var(--border-strong, #b8c2cc);
  background: rgba(148, 163, 184, 0.09);
  color: var(--ink-500);
  cursor: pointer;
  overflow: hidden;
  display: flex;
  flex-direction: column;
  justify-content: center;
  gap: 0.2rem;
  z-index: 4;
  transition:
    background-color 0.16s ease,
    border-color 0.16s ease,
    color 0.16s ease;
}

.booking-block-hidden:hover {
  background: rgba(217, 98, 43, 0.08);
  border-color: var(--accent, #d9622b);
  color: var(--ink-700);
  z-index: 6;
}

.booking-block-hidden:focus-visible {
  outline: 2px solid var(--accent, #d9622b);
  outline-offset: 2px;
  background: rgba(217, 98, 43, 0.08);
  border-color: var(--accent, #d9622b);
  color: var(--ink-700);
  z-index: 6;
}

.hidden-block-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.hidden-block-label {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
  font-weight: 600;
  flex-wrap: wrap;
}

.hidden-block-cta {
  display: inline-flex;
  align-items: center;
  gap: 0.3rem;
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--accent, #d9622b);
}

.hidden-cta-icon {
  font-size: 0.68rem;
}

@media (prefers-reduced-motion: reduce) {
  .booking-block-hidden {
    transition: none;
  }
}
</style>
