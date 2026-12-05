<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import DatePicker from 'primevue/datepicker';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import {
  bookingsApi,
  courtsApi,
  extractErrorMessage,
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
  formatDateISO,
  formatDateShortPtBR,
  formatDurationLabel,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
} from '../utils/date';
import { useBookingModal } from '../composables/useBookingModal';
import { useExportBookingModal } from '../composables/useExportBookingModal';
import { useAuth } from '../composables/useAuth';
import CancelClassModal from '../components/CancelClassModal.vue';
import CoachClassModal from '../components/CoachClassModal.vue';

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

const bookings = ref<Booking[]>([]);
const courts = ref<Court[]>([]);
const loading = ref(true);

const searchTerm = ref('');
const filterCourtId = ref<string | null>(null);
const filterLevel = ref<ClassLevel | null>(null);
const filterStatus = ref<BookingStatus | null>(null);
const filterDate = ref<Date | null>(null);

const cancelModalVisible = ref(false);
const cancelingBooking = ref<Booking | null>(null);

const inspectModalVisible = ref(false);
const inspectingBooking = ref<Booking | null>(null);

function openInspectModal(booking: Booking) {
  inspectingBooking.value = booking;
  inspectModalVisible.value = true;
}

const statusOptions: { label: string; value: BookingStatus }[] = [
  { label: 'Confirmada', value: 'confirmed' },
  { label: 'Pendente', value: 'pending' },
  { label: 'Concluída', value: 'completed' },
  { label: 'Cancelada', value: 'cancelled' },
];

const filteredBookings = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  if (!q) return bookings.value;
  return bookings.value.filter((b) => {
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
});

async function fetchBookings() {
  loading.value = true;
  try {
    const params: {
      date?: string;
      courtId?: string;
      classLevel?: ClassLevel;
      status?: BookingStatus;
    } = {};

    if (filterDate.value) {
      params.date = formatDateISO(filterDate.value);
    }
    if (filterCourtId.value) {
      params.courtId = filterCourtId.value;
    }
    if (filterLevel.value) {
      params.classLevel = filterLevel.value;
    }
    if (filterStatus.value) {
      params.status = filterStatus.value;
    }

    bookings.value = await bookingsApi.list(params);
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar aulas',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loading.value = false;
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
  filterLevel.value = null;
  filterStatus.value = null;
  filterDate.value = null;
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
    message: `Deseja apagar PERMANENTEMENTE todas as aulas cadastradas no sistema (${bookings.value.length} aulas)? Esta ação não pode ser desfeita.`,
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

watch([filterCourtId, filterLevel, filterStatus, filterDate], () => {
  fetchBookings();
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
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Aulas</h1>
        <p class="page-subtitle">
          Gerencie aulas de hora em hora na Quadra 1 e Quadra 2 (até
          {{ MAX_STUDENTS_PER_CLASS }} alunos por aula), cancele com motivo ou
          remova alunos.
        </p>
      </div>
      <div v-if="isAdmin" style="display: flex; gap: 0.5rem; flex-wrap: wrap">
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

    <div class="surface-card">
      <div class="filter-bar">
        <InputText
          id="bookings-search"
          v-model="searchTerm"
          placeholder="Buscar por aluno, professor, motivo ou observação..."
          style="min-width: 240px; flex: 1"
        />

        <Select
          id="bookings-filter-court"
          v-model="filterCourtId"
          :options="courts"
          optionLabel="name"
          optionValue="_id"
          placeholder="Todas as quadras"
          showClear
          style="min-width: 180px"
        />

        <Select
          id="bookings-filter-level"
          v-model="filterLevel"
          :options="CLASS_LEVELS"
          placeholder="Todos os níveis"
          showClear
          style="min-width: 175px"
        />

        <Select
          id="bookings-filter-status"
          v-model="filterStatus"
          :options="statusOptions"
          optionLabel="label"
          optionValue="value"
          placeholder="Todos os status"
          showClear
          style="min-width: 165px"
        />

        <DatePicker
          id="bookings-filter-date"
          v-model="filterDate"
          dateFormat="dd/mm/yy"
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
            filterLevel ||
            filterStatus ||
            filterDate
          "
          label="Limpar"
          icon="pi pi-filter-slash"
          severity="secondary"
          text
          @click="clearFilters"
        />
      </div>

      <DataTable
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
            <div>Nenhuma aula encontrada para os filtros selecionados.</div>
            <Button
              v-if="isAdmin"
              label="Criar Nova Aula"
              icon="pi pi-plus"
              size="small"
              @click="openCreate()"
            />
          </div>
        </template>

        <Column header="Data, Horário &amp; Nível" sortable sortField="date">
          <template #body="{ data }">
            <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap">
              <span class="tabular-nums" style="font-weight: 700">
                {{ formatDateShortPtBR(data.date) }}
              </span>
              <span v-if="data.recurrenceGroupId" class="recurrence-pill">
                <i class="pi pi-replay" style="font-size: 0.65rem" />
                Recorrente
              </span>
              <span
                v-if="data.checkinOpensAt && data.isCheckinOpen === false"
                class="checkin-locked-pill tabular-nums"
              >
                <i class="pi pi-lock" style="font-size: 0.65rem" />
                Libera
                {{
                  new Intl.DateTimeFormat('pt-BR', {
                    timeZone: 'America/Sao_Paulo',
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  }).format(new Date(data.checkinOpensAt))
                }}
              </span>
            </div>
            <div
              style="
                display: flex;
                align-items: center;
                gap: 0.4rem;
                flex-wrap: wrap;
                margin-top: 0.2rem;
              "
            >
              <span
                class="time-range-nowrap"
                style="font-size: 0.8rem; color: var(--ink-500)"
              >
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
            <div style="display: flex; align-items: center; gap: 0.5rem">
              <span
                class="court-badge-num"
                :class="`court-${data.court?.number ?? 1}`"
                style="width: 26px; height: 26px; font-size: 0.78rem"
              >
                Q{{ data.court?.number }}
              </span>
              <span style="font-weight: 600">{{ data.court?.name }}</span>
            </div>
          </template>
        </Column>

        <Column header="Alunos &amp; Fila">
          <template #body="{ data }">
            <div style="display: flex; flex-direction: column; gap: 0.35rem">
              <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap">
                <span
                  class="capacity-badge tabular-nums"
                  :class="{
                    'is-full':
                      (data.students?.length ?? 0) >=
                      (data.maxStudents || MAX_STUDENTS_PER_CLASS),
                  }"
                >
                  <i class="pi pi-users" style="font-size: 0.72rem" />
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
                </div>
              </div>
              <span v-else style="font-size: 0.78rem; color: var(--ink-400)">
                Sem alunos inscritos
              </span>
            </div>
          </template>
        </Column>

        <Column header="Professor / Obs.">
          <template #body="{ data }">
            <div v-if="data.coachName" style="font-weight: 600">
              {{ data.coachName }}
            </div>
            <div
              v-if="data.status === 'cancelled' && data.cancellationReason"
              style="font-size: 0.78rem; color: #a92626; font-weight: 600"
            >
              Cancelada: {{ data.cancellationReason }}
            </div>
            <div
              v-if="data.notes"
              style="font-size: 0.78rem; color: var(--ink-500); max-width: 240px"
            >
              {{ data.notes }}
            </div>
            <span
              v-if="
                !data.coachName &&
                !data.notes &&
                !(data.status === 'cancelled' && data.cancellationReason)
              "
              style="color: var(--ink-400)"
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

        <Column header="Ações" style="width: 315px">
          <template #body="{ data }">
            <div style="display: flex; align-items: center; gap: 0.25rem">
              <Button
                icon="pi pi-users"
                severity="secondary"
                text
                rounded
                size="small"
                v-tooltip.top="'Inserir aluno, ver fila e histórico de saídas'"
                @click="openInspectModal(data)"
              />
              <Button
                icon="pi pi-file-export"
                severity="secondary"
                text
                rounded
                size="small"
                v-tooltip.top="'Exportar lista da aula'"
                @click="
                  openExport({
                    date: data.date,
                    startTime: data.startTime,
                    endTime: data.endTime,
                    classLevel: data.classLevel || 'Iniciante',
                    students: data.students ?? [],
                    waitlist: (data.waitlist ?? [])
                      .map((entry: { student?: { name?: string } }) => ({
                        name: entry.student?.name ?? '',
                      }))
                      .filter((w: { name: string }) => w.name.trim().length > 0),
                  })
                "
              />
              <template v-if="isAdmin">
                <Button
                  v-if="data.status === 'pending' || data.status === 'cancelled'"
                  icon="pi pi-check"
                  severity="success"
                  text
                  rounded
                  size="small"
                  :v-tooltip.top="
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
                  v-tooltip.top="'Marcar como concluída'"
                  @click="quickStatusChange(data, 'completed')"
                />
                <Button
                  icon="pi pi-pencil"
                  severity="secondary"
                  text
                  rounded
                  size="small"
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
                  v-tooltip.top="'Cancelar aula (chuva, falta de alunos...)'"
                  @click="openCancelModal(data)"
                />
                <Button
                  icon="pi pi-trash"
                  severity="danger"
                  text
                  rounded
                  size="small"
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
      @updated="fetchBookings"
    />
  </section>
</template>
