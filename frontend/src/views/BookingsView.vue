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
import type { Booking, BookingStatus, Court } from '../types';
import {
  formatDateISO,
  formatDateShortPtBR,
  formatDurationLabel,
  getStatusMeta,
} from '../utils/date';
import { useBookingModal } from '../composables/useBookingModal';

const toast = useToast();
const confirm = useConfirm();
const { state: modalState, openCreate, openEdit } = useBookingModal();

const bookings = ref<Booking[]>([]);
const courts = ref<Court[]>([]);
const loading = ref(true);

const searchTerm = ref('');
const filterCourtId = ref<string | null>(null);
const filterStatus = ref<BookingStatus | null>(null);
const filterDate = ref<Date | null>(null);

const statusOptions: { label: string; value: BookingStatus }[] = [
  { label: 'Confirmado', value: 'confirmed' },
  { label: 'Pendente', value: 'pending' },
  { label: 'Concluído', value: 'completed' },
  { label: 'Cancelado', value: 'cancelled' },
];

const filteredBookings = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  if (!q) return bookings.value;
  return bookings.value.filter((b) => {
    const teamName = b.team?.name?.toLowerCase() ?? '';
    const captain = b.team?.captainName?.toLowerCase() ?? '';
    const coach = b.coachName?.toLowerCase() ?? '';
    const notes = b.notes?.toLowerCase() ?? '';
    const type = b.bookingType?.toLowerCase() ?? '';
    return (
      teamName.includes(q) ||
      captain.includes(q) ||
      coach.includes(q) ||
      notes.includes(q) ||
      type.includes(q)
    );
  });
});

async function fetchBookings() {
  loading.value = true;
  try {
    const params: {
      date?: string;
      courtId?: string;
      status?: BookingStatus;
    } = {};

    if (filterDate.value) {
      params.date = formatDateISO(filterDate.value);
    }
    if (filterCourtId.value) {
      params.courtId = filterCourtId.value;
    }
    if (filterStatus.value) {
      params.status = filterStatus.value;
    }

    bookings.value = await bookingsApi.list(params);
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar agendamentos',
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
  filterStatus.value = null;
  filterDate.value = null;
}

async function quickStatusChange(booking: Booking, status: BookingStatus) {
  try {
    await bookingsApi.updateStatus(booking._id, status);
    toast.add({
      severity: 'success',
      summary: 'Status atualizado',
      detail: `Agendamento marcado como ${getStatusMeta(status).label}.`,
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
    message: `Excluir o agendamento de "${booking.team?.name}" em ${formatDateShortPtBR(booking.date)} (${booking.startTime}–${booking.endTime})?`,
    header: 'Confirmar Exclusão',
    icon: 'pi pi-exclamation-triangle',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Excluir',
      severity: 'danger',
    },
    accept: async () => {
      try {
        await bookingsApi.remove(booking._id);
        toast.add({
          severity: 'info',
          summary: 'Agendamento removido',
          life: 2800,
        });
        fetchBookings();
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao remover',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}

watch([filterCourtId, filterStatus, filterDate], () => {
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
        <h1 class="page-title">Agendamentos</h1>
        <p class="page-subtitle">
          Histórico completo e gestão de reservas das Quadras 1 e 2.
        </p>
      </div>
      <Button
        id="btn-bookings-new"
        label="Novo Agendamento"
        icon="pi pi-plus"
        @click="openCreate()"
      />
    </div>

    <div class="surface-card">
      <div class="filter-bar">
        <InputText
          id="bookings-search"
          v-model="searchTerm"
          placeholder="Buscar time, professor, observação..."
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
          style="min-width: 210px"
        />

        <Select
          id="bookings-filter-status"
          v-model="filterStatus"
          :options="statusOptions"
          optionLabel="label"
          optionValue="value"
          placeholder="Todos os status"
          showClear
          style="min-width: 170px"
        />

        <DatePicker
          id="bookings-filter-date"
          v-model="filterDate"
          dateFormat="dd/mm/yy"
          placeholder="Filtrar data"
          showIcon
          iconDisplay="input"
          showButtonBar
          :inputStyle="{ width: '145px' }"
        />

        <Button
          v-if="searchTerm || filterCourtId || filterStatus || filterDate"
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
            <div>Nenhum agendamento encontrado para os filtros selecionados.</div>
            <Button
              label="Criar Agendamento"
              icon="pi pi-plus"
              size="small"
              @click="openCreate()"
            />
          </div>
        </template>

        <Column header="Data &amp; Horário" sortable sortField="date">
          <template #body="{ data }">
            <div class="tabular-nums" style="font-weight: 700">
              {{ formatDateShortPtBR(data.date) }}
            </div>
            <div
              class="tabular-nums"
              style="font-size: 0.8rem; color: var(--ink-500)"
            >
              {{ data.startTime }} – {{ data.endTime }} ({{
                formatDurationLabel(data.startTime, data.endTime)
              }})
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

        <Column header="Time" sortable sortField="team.name">
          <template #body="{ data }">
            <div style="display: flex; align-items: center; gap: 0.55rem">
              <span
                :style="{
                  width: '10px',
                  height: '10px',
                  borderRadius: '999px',
                  background: data.team?.color || '#D9622B',
                  flexShrink: 0,
                }"
              />
              <div>
                <div style="font-weight: 600">
                  {{ data.team?.name ?? 'Time removido' }}
                </div>
                <div style="font-size: 0.76rem; color: var(--ink-500)">
                  {{ data.team?.category }} · Resp.: {{ data.team?.captainName }}
                </div>
              </div>
            </div>
          </template>
        </Column>

        <Column header="Atividade">
          <template #body="{ data }">
            <div style="font-weight: 500">{{ data.bookingType }}</div>
            <div
              v-if="data.coachName"
              style="font-size: 0.76rem; color: var(--ink-500)"
            >
              {{ data.coachName }}
            </div>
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

        <Column header="Ações" style="width: 195px">
          <template #body="{ data }">
            <div style="display: flex; align-items: center; gap: 0.25rem">
              <Button
                v-if="data.status === 'pending'"
                icon="pi pi-check"
                severity="success"
                text
                rounded
                size="small"
                v-tooltip.top="'Confirmar'"
                @click="quickStatusChange(data, 'confirmed')"
              />
              <Button
                v-if="data.status === 'confirmed'"
                icon="pi pi-check-circle"
                severity="info"
                text
                rounded
                size="small"
                v-tooltip.top="'Marcar como concluído'"
                @click="quickStatusChange(data, 'completed')"
              />
              <Button
                icon="pi pi-pencil"
                severity="secondary"
                text
                rounded
                size="small"
                v-tooltip.top="'Editar'"
                @click="openEdit(data)"
              />
              <Button
                v-if="data.status !== 'cancelled'"
                icon="pi pi-ban"
                severity="warn"
                text
                rounded
                size="small"
                v-tooltip.top="'Cancelar reserva'"
                @click="quickStatusChange(data, 'cancelled')"
              />
              <Button
                icon="pi pi-trash"
                severity="danger"
                text
                rounded
                size="small"
                v-tooltip.top="'Excluir'"
                @click="confirmDelete(data)"
              />
            </div>
          </template>
        </Column>
      </DataTable>
    </div>
  </section>
</template>
