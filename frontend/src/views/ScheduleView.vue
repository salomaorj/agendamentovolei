<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { bookingsApi, extractErrorMessage } from '../services/api';
import {
  MAX_STUDENTS_PER_CLASS,
  type Booking,
  type CourtDailySchedule,
  type DailyScheduleResponse,
  type StatsResponse,
} from '../types';
import {
  addDaysISO,
  formatDateISO,
  formatDateLongPtBR,
  getStatusMeta,
  hexToRgba,
  minutesToTime,
  parseDateISO,
  timeToMinutes,
} from '../utils/date';
import { useBookingModal } from '../composables/useBookingModal';

const toast = useToast();
const { state: modalState, openCreate, openEdit } = useBookingModal();

const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT = 68; // matches .time-axis-cell & .slot-cell height in style.css

const hours = Array.from(
  { length: END_HOUR - START_HOUR },
  (_, i) => START_HOUR + i,
);

const selectedDateISO = ref<string>(formatDateISO(new Date()));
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

const formattedLongDate = computed(() =>
  formatDateLongPtBR(selectedDateISO.value),
);

const isToday = computed(
  () => selectedDateISO.value === formatDateISO(new Date()),
);

async function fetchData() {
  loading.value = true;
  try {
    const [scheduleData, statsData] = await Promise.all([
      bookingsApi.getDailySchedule(selectedDateISO.value),
      bookingsApi.getStats(selectedDateISO.value),
    ]);
    schedule.value = scheduleData;
    stats.value = statsData;
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar agenda',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loading.value = false;
  }
}

function goPrevDay() {
  selectedDateISO.value = addDaysISO(selectedDateISO.value, -1);
}

function goNextDay() {
  selectedDateISO.value = addDaysISO(selectedDateISO.value, 1);
}

function goToday() {
  selectedDateISO.value = formatDateISO(new Date());
}

function handleSlotClick(courtSchedule: CourtDailySchedule, hour: number) {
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
  });
}

function getBookingStyle(booking: Booking, courtNumber: number) {
  const startMins = timeToMinutes(booking.startTime);
  const endMins = timeToMinutes(booking.endTime);
  const baseMins = START_HOUR * 60;

  const topPx = ((startMins - baseMins) / 60) * HOUR_HEIGHT + 3;
  const heightPx = Math.max(((endMins - startMins) / 60) * HOUR_HEIGHT - 6, 56);
  const max = booking.maxStudents || MAX_STUDENTS_PER_CLASS;
  const isFull = (booking.students?.length ?? 0) >= max;
  const color = isFull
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
  const list = booking.students ?? [];
  if (list.length === 0) return 'Nenhum aluno inscrito ainda';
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

watch(selectedDateISO, () => {
  fetchData();
});

watch(
  () => modalState.refreshCounter,
  () => {
    fetchData();
  },
);

onMounted(() => {
  fetchData();
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Grade das Quadras</h1>
        <p class="page-subtitle">
          Aulas de hora em hora nas 2 quadras (até {{ MAX_STUDENTS_PER_CLASS }}
          alunos por aula). Clique em qualquer horário livre para agendar.
        </p>
      </div>
      <div style="display: flex; gap: 0.5rem">
        <Button
          id="btn-refresh-schedule"
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          aria-label="Atualizar grade"
          v-tooltip.bottom="'Atualizar grade'"
          @click="fetchData"
        />
        <Button
          id="btn-schedule-new-booking"
          label="Nova Aula"
          icon="pi pi-plus"
          @click="openCreate({ date: selectedDateISO })"
        />
      </div>
    </div>

    <!-- Occupancy Summary Strip -->
    <div class="occupancy-strip">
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
            {{ item.bookings.length }}
            {{ item.bookings.length === 1 ? 'aula' : 'aulas' }} ·
            {{ item.enrolledStudentsCount }}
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
          <span class="occupancy-title">Aulas &amp; Alunos do Dia</span>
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
            {{ schedule?.totalEnrolledStudents ?? 0 }} inscritos hoje ·
            {{ stats?.activeStudentsCount ?? 0 }} alunos ativos
          </span>
        </div>
        <div style="font-size: 0.78rem; color: var(--ink-500)">
          Aulas de 1h (06:00 às 22:00) · Limite de
          {{ MAX_STUDENTS_PER_CLASS }} alunos/aula
        </div>
      </div>
    </div>

    <!-- Main 2-Court Schedule Surface -->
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
            :inputStyle="{ width: '132px', fontWeight: 600 }"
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

        <div
          style="
            display: flex;
            align-items: center;
            gap: 0.85rem;
            font-size: 0.78rem;
            color: var(--ink-500);
          "
        >
          <span style="display: inline-flex; align-items: center; gap: 0.35rem">
            <span
              class="booking-status-dot"
              style="background: #1f7a5c"
            />
            Confirmada
          </span>
          <span style="display: inline-flex; align-items: center; gap: 0.35rem">
            <span
              class="booking-status-dot"
              style="background: #c87a19"
            />
            Pendente
          </span>
          <span style="display: inline-flex; align-items: center; gap: 0.35rem">
            <span
              class="booking-status-dot"
              style="background: #2b59c3"
            />
            Concluída
          </span>
        </div>
      </div>

      <div v-if="loading" style="padding: 1.5rem">
        <div style="display: grid; gap: 0.75rem">
          <Skeleton height="3rem" borderRadius="10px" />
          <Skeleton height="22rem" borderRadius="10px" />
        </div>
      </div>

      <div v-else-if="schedule" class="schedule-grid-wrapper">
        <!-- Court Headers -->
        <div class="schedule-grid-header">
          <div class="schedule-corner">Hora</div>
          <div
            v-for="courtItem in schedule.courts"
            :key="courtItem.court._id"
            class="court-col-header"
          >
            <div class="court-col-title">
              <div
                class="court-badge-num"
                :class="`court-${courtItem.court.number}`"
              >
                Q{{ courtItem.court.number }}
              </div>
              <div>
                <div style="font-weight: 700; font-size: 0.94rem">
                  {{ courtItem.court.name }}
                </div>
                <div class="court-col-sub">
                  {{ courtItem.court.surface }} ·
                  {{ courtItem.court.openTime }}–{{ courtItem.court.closeTime }}
                </div>
              </div>
            </div>
            <Tag
              :value="
                courtItem.court.isCovered ? 'Coberta' : 'Ao ar livre'
              "
              severity="secondary"
            />
          </div>
        </div>

        <!-- Timeline Rows -->
        <div class="schedule-body">
          <div class="time-axis">
            <div
              v-for="hour in hours"
              :key="`axis-${hour}`"
              class="time-axis-cell"
            >
              {{ minutesToTime(hour * 60) }}
            </div>
          </div>

          <div
            v-for="courtItem in schedule.courts"
            :key="`lane-${courtItem.court._id}`"
            class="court-lane"
            :class="{
              'is-maintenance': courtItem.court.status === 'maintenance',
            }"
          >
            <!-- Background clickable 1-hour slots -->
            <div
              v-for="hour in hours"
              :key="`slot-${courtItem.court._id}-${hour}`"
              class="slot-cell"
              @click="handleSlotClick(courtItem, hour)"
            >
              <span
                v-if="courtItem.court.status === 'available'"
                class="slot-hint tabular-nums"
              >
                <i class="pi pi-plus-circle" />
                Agendar aula {{ minutesToTime(hour * 60) }} –
                {{ minutesToTime((hour + 1) * 60) }}
              </span>
            </div>

            <!-- Maintenance banner if blocked -->
            <div
              v-if="courtItem.court.status === 'maintenance'"
              class="maintenance-overlay"
            >
              <i
                class="pi pi-wrench"
                style="font-size: 1.5rem; color: #c87a19; margin-bottom: 0.4rem"
              />
              <div style="font-weight: 700; color: var(--ink-900)">
                Quadra em Manutenção
              </div>
              <div
                style="
                  font-size: 0.82rem;
                  color: var(--ink-500);
                  margin-top: 0.2rem;
                "
              >
                {{
                  courtItem.court.maintenanceNote ||
                  'Indisponível temporariamente para aulas.'
                }}
              </div>
            </div>

            <!-- Positioned Hourly Class Blocks (nameless, capacity up to 16) -->
            <div
              v-for="booking in courtItem.bookings"
              :key="booking._id"
              class="booking-block"
              :style="getBookingStyle(booking, courtItem.court.number)"
              @click.stop="openEdit(booking)"
            >
              <div class="booking-block-top">
                <div
                  style="
                    display: flex;
                    align-items: center;
                    gap: 0.45rem;
                    min-width: 0;
                  "
                >
                  <span
                    class="booking-status-dot"
                    :style="{ background: getStatusDotColor(booking.status) }"
                    v-tooltip.top="getStatusMeta(booking.status).label"
                  />
                  <span class="booking-team-name tabular-nums">
                    <i class="pi pi-users" style="font-size: 0.78rem; margin-right: 0.2rem" />
                    {{ booking.students?.length ?? 0 }} /
                    {{ booking.maxStudents || MAX_STUDENTS_PER_CLASS }} alunos
                  </span>
                  <span
                    v-if="
                      (booking.students?.length ?? 0) >=
                      (booking.maxStudents || MAX_STUDENTS_PER_CLASS)
                    "
                    class="class-full-pill"
                  >
                    Lotada
                  </span>
                </div>
                <span class="booking-time-pill">
                  {{ booking.startTime }} – {{ booking.endTime }}
                </span>
              </div>

              <div class="booking-block-meta">
                <span class="booking-students-preview">
                  {{ getStudentsPreview(booking) }}
                </span>
                <span v-if="booking.coachName" style="flex-shrink: 0">
                  · <i class="pi pi-user" style="font-size: 0.7rem" />
                  {{ booking.coachName }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>
  </section>
</template>
