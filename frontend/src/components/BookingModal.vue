<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Select from 'primevue/select';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import {
  bookingsApi,
  courtsApi,
  extractErrorMessage,
  teamsApi,
} from '../services/api';
import {
  BOOKING_TYPES,
  type BookingStatus,
  type BookingType,
  type Court,
  type Team,
} from '../types';
import {
  formatDateISO,
  formatDurationLabel,
  generateTimeOptions,
  getStatusMeta,
  minutesToTime,
  parseDateISO,
  timeToMinutes,
} from '../utils/date';
import { useBookingModal } from '../composables/useBookingModal';

const toast = useToast();
const confirm = useConfirm();
const { state, close, notifyChanged } = useBookingModal();

const courts = ref<Court[]>([]);
const teams = ref<Team[]>([]);
const loadingOptions = ref(false);
const saving = ref(false);
const errorMessage = ref('');

const timeOptions = generateTimeOptions(6, 22, 30);

const statusOptions: { label: string; value: BookingStatus }[] = [
  { label: 'Confirmado', value: 'confirmed' },
  { label: 'Pendente', value: 'pending' },
  { label: 'Concluído', value: 'completed' },
  { label: 'Cancelado', value: 'cancelled' },
];

const form = reactive<{
  courtId: string;
  teamId: string;
  dateObj: Date;
  startTime: string;
  endTime: string;
  bookingType: BookingType;
  coachName: string;
  status: BookingStatus;
  notes: string;
}>({
  courtId: '',
  teamId: '',
  dateObj: new Date(),
  startTime: '08:00',
  endTime: '09:00',
  bookingType: 'Treino Livre',
  coachName: '',
  status: 'confirmed',
  notes: '',
});

const isEditing = computed(() => Boolean(state.editingBooking));

const availableEndTimes = computed(() => {
  const startMins = timeToMinutes(form.startTime);
  return timeOptions.filter((t) => {
    const mins = timeToMinutes(t);
    return mins >= startMins + 30 && mins <= startMins + 240;
  });
});

const durationLabel = computed(() =>
  formatDurationLabel(form.startTime, form.endTime),
);

const selectableTeams = computed(() => {
  if (isEditing.value && state.editingBooking?.team) {
    const currentId = state.editingBooking.team._id;
    return teams.value.filter((t) => t.active || t._id === currentId);
  }
  return teams.value.filter((t) => t.active);
});

watch(
  () => form.startTime,
  (newStart) => {
    const startMins = timeToMinutes(newStart);
    const endMins = timeToMinutes(form.endTime);
    if (endMins <= startMins || endMins - startMins > 240) {
      const nextEnd = Math.min(startMins + 60, 22 * 60);
      form.endTime = minutesToTime(nextEnd);
    }
  },
);

async function loadOptions() {
  loadingOptions.value = true;
  try {
    const [courtList, teamList] = await Promise.all([
      courtsApi.list(),
      teamsApi.list(),
    ]);
    courts.value = courtList;
    teams.value = teamList;
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loadingOptions.value = false;
  }
}

watch(
  () => state.visible,
  async (isVisible) => {
    if (!isVisible) return;
    errorMessage.value = '';
    await loadOptions();

    if (state.editingBooking) {
      const b = state.editingBooking;
      form.courtId = b.court?._id ?? '';
      form.teamId = b.team?._id ?? '';
      form.dateObj = parseDateISO(b.date);
      form.startTime = b.startTime;
      form.endTime = b.endTime;
      form.bookingType = b.bookingType;
      form.coachName = b.coachName ?? '';
      form.status = b.status;
      form.notes = b.notes ?? '';
    } else {
      const firstAvailableCourt =
        courts.value.find((c) => c.status === 'available') ?? courts.value[0];
      const firstActiveTeam = teams.value.find((t) => t.active);

      form.courtId = state.preset.courtId || firstAvailableCourt?._id || '';
      form.teamId = state.preset.teamId || firstActiveTeam?._id || '';
      form.dateObj = state.preset.date
        ? parseDateISO(state.preset.date)
        : new Date();
      form.startTime = state.preset.startTime || '08:00';
      form.endTime = state.preset.endTime || '09:00';
      form.bookingType = 'Treino Livre';
      form.coachName = '';
      form.status = 'confirmed';
      form.notes = '';
    }
  },
);

async function handleSubmit() {
  errorMessage.value = '';

  if (!form.courtId) {
    errorMessage.value = 'Selecione uma das quadras disponíveis.';
    return;
  }
  if (!form.teamId) {
    errorMessage.value = 'Selecione um time para realizar o agendamento.';
    return;
  }

  saving.value = true;
  const payload = {
    courtId: form.courtId,
    teamId: form.teamId,
    date: formatDateISO(form.dateObj),
    startTime: form.startTime,
    endTime: form.endTime,
    bookingType: form.bookingType,
    coachName: form.coachName.trim(),
    status: form.status,
    notes: form.notes.trim(),
  };

  try {
    if (state.editingBooking) {
      await bookingsApi.update(state.editingBooking._id, payload);
      toast.add({
        severity: 'success',
        summary: 'Agendamento atualizado',
        detail: `Horário ${payload.startTime}–${payload.endTime} salvo com sucesso.`,
        life: 3200,
      });
    } else {
      await bookingsApi.create(payload);
      toast.add({
        severity: 'success',
        summary: 'Quadra agendada',
        detail: `Reserva confirmada para ${payload.startTime}–${payload.endTime}.`,
        life: 3200,
      });
    }
    notifyChanged();
    close();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}

function handleDelete() {
  if (!state.editingBooking) return;
  const target = state.editingBooking;

  confirm.require({
    message: `Deseja excluir permanentemente o agendamento de "${target.team?.name}" (${target.startTime}–${target.endTime})?`,
    header: 'Excluir Agendamento',
    icon: 'pi pi-trash',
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
        await bookingsApi.remove(target._id);
        toast.add({
          severity: 'info',
          summary: 'Agendamento excluído',
          detail: 'O horário foi liberado na grade da quadra.',
          life: 3000,
        });
        notifyChanged();
        close();
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao excluir',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}
</script>

<template>
  <Dialog
    v-model:visible="state.visible"
    modal
    :style="{ width: '36rem', maxWidth: '94vw' }"
    :draggable="false"
  >
    <template #header>
      <div style="display: flex; align-items: center; gap: 0.65rem">
        <span
          style="
            font-family: var(--font-display);
            font-weight: 800;
            font-size: 1.15rem;
          "
        >
          {{ isEditing ? 'Editar Agendamento' : 'Novo Agendamento de Quadra' }}
        </span>
        <Tag
          v-if="isEditing && state.editingBooking"
          :value="getStatusMeta(state.editingBooking.status).label"
          :severity="getStatusMeta(state.editingBooking.status).severity"
        />
      </div>
    </template>

    <form id="booking-form" class="form-grid" @submit.prevent="handleSubmit">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <div class="form-row">
        <div class="form-field">
          <label for="booking-court">Quadra *</label>
          <Select
            id="booking-court"
            v-model="form.courtId"
            :options="courts"
            optionLabel="name"
            optionValue="_id"
            placeholder="Escolha a quadra"
            :loading="loadingOptions"
            fluid
          >
            <template #option="{ option }">
              <div
                style="
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  width: 100%;
                  gap: 0.5rem;
                "
              >
                <span>{{ option.name }}</span>
                <Tag
                  v-if="option.status === 'maintenance'"
                  value="Manutenção"
                  severity="warn"
                />
              </div>
            </template>
          </Select>
        </div>

        <div class="form-field">
          <label for="booking-date">Data *</label>
          <DatePicker
            id="booking-date"
            v-model="form.dateObj"
            dateFormat="dd/mm/yy"
            showIcon
            iconDisplay="input"
            fluid
          />
        </div>
      </div>

      <div class="form-field">
        <label for="booking-team">Time *</label>
        <Select
          id="booking-team"
          v-model="form.teamId"
          :options="selectableTeams"
          optionLabel="name"
          optionValue="_id"
          placeholder="Selecione o time"
          filter
          filterPlaceholder="Buscar time..."
          :loading="loadingOptions"
          fluid
        >
          <template #option="{ option }">
            <div style="display: flex; align-items: center; gap: 0.6rem">
              <span
                :style="{
                  width: '10px',
                  height: '10px',
                  borderRadius: '999px',
                  background: option.color,
                  flexShrink: 0,
                }"
              />
              <div>
                <div style="font-weight: 600">{{ option.name }}</div>
                <div style="font-size: 0.76rem; color: var(--ink-500)">
                  {{ option.category }} · {{ option.level }}
                </div>
              </div>
            </div>
          </template>
        </Select>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="booking-start">Início *</label>
          <Select
            id="booking-start"
            v-model="form.startTime"
            :options="timeOptions.slice(0, -1)"
            placeholder="Início"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="booking-end">
            Término *
            <span
              class="tabular-nums"
              style="font-weight: 500; color: var(--ocean-600)"
            >
              ({{ durationLabel }})
            </span>
          </label>
          <Select
            id="booking-end"
            v-model="form.endTime"
            :options="availableEndTimes"
            placeholder="Término"
            fluid
          />
        </div>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="booking-type">Modalidade / Tipo</label>
          <Select
            id="booking-type"
            v-model="form.bookingType"
            :options="BOOKING_TYPES"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="booking-status">Status</label>
          <Select
            id="booking-status"
            v-model="form.status"
            :options="statusOptions"
            optionLabel="label"
            optionValue="value"
            fluid
          />
        </div>
      </div>

      <div class="form-field">
        <label for="booking-coach">Professor / Técnico (opcional)</label>
        <InputText
          id="booking-coach"
          v-model="form.coachName"
          placeholder="Ex: Prof. Ricardo Souza"
          fluid
        />
      </div>

      <div class="form-field">
        <label for="booking-notes">Observações</label>
        <Textarea
          id="booking-notes"
          v-model="form.notes"
          rows="2"
          placeholder="Foco do treino, equipamentos extras, bola oficial..."
          autoResize
          fluid
        />
      </div>
    </form>

    <template #footer>
      <div
        style="
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
          gap: 0.5rem;
        "
      >
        <div>
          <Button
            v-if="isEditing"
            type="button"
            label="Excluir"
            icon="pi pi-trash"
            severity="danger"
            text
            @click="handleDelete"
          />
        </div>

        <div style="display: flex; gap: 0.5rem">
          <Button
            type="button"
            label="Cancelar"
            severity="secondary"
            outlined
            @click="close"
          />
          <Button
            type="submit"
            form="booking-form"
            :label="isEditing ? 'Salvar Alterações' : 'Confirmar Reserva'"
            icon="pi pi-check"
            :loading="saving"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>
