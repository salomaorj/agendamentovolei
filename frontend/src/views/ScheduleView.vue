<script setup lang="ts">
import {
  computed,
  nextTick,
  onBeforeUnmount,
  onMounted,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import MultiSelect from 'primevue/multiselect';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import {
  bookingsApi,
  extractErrorMessage,
  isRequestCanceled,
} from '../services/api';
import {
  CLASS_LEVELS,
  type Booking,
  type ClassLevel,
  type CourtDailySchedule,
  type DailyScheduleResponse,
} from '../types';
import {
  addDaysISO,
  areLevelSelectionsEqual,
  formatDateISO,
  formatDateLongPtBR,
  getClassLevelStyle,
  getRecommendedLevelsForStudent,
  minutesToTime,
  parseDateISO,
} from '../utils/date';
import { useBookingModal } from '../composables/useBookingModal';
import { useAuth } from '../composables/useAuth';
import StudentClassModal from '../components/StudentClassModal.vue';
import CoachClassModal from '../components/CoachClassModal.vue';
import ScheduleStudentDayClasses from '../components/schedule/ScheduleStudentDayClasses.vue';
import ScheduleCourtTimeline from '../components/schedule/ScheduleCourtTimeline.vue';

const END_HOUR = 22;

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

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const route = useRoute();
const router = useRouter();
const toast = useToast();
const { state: modalState, openCreate, openEdit } = useBookingModal();
const {
  state: authState,
  isAuthenticated,
  isAdmin,
  isCoach,
  isCoordinator,
  isStaff,
  isStudent,
  studentId,
  studentLevel,
} = useAuth();

const nowTime = shallowRef(getBrasiliaTimeParts());
let clockTimer: ReturnType<typeof setInterval> | null = null;
let activeController: AbortController | null = null;

function resolveInitialDateISO(): string {
  const qDate = route.query.date;
  if (typeof qDate === 'string' && ISO_DATE_RE.test(qDate)) {
    return qDate;
  }
  return nowTime.value.dateISO;
}

const selectedDateISO = shallowRef<string>(resolveInitialDateISO());

watch(
  () => route.query.date,
  (qDate) => {
    if (
      typeof qDate === 'string' &&
      ISO_DATE_RE.test(qDate) &&
      qDate !== selectedDateISO.value
    ) {
      selectedDateISO.value = qDate;
    } else if (
      qDate === undefined &&
      selectedDateISO.value !== nowTime.value.dateISO
    ) {
      selectedDateISO.value = nowTime.value.dateISO;
    }
  },
);

watch(selectedDateISO, (nextDate) => {
  const currentQueryDate =
    typeof route.query.date === 'string' ? route.query.date : undefined;
  const desiredQueryDate =
    nextDate === nowTime.value.dateISO ? undefined : nextDate;
  if (currentQueryDate === desiredQueryDate) return;

  const nextQuery = { ...route.query };
  if (desiredQueryDate) {
    nextQuery.date = desiredQueryDate;
  } else {
    delete nextQuery.date;
  }
  void router.replace({ query: nextQuery });
});
const selectedDateObj = computed({
  get: () => parseDateISO(selectedDateISO.value),
  set: (val: Date | null) => {
    if (val instanceof Date && !Number.isNaN(val.getTime())) {
      selectedDateISO.value = formatDateISO(val);
    }
  },
});

const schedule = shallowRef<DailyScheduleResponse | null>(null);
const loading = shallowRef(true);

const timelineRef = useTemplateRef('timelineRef');
const pendingScrollFocus = shallowRef<'current' | 'top' | 'preserve'>(
  'current',
);
const lastLoadedDateISO = shallowRef<string | null>(null);
const savedScrollTop = shallowRef<number>(0);

const selectedCourtId = shallowRef<string | null>(null);
const selectedLevels = shallowRef<ClassLevel[]>([]);

const studentRecommendedLevels = computed<ClassLevel[]>(() =>
  isStudent.value ? getRecommendedLevelsForStudent(studentLevel.value) : [],
);

const isUsingStudentRecommendedLevels = computed(
  () =>
    studentRecommendedLevels.value.length > 0 &&
    areLevelSelectionsEqual(
      selectedLevels.value,
      studentRecommendedLevels.value,
    ),
);

watch(
  () =>
    [
      authState.user?.id ?? null,
      authState.user?.role ?? null,
      studentLevel.value,
    ] as const,
  () => {
    selectedLevels.value = isStudent.value
      ? [...studentRecommendedLevels.value]
      : [];
  },
  { immediate: true },
);

function clearLevelFilter() {
  selectedLevels.value = [];
}

function applyStudentDefaultLevels() {
  selectedLevels.value = [...studentRecommendedLevels.value];
}

const studentModalVisible = shallowRef(false);
const selectedStudentBooking = shallowRef<Booking | null>(null);

const coachModalVisible = shallowRef(false);
const selectedCoachBooking = shallowRef<Booking | null>(null);

const formattedLongDate = computed(() =>
  formatDateLongPtBR(selectedDateISO.value),
);

const isToday = computed(() => selectedDateISO.value === nowTime.value.dateISO);

function applyScheduleScrollFocus(behavior: ScrollBehavior = 'auto') {
  const timeline = timelineRef.value;
  if (!timeline) return;

  if (pendingScrollFocus.value === 'preserve') {
    timeline.scrollToPosition(savedScrollTop.value, 'auto');
    return;
  }

  if (pendingScrollFocus.value === 'current' && isToday.value) {
    timeline.scrollToCurrentHour(behavior);
  } else {
    timeline.scrollToPosition(0, behavior);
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
  if (selectedLevels.value.length === 0) {
    return courtItem.bookings;
  }
  const levelSet = new Set(selectedLevels.value);
  return courtItem.bookings.filter((booking) =>
    levelSet.has((booking.classLevel || 'Iniciante') as ClassLevel),
  );
}

function getHiddenBookings(courtItem: CourtDailySchedule): Booking[] {
  if (selectedLevels.value.length === 0) {
    return [];
  }
  const levelSet = new Set(selectedLevels.value);
  return courtItem.bookings.filter(
    (booking) => !levelSet.has((booking.classLevel || 'Iniciante') as ClassLevel),
  );
}

const activeCourtBookings = computed<Booking[]>(() => {
  if (!activeCourtSchedule.value) return [];
  return getFilteredBookings(activeCourtSchedule.value);
});

const activeCourtHiddenBookings = computed<Booking[]>(() => {
  if (!activeCourtSchedule.value) return [];
  return getHiddenBookings(activeCourtSchedule.value);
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

function isStudentEnrolled(booking: Booking): boolean {
  if (!studentId.value) return false;
  return (booking.students ?? []).some((s) => s._id === studentId.value);
}

function isStudentWaitlisted(booking: Booking): boolean {
  if (!studentId.value) return false;
  return (booking.waitlist ?? []).some(
    (entry) => entry.student?._id === studentId.value,
  );
}

const myDayEnrolledClasses = computed<Booking[]>(() => {
  if (!isStudent.value || !studentId.value) return [];
  return allDayBookings.value.filter((booking) => isStudentEnrolled(booking));
});

const myDayWaitlistedClasses = computed<Booking[]>(() => {
  if (!isStudent.value || !studentId.value) return [];
  return allDayBookings.value.filter(
    (booking) => !isStudentEnrolled(booking) && isStudentWaitlisted(booking),
  );
});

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
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;

  if (lastLoadedDateISO.value === selectedDateISO.value && timelineRef.value) {
    savedScrollTop.value = timelineRef.value.getScrollTop();
  }

  loading.value = true;
  try {
    const scheduleData = await bookingsApi.getDailySchedule(
      selectedDateISO.value,
      controller.signal,
    );
    if (controller.signal.aborted) return;
    schedule.value = scheduleData;
    lastLoadedDateISO.value = selectedDateISO.value;
  } catch (err) {
    if (isRequestCanceled(err)) return;
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar agenda',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    if (activeController === controller) {
      loading.value = false;
      await nextTick();
      applyScheduleScrollFocus('auto');
      pendingScrollFocus.value = 'preserve';
    }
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

function handleSlotClick(
  courtSchedule: CourtDailySchedule,
  startMinutes: number,
) {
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

  const startTime = minutesToTime(startMinutes);
  const endTime = minutesToTime(Math.min(startMinutes + 60, END_HOUR * 60));

  openCreate({
    courtId: courtSchedule.court._id,
    date: selectedDateISO.value,
    startTime,
    endTime,
    ...(selectedLevels.value.length === 1
      ? { classLevel: selectedLevels.value[0] }
      : {}),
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
  activeController?.abort();
  if (clockTimer) {
    clearInterval(clockTimer);
    clockTimer = null;
  }
});
</script>

<template>
  <section>
    <h1 class="sr-only">Grade de Horários das Quadras</h1>
    <div v-if="isAdmin" class="page-header admin-header-end">
      <div class="header-actions">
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
              ...(selectedLevels.length === 1
                ? { classLevel: selectedLevels[0] }
                : {}),
            })
          "
        />
      </div>
    </div>

    <!-- Student's Enrolled / Waitlisted Classes of the Selected Day -->
    <ScheduleStudentDayClasses
      v-if="
        isStudent &&
        (myDayEnrolledClasses.length > 0 || myDayWaitlistedClasses.length > 0)
      "
      :formatted-long-date="formattedLongDate"
      :enrolled-classes="myDayEnrolledClasses"
      :waitlisted-classes="myDayWaitlistedClasses"
      :student-id="studentId"
      @select-booking="handleBookingClick"
      @leave-waitlist="handleLeaveWaitlist"
    />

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
            ariaLabel="Selecionar data da grade"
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
          <div class="status-legend">
            <span class="legend-item">
              <span class="booking-status-dot dot-confirmed" />
              Confirmada
            </span>
            <span class="legend-item">
              <span class="booking-status-dot dot-pending" />
              Pendente
            </span>
            <span class="legend-item">
              <span class="booking-status-dot dot-cancelled" />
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
              class="pi pi-wrench maintenance-tab-icon"
              v-tooltip.top="'Quadra em manutenção'"
            />
            <span
              class="court-tab-count tabular-nums"
              v-tooltip.top="
                getHiddenBookings(courtItem).length > 0
                  ? `${getFilteredBookings(courtItem).length} exibida(s) · +${getHiddenBookings(courtItem).length} de outro(s) nível(is)`
                  : undefined
              "
            >
              {{ getFilteredBookings(courtItem).length }}
            </span>
          </button>
        </div>

        <div class="level-filter-group">
          <label for="schedule-filter-level" class="level-filter-label">
            <i class="pi pi-filter filter-icon" aria-hidden="true" />
            <span>Nível da turma</span>
          </label>
          <MultiSelect
            id="schedule-filter-level"
            v-model="selectedLevels"
            :options="CLASS_LEVELS"
            aria-label="Filtrar grade por níveis da turma"
            placeholder="Todos os níveis"
            :max-selected-labels="2"
            selected-items-label="{0} níveis selecionados"
            :show-toggle-all="false"
            show-clear
            size="small"
            class="level-filter-select"
          >
            <template #option="{ option }">
              <span class="level-pill" :style="getClassLevelStyle(option)">
                {{ option }}
              </span>
            </template>
          </MultiSelect>
          <Button
            v-if="
              isStudent &&
              studentRecommendedLevels.length > 0 &&
              !isUsingStudentRecommendedLevels
            "
            id="btn-schedule-my-level"
            label="Meu nível"
            icon="pi pi-star"
            severity="secondary"
            outlined
            size="small"
            @click="applyStudentDefaultLevels"
          />
          <Button
            v-else-if="selectedLevels.length > 0"
            id="btn-schedule-all-levels"
            label="Todos os níveis"
            icon="pi pi-filter-slash"
            severity="secondary"
            text
            size="small"
            @click="clearLevelFilter"
          />
        </div>
      </div>

      <div v-if="loading" class="loading-skeleton-box">
        <div class="loading-skeleton-stack">
          <Skeleton height="3rem" borderRadius="10px" />
          <Skeleton height="22rem" borderRadius="10px" />
        </div>
      </div>

      <ScheduleCourtTimeline
        v-else-if="schedule && activeCourtSchedule"
        ref="timelineRef"
        :court-schedule="activeCourtSchedule"
        :bookings="activeCourtBookings"
        :hidden-bookings="activeCourtHiddenBookings"
        :selected-levels="selectedLevels"
        :is-student-default-filter="isUsingStudentRecommendedLevels"
        :is-today="isToday"
        :now-hour="nowTime.hour"
        :now-total-minutes="nowTime.totalMinutes"
        :now-label="nowTime.label"
        :is-authenticated="isAuthenticated"
        :is-admin="isAdmin"
        :is-staff="isStaff"
        :is-student="isStudent"
        :student-id="studentId"
        @slot-click="handleSlotClick"
        @booking-click="handleBookingClick"
        @clear-level-filter="clearLevelFilter"
      />
    </div>

    <StudentClassModal
      v-model:visible="studentModalVisible"
      :booking="selectedStudentBooking"
      @updated="
        (updated) => {
          selectedStudentBooking = updated;
          fetchData();
        }
      "
    />

    <CoachClassModal
      v-model:visible="coachModalVisible"
      :booking="selectedCoachBooking"
      @updated="
        (updated) => {
          selectedCoachBooking = updated;
          fetchData();
        }
      "
    />
  </section>
</template>

<style scoped>
.admin-header-end {
  justify-content: flex-end;
}

.header-actions {
  display: flex;
  gap: 0.5rem;
}

.status-legend {
  display: flex;
  align-items: center;
  gap: 0.85rem;
  font-size: 0.78rem;
  color: var(--ink-500);
  flex-wrap: wrap;
}

.legend-item {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.dot-confirmed {
  background: #1f7a5c;
}

.dot-pending {
  background: #c87a19;
}

.dot-cancelled {
  background: #c23b3b;
}

.maintenance-tab-icon {
  font-size: 0.74rem;
  color: #c87a19;
}

.filter-icon {
  font-size: 0.78rem;
}

.level-filter-select {
  min-width: 215px;
}

.loading-skeleton-box {
  padding: 1.5rem;
}

.loading-skeleton-stack {
  display: grid;
  gap: 0.75rem;
}
</style>
