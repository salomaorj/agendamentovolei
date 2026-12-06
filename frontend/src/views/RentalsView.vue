<script setup lang="ts">
import { computed, onBeforeUnmount, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Button from 'primevue/button';
import DatePicker from 'primevue/datepicker';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import {
  extractErrorMessage,
  isRequestCanceled,
  rentalsApi,
} from '../services/api';
import type {
  CourtDailyRentalSchedule,
  CourtRental,
  DailyRentalScheduleResponse,
  RentalStatus,
} from '../types';
import {
  addDaysISO,
  formatCurrencyBRL,
  formatDateISO,
  formatDateLongPtBR,
  formatDurationLabel,
  getRentalStatusMeta,
  parseDateISO,
} from '../utils/date';
import { useRentalModal } from '../composables/useRentalModal';
import { useAuth } from '../composables/useAuth';
import StudentRentalModal from '../components/StudentRentalModal.vue';

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

const route = useRoute();
const router = useRouter();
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

const initialTodayISO = formatDateISO(new Date());
const selectedDateISO = shallowRef<string>(
  typeof route.query.date === 'string' && ISO_DATE_RE.test(route.query.date)
    ? route.query.date
    : initialTodayISO,
);

watch(
  () => route.query.date,
  (qDate) => {
    const fallbackToday = formatDateISO(new Date());
    if (
      typeof qDate === 'string' &&
      ISO_DATE_RE.test(qDate) &&
      qDate !== selectedDateISO.value
    ) {
      selectedDateISO.value = qDate;
    } else if (qDate === undefined && selectedDateISO.value !== fallbackToday) {
      selectedDateISO.value = fallbackToday;
    }
  },
);

watch(selectedDateISO, (nextDate) => {
  const fallbackToday = formatDateISO(new Date());
  const currentQueryDate =
    typeof route.query.date === 'string' ? route.query.date : undefined;
  const desiredQueryDate = nextDate === fallbackToday ? undefined : nextDate;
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

const schedule = shallowRef<DailyRentalScheduleResponse | null>(null);
const myRentals = shallowRef<CourtRental[]>([]);
const loading = shallowRef(true);

// null = Todas as quadras
const selectedCourtId = shallowRef<string | null>(null);
const staffStatusFilter = shallowRef<RentalStatus | null>(null);

const staffStatusOptions: { label: string; value: RentalStatus }[] = [
  { label: 'Disponível', value: 'available' },
  { label: 'Reservado', value: 'reserved' },
  { label: 'Cancelado', value: 'cancelled' },
];

const studentModalVisible = shallowRef(false);
const selectedStudentRental = shallowRef<CourtRental | null>(null);

let activeController: AbortController | null = null;

const formattedLongDate = computed(() =>
  formatDateLongPtBR(selectedDateISO.value),
);

const todayISO = computed(() => formatDateISO(new Date()));
const isToday = computed(() => selectedDateISO.value === todayISO.value);

const courtsList = computed<CourtDailyRentalSchedule[]>(
  () => schedule.value?.courts ?? [],
);

function getVisibleRentalsForCourt(
  courtItem: CourtDailyRentalSchedule,
): CourtRental[] {
  if (!canManageRentals.value) {
    return courtItem.rentals.filter((r) => r.status === 'available');
  }
  if (staffStatusFilter.value) {
    return courtItem.rentals.filter(
      (r) => r.status === staffStatusFilter.value,
    );
  }
  return courtItem.rentals;
}

const allVisibleRentals = computed<CourtRental[]>(() =>
  courtsList.value
    .flatMap((courtItem) => getVisibleRentalsForCourt(courtItem))
    .sort((a, b) => {
      const timeCmp = a.startTime.localeCompare(b.startTime);
      if (timeCmp !== 0) return timeCmp;
      return (
        (a.court?.displayOrder ?? a.court?.number ?? 0) -
        (b.court?.displayOrder ?? b.court?.number ?? 0)
      );
    }),
);

const displayedRentals = computed<CourtRental[]>(() => {
  if (!selectedCourtId.value) {
    return allVisibleRentals.value;
  }
  return allVisibleRentals.value.filter(
    (r) => r.court?._id === selectedCourtId.value,
  );
});

const upcomingMyRentals = computed<CourtRental[]>(() => {
  if (!isStudent.value) return [];
  return myRentals.value.filter(
    (r) => r.status === 'reserved' && r.date >= todayISO.value,
  );
});

async function fetchData() {
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;

  loading.value = true;
  try {
    const [scheduleData, mineData] = await Promise.all([
      rentalsApi.getDailySchedule(selectedDateISO.value, controller.signal),
      isStudent.value
        ? rentalsApi.listMine(controller.signal)
        : Promise.resolve([]),
    ]);
    if (controller.signal.aborted) return;
    schedule.value = scheduleData;
    myRentals.value = mineData;
  } catch (err) {
    if (isRequestCanceled(err)) return;
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar aluguéis',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    if (activeController === controller) {
      loading.value = false;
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
  selectedDateISO.value = formatDateISO(new Date());
}

function isMyRental(rental: CourtRental): boolean {
  if (rental.isMine) return true;
  if (studentId.value && rental.reservedByStudent?._id) {
    return rental.reservedByStudent._id === studentId.value;
  }
  return false;
}

function handleRentalClick(rental: CourtRental) {
  if (canManageRentals.value) {
    openEdit(rental);
    return;
  }
  selectedStudentRental.value = rental;
  studentModalVisible.value = true;
}

watch(
  courtsList,
  (courts) => {
    if (
      selectedCourtId.value &&
      !courts.some((c) => c.court._id === selectedCourtId.value)
    ) {
      selectedCourtId.value = null;
    }
  },
  { immediate: true },
);

watch(
  [selectedDateISO, isAuthenticated, isStudent, canManageRentals],
  () => {
    fetchData();
  },
  { immediate: true },
);

watch(
  () => modalState.refreshCounter,
  () => {
    fetchData();
  },
);

onBeforeUnmount(() => {
  activeController?.abort();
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
              : 'Confira os horários disponíveis no dia e reserve sua quadra.'
          }}
        </p>
      </div>
      <div v-if="canManageRentals" class="header-actions">
        <Button
          id="btn-rentals-new"
          label="Criar Aluguel"
          icon="pi pi-plus"
          @click="
            openCreate({
              date: selectedDateISO,
              ...(selectedCourtId ? { courtId: selectedCourtId } : {}),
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
        <div class="tabular-nums summary-sub">
          Receita reservada no dia:
          <strong class="summary-revenue-strong">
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
        <div class="summary-sub">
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
        <div class="my-rentals-title-group">
          <h2 class="my-rentals-title">Minhas Reservas de Quadra</h2>
          <Tag :value="`${upcomingMyRentals.length}`" severity="success" />
        </div>
      </div>

      <div class="teams-grid">
        <article
          v-for="item in upcomingMyRentals"
          :key="`my-rental-${item._id}`"
          class="team-card student-day-card"
          role="button"
          tabindex="0"
          :aria-label="`Ver detalhes da reserva de ${item.court?.name ?? 'quadra'} das ${item.startTime} às ${item.endTime}`"
          @click="handleRentalClick(item)"
          @keydown.enter.self="handleRentalClick(item)"
          @keydown.space.self.prevent="handleRentalClick(item)"
        >
          <div class="team-card-header">
            <div class="class-card-identity">
              <span
                class="court-badge-num no-shrink"
                :class="`court-${item.court?.number ?? 1}`"
              >
                Q{{ item.court?.number }}
              </span>
              <div class="card-identity-text">
                <h3 class="class-card-title-row">
                  <span>{{ item.court?.name }}</span>
                  <span class="title-dot">·</span>
                  <span class="time-range-nowrap">
                    {{ item.startTime }} – {{ item.endTime }}
                  </span>
                </h3>
                <div class="card-sub-meta">
                  {{ formatDateLongPtBR(item.date) }}
                </div>
              </div>
            </div>

            <span class="class-enrolled-pill no-shrink">Reservado ✓</span>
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

          <div v-if="item.notes" class="card-notes">
            {{ item.notes }}
          </div>

          <div class="team-card-footer">
            <span class="footer-hint">Toque para ver detalhes</span>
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

    <!-- Main Day Rentals Surface (Cards Only) -->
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
            ariaLabel="Selecionar data do aluguel"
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
          <span class="tabular-nums toolbar-count">
            {{ displayedRentals.length }}
            {{
              canManageRentals
                ? displayedRentals.length === 1
                  ? 'horário'
                  : 'horários'
                : displayedRentals.length === 1
                  ? 'disponível'
                  : 'disponíveis'
            }}
          </span>

          <Button
            id="btn-refresh-rentals"
            icon="pi pi-refresh"
            severity="secondary"
            outlined
            size="small"
            aria-label="Atualizar aluguéis"
            v-tooltip.bottom="'Atualizar aluguéis'"
            @click="fetchData"
          />
        </div>
      </div>

      <!-- Court Tabs & Optional Status Filter (for Admin/Coordinator) -->
      <div v-if="courtsList.length > 0" class="schedule-controls-bar">
        <div
          class="court-tabs"
          role="tablist"
          aria-label="Filtrar quadra para aluguel"
        >
          <button
            id="tab-rental-court-all"
            type="button"
            role="tab"
            class="court-tab"
            :class="{ active: selectedCourtId === null }"
            :aria-selected="selectedCourtId === null"
            @click="selectedCourtId = null"
          >
            <span>Todas as quadras</span>
            <span class="court-tab-count tabular-nums">
              {{ allVisibleRentals.length }}
            </span>
          </button>

          <button
            v-for="courtItem in courtsList"
            :key="`rental-tab-${courtItem.court._id}`"
            :id="`tab-rental-court-${courtItem.court.number}`"
            type="button"
            role="tab"
            class="court-tab"
            :class="[
              { active: selectedCourtId === courtItem.court._id },
              `is-court-${courtItem.court.number}`,
            ]"
            :aria-selected="selectedCourtId === courtItem.court._id"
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
              aria-hidden="true"
              v-tooltip.top="'Quadra em manutenção'"
            />
            <span class="court-tab-count tabular-nums">
              {{ getVisibleRentalsForCourt(courtItem).length }}
            </span>
          </button>
        </div>

        <div v-if="canManageRentals" class="level-filter-group">
          <label for="rental-filter-status" class="level-filter-label">
            <i class="pi pi-filter filter-label-icon" aria-hidden="true" />
            <span>Status</span>
          </label>
          <Select
            id="rental-filter-status"
            v-model="staffStatusFilter"
            :options="staffStatusOptions"
            optionLabel="label"
            optionValue="value"
            placeholder="Todos os status"
            showClear
            size="small"
            class="status-filter-select"
          />
        </div>
      </div>

      <!-- Loading Skeleton -->
      <div v-if="loading" class="rental-cards-body">
        <div class="teams-grid">
          <Skeleton height="11rem" borderRadius="14px" />
          <Skeleton height="11rem" borderRadius="14px" />
          <Skeleton height="11rem" borderRadius="14px" />
        </div>
      </div>

      <!-- Empty State -->
      <div v-else-if="displayedRentals.length === 0" class="rental-empty-state">
        <div class="rental-empty-icon">
          <i class="pi pi-key" aria-hidden="true" />
        </div>
        <h3 class="empty-title">
          {{
            canManageRentals
              ? 'Nenhum horário de aluguel encontrado para este dia'
              : 'Nenhum horário disponível para aluguel neste dia'
          }}
        </h3>
        <p class="empty-description">
          {{
            canManageRentals
              ? 'Clique em "Criar Aluguel" para habilitar um horário avulso ou recorrente nesta data.'
              : 'Experimente selecionar outro dia acima para conferir novos horários liberados pela administração.'
          }}
        </p>
        <div class="empty-actions">
          <Button
            v-if="canManageRentals"
            label="Criar Aluguel"
            icon="pi pi-plus"
            size="small"
            @click="
              openCreate({
                date: selectedDateISO,
                ...(selectedCourtId ? { courtId: selectedCourtId } : {}),
              })
            "
          />
          <Button
            v-if="canManageRentals && staffStatusFilter"
            label="Limpar filtro de status"
            icon="pi pi-filter-slash"
            severity="secondary"
            outlined
            size="small"
            @click="staffStatusFilter = null"
          />
          <Button
            v-if="selectedCourtId"
            label="Ver todas as quadras"
            severity="secondary"
            outlined
            size="small"
            @click="selectedCourtId = null"
          />
        </div>
      </div>

      <!-- Available / Day Rental Cards Grid -->
      <div v-else class="rental-cards-body">
        <div class="teams-grid">
          <article
            v-for="rental in displayedRentals"
            :key="rental._id"
            class="team-card rental-slot-card"
            :class="{
              'is-available-card': rental.status === 'available',
              'is-reserved-card': rental.status === 'reserved',
              'is-cancelled-card': rental.status === 'cancelled',
            }"
            role="button"
            tabindex="0"
            :aria-label="`Horário de aluguel em ${rental.court?.name ?? 'quadra'} das ${rental.startTime} às ${rental.endTime}`"
            @click="handleRentalClick(rental)"
            @keydown.enter.self="handleRentalClick(rental)"
            @keydown.space.self.prevent="handleRentalClick(rental)"
          >
            <div class="team-card-header">
              <div class="class-card-identity">
                <span
                  class="court-badge-num no-shrink"
                  :class="`court-${rental.court?.number ?? 1}`"
                >
                  Q{{ rental.court?.number }}
                </span>
                <div class="card-identity-text">
                  <h3 class="class-card-title-row">
                    <span>{{ rental.court?.name }}</span>
                    <span class="title-dot">·</span>
                    <span class="time-range-nowrap">
                      {{ rental.startTime }} – {{ rental.endTime }}
                    </span>
                  </h3>
                  <div class="tabular-nums card-sub-meta">
                    {{ formatDurationLabel(rental.startTime, rental.endTime) }}
                    ·
                    {{ rental.court?.isCovered ? 'Coberta' : 'Ao ar livre' }}
                  </div>
                </div>
              </div>

              <span
                v-if="rental.status === 'available'"
                class="rental-available-pill no-shrink"
              >
                Disponível
              </span>
              <span
                v-else-if="
                  rental.status === 'reserved' &&
                  isStudent &&
                  isMyRental(rental)
                "
                class="class-enrolled-pill no-shrink"
              >
                Reservado por você ✓
              </span>
              <Tag
                v-else
                :value="getRentalStatusMeta(rental.status).label"
                :severity="getRentalStatusMeta(rental.status).severity"
                class="no-shrink"
              />
            </div>

            <div class="rental-card-price-row">
              <div>
                <div class="rental-card-price-label">Valor do aluguel</div>
                <div class="rental-card-price-value tabular-nums">
                  {{ formatCurrencyBRL(rental.price) }}
                </div>
              </div>

              <span
                v-if="canManageRentals && rental.recurrenceGroupId"
                class="recurrence-pill"
              >
                <i class="pi pi-replay recurrence-icon" />
                Recorrente
              </span>
            </div>

            <div
              v-if="rental.status === 'cancelled'"
              class="cancel-reason-banner"
            >
              <i class="pi pi-ban" />
              <span>
                <strong>Aluguel cancelado</strong>
                <template v-if="rental.cancellationReason">
                  — {{ rental.cancellationReason }}
                </template>
              </span>
            </div>

            <div
              v-if="
                rental.status === 'reserved' &&
                isStaff &&
                rental.reservedByStudent
              "
              class="renter-line"
            >
              <i class="pi pi-user" />
              <span>
                {{ rental.reservedByStudent.name }}
                <template v-if="rental.reservedByStudent.phone">
                  · {{ rental.reservedByStudent.phone }}
                </template>
              </span>
            </div>

            <div v-if="rental.notes" class="rental-slot-notes">
              {{ rental.notes }}
            </div>

            <div class="team-card-footer">
              <template v-if="canManageRentals">
                <span class="footer-hint">Toque para editar</span>
                <Button
                  label="Gerenciar"
                  icon="pi pi-pencil"
                  severity="secondary"
                  text
                  size="small"
                  @click.stop="handleRentalClick(rental)"
                />
              </template>
              <template v-else-if="isStudent && rental.status === 'available'">
                <span class="footer-hint-available">Livre para reserva</span>
                <Button
                  label="Reservar"
                  icon="pi pi-check"
                  size="small"
                  @click.stop="handleRentalClick(rental)"
                />
              </template>
              <template v-else>
                <span class="footer-hint">
                  {{
                    !isAuthenticated
                      ? 'Entre para reservar'
                      : 'Toque para ver detalhes'
                  }}
                </span>
                <Button
                  label="Ver detalhes"
                  icon="pi pi-eye"
                  severity="secondary"
                  text
                  size="small"
                  @click.stop="handleRentalClick(rental)"
                />
              </template>
            </div>
          </article>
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

<style scoped>
.header-actions {
  display: flex;
  gap: 0.5rem;
}

.summary-sub {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.summary-revenue-strong {
  color: var(--ink-900);
}

.my-rentals-title-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.my-rentals-title {
  font-size: 1.05rem;
  font-weight: 800;
}

.no-shrink {
  flex-shrink: 0;
}

.card-identity-text {
  min-width: 0;
}

.title-dot {
  color: var(--ink-400);
}

.card-sub-meta {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.card-notes {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.footer-hint {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.footer-hint-available {
  font-size: 0.78rem;
  color: var(--ocean-600);
  font-weight: 600;
}

.toolbar-count {
  font-size: 0.8rem;
  color: var(--ink-500);
  font-weight: 600;
}

.maintenance-tab-icon {
  font-size: 0.74rem;
  color: #c87a19;
}

.filter-label-icon {
  font-size: 0.78rem;
}

.status-filter-select {
  min-width: 170px;
}

.empty-title {
  font-size: 1.02rem;
  font-weight: 800;
}

.empty-description {
  margin: 0.25rem 0 0;
  max-width: 32rem;
  font-size: 0.86rem;
  color: var(--ink-500);
}

.empty-actions {
  display: flex;
  gap: 0.5rem;
  margin-top: 1rem;
  flex-wrap: wrap;
  justify-content: center;
}

.recurrence-icon {
  font-size: 0.64rem;
}

.renter-line {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.83rem;
  color: #17664c;
  font-weight: 600;
}

.rental-slot-notes {
  font-size: 0.82rem;
  color: var(--ink-600, var(--ink-500));
}
</style>
