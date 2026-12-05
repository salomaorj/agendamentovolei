<script setup lang="ts">
import { computed, nextTick, onBeforeUnmount, onMounted, ref, watch } from 'vue';
import { RouterLink } from 'vue-router';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { bookingsApi, extractErrorMessage } from '../services/api';
import {
  CLASS_LEVELS,
  MAX_STUDENTS_PER_CLASS,
  type Booking,
  type ClassLevel,
  type CourtDailySchedule,
  type DailyScheduleResponse,
  type StatsResponse,
} from '../types';
import {
  addDaysISO,
  formatDateISO,
  formatDateLongPtBR,
  formatDateTimePtBR,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
  hexToRgba,
  minutesToTime,
  parseDateISO,
  timeToMinutes,
} from '../utils/date';
import { useBookingModal } from '../composables/useBookingModal';
import { useAuth } from '../composables/useAuth';
import StudentClassModal from '../components/StudentClassModal.vue';
import CoachClassModal from '../components/CoachClassModal.vue';

const SCHEDULE_LEVEL_FILTER_KEY = 'escolinha_bernard_schedule_level_filter';

function getBrasiliaTimeParts(referenceDate: Date = new Date()): {
  dateISO: string;
  hour: number;
  minute: number;
  totalMinutes: number;
  label: string;
} {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Sao_Paulo',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).formatToParts(referenceDate);

  const get = (type: string) =>
    parts.find((p) => p.type === type)?.value ?? '00';
  const rawHour = Number(get('hour'));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(get('minute'));

  return {
    dateISO: `${get('year')}-${get('month')}-${get('day')}`,
    hour,
    minute,
    totalMinutes: hour * 60 + minute,
    label: `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`,
  };
}

function loadSavedLevelFilter(): ClassLevel | null {
  try {
    const saved = localStorage.getItem(SCHEDULE_LEVEL_FILTER_KEY);
    if (saved && (CLASS_LEVELS as readonly string[]).includes(saved)) {
      return saved as ClassLevel;
    }
  } catch {
    // ignore storage errors
  }
  return null;
}

function saveLevelFilter(level: ClassLevel | null) {
  try {
    if (level) {
      localStorage.setItem(SCHEDULE_LEVEL_FILTER_KEY, level);
    } else {
      localStorage.removeItem(SCHEDULE_LEVEL_FILTER_KEY);
    }
  } catch {
    // ignore storage errors
  }
}

const toast = useToast();
const { state: modalState, openCreate, openEdit } = useBookingModal();
const {
  isAuthenticated,
  isAdmin,
  isCoach,
  isCoordinator,
  isStaff,
  isStudent,
  studentId,
} = useAuth();

const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT = 84; // matches .time-axis-cell & .slot-cell height in style.css

const hours = Array.from(
  { length: END_HOUR - START_HOUR },
  (_, i) => START_HOUR + i,
);

const nowTime = ref(getBrasiliaTimeParts());
let clockTimer: ReturnType<typeof setInterval> | null = null;

const selectedDateISO = ref<string>(nowTime.value.dateISO);
const selectedDateObj = computed({
  get: () => parseDateISO(selectedDateISO.value),
  set: (val: Date | null) => {
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      selectedDateISO.value = formatDateISO(val);
    }
  },
});

const schedule = ref<DailyScheduleResponse | null>(null);
const stats = ref<StatsResponse | null>(null);
const loading = ref(true);

const scheduleScrollRef = ref<HTMLElement | null>(null);
const pendingScrollFocus = ref<'current' | 'top' | 'preserve'>('current');
const lastLoadedDateISO = ref<string | null>(null);
const savedScrollTop = ref<number>(0);

const selectedCourtId = ref<string | null>(null);
const selectedLevel = ref<ClassLevel | null>(loadSavedLevelFilter());

const studentModalVisible = ref(false);
const selectedStudentBooking = ref<Booking | null>(null);

const coachModalVisible = ref(false);
const selectedCoachBooking = ref<Booking | null>(null);

const formattedLongDate = computed(() =>
  formatDateLongPtBR(selectedDateISO.value),
);

const isToday = computed(() => selectedDateISO.value === nowTime.value.dateISO);

const showCurrentTimeIndicator = computed(() => {
  if (!isToday.value) return false;
  const mins = nowTime.value.totalMinutes;
  return mins >= START_HOUR * 60 && mins <= END_HOUR * 60;
});

const currentTimeTopPx = computed(() => {
  const offsetMins = nowTime.value.totalMinutes - START_HOUR * 60;
  return Math.max(0, (offsetMins / 60) * HOUR_HEIGHT);
});

function getCurrentHourScrollTop(): number {
  const currentHour = nowTime.value.hour;
  const targetHour = Math.max(START_HOUR, Math.min(END_HOUR - 1, currentHour));
  return (targetHour - START_HOUR) * HOUR_HEIGHT;
}

function applyScheduleScrollFocus(behavior: ScrollBehavior = 'auto') {
  const container = scheduleScrollRef.value;
  if (!container) return;

  if (pendingScrollFocus.value === 'preserve') {
    container.scrollTop = savedScrollTop.value;
    return;
  }

  const targetTop =
    pendingScrollFocus.value === 'current' && isToday.value
      ? getCurrentHourScrollTop()
      : 0;

  if (behavior === 'smooth') {
    container.scrollTo({ top: targetTop, behavior: 'smooth' });
  } else {
    container.scrollTop = targetTop;
  }
}

const courtsList = computed<CourtDailySchedule[]>(
  () => schedule.value?.courts ?? [],
);

const activeCourtSchedule = computed<CourtDailySchedule | null>(() => {
  if (courtsList.value.length === 0) return null;
  if (selectedCourtId.value) {
    const found = courtsList.value.find(
      (c) => c.court._id === selectedCourtId.value,
    );
    if (found) return found;
  }
  return courtsList.value[0];
});

function getFilteredBookings(courtItem: CourtDailySchedule): Booking[] {
  if (!selectedLevel.value) {
    return courtItem.bookings;
  }
  return courtItem.bookings.filter(
    (booking) => (booking.classLevel || 'Iniciante') === selectedLevel.value,
  );
}

const activeCourtBookings = computed<Booking[]>(() => {
  if (!activeCourtSchedule.value) return [];
  return getFilteredBookings(activeCourtSchedule.value);
});

const allDayBookings = computed<Booking[]>(() =>
  courtsList.value
    .flatMap((courtItem) => courtItem.bookings)
    .sort((a, b) => {
      const timeCmp = a.startTime.localeCompare(b.startTime);
      if (timeCmp !== 0) return timeCmp;
      return (
        (a.court?.displayOrder ?? a.court?.number ?? 0) -
        (b.court?.displayOrder ?? b.court?.number ?? 0)
      );
    }),
);

const myDayEnrolledClasses = computed<Booking[]>(() => {
  if (!isStudent.value || !studentId.value) return [];
  return allDayBookings.value.filter((booking) => isStudentEnrolled(booking));
});

const myDayWaitlistedClasses = computed<Booking[]>(() => {
  if (!isStudent.value || !studentId.value) return [];
  return allDayBookings.value.filter(
    (booking) =>
      !isStudentEnrolled(booking) && getStudentWaitlistPosition(booking) > 0,
  );
});

function getMyWaitlistEntry(booking: Booking) {
  if (!studentId.value) return null;
  const list = booking.waitlist ?? [];
  const index = list.findIndex((w) => w.student?._id === studentId.value);
  if (index < 0) return null;
  return {
    position: index + 1,
    joinedAt: list[index].joinedAt,
  };
}

async function handleLeaveWaitlist(booking: Booking) {
  try {
    await bookingsApi.leaveWaitlist(booking._id);
    toast.add({
      severity: 'info',
      summary: 'Removido da fila',
      detail: 'Você saiu da fila de espera desta aula.',
      life: 3000,
    });
    fetchData();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao sair da fila',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  }
}

async function fetchData() {
  if (
    lastLoadedDateISO.value === selectedDateISO.value &&
    scheduleScrollRef.value
  ) {
    savedScrollTop.value = scheduleScrollRef.value.scrollTop;
  }

  loading.value = true;
  try {
    const [scheduleData, statsData] = await Promise.all([
      bookingsApi.getDailySchedule(selectedDateISO.value),
      isStaff.value
        ? bookingsApi.getStats(selectedDateISO.value)
        : Promise.resolve(null),
    ]);
    schedule.value = scheduleData;
    stats.value = statsData;
    lastLoadedDateISO.value = selectedDateISO.value;
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar agenda',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loading.value = false;
    await nextTick();
    applyScheduleScrollFocus('auto');
    pendingScrollFocus.value = 'preserve';
  }
}

function goPrevDay() {
  selectedDateISO.value = addDaysISO(selectedDateISO.value, -1);
}

function goNextDay() {
  selectedDateISO.value = addDaysISO(selectedDateISO.value, 1);
}

function goToday() {
  nowTime.value = getBrasiliaTimeParts();
  const todayISO = nowTime.value.dateISO;
  if (selectedDateISO.value === todayISO) {
    pendingScrollFocus.value = 'current';
    applyScheduleScrollFocus('smooth');
    pendingScrollFocus.value = 'preserve';
    return;
  }
  selectedDateISO.value = todayISO;
}

function handleSlotClick(courtSchedule: CourtDailySchedule, hour: number) {
  if (!isAdmin.value) {
    return;
  }

  if (courtSchedule.court.status === 'maintenance') {
    toast.add({
      severity: 'warn',
      summary: 'Quadra em manutenção',
      detail:
        courtSchedule.court.maintenanceNote ||
        'Esta quadra está temporariamente bloqueada.',
      life: 3200,
    });
    return;
  }

  const startTime = minutesToTime(hour * 60);
  const endTime = minutesToTime(Math.min((hour + 1) * 60, END_HOUR * 60));

  openCreate({
    courtId: courtSchedule.court._id,
    date: selectedDateISO.value,
    startTime,
    endTime,
    ...(selectedLevel.value ? { classLevel: selectedLevel.value } : {}),
  });
}

function handleBookingClick(booking: Booking) {
  if (isAdmin.value) {
    openEdit(booking);
    return;
  }
  if (isCoach.value || isCoordinator.value) {
    selectedCoachBooking.value = booking;
    coachModalVisible.value = true;
    return;
  }
  selectedStudentBooking.value = booking;
  studentModalVisible.value = true;
}

function getEnrolledCount(booking: Booking): number {
  return booking.enrolledCount ?? booking.students?.length ?? 0;
}

function getWaitlistCount(booking: Booking): number {
  return booking.waitlistCount ?? booking.waitlist?.length ?? 0;
}

function isStudentEnrolled(booking: Booking): boolean {
  if (!studentId.value) return false;
  return (booking.students ?? []).some((s) => s._id === studentId.value);
}

function getStudentWaitlistPosition(booking: Booking): number {
  if (!studentId.value) return 0;
  const idx = (booking.waitlist ?? []).findIndex(
    (entry) => entry.student?._id === studentId.value,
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

  const enrolled = isStudent.value && isStudentEnrolled(booking);
  const waitlisted = isStudent.value && getStudentWaitlistPosition(booking) > 0;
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
  if (!isAuthenticated.value) {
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
    return isStudent.value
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

watch(selectedLevel, (val) => {
  saveLevelFilter(val);
});

watch(
  courtsList,
  (courts) => {
    if (courts.length === 0) {
      selectedCourtId.value = null;
      return;
    }
    const exists = courts.some((c) => c.court._id === selectedCourtId.value);
    if (!exists) {
      selectedCourtId.value = courts[0].court._id;
    }
  },
  { immediate: true },
);

watch(selectedDateISO, (nextDate) => {
  nowTime.value = getBrasiliaTimeParts();
  pendingScrollFocus.value =
    nextDate === nowTime.value.dateISO ? 'current' : 'top';
  fetchData();
});

watch([isAuthenticated, isStaff], () => {
  fetchData();
});

watch(
  () => modalState.refreshCounter,
  () => {
    fetchData();
  },
);

onMounted(() => {
  nowTime.value = getBrasiliaTimeParts();
  pendingScrollFocus.value = isToday.value ? 'current' : 'top';
  fetchData();
  clockTimer = setInterval(() => {
    nowTime.value = getBrasiliaTimeParts();
  }, 60_000);
});

onBeforeUnmount(() => {
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
});
</script>

<template>
  <section>
    <div v-if="isAdmin" class="page-header" style="justify-content: flex-end">
      <div style="display: flex; gap: 0.5rem">
        <Button
          id="btn-schedule-new-booking"
          label="Nova Aula"
          icon="pi pi-plus"
          @click="
            openCreate({
              date: selectedDateISO,
              ...(activeCourtSchedule
                ? { courtId: activeCourtSchedule.court._id }
                : {}),
              ...(selectedLevel ? { classLevel: selectedLevel } : {}),
            })
          "
        />
      </div>
    </div>

    <!-- Occupancy Summary Strip (Visible only to Admin, Coaches & Coordinators) -->
    <div v-if="isStaff" class="occupancy-strip">
      <div
        v-for="item in schedule?.courts ?? []"
        :key="item.court._id"
        class="occupancy-card"
      >
        <div class="occupancy-header">
          <span class="occupancy-title">{{ item.court.name }}</span>
          <Tag
            :value="
              item.court.status === 'available' ? 'Disponível' : 'Manutenção'
            "
            :severity="item.court.status === 'available' ? 'success' : 'warn'"
          />
        </div>
        <div class="occupancy-meta">
          <span class="occupancy-value tabular-nums">
            {{ item.occupancyRate }}%
          </span>
          <span class="occupancy-detail tabular-nums">
            {{ item.activeBookingsCount ?? item.bookings.length }}
            {{
              (item.activeBookingsCount ?? item.bookings.length) === 1
                ? 'aula'
                : 'aulas'
            }}
            · {{ item.enrolledStudentsCount }}
            {{ item.enrolledStudentsCount === 1 ? 'aluno' : 'alunos' }}
          </span>
        </div>
        <div class="occupancy-track">
          <div
            class="occupancy-fill"
            :style="{ width: `${item.occupancyRate}%` }"
          />
        </div>
      </div>

      <div class="occupancy-card">
        <div class="occupancy-header">
          <span class="occupancy-title">Aulas &amp; Vagas do Dia</span>
          <Tag
            :value="`${stats?.availableCourtsCount ?? 2}/2 quadras ativas`"
            severity="info"
          />
        </div>
        <div class="occupancy-meta">
          <span class="occupancy-value tabular-nums">
            {{ schedule?.totalBookings ?? 0 }}
          </span>
          <span class="occupancy-detail tabular-nums">
            {{ schedule?.totalEnrolledStudents ?? 0 }} inscritos hoje
            <template v-if="isAdmin">
              · {{ stats?.activeStudentsCount ?? 0 }} alunos ativos
            </template>
          </span>
        </div>
        <div style="font-size: 0.78rem; color: var(--ink-500)">
          Aulas de 1h (06:00 às 22:00) · Limite de
          {{ MAX_STUDENTS_PER_CLASS }} alunos/aula
        </div>
      </div>
    </div>

    <!-- Student's Enrolled / Waitlisted Classes of the Selected Day -->
    <div
      v-if="
        isStudent &&
        (myDayEnrolledClasses.length > 0 || myDayWaitlistedClasses.length > 0)
      "
      class="student-day-classes"
    >
      <div class="student-day-classes-header">
        <div
          style="
            display: flex;
            align-items: center;
            gap: 0.5rem;
            flex-wrap: wrap;
          "
        >
          <h2 style="font-size: 1.05rem; font-weight: 800">
            Minhas Aulas do Dia
          </h2>
          <Tag
            :value="`${myDayEnrolledClasses.length + myDayWaitlistedClasses.length}`"
            severity="success"
          />
          <span style="font-size: 0.8rem; color: var(--ink-500)">
            · {{ formattedLongDate }}
          </span>
        </div>
        <RouterLink to="/minhas-aulas" style="text-decoration: none">
          <Button
            label="Ver todas em Minhas Aulas"
            icon="pi pi-arrow-right"
            iconPos="right"
            severity="secondary"
            text
            size="small"
          />
        </RouterLink>
      </div>

      <div class="teams-grid">
        <!-- Enrolled Classes (same card model as MyClassesView) -->
        <article
          v-for="item in myDayEnrolledClasses"
          :key="`my-day-${item._id}`"
          class="team-card student-day-card"
          :class="{ 'is-cancelled-card': item.status === 'cancelled' }"
          @click="handleBookingClick(item)"
        >
          <div class="team-card-header">
            <div class="class-card-identity">
              <span
                class="court-badge-num"
                :class="`court-${item.court?.number ?? 1}`"
                style="flex-shrink: 0"
              >
                Q{{ item.court?.number }}
              </span>
              <div style="min-width: 0">
                <h3 class="class-card-title-row">
                  <span>{{ item.court?.name }}</span>
                  <span style="color: var(--ink-400)">·</span>
                  <span class="time-range-nowrap">
                    {{ item.startTime }} – {{ item.endTime }}
                  </span>
                </h3>
                <div style="font-size: 0.78rem; color: var(--ink-500)">
                  {{ formatDateLongPtBR(item.date) }}
                </div>
              </div>
            </div>

            <Tag
              :value="getStatusMeta(item.status).label"
              :severity="getStatusMeta(item.status).severity"
              style="flex-shrink: 0"
            />
          </div>

          <div class="class-card-pills">
            <span
              class="level-pill"
              :style="getClassTypeStyle(item.classType || 'Aula')"
            >
              {{ item.classType || 'Aula' }}
            </span>
            <span
              class="level-pill"
              :style="getClassLevelStyle(item.classLevel || 'Iniciante')"
            >
              {{ item.classLevel || 'Iniciante' }}
            </span>
          </div>

          <div
            v-if="item.status === 'cancelled'"
            class="cancel-reason-banner"
          >
            <i class="pi pi-ban" />
            <span>
              <strong>Aula cancelada</strong>
              <template v-if="item.cancellationReason">
                — {{ item.cancellationReason }}
              </template>
            </span>
          </div>

          <div
            style="
              display: flex;
              flex-direction: column;
              gap: 0.35rem;
              font-size: 0.84rem;
              color: var(--ink-700);
            "
          >
            <div style="display: flex; align-items: center; gap: 0.5rem">
              <i class="pi pi-users" style="color: var(--ocean-500)" />
              <span class="tabular-nums">
                <strong>
                  {{ getEnrolledCount(item) }} /
                  {{ item.maxStudents || MAX_STUDENTS_PER_CLASS }}
                </strong>
                alunos inscritos
              </span>
            </div>
            <div
              v-if="item.coachName"
              style="display: flex; align-items: center; gap: 0.5rem"
            >
              <i class="pi pi-user" style="color: var(--ink-400)" />
              <span>{{ item.coachName }}</span>
            </div>
            <div
              v-if="item.notes"
              style="font-size: 0.8rem; color: var(--ink-500)"
            >
              {{ item.notes }}
            </div>
          </div>

          <div class="team-card-footer">
            <span style="font-size: 0.78rem; color: var(--ink-500)">
              Toque para ver detalhes
            </span>
            <Button
              label="Ver detalhes"
              icon="pi pi-eye"
              severity="secondary"
              text
              size="small"
              @click.stop="handleBookingClick(item)"
            />
          </div>
        </article>

        <!-- Waitlisted Classes (same card model as MyClassesView) -->
        <article
          v-for="item in myDayWaitlistedClasses"
          :key="`my-day-wl-${item._id}`"
          class="team-card student-day-card"
          style="border-color: #f5c68a; background: #fffdf9"
          @click="handleBookingClick(item)"
        >
          <div class="team-card-header">
            <div class="class-card-identity">
              <span
                class="court-badge-num"
                :class="`court-${item.court?.number ?? 1}`"
                style="flex-shrink: 0"
              >
                Q{{ item.court?.number }}
              </span>
              <div style="min-width: 0">
                <h3 class="class-card-title-row">
                  <span>{{ item.court?.name }}</span>
                  <span style="color: var(--ink-400)">·</span>
                  <span class="time-range-nowrap">
                    {{ item.startTime }} – {{ item.endTime }}
                  </span>
                </h3>
                <div style="font-size: 0.78rem; color: var(--ink-500)">
                  {{ formatDateLongPtBR(item.date) }}
                </div>
              </div>
            </div>

            <span
              v-if="getMyWaitlistEntry(item)"
              class="waitlist-count-pill tabular-nums"
              style="flex-shrink: 0"
            >
              {{ getMyWaitlistEntry(item)?.position }}º na fila
            </span>
          </div>

          <div class="class-card-pills">
            <span
              class="level-pill"
              :style="getClassTypeStyle(item.classType || 'Aula')"
            >
              {{ item.classType || 'Aula' }}
            </span>
            <span
              class="level-pill"
              :style="getClassLevelStyle(item.classLevel || 'Iniciante')"
            >
              {{ item.classLevel || 'Iniciante' }}
            </span>
          </div>

          <div style="font-size: 0.82rem; color: var(--ink-700)">
            <div>
              <i
                class="pi pi-clock"
                style="color: #b55200; margin-right: 0.35rem"
              />
              Aplicação registrada em
              <strong class="tabular-nums">
                {{
                  getMyWaitlistEntry(item)
                    ? formatDateTimePtBR(getMyWaitlistEntry(item)!.joinedAt)
                    : '—'
                }}
              </strong>
            </div>
            <div
              style="
                font-size: 0.78rem;
                color: var(--ink-500);
                margin-top: 0.25rem;
              "
            >
              Se abrir uma vaga, você entra automaticamente e recebe um e-mail
              de confirmação.
            </div>
          </div>

          <div class="team-card-footer">
            <Button
              label="Ver detalhes"
              icon="pi pi-eye"
              severity="secondary"
              text
              size="small"
              @click.stop="handleBookingClick(item)"
            />
            <Button
              label="Sair da fila"
              icon="pi pi-times"
              severity="warn"
              outlined
              size="small"
              @click.stop="handleLeaveWaitlist(item)"
            />
          </div>
        </article>
      </div>
    </div>

    <!-- Main Single-Court Schedule Surface -->
    <div class="surface-card">
      <div class="schedule-toolbar">
        <div class="date-nav-group">
          <Button
            id="btn-prev-day"
            icon="pi pi-chevron-left"
            severity="secondary"
            outlined
            size="small"
            aria-label="Dia anterior"
            @click="goPrevDay"
          />
          <DatePicker
            id="schedule-date-picker"
            v-model="selectedDateObj"
            dateFormat="dd/mm/yy"
            showIcon
            iconDisplay="input"
            size="small"
            class="compact-datepicker is-small"
            :inputStyle="{ fontWeight: 600 }"
          />
          <Button
            id="btn-next-day"
            icon="pi pi-chevron-right"
            severity="secondary"
            outlined
            size="small"
            aria-label="Próximo dia"
            @click="goNextDay"
          />
          <Button
            id="btn-today"
            label="Hoje"
            severity="secondary"
            :outlined="!isToday"
            size="small"
            @click="goToday"
          />
          <span class="date-heading">{{ formattedLongDate }}</span>
        </div>

        <div class="schedule-toolbar-end">
          <div
            style="
              display: flex;
              align-items: center;
              gap: 0.85rem;
              font-size: 0.78rem;
              color: var(--ink-500);
              flex-wrap: wrap;
            "
          >
            <span
              style="display: inline-flex; align-items: center; gap: 0.35rem"
            >
              <span
                class="booking-status-dot"
                style="background: #1f7a5c"
              />
              Confirmada
            </span>
            <span
              style="display: inline-flex; align-items: center; gap: 0.35rem"
            >
              <span
                class="booking-status-dot"
                style="background: #c87a19"
              />
              Pendente
            </span>
            <span
              style="display: inline-flex; align-items: center; gap: 0.35rem"
            >
              <span
                class="booking-status-dot"
                style="background: #c23b3b"
              />
              Cancelada / Lotada
            </span>
          </div>

          <Button
            id="btn-refresh-schedule"
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Atualizar grade"
            v-tooltip.bottom="'Atualizar grade'"
            @click="fetchData"
          />
        </div>
      </div>

      <!-- Court Tabs & Class Level Filter -->
      <div v-if="courtsList.length > 0" class="schedule-controls-bar">
        <div
          class="court-tabs"
          role="tablist"
          aria-label="Selecionar quadra"
        >
          <button
            v-for="courtItem in courtsList"
            :key="`tab-${courtItem.court._id}`"
            :id="`tab-court-${courtItem.court.number}`"
            type="button"
            role="tab"
            class="court-tab"
            :class="[
              { active: activeCourtSchedule?.court._id === courtItem.court._id },
              `is-court-${courtItem.court.number}`,
            ]"
            :aria-selected="
              activeCourtSchedule?.court._id === courtItem.court._id
            "
            @click="selectedCourtId = courtItem.court._id"
          >
            <span
              class="court-badge-num court-tab-badge"
              :class="`court-${courtItem.court.number}`"
            >
              Q{{ courtItem.court.number }}
            </span>
            <span>{{ courtItem.court.name }}</span>
            <i
              v-if="courtItem.court.status === 'maintenance'"
              class="pi pi-wrench"
              style="font-size: 0.74rem; color: #c87a19"
              v-tooltip.top="'Quadra em manutenção'"
            />
            <span class="court-tab-count tabular-nums">
              {{ getFilteredBookings(courtItem).length }}
            </span>
          </button>
        </div>

        <div class="level-filter-group">
          <label for="schedule-filter-level" class="level-filter-label">
            <i class="pi pi-filter" style="font-size: 0.78rem" />
            <span>Nível da turma</span>
          </label>
          <Select
            id="schedule-filter-level"
            v-model="selectedLevel"
            :options="CLASS_LEVELS"
            placeholder="Todos os níveis"
            showClear
            size="small"
            style="min-width: 195px"
          >
            <template #value="{ value, placeholder }">
              <span
                v-if="value"
                class="level-pill"
                :style="getClassLevelStyle(value)"
              >
                {{ value }}
              </span>
              <span v-else>{{ placeholder }}</span>
            </template>
            <template #option="{ option }">
              <span class="level-pill" :style="getClassLevelStyle(option)">
                {{ option }}
              </span>
            </template>
          </Select>
        </div>
      </div>

      <div v-if="loading" style="padding: 1.5rem">
        <div style="display: grid; gap: 0.75rem">
          <Skeleton height="3rem" borderRadius="10px" />
          <Skeleton height="22rem" borderRadius="10px" />
        </div>
      </div>

      <div
        v-else-if="schedule && activeCourtSchedule"
        class="schedule-grid-wrapper"
        role="tabpanel"
      >
        <div
          v-if="selectedLevel && activeCourtBookings.length === 0"
          class="schedule-filter-banner"
        >
          <div
            style="
              display: flex;
              align-items: center;
              gap: 0.5rem;
              flex-wrap: wrap;
            "
          >
            <i class="pi pi-info-circle" style="color: var(--ink-500)" />
            <span>
              Nenhuma aula de
              <span
                class="level-pill"
                :style="getClassLevelStyle(selectedLevel)"
              >
                {{ selectedLevel }}
              </span>
              na <strong>{{ activeCourtSchedule.court.name }}</strong> neste
              dia.
            </span>
          </div>
          <Button
            id="btn-clear-level-filter"
            label="Mostrar todos os níveis"
            icon="pi pi-filter-slash"
            severity="secondary"
            text
            size="small"
            @click="selectedLevel = null"
          />
        </div>

        <!-- Active Court Header -->
        <div class="schedule-grid-header">
          <div class="schedule-corner">Hora</div>
          <div class="court-col-header">
            <div class="court-col-title">
              <div
                class="court-badge-num"
                :class="`court-${activeCourtSchedule.court.number}`"
              >
                Q{{ activeCourtSchedule.court.number }}
              </div>
              <div>
                <div style="font-weight: 700; font-size: 0.94rem">
                  {{ activeCourtSchedule.court.name }}
                </div>
                <div class="court-col-sub">
                  {{ activeCourtSchedule.court.surface }} ·
                  {{ activeCourtSchedule.court.openTime }}–{{
                    activeCourtSchedule.court.closeTime
                  }}
                </div>
              </div>
            </div>
            <div style="display: flex; align-items: center; gap: 0.45rem; flex-wrap: wrap">
              <Tag
                v-if="activeCourtSchedule.court.status === 'maintenance'"
                value="Manutenção"
                severity="warn"
              />
              <Tag
                :value="
                  activeCourtSchedule.court.isCovered
                    ? 'Coberta'
                    : 'Ao ar livre'
                "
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
                :class="{ 'is-current-hour': isToday && hour === nowTime.hour }"
              >
                <span>{{ minutesToTime(hour * 60) }}</span>
                <span
                  v-if="isToday && hour === nowTime.hour"
                  class="current-hour-tag tabular-nums"
                >
                  {{ nowTime.label }}
                </span>
              </div>
            </div>

            <div
              :key="`lane-${activeCourtSchedule.court._id}`"
              class="court-lane"
              :class="{
                'is-maintenance':
                  activeCourtSchedule.court.status === 'maintenance',
              }"
            >
              <!-- Background 1-hour slots -->
              <div
                v-for="hour in hours"
                :key="`slot-${activeCourtSchedule.court._id}-${hour}`"
                class="slot-cell"
                :class="{ 'is-readonly': !isAdmin }"
                @click="handleSlotClick(activeCourtSchedule, hour)"
              >
                <span
                  v-if="
                    isAdmin && activeCourtSchedule.court.status === 'available'
                  "
                  class="slot-hint tabular-nums"
                >
                  <i class="pi pi-plus-circle" />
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
                v-if="activeCourtSchedule.court.status === 'maintenance'"
                class="maintenance-overlay"
              >
                <i
                  class="pi pi-wrench"
                  style="font-size: 1.5rem; color: #c87a19; margin-bottom: 0.4rem"
                />
                <div style="font-weight: 700; color: var(--ink-900)">
                  {{ activeCourtSchedule.court.name }} em Manutenção
                </div>
                <div
                  style="
                    font-size: 0.82rem;
                    color: var(--ink-500);
                    margin-top: 0.2rem;
                  "
                >
                  {{
                    activeCourtSchedule.court.maintenanceNote ||
                    'Indisponível temporariamente para aulas.'
                  }}
                </div>
              </div>

              <!-- Positioned Hourly Class Blocks -->
              <div
                v-for="booking in activeCourtBookings"
                :key="booking._id"
                class="booking-block"
                :class="{ 'is-cancelled-block': booking.status === 'cancelled' }"
                :style="
                  getBookingStyle(booking, activeCourtSchedule.court.number)
                "
                @click.stop="handleBookingClick(booking)"
              >
                <div class="booking-block-top">
                  <div class="booking-block-primary">
                    <span
                      class="booking-status-dot"
                      :style="{ background: getStatusDotColor(booking.status) }"
                      v-tooltip.top="getStatusMeta(booking.status).label"
                    />

                    <template v-if="booking.status === 'cancelled'">
                      <span class="booking-team-name" style="color: #a92626">
                        <i
                          class="pi pi-ban"
                          style="font-size: 0.74rem; margin-right: 0.2rem"
                        />
                        Aula Cancelada
                      </span>
                    </template>
                    <template v-else>
                      <span class="booking-team-name tabular-nums">
                        <i
                          class="pi pi-users"
                          style="font-size: 0.74rem; margin-right: 0.2rem"
                        />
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
                      v-else-if="
                        booking.checkinOpensAt &&
                        new Date(booking.checkinOpensAt).getTime() > Date.now()
                      "
                      class="checkin-locked-pill tabular-nums"
                    >
                      <i class="pi pi-lock" style="font-size: 0.62rem" />
                      Abre
                      {{
                        new Intl.DateTimeFormat('pt-BR', {
                          timeZone: 'America/Sao_Paulo',
                          day: '2-digit',
                          month: '2-digit',
                          hour: '2-digit',
                          minute: '2-digit',
                        }).format(new Date(booking.checkinOpensAt))
                      }}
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
                    v-if="
                      isStaff && (booking.withdrawalHistory?.length ?? 0) > 0
                    "
                    class="booking-meta-extra tabular-nums"
                    style="color: #9b1c1c; font-weight: 600"
                  >
                    · {{ booking.withdrawalHistory?.length }}
                    {{
                      booking.withdrawalHistory?.length === 1
                        ? 'saída'
                        : 'saídas'
                    }}
                  </span>
                  <span
                    v-if="booking.status !== 'cancelled' && booking.coachName"
                    class="booking-meta-extra"
                  >
                    · <i class="pi pi-user" style="font-size: 0.68rem" />
                    {{ booking.coachName }}
                  </span>
                </div>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <StudentClassModal
      v-model:visible="studentModalVisible"
      :booking="selectedStudentBooking"
      @updated="fetchData"
    />

    <CoachClassModal
      v-model:visible="coachModalVisible"
      :booking="selectedCoachBooking"
      @updated="fetchData"
    />
  </section>
</template>
