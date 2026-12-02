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
  getClassLevelStyle,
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

const toast = useToast();
const { state: modalState, openCreate, openEdit } = useBookingModal();
const { isAuthenticated, isAdmin, isCoach, isStaff, isStudent, studentId } =
  useAuth();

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

const studentModalVisible = ref(false);
const selectedStudentBooking = ref<Booking | null>(null);

const coachModalVisible = ref(false);
const selectedCoachBooking = ref<Booking | null>(null);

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
  });
}

function handleBookingClick(booking: Booking) {
  if (isAdmin.value) {
    openEdit(booking);
    return;
  }
  if (isCoach.value) {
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
  const heightPx = Math.max(((endMins - startMins) / 60) * HOUR_HEIGHT - 6, 56);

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

watch([selectedDateISO, isAuthenticated], () => {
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
        <h1 class="page-title">
          {{
            isStaff
              ? 'Grade das Quadras'
              : isStudent
                ? 'Horários & Check-in'
                : 'Grade de Horários'
          }}
        </h1>
        <p class="page-subtitle">
          <template v-if="isAdmin">
            Aulas de hora em hora na Quadra 1 e Quadra 2 (até
            {{ MAX_STUDENTS_PER_CLASS }} alunos por aula). Clique em um horário
            livre para criar ou em uma aula para gerenciar alunos e cancelamentos.
          </template>
          <template v-else-if="isCoach">
            Clique em uma aula na Quadra 1 ou Quadra 2 para inserir alunos,
            acompanhar a fila de espera e consultar o histórico de saídas.
          </template>
          <template v-else-if="isStudent">
            Clique em uma aula disponível na Quadra 1 ou Quadra 2 para reservar
            uma das {{ MAX_STUDENTS_PER_CLASS }} vagas (check-in encerra ao
            atingir 16 alunos).
          </template>
          <template v-else>
            Confira os horários das aulas, níveis e vagas disponíveis na Quadra 1
            e Quadra 2. Entre ou crie sua conta de aluno para fazer check-in.
          </template>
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
          v-if="isAdmin"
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
            flex-wrap: wrap;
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
              style="background: #c23b3b"
            />
            Cancelada / Lotada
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
            <!-- Background 1-hour slots -->
            <div
              v-for="hour in hours"
              :key="`slot-${courtItem.court._id}-${hour}`"
              class="slot-cell"
              :class="{ 'is-readonly': !isAdmin }"
              @click="handleSlotClick(courtItem, hour)"
            >
              <span
                v-if="isAdmin && courtItem.court.status === 'available'"
                class="slot-hint tabular-nums"
              >
                <i class="pi pi-plus-circle" />
                Criar aula {{ minutesToTime(hour * 60) }} –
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
                {{ courtItem.court.name }} em Manutenção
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

            <!-- Positioned Hourly Class Blocks -->
            <div
              v-for="booking in courtItem.bookings"
              :key="booking._id"
              class="booking-block"
              :class="{ 'is-cancelled-block': booking.status === 'cancelled' }"
              :style="getBookingStyle(booking, courtItem.court.number)"
              @click.stop="handleBookingClick(booking)"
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

                  <template v-if="booking.status === 'cancelled'">
                    <span class="booking-team-name" style="color: #a92626">
                      <i
                        class="pi pi-ban"
                        style="font-size: 0.76rem; margin-right: 0.2rem"
                      />
                      Aula Cancelada
                    </span>
                  </template>
                  <template v-else>
                    <span class="booking-team-name tabular-nums">
                      <i
                        class="pi pi-users"
                        style="font-size: 0.78rem; margin-right: 0.2rem"
                      />
                      {{ getEnrolledCount(booking) }} /
                      {{ booking.maxStudents || MAX_STUDENTS_PER_CLASS }} alunos
                    </span>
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
                <div class="booking-time-group">
                  <span
                    class="level-pill"
                    :style="getClassLevelStyle(booking.classLevel || 'Iniciante')"
                  >
                    {{ booking.classLevel || 'Iniciante' }}
                  </span>
                  <span class="booking-time-pill">
                    {{ booking.startTime }} – {{ booking.endTime }}
                  </span>
                </div>
              </div>

              <div class="booking-block-meta">
                <span class="booking-students-preview">
                  {{ getStudentsPreview(booking) }}
                </span>
                <span
                  v-if="
                    isStaff && (booking.withdrawalHistory?.length ?? 0) > 0
                  "
                  class="tabular-nums"
                  style="flex-shrink: 0; color: #9b1c1c; font-weight: 600"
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
                  style="flex-shrink: 0"
                >
                  · <i class="pi pi-user" style="font-size: 0.7rem" />
                  {{ booking.coachName }}
                </span>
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
