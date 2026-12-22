<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import MultiSelect from 'primevue/multiselect';
import DatePicker from 'primevue/datepicker';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import {
  bookingsApi,
  courtsApi,
  extractErrorMessage,
  isRequestCanceled,
} from '../services/api';
import {
  CLASS_LEVELS,
  MAX_STUDENTS_PER_CLASS,
  type Booking,
  type BookingStatus,
  type ClassLevel,
  type Court,
} from '../types';
import {
  addDaysISO,
  formatBrasiliaDateTimeShort,
  formatDateISO,
  formatDateShortPtBR,
  formatDurationLabel,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
  getTodayBrasiliaISO,
  sortBookingsForPeriod,
  type BookingPeriodMode,
} from '../utils/date';
import { useBookingModal } from '../composables/useBookingModal';
import { useExportBookingModal } from '../composables/useExportBookingModal';
import { useAuth } from '../composables/useAuth';
import CancelClassModal from '../components/CancelClassModal.vue';
import CoachClassModal from '../components/CoachClassModal.vue';

function parsePeriodQuery(value: unknown): BookingPeriodMode {
  return value === 'anteriores' ? 'past' : 'upcoming';
}

const route = useRoute();
const router = useRouter();
const toast = useToast();
const confirm = useConfirm();
const {
  state: modalState,
  openCreate,
  openEdit,
  openEditSeries,
  openDuplicate,
} = useBookingModal();
const { openExport } = useExportBookingModal();
const { isAdmin } = useAuth();

const bookings = shallowRef<Booking[]>([]);
const courts = shallowRef<Court[]>([]);
const loading = shallowRef(true);

const periodMode = shallowRef<BookingPeriodMode>(
  parsePeriodQuery(route.query.periodo),
);
const tableFirst = shallowRef(0);

const searchTerm = shallowRef('');
const filterCourtId = shallowRef<string | null>(null);
const filterLevels = shallowRef<ClassLevel[]>([]);
const filterStatuses = shallowRef<BookingStatus[]>([]);
const filterDate = shallowRef<Date | null>(null);

const cancelModalVisible = shallowRef(false);
const cancelingBooking = shallowRef<Booking | null>(null);

const inspectModalVisible = shallowRef(false);
const inspectingBooking = shallowRef<Booking | null>(null);

let activeController: AbortController | null = null;

function setPeriodMode(mode: BookingPeriodMode) {
  periodMode.value = mode;
  filterDate.value = null;
  tableFirst.value = 0;

  const currentQuery = route.query.periodo;
  const targetQuery = mode === 'past' ? 'anteriores' : undefined;
  if (currentQuery !== targetQuery) {
    const nextQuery = { ...route.query };
    if (targetQuery) {
      nextQuery.periodo = targetQuery;
    } else {
      delete nextQuery.periodo;
    }
    router.replace({ query: nextQuery });
  }
}

function openInspectModal(booking: Booking) {
  inspectingBooking.value = booking;
  inspectModalVisible.value = true;
}

function handleExportRow(booking: Booking) {
  openExport({
    date: booking.date,
    startTime: booking.startTime,
    endTime: booking.endTime,
    classLevel: booking.classLevel || 'Iniciante',
    students: booking.students ?? [],
    externalCheckinStudentIds: booking.externalCheckinStudents ?? [],
    waitlist: (booking.waitlist ?? [])
      .map((entry) => ({ name: entry.student?.name ?? '' }))
      .filter((w) => w.name.trim().length > 0),
  });
}

const statusOptions: { label: string; value: BookingStatus }[] = [
  { label: 'Confirmada', value: 'confirmed' },
  { label: 'Pendente', value: 'pending' },
  { label: 'Concluída', value: 'completed' },
  { label: 'Cancelada', value: 'cancelled' },
];

const filteredBookings = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  const levelSet =
    filterLevels.value.length > 0 ? new Set(filterLevels.value) : null;
  const statusSet =
    filterStatuses.value.length > 0 ? new Set(filterStatuses.value) : null;

  const matched =
    !q && !levelSet && !statusSet
      ? bookings.value
      : bookings.value.filter((b) => {
          if (
            levelSet &&
            !levelSet.has((b.classLevel || 'Iniciante') as ClassLevel)
          ) {
            return false;
          }
          if (statusSet && !statusSet.has(b.status)) {
            return false;
          }
          if (!q) return true;

          const coach = b.coachName?.toLowerCase() ?? '';
          const notes = b.notes?.toLowerCase() ?? '';
          const reason = b.cancellationReason?.toLowerCase() ?? '';
          const level = b.classLevel?.toLowerCase() ?? '';
          const classType = (b.classType || 'Aula').toLowerCase();
          const studentMatch = (b.students ?? []).some((s) =>
            s.name.toLowerCase().includes(q),
          );
          return (
            studentMatch ||
            coach.includes(q) ||
            notes.includes(q) ||
            reason.includes(q) ||
            level.includes(q) ||
            classType.includes(q)
          );
        });

  return sortBookingsForPeriod(
    matched,
    filterDate.value ? 'upcoming' : periodMode.value,
  );
});

async function fetchBookings() {
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;

  loading.value = true;
  try {
    const params: {
      date?: string;
      startDate?: string;
      endDate?: string;
      courtId?: string;
    } = {};

    if (filterDate.value) {
      params.date = formatDateISO(filterDate.value);
    } else if (periodMode.value === 'upcoming') {
      params.startDate = getTodayBrasiliaISO();
    } else {
      params.endDate = addDaysISO(getTodayBrasiliaISO(), -1);
    }

    if (filterCourtId.value) {
      params.courtId = filterCourtId.value;
    }

    const result = await bookingsApi.list(params, controller.signal);
    if (controller.signal.aborted) return;
    bookings.value = result;
  } catch (err) {
    if (isRequestCanceled(err)) return;
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar aulas',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    if (activeController === controller) {
      loading.value = false;
    }
  }
}

async function fetchCourts() {
  try {
    courts.value = await courtsApi.list();
  } catch {
    // handled silently
  }
}

function clearFilters() {
  searchTerm.value = '';
  filterCourtId.value = null;
  filterLevels.value = [];
  filterStatuses.value = [];
  filterDate.value = null;
  setPeriodMode('upcoming');
}

function openCancelModal(booking: Booking) {
  cancelingBooking.value = booking;
  cancelModalVisible.value = true;
}

async function quickStatusChange(booking: Booking, status: BookingStatus) {
  try {
    await bookingsApi.updateStatus(booking._id, status);
    toast.add({
      severity: 'success',
      summary: 'Status atualizado',
      detail: `Aula marcada como ${getStatusMeta(status).label}.`,
      life: 2800,
    });
    fetchBookings();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Não foi possível atualizar',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  }
}

function confirmDelete(booking: Booking) {
  confirm.require({
    message: `Apagar permanentemente a aula de ${formatDateShortPtBR(booking.date)} (${booking.startTime}–${booking.endTime}) na ${booking.court?.name ?? 'quadra'}?`,
    header: 'Confirmar Exclusão',
    icon: 'pi pi-exclamation-triangle',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Apagar',
      severity: 'danger',
    },
    accept: async () => {
      try {
        await bookingsApi.remove(booking._id);
        toast.add({
          severity: 'info',
          summary: 'Aula apagada',
          life: 2800,
        });
        fetchBookings();
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao apagar',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}

function confirmDeleteAll() {
  confirm.require({
    message:
      'Deseja apagar PERMANENTEMENTE todas as aulas cadastradas no sistema (incluindo aulas passadas e futuras)? Esta ação não pode ser desfeita.',
    header: 'Apagar Todas as Aulas',
    icon: 'pi pi-exclamation-triangle',
    rejectProps: {
      label: 'Cancelar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Apagar Todas',
      severity: 'danger',
    },
    accept: async () => {
      try {
        const res = await bookingsApi.removeAll();
        toast.add({
          severity: 'info',
          summary: 'Todas as aulas apagadas',
          detail: `${res.deletedCount} aula(s) removida(s) do sistema.`,
          life: 3500,
        });
        fetchBookings();
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao apagar aulas',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}

watch(
  () => route.query.periodo,
  (val) => {
    const next = parsePeriodQuery(val);
    if (next !== periodMode.value) {
      periodMode.value = next;
      tableFirst.value = 0;
    }
  },
);

watch([periodMode, filterCourtId, filterDate], () => {
  tableFirst.value = 0;
  fetchBookings();
});

watch([searchTerm, filterLevels, filterStatuses], () => {
  tableFirst.value = 0;
});

watch(
  () => modalState.refreshCounter,
  () => {
    fetchBookings();
  },
);

onMounted(async () => {
  await Promise.all([fetchCourts(), fetchBookings()]);
});

onBeforeUnmount(() => {
  activeController?.abort();
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Aulas</h1>
        <p class="page-subtitle">
          Gerencie as aulas das quadras (até
          {{ MAX_STUDENTS_PER_CLASS }} alunos por aula), cancele com motivo ou
          remova alunos.
        </p>
      </div>
      <div v-if="isAdmin" class="header-actions">
        <Button
          v-if="bookings.length > 0"
          id="btn-bookings-delete-all"
          label="Apagar Todas"
          icon="pi pi-trash"
          severity="danger"
          outlined
          @click="confirmDeleteAll"
        />
        <Button
          id="btn-bookings-new"
          label="Nova Aula"
          icon="pi pi-plus"
          @click="openCreate()"
        />
      </div>
    </div>

    <div class="page-tabs" role="tablist" aria-label="Período das aulas">
      <button
        id="tab-bookings-upcoming"
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: !filterDate && periodMode === 'upcoming' }"
        :aria-selected="!filterDate && periodMode === 'upcoming'"
        @click="setPeriodMode('upcoming')"
      >
        <i class="pi pi-calendar" aria-hidden="true" />
        <span>Hoje em diante</span>
      </button>

      <button
        id="tab-bookings-past"
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: !filterDate && periodMode === 'past' }"
        :aria-selected="!filterDate && periodMode === 'past'"
        @click="setPeriodMode('past')"
      >
        <i class="pi pi-history" aria-hidden="true" />
        <span>Aulas anteriores</span>
      </button>
    </div>

    <div class="surface-card">
      <div class="filter-bar">
        <InputText
          id="bookings-search"
          v-model="searchTerm"
          aria-label="Buscar aulas por aluno, professor, motivo ou observação"
          placeholder="Buscar por aluno, professor, motivo ou observação…"
          class="filter-search"
        />

        <Select
          id="bookings-filter-court"
          v-model="filterCourtId"
          :options="courts"
          optionLabel="name"
          optionValue="_id"
          aria-label="Filtrar por quadra"
          placeholder="Todas as quadras"
          showClear
          class="filter-court"
        />

        <MultiSelect
          id="bookings-filter-level"
          v-model="filterLevels"
          :options="CLASS_LEVELS"
          aria-label="Filtrar por níveis da turma"
          placeholder="Todos os níveis"
          :max-selected-labels="1"
          selected-items-label="{0} níveis selecionados"
          :show-toggle-all="false"
          show-clear
          class="filter-level"
        />

        <MultiSelect
          id="bookings-filter-status"
          v-model="filterStatuses"
          :options="statusOptions"
          option-label="label"
          option-value="value"
          aria-label="Filtrar por status da aula"
          placeholder="Todos os status"
          :max-selected-labels="1"
          selected-items-label="{0} status selecionados"
          :show-toggle-all="false"
          show-clear
          class="filter-status"
        />

        <DatePicker
          id="bookings-filter-date"
          v-model="filterDate"
          dateFormat="dd/mm/yy"
          ariaLabel="Filtrar por data da aula"
          placeholder="Filtrar data"
          showIcon
          iconDisplay="input"
          showButtonBar
          class="compact-datepicker"
        />

        <Button
          v-if="
            searchTerm ||
            filterCourtId ||
            filterLevels.length > 0 ||
            filterStatuses.length > 0 ||
            filterDate ||
            periodMode === 'past'
          "
          label="Limpar"
          icon="pi pi-filter-slash"
          severity="secondary"
          text
          @click="clearFilters"
        />
      </div>

      <DataTable
        v-model:first="tableFirst"
        :value="filteredBookings"
        :loading="loading"
        paginator
        :rows="10"
        :rowsPerPageOptions="[10, 20, 50]"
        stripedRows
        responsiveLayout="scroll"
      >
        <template #empty>
          <div class="empty-state">
            <i class="pi pi-calendar-times" />
            <div>
              <template v-if="filterDate">
                Nenhuma aula encontrada para a data e os filtros selecionados.
              </template>
              <template v-else-if="periodMode === 'upcoming'">
                Nenhuma aula encontrada a partir de hoje para os filtros
                selecionados.
              </template>
              <template v-else>
                Nenhuma aula anterior encontrada para os filtros selecionados.
              </template>
            </div>
            <div class="empty-state-actions">
              <Button
                v-if="filterDate || periodMode === 'past'"
                label="Voltar para hoje em diante"
                icon="pi pi-calendar"
                severity="secondary"
                outlined
                size="small"
                @click="setPeriodMode('upcoming')"
              />
              <Button
                v-else
                label="Ver aulas anteriores"
                icon="pi pi-history"
                severity="secondary"
                outlined
                size="small"
                @click="setPeriodMode('past')"
              />
              <Button
                v-if="isAdmin"
                label="Criar Nova Aula"
                icon="pi pi-plus"
                size="small"
                @click="openCreate()"
              />
            </div>
          </div>
        </template>

        <Column header="Data, Horário &amp; Nível" sortable sortField="date">
          <template #body="{ data }">
            <div class="cell-row-wrap">
              <span class="tabular-nums cell-date">
                {{ formatDateShortPtBR(data.date) }}
              </span>
              <span v-if="data.recurrenceGroupId" class="recurrence-pill">
                <i class="pi pi-replay pill-icon-xs" />
                Recorrente
              </span>
              <span
                v-if="data.checkinOpensAt && data.isCheckinOpen === false"
                class="checkin-locked-pill tabular-nums"
              >
                <i class="pi pi-lock pill-icon-xs" />
                Libera {{ formatBrasiliaDateTimeShort(data.checkinOpensAt) }}
              </span>
            </div>
            <div class="cell-row-wrap cell-sub-row">
              <span class="time-range-nowrap cell-time">
                {{ data.startTime }} – {{ data.endTime }} ({{
                  formatDurationLabel(data.startTime, data.endTime)
                }})
              </span>
              <span
                class="level-pill"
                :style="getClassTypeStyle(data.classType || 'Aula')"
              >
                {{ data.classType || 'Aula' }}
              </span>
              <span
                class="level-pill"
                :style="getClassLevelStyle(data.classLevel || 'Iniciante')"
              >
                {{ data.classLevel || 'Iniciante' }}
              </span>
            </div>
          </template>
        </Column>

        <Column header="Quadra" sortable sortField="court.number">
          <template #body="{ data }">
            <div class="court-cell">
              <span
                class="court-badge-num table-court-badge"
                :class="`court-${data.court?.number ?? 1}`"
              >
                Q{{ data.court?.number }}
              </span>
              <span class="court-cell-name">{{ data.court?.name }}</span>
            </div>
          </template>
        </Column>

        <Column header="Alunos &amp; Fila">
          <template #body="{ data }">
            <div class="students-cell">
              <div class="cell-row-wrap">
                <span
                  class="capacity-badge tabular-nums"
                  :class="{
                    'is-full':
                      (data.students?.length ?? 0) >=
                      (data.maxStudents || MAX_STUDENTS_PER_CLASS),
                  }"
                >
                  <i class="pi pi-users users-icon-sm" />
                  {{ data.students?.length ?? 0 }} /
                  {{ data.maxStudents || MAX_STUDENTS_PER_CLASS }}
                </span>
                <span
                  v-if="(data.waitlist?.length ?? 0) > 0"
                  class="waitlist-count-pill tabular-nums"
                >
                  +{{ data.waitlist.length }} fila
                </span>
                <span
                  v-if="(data.withdrawalHistory?.length ?? 0) > 0"
                  class="history-count-pill tabular-nums"
                >
                  {{ data.withdrawalHistory.length }}
                  {{ data.withdrawalHistory.length === 1 ? 'saída' : 'saídas' }}
                </span>
              </div>
              <div
                v-if="data.students?.length > 0"
                class="class-students-list"
              >
                <div
                  v-for="(student, idx) in data.students"
                  :key="student._id"
                  class="class-student-row"
                >
                  <span class="student-roster-index tabular-nums">
                    {{ Number(idx) + 1 }}.
                  </span>
                  <span class="student-roster-name">{{ student.name }}</span>
                  <i
                    v-if="
                      (data.externalCheckinStudents ?? []).includes(student._id)
                    "
                    class="pi pi-check-circle student-checkin-done-icon"
                    aria-label="Check-in feito"
                    v-tooltip.top="'Check-in feito'"
                  />
                </div>
              </div>
              <span v-else class="cell-empty-text">Sem alunos inscritos</span>
            </div>
          </template>
        </Column>

        <Column header="Professor / Obs.">
          <template #body="{ data }">
            <div v-if="data.coachName" class="coach-name">
              {{ data.coachName }}
            </div>
            <div
              v-if="data.status === 'cancelled' && data.cancellationReason"
              class="cancel-reason-text"
            >
              Cancelada: {{ data.cancellationReason }}
            </div>
            <div v-if="data.notes" class="notes-text">
              {{ data.notes }}
            </div>
            <span
              v-if="
                !data.coachName &&
                !data.notes &&
                !(data.status === 'cancelled' && data.cancellationReason)
              "
              class="cell-dash"
            >
              —
            </span>
          </template>
        </Column>

        <Column header="Status" sortable sortField="status">
          <template #body="{ data }">
            <Tag
              :value="getStatusMeta(data.status).label"
              :severity="getStatusMeta(data.status).severity"
            />
          </template>
        </Column>

        <Column header="Ações" :style="{ width: '315px' }">
          <template #body="{ data }">
            <div class="row-actions">
              <Button
                icon="pi pi-users"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Inserir aluno, ver fila e histórico de saídas"
                v-tooltip.top="'Inserir aluno, ver fila e histórico de saídas'"
                @click="openInspectModal(data)"
              />
              <Button
                icon="pi pi-file-export"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Exportar lista da aula"
                v-tooltip.top="'Exportar lista da aula'"
                @click="handleExportRow(data)"
              />
              <template v-if="isAdmin">
                <Button
                  v-if="data.status === 'pending' || data.status === 'cancelled'"
                  icon="pi pi-check"
                  severity="success"
                  text
                  rounded
                  size="small"
                  :aria-label="
                    data.status === 'cancelled'
                      ? 'Reativar aula'
                      : 'Confirmar aula'
                  "
                  v-tooltip.top="
                    data.status === 'cancelled' ? 'Reativar aula' : 'Confirmar'
                  "
                  @click="quickStatusChange(data, 'confirmed')"
                />
                <Button
                  v-if="data.status === 'confirmed'"
                  icon="pi pi-check-circle"
                  severity="info"
                  text
                  rounded
                  size="small"
                  aria-label="Marcar aula como concluída"
                  v-tooltip.top="'Marcar como concluída'"
                  @click="quickStatusChange(data, 'completed')"
                />
                <Button
                  icon="pi pi-pencil"
                  severity="secondary"
                  text
                  rounded
                  size="small"
                  aria-label="Editar aula e alunos"
                  v-tooltip.top="'Editar aula / alunos'"
                  @click="openEdit(data)"
                />
                <Button
                  v-if="data.recurrenceGroupId"
                  icon="pi pi-replay"
                  severity="info"
                  text
                  rounded
                  size="small"
                  aria-label="Editar Recorrência"
                  v-tooltip.top="'Editar Recorrência (aplicar em todas as aulas futuras)'"
                  @click="openEditSeries(data)"
                />
                <Button
                  icon="pi pi-copy"
                  severity="secondary"
                  text
                  rounded
                  size="small"
                  aria-label="Duplicar aula"
                  v-tooltip.top="'Duplicar aula'"
                  @click="openDuplicate(data)"
                />
                <Button
                  v-if="data.status !== 'cancelled'"
                  icon="pi pi-ban"
                  severity="warn"
                  text
                  rounded
                  size="small"
                  aria-label="Cancelar aula"
                  v-tooltip.top="'Cancelar aula (chuva, falta de alunos…)'"
                  @click="openCancelModal(data)"
                />
                <Button
                  icon="pi pi-trash"
                  severity="danger"
                  text
                  rounded
                  size="small"
                  aria-label="Apagar aula"
                  v-tooltip.top="'Apagar aula'"
                  @click="confirmDelete(data)"
                />
              </template>
            </div>
          </template>
        </Column>
      </DataTable>
    </div>

    <CancelClassModal
      v-if="isAdmin"
      v-model:visible="cancelModalVisible"
      :booking="cancelingBooking"
      @cancelled="fetchBookings"
    />

    <CoachClassModal
      v-model:visible="inspectModalVisible"
      :booking="inspectingBooking"
      @updated="
        (updated) => {
          inspectingBooking = updated;
          fetchBookings();
        }
      "
    />
  </section>
</template>

<style scoped>
.header-actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.filter-search {
  min-width: 240px;
  flex: 1;
}

.filter-court {
  min-width: 180px;
}

.filter-level {
  min-width: 195px;
}

.filter-status {
  min-width: 190px;
}

.cell-row-wrap {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.cell-sub-row {
  margin-top: 0.2rem;
}

.cell-date {
  font-weight: 700;
}

.pill-icon-xs {
  font-size: 0.65rem;
}

.cell-time {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.court-cell {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.table-court-badge {
  width: 26px;
  height: 26px;
  font-size: 0.78rem;
}

.court-cell-name {
  font-weight: 600;
}

.students-cell {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.users-icon-sm {
  font-size: 0.72rem;
}

.cell-empty-text {
  font-size: 0.78rem;
  color: var(--ink-400);
}

.coach-name {
  font-weight: 600;
}

.cancel-reason-text {
  font-size: 0.78rem;
  color: #a92626;
  font-weight: 600;
}

.notes-text {
  font-size: 0.78rem;
  color: var(--ink-500);
  max-width: 240px;
}

.cell-dash {
  color: var(--ink-400);
}

.row-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.student-checkin-done-icon {
  color: #17664c;
  font-size: 0.85rem;
  flex-shrink: 0;
  margin-left: auto;
}

.empty-state-actions {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}
</style>
