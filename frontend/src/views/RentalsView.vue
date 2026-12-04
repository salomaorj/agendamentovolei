<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, rentalsApi } from '../services/api';
import type {
  CourtDailyRentalSchedule,
  CourtRental,
  DailyRentalScheduleResponse,
} from '../types';
import {
  addDaysISO,
  formatCurrencyBRL,
  formatDateISO,
  formatDateLongPtBR,
  getRentalStatusMeta,
  hexToRgba,
  minutesToTime,
  parseDateISO,
  timeToMinutes,
} from '../utils/date';
import { useRentalModal } from '../composables/useRentalModal';
import { useAuth } from '../composables/useAuth';
import StudentRentalModal from '../components/StudentRentalModal.vue';

const toast = useToast();
const { state: modalState, openCreate, openEdit } = useRentalModal();
const {
  isAuthenticated,
  isAdmin,
  isCoordinator,
  isStaff,
  isStudent,
  studentId,
} = useAuth();

const canManageRentals = computed(
  () => isAdmin.value || isCoordinator.value,
);

const START_HOUR = 6;
const END_HOUR = 22;
const HOUR_HEIGHT = 84; // matches .time-axis-cell & .slot-cell height in style.css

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

const schedule = ref<DailyRentalScheduleResponse | null>(null);
const myRentals = ref<CourtRental[]>([]);
const loading = ref(true);

const selectedCourtId = ref<string | null>(null);
const studentModalVisible = ref(false);
const selectedStudentRental = ref<CourtRental | null>(null);

const formattedLongDate = computed(() =>
  formatDateLongPtBR(selectedDateISO.value),
);

const todayISO = computed(() => formatDateISO(new Date()));
const isToday = computed(() => selectedDateISO.value === todayISO.value);

const courtsList = computed<CourtDailyRentalSchedule[]>(
  () => schedule.value?.courts ?? [],
);

const activeCourtSchedule = computed<CourtDailyRentalSchedule | null>(() => {
  if (courtsList.value.length === 0) return null;
  if (selectedCourtId.value) {
    const found = courtsList.value.find(
      (c) => c.court._id === selectedCourtId.value,
    );
    if (found) return found;
  }
  return courtsList.value[0];
});

const activeCourtRentals = computed<CourtRental[]>(
  () => activeCourtSchedule.value?.rentals ?? [],
);

const upcomingMyRentals = computed<CourtRental[]>(() => {
  if (!isStudent.value) return [];
  return myRentals.value.filter(
    (r) => r.status === 'reserved' && r.date >= todayISO.value,
  );
});

async function fetchData() {
  loading.value = true;
  try {
    const [scheduleData, mineData] = await Promise.all([
      rentalsApi.getDailySchedule(selectedDateISO.value),
      isStudent.value ? rentalsApi.listMine() : Promise.resolve([]),
    ]);
    schedule.value = scheduleData;
    myRentals.value = mineData;
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar grade de aluguel',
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

function isMyRental(rental: CourtRental): boolean {
  if (rental.isMine) return true;
  if (studentId.value && rental.reservedByStudent?._id) {
    return rental.reservedByStudent._id === studentId.value;
  }
  return false;
}

function handleSlotClick(courtSchedule: CourtDailyRentalSchedule, hour: number) {
  if (!canManageRentals.value) {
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

function handleRentalClick(rental: CourtRental) {
  if (canManageRentals.value) {
    openEdit(rental);
    return;
  }
  selectedStudentRental.value = rental;
  studentModalVisible.value = true;
}

function getRentalBlockStyle(rental: CourtRental) {
  const startMins = timeToMinutes(rental.startTime);
  const endMins = timeToMinutes(rental.endTime);
  const baseMins = START_HOUR * 60;

  const topPx = ((startMins - baseMins) / 60) * HOUR_HEIGHT + 3;
  const heightPx = Math.max(((endMins - startMins) / 60) * HOUR_HEIGHT - 6, 74);

  if (rental.status === 'cancelled') {
    return {
      top: `${topPx}px`,
      height: `${heightPx}px`,
      borderLeftColor: '#9aa5b1',
      backgroundColor: 'rgba(194, 59, 59, 0.08)',
    };
  }

  const mine = isStudent.value && isMyRental(rental);
  const color =
    rental.status === 'available'
      ? '#197B7D'
      : mine
        ? '#1F7A5C'
        : '#C87A19';

  return {
    top: `${topPx}px`,
    height: `${heightPx}px`,
    borderLeftColor: color,
    backgroundColor: hexToRgba(color, 0.11),
  };
}

function getRentalStatusDotColor(rental: CourtRental): string {
  if (rental.status === 'cancelled') return '#C23B3B';
  if (rental.status === 'available') return '#197B7D';
  return isStudent.value && isMyRental(rental) ? '#1F7A5C' : '#C87A19';
}

function getRentalPrimaryTitle(rental: CourtRental): string {
  if (rental.status === 'cancelled') {
    return 'Aluguel Cancelado';
  }
  if (rental.status === 'available') {
    return 'Horário Disponível';
  }
  if (isStudent.value && isMyRental(rental)) {
    return 'Sua Reserva';
  }
  if (isStaff.value && rental.reservedByStudent?.name) {
    return rental.reservedByStudent.name;
  }
  return 'Horário Reservado';
}

function getRentalMetaText(rental: CourtRental): string {
  if (rental.status === 'cancelled') {
    return rental.cancellationReason
      ? `Motivo: ${rental.cancellationReason}`
      : 'Horário cancelado pela administração';
  }
  if (rental.status === 'available') {
    if (isStudent.value) {
      return rental.notes || 'Clique para reservar esta quadra';
    }
    if (!isAuthenticated.value) {
      return rental.notes || 'Disponível · Entre para reservar';
    }
    return rental.notes || 'Disponível para reserva de alunos';
  }
  if (isStudent.value && isMyRental(rental)) {
    return rental.notes || 'Toque para ver detalhes ou cancelar sua reserva';
  }
  if (isStaff.value && rental.reservedByStudent) {
    return (
      rental.reservedByStudent.phone ||
      rental.notes ||
      'Reservado por aluno'
    );
  }
  return 'Este horário já foi reservado';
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

watch([selectedDateISO, isAuthenticated, isStudent, canManageRentals], () => {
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
        <h1 class="page-title">Aluguel de Quadra</h1>
        <p class="page-subtitle">
          {{
            canManageRentals
              ? 'Habilite dias, horários e valores para aluguel avulso ou recorrente das quadras.'
              : 'Reserve horários exclusivos previamente liberados pela administração.'
          }}
        </p>
      </div>
      <div v-if="canManageRentals" style="display: flex; gap: 0.5rem">
        <Button
          id="btn-rentals-new"
          label="Criar Aluguel"
          icon="pi pi-plus"
          @click="
            openCreate({
              date: selectedDateISO,
              ...(activeCourtSchedule
                ? { courtId: activeCourtSchedule.court._id }
                : {}),
            })
          "
        />
      </div>
    </div>

    <!-- Admin & Coordinator Rental Summary Strip -->
    <div v-if="canManageRentals" class="occupancy-strip">
      <div
        v-for="item in schedule?.courts ?? []"
        :key="`rental-stat-${item.court._id}`"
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
            {{ item.activeRentalsCount }}
          </span>
          <span class="occupancy-detail tabular-nums">
            {{ item.availableCount }}
            {{ item.availableCount === 1 ? 'livre' : 'livres' }} ·
            {{ item.reservedCount }}
            {{ item.reservedCount === 1 ? 'reservado' : 'reservados' }}
          </span>
        </div>
        <div
          class="tabular-nums"
          style="font-size: 0.78rem; color: var(--ink-500)"
        >
          Receita reservada no dia:
          <strong style="color: var(--ink-900)">
            {{ formatCurrencyBRL(item.reservedRevenue) }}
          </strong>
        </div>
      </div>

      <div class="occupancy-card">
        <div class="occupancy-header">
          <span class="occupancy-title">Aluguéis do Dia</span>
          <Tag
            :value="`${schedule?.totalAvailable ?? 0} disponíveis`"
            severity="info"
          />
        </div>
        <div class="occupancy-meta">
          <span class="occupancy-value tabular-nums">
            {{ formatCurrencyBRL(schedule?.totalReservedRevenue ?? 0) }}
          </span>
          <span class="occupancy-detail tabular-nums">
            {{ schedule?.totalReserved ?? 0 }} /
            {{ schedule?.totalRentals ?? 0 }} reservados
          </span>
        </div>
        <div style="font-size: 0.78rem; color: var(--ink-500)">
          Grade exclusiva de aluguel — separada das aulas da escolinha
        </div>
      </div>
    </div>

    <!-- Student's Upcoming Court Rental Reservations -->
    <div
      v-if="isStudent && upcomingMyRentals.length > 0"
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
            Minhas Reservas de Quadra
          </h2>
          <Tag :value="`${upcomingMyRentals.length}`" severity="success" />
        </div>
      </div>

      <div class="teams-grid">
        <article
          v-for="item in upcomingMyRentals"
          :key="`my-rental-${item._id}`"
          class="team-card student-day-card"
          @click="handleRentalClick(item)"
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

            <span class="class-enrolled-pill" style="flex-shrink: 0">
              Reservado ✓
            </span>
          </div>

          <div class="class-card-pills">
            <span class="rental-price-pill tabular-nums">
              {{ formatCurrencyBRL(item.price) }}
            </span>
            <Tag
              :value="item.court?.isCovered ? 'Coberta' : 'Ao ar livre'"
              severity="secondary"
            />
          </div>

          <div
            v-if="item.notes"
            style="font-size: 0.8rem; color: var(--ink-500)"
          >
            {{ item.notes }}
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
              @click.stop="handleRentalClick(item)"
            />
          </div>
        </article>
      </div>
    </div>

    <!-- Main Single-Court Rental Schedule Surface -->
    <div class="surface-card">
      <div class="schedule-toolbar">
        <div class="date-nav-group">
          <Button
            id="btn-rental-prev-day"
            icon="pi pi-chevron-left"
            severity="secondary"
            outlined
            size="small"
            aria-label="Dia anterior"
            @click="goPrevDay"
          />
          <DatePicker
            id="rental-date-picker"
            v-model="selectedDateObj"
            dateFormat="dd/mm/yy"
            showIcon
            iconDisplay="input"
            size="small"
            class="compact-datepicker is-small"
            :inputStyle="{ fontWeight: 600 }"
          />
          <Button
            id="btn-rental-next-day"
            icon="pi pi-chevron-right"
            severity="secondary"
            outlined
            size="small"
            aria-label="Próximo dia"
            @click="goNextDay"
          />
          <Button
            id="btn-rental-today"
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
              <span class="booking-status-dot" style="background: #197b7d" />
              Disponível
            </span>
            <span
              style="display: inline-flex; align-items: center; gap: 0.35rem"
            >
              <span class="booking-status-dot" style="background: #c87a19" />
              Reservado
            </span>
            <span
              style="display: inline-flex; align-items: center; gap: 0.35rem"
            >
              <span class="booking-status-dot" style="background: #c23b3b" />
              Cancelado
            </span>
          </div>

          <Button
            id="btn-refresh-rentals"
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Atualizar grade de aluguel"
            v-tooltip.bottom="'Atualizar grade'"
            @click="fetchData"
          />
        </div>
      </div>

      <!-- Court Tabs -->
      <div v-if="courtsList.length > 0" class="schedule-controls-bar">
        <div
          class="court-tabs"
          role="tablist"
          aria-label="Selecionar quadra para aluguel"
        >
          <button
            v-for="courtItem in courtsList"
            :key="`rental-tab-${courtItem.court._id}`"
            :id="`tab-rental-court-${courtItem.court.number}`"
            type="button"
            role="tab"
            class="court-tab"
            :class="[
              {
                active:
                  activeCourtSchedule?.court._id === courtItem.court._id,
              },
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
              {{ courtItem.rentals.length }}
            </span>
          </button>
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
          v-if="activeCourtRentals.length === 0"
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
            <span v-if="canManageRentals">
              Nenhum horário de aluguel habilitado na
              <strong>{{ activeCourtSchedule.court.name }}</strong> neste dia.
              Clique em qualquer horário abaixo ou em
              <strong>Criar Aluguel</strong> para liberar.
            </span>
            <span v-else>
              Nenhum horário de aluguel habilitado na
              <strong>{{ activeCourtSchedule.court.name }}</strong> para esta
              data.
            </span>
          </div>
          <Button
            v-if="canManageRentals"
            label="Criar Aluguel"
            icon="pi pi-plus"
            size="small"
            @click="
              openCreate({
                courtId: activeCourtSchedule.court._id,
                date: selectedDateISO,
              })
            "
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
            <div
              style="
                display: flex;
                align-items: center;
                gap: 0.45rem;
                flex-wrap: wrap;
              "
            >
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

        <!-- Timeline Rows -->
        <div class="schedule-body">
          <div class="time-axis">
            <div
              v-for="hour in hours"
              :key="`rental-axis-${hour}`"
              class="time-axis-cell"
            >
              {{ minutesToTime(hour * 60) }}
            </div>
          </div>

          <div
            :key="`rental-lane-${activeCourtSchedule.court._id}`"
            class="court-lane"
            :class="{
              'is-maintenance':
                activeCourtSchedule.court.status === 'maintenance',
            }"
          >
            <!-- Background 1-hour slots (clickable ONLY for Admin & Coordinator) -->
            <div
              v-for="hour in hours"
              :key="`rental-slot-${activeCourtSchedule.court._id}-${hour}`"
              class="slot-cell"
              :class="{ 'is-readonly': !canManageRentals }"
              @click="handleSlotClick(activeCourtSchedule, hour)"
            >
              <span
                v-if="
                  canManageRentals &&
                  activeCourtSchedule.court.status === 'available'
                "
                class="slot-hint tabular-nums"
              >
                <i class="pi pi-plus-circle" />
                Criar aluguel {{ minutesToTime(hour * 60) }} –
                {{ minutesToTime((hour + 1) * 60) }}
              </span>
            </div>

            <!-- Maintenance overlay -->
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
                  'Indisponível temporariamente para aluguel.'
                }}
              </div>
            </div>

            <!-- Positioned Rental Blocks -->
            <div
              v-for="rental in activeCourtRentals"
              :key="rental._id"
              class="booking-block"
              :class="{ 'is-cancelled-block': rental.status === 'cancelled' }"
              :style="getRentalBlockStyle(rental)"
              @click.stop="handleRentalClick(rental)"
            >
              <div class="booking-block-top">
                <div class="booking-block-primary">
                  <span
                    class="booking-status-dot"
                    :style="{ background: getRentalStatusDotColor(rental) }"
                    v-tooltip.top="getRentalStatusMeta(rental.status).label"
                  />

                  <span
                    class="booking-team-name"
                    :style="
                      rental.status === 'cancelled'
                        ? { color: '#a92626' }
                        : undefined
                    "
                  >
                    <i
                      :class="
                        rental.status === 'cancelled'
                          ? 'pi pi-ban'
                          : rental.status === 'available'
                            ? 'pi pi-key'
                            : 'pi pi-check-circle'
                      "
                      style="font-size: 0.74rem; margin-right: 0.2rem"
                    />
                    {{ getRentalPrimaryTitle(rental) }}
                  </span>
                </div>

                <span class="booking-time-pill time-range-nowrap">
                  {{ rental.startTime }} – {{ rental.endTime }}
                </span>
              </div>

              <div class="booking-badges-row">
                <span class="rental-price-pill tabular-nums">
                  {{ formatCurrencyBRL(rental.price) }}
                </span>

                <span
                  v-if="rental.status === 'available'"
                  class="rental-available-pill"
                >
                  Disponível
                </span>
                <span
                  v-else-if="
                    rental.status === 'reserved' &&
                    isStudent &&
                    isMyRental(rental)
                  "
                  class="class-enrolled-pill"
                >
                  Reservado por você ✓
                </span>
                <span
                  v-else-if="rental.status === 'reserved'"
                  class="rental-reserved-pill"
                >
                  Reservado
                </span>
                <span
                  v-if="canManageRentals && rental.recurrenceGroupId"
                  class="recurrence-pill"
                >
                  <i class="pi pi-replay" style="font-size: 0.62rem" />
                  Recorrente
                </span>
              </div>

              <div class="booking-block-meta">
                <span class="booking-students-preview">
                  {{ getRentalMetaText(rental) }}
                </span>
              </div>
            </div>
          </div>
        </div>
      </div>
    </div>

    <StudentRentalModal
      v-model:visible="studentModalVisible"
      :rental="selectedStudentRental"
      @updated="fetchData"
    />
  </section>
</template>
