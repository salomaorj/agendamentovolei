<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Select from 'primevue/select';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import InputNumber from 'primevue/inputnumber';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { courtsApi, extractErrorMessage, rentalsApi } from '../services/api';
import {
  CANCELLATION_REASON_PRESETS,
  WEEKDAY_OPTIONS,
  type Court,
  type RentalStatus,
} from '../types';
import {
  addDaysISO,
  addOneHour,
  formatCurrencyBRL,
  formatDateISO,
  formatDateShortPtBR,
  formatDateTimePtBR,
  formatDurationLabel,
  getRentalStatusMeta,
  minutesToTime,
  parseDateISO,
  timeToMinutes,
} from '../utils/date';
import { useRentalModal } from '../composables/useRentalModal';

const toast = useToast();
const confirm = useConfirm();
const { state, close, notifyChanged, openDuplicate } = useRentalModal();

const courts = ref<Court[]>([]);
const loadingOptions = ref(false);
const saving = ref(false);
const updatingRecurrenceEnd = ref(false);
const releasingReservation = ref(false);
const errorMessage = ref('');

const form = reactive<{
  courtId: string;
  dateObj: Date;
  startTime: string;
  endTime: string;
  price: number | null;
  status: RentalStatus;
  cancellationReason: string;
  notes: string;
  repeatDaysOfWeek: number[];
  repeatEndDateObj: Date | null;
  applyToFutureSeries: boolean;
}>({
  courtId: '',
  dateObj: new Date(),
  startTime: '14:00',
  endTime: '15:00',
  price: 100,
  status: 'available',
  cancellationReason: '',
  notes: '',
  repeatDaysOfWeek: [],
  repeatEndDateObj: null,
  applyToFutureSeries: false,
});

const editRecurrenceEndObj = ref<Date | null>(null);

const isEditing = computed(() => Boolean(state.editingRental));
const isEditingRecurring = computed(() =>
  Boolean(state.editingRental?.recurrenceGroupId),
);
const isDuplicating = computed(
  () => !isEditing.value && Boolean(state.preset.isDuplicate),
);
const hasActiveReservation = computed(
  () =>
    Boolean(state.editingRental?.reservedByStudent) &&
    state.editingRental?.status === 'reserved',
);

const statusOptions = computed<{ label: string; value: RentalStatus }[]>(() => {
  const options: { label: string; value: RentalStatus }[] = [
    { label: 'Disponível', value: 'available' },
    { label: 'Cancelado', value: 'cancelled' },
  ];
  if (hasActiveReservation.value) {
    options.splice(1, 0, { label: 'Reservado', value: 'reserved' });
  }
  return options;
});

const selectedCourt = computed(() =>
  courts.value.find((c) => c._id === form.courtId),
);

const durationLabel = computed(() => {
  if (!form.startTime || !form.endTime) return '';
  return formatDurationLabel(form.startTime, form.endTime);
});

function handleStartTimeChange(nextStart: string | undefined) {
  const value = (nextStart ?? '').trim();
  form.startTime = value;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return;

  const startMins = timeToMinutes(value);
  const closeMins = selectedCourt.value?.closeTime
    ? timeToMinutes(selectedCourt.value.closeTime)
    : 23 * 60 + 59;
  const autoEndMins = Math.min(startMins + 60, closeMins);
  form.endTime =
    autoEndMins > startMins
      ? minutesToTime(autoEndMins)
      : minutesToTime(Math.min(startMins + 60, 23 * 60 + 59));
}

function formatWeekdaysLabel(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  return sorted
    .map((d) => WEEKDAY_OPTIONS.find((opt) => opt.value === d)?.short ?? '')
    .filter(Boolean)
    .join(', ');
}

const editingRecurrenceDaysLabel = computed(() =>
  formatWeekdaysLabel(state.editingRental?.recurrenceDaysOfWeek ?? []),
);

const recurrenceCount = computed(() => {
  if (form.repeatDaysOfWeek.length === 0) return 0;
  const startISO = formatDateISO(form.dateObj);
  const endISO = form.repeatEndDateObj
    ? formatDateISO(form.repeatEndDateObj)
    : addDaysISO(startISO, 364);
  if (endISO < startISO) return 0;

  const daySet = new Set(form.repeatDaysOfWeek);
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const endMs = Date.UTC(ey, em - 1, ed);
  let count = 0;
  while (cursor.getTime() <= endMs && count < 1000) {
    if (daySet.has(cursor.getUTCDay())) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
});

const recurrencePreview = computed(() => {
  if (form.repeatDaysOfWeek.length === 0) return '';
  const startISO = formatDateISO(form.dateObj);
  const endISO = form.repeatEndDateObj
    ? formatDateISO(form.repeatEndDateObj)
    : addDaysISO(startISO, 364);
  if (endISO < startISO) {
    return 'A data de término deve ser igual ou posterior à data inicial.';
  }

  const count = recurrenceCount.value;
  const daysText = formatWeekdaysLabel(form.repeatDaysOfWeek);
  const rangeText = `${formatDateShortPtBR(startISO)} até ${formatDateShortPtBR(endISO)}`;
  return `Repete em ${daysText} (${rangeText}) — ${count} ${count === 1 ? 'horário de aluguel será criado' : 'horários de aluguel serão criados'} automaticamente.`;
});

function toggleRepeatDay(day: number) {
  if (form.repeatDaysOfWeek.includes(day)) {
    form.repeatDaysOfWeek = form.repeatDaysOfWeek.filter((d) => d !== day);
  } else {
    form.repeatDaysOfWeek = [...form.repeatDaysOfWeek, day].sort(
      (a, b) => a - b,
    );
  }
}

async function loadOptions() {
  loadingOptions.value = true;
  try {
    courts.value = await courtsApi.list();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loadingOptions.value = false;
  }
}

function hydrateFormFromModalState() {
  errorMessage.value = '';

  if (state.editingRental) {
    const r = state.editingRental;
    form.courtId = r.court?._id ?? '';
    form.dateObj = parseDateISO(r.date);
    form.startTime = r.startTime;
    form.endTime = r.endTime || addOneHour(r.startTime);
    form.price = Number(r.price ?? 0);
    form.status = r.status;
    form.cancellationReason = r.cancellationReason ?? '';
    form.notes = r.notes ?? '';
    form.repeatDaysOfWeek = [];
    form.repeatEndDateObj = null;
    form.applyToFutureSeries = false;
    editRecurrenceEndObj.value = r.recurrenceEndDate
      ? parseDateISO(r.recurrenceEndDate)
      : null;
  } else {
    const firstAvailableCourt =
      courts.value.find((c) => c.status === 'available') ?? courts.value[0];

    form.courtId = state.preset.courtId || firstAvailableCourt?._id || '';
    form.dateObj = state.preset.date
      ? parseDateISO(state.preset.date)
      : new Date();
    form.startTime = state.preset.startTime || '14:00';
    form.endTime = state.preset.endTime || addOneHour(form.startTime);
    form.price = state.preset.price !== undefined ? state.preset.price : 100;
    form.status = state.preset.status || 'available';
    form.cancellationReason = '';
    form.notes = state.preset.notes ?? '';
    form.repeatDaysOfWeek = state.preset.repeatDaysOfWeek
      ? [...state.preset.repeatDaysOfWeek]
      : [];
    form.repeatEndDateObj = state.preset.repeatEndDate
      ? parseDateISO(state.preset.repeatEndDate)
      : null;
    form.applyToFutureSeries = false;
    editRecurrenceEndObj.value = null;
  }
}

watch(
  () => [state.visible, state.openNonce] as const,
  async ([isVisible, nonce]) => {
    if (!isVisible) return;
    hydrateFormFromModalState();

    await loadOptions();

    if (nonce === state.openNonce && !form.courtId && courts.value.length > 0) {
      const firstAvailableCourt =
        courts.value.find((c) => c.status === 'available') ?? courts.value[0];
      form.courtId = firstAvailableCourt?._id || '';
    }
  },
);

function triggerQuickCancel() {
  form.status = 'cancelled';
  if (!form.cancellationReason) {
    form.cancellationReason = CANCELLATION_REASON_PRESETS[0];
  }
}

function handleDuplicateCurrent() {
  if (!state.editingRental) return;
  const current = state.editingRental;
  const selectedCourtObj =
    courts.value.find((c) => c._id === form.courtId) ?? current.court;

  openDuplicate({
    ...current,
    court: selectedCourtObj,
    date: formatDateISO(form.dateObj),
    startTime: form.startTime,
    endTime: form.endTime,
    price: Number(form.price ?? 0),
    notes: form.notes.trim(),
    status: 'available',
  });

  toast.add({
    severity: 'info',
    summary: 'Duplicando aluguel',
    detail:
      'Campos pré-preenchidos. Ajuste data, horário, quadra, valor ou repetição e salve.',
    life: 3200,
  });
}

async function handleReleaseReservation() {
  if (!state.editingRental) return;
  errorMessage.value = '';
  releasingReservation.value = true;
  try {
    const updated = await rentalsApi.releaseReservation(
      state.editingRental._id,
    );
    state.editingRental = updated;
    form.status = updated.status;
    toast.add({
      severity: 'info',
      summary: 'Reserva liberada',
      detail: 'O horário voltou a ficar disponível para reserva.',
      life: 3200,
    });
    notifyChanged();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    releasingReservation.value = false;
  }
}

async function handleUpdateRecurrenceEnd() {
  if (!state.editingRental || !editRecurrenceEndObj.value) return;
  errorMessage.value = '';
  updatingRecurrenceEnd.value = true;
  try {
    const repeatEndDate = formatDateISO(editRecurrenceEndObj.value);
    const res = await rentalsApi.updateRecurrenceEnd(
      state.editingRental._id,
      repeatEndDate,
    );
    state.editingRental = {
      ...state.editingRental,
      recurrenceEndDate: res.recurrenceEndDate,
    };
    const parts: string[] = [];
    if (res.removedCount > 0) parts.push(`${res.removedCount} removido(s)`);
    if (res.addedCount > 0) parts.push(`${res.addedCount} criado(s)`);
    toast.add({
      severity: 'success',
      summary: 'Término da recorrência atualizado',
      detail: `Série definida até ${formatDateShortPtBR(res.recurrenceEndDate)}${parts.length ? ` (${parts.join(', ')})` : ''}.`,
      life: 4000,
    });
    notifyChanged();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    updatingRecurrenceEnd.value = false;
  }
}

async function handleSubmit() {
  errorMessage.value = '';

  if (!form.courtId) {
    errorMessage.value = 'Selecione Quadra 1 ou Quadra 2.';
    return;
  }
  if (
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.startTime) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.endTime)
  ) {
    errorMessage.value = 'Informe horários inicial e final válidos (HH:MM).';
    return;
  }
  if (timeToMinutes(form.endTime) <= timeToMinutes(form.startTime)) {
    errorMessage.value =
      'O horário final do aluguel deve ser posterior ao horário inicial.';
    return;
  }
  if (form.price === null || Number.isNaN(form.price) || form.price < 0) {
    errorMessage.value = 'Informe um valor válido em reais para o aluguel.';
    return;
  }

  const startDateISO = formatDateISO(form.dateObj);
  const repeatEndDateISO = form.repeatEndDateObj
    ? formatDateISO(form.repeatEndDateObj)
    : undefined;
  const repeatDays = [...form.repeatDaysOfWeek].sort((a, b) => a - b);

  if (
    !isEditing.value &&
    repeatDays.length > 0 &&
    repeatEndDateISO &&
    repeatEndDateISO < startDateISO
  ) {
    errorMessage.value =
      'A data de término da repetição deve ser igual ou posterior à data inicial.';
    return;
  }

  saving.value = true;
  const payload = {
    courtId: form.courtId,
    date: startDateISO,
    startTime: form.startTime,
    endTime: form.endTime,
    price: Number(form.price),
    status: form.status,
    cancellationReason:
      form.status === 'cancelled' ? form.cancellationReason.trim() : '',
    notes: form.notes.trim(),
    ...(isEditing.value && isEditingRecurring.value && form.applyToFutureSeries
      ? { applyToFutureSeries: true }
      : {}),
    ...(!isEditing.value && repeatDays.length > 0
      ? {
          repeatDaysOfWeek: repeatDays,
          ...(repeatEndDateISO ? { repeatEndDate: repeatEndDateISO } : {}),
        }
      : {}),
  };

  try {
    if (state.editingRental) {
      await rentalsApi.update(state.editingRental._id, payload);
      toast.add({
        severity: payload.status === 'cancelled' ? 'warn' : 'success',
        summary:
          payload.status === 'cancelled'
            ? 'Aluguel cancelado'
            : 'Aluguel atualizado',
        detail:
          payload.status === 'cancelled'
            ? payload.cancellationReason || 'Cancelamento registrado.'
            : `Horário ${payload.startTime}–${payload.endTime} (${formatCurrencyBRL(payload.price)}) salvo.`,
        life: 3200,
      });
    } else {
      const created = await rentalsApi.create(payload);
      const createdCount = created.createdCount ?? 1;
      const skippedCount = created.skippedCount ?? 0;

      if (repeatDays.length > 0) {
        const skippedNote =
          skippedCount > 0
            ? ` (${skippedCount} data(s) pulada(s) por já terem aluguel cadastrado nesse horário)`
            : '';
        toast.add({
          severity: skippedCount > 0 && createdCount <= 1 ? 'warn' : 'success',
          summary:
            createdCount === 1
              ? '1 horário de aluguel criado'
              : `${createdCount} horários recorrentes criados`,
          detail: `${payload.startTime}–${payload.endTime} (${formatCurrencyBRL(payload.price)}) até ${formatDateShortPtBR(created.recurrenceEndDate || startDateISO)}${skippedNote}.`,
          life: 5000,
        });
      } else {
        toast.add({
          severity: 'success',
          summary: 'Aluguel habilitado',
          detail: `Horário ${payload.startTime}–${payload.endTime} liberado para aluguel por ${formatCurrencyBRL(payload.price)}.`,
          life: 3200,
        });
      }
    }
    notifyChanged();
    close();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}

function handleDelete(scope: 'single' | 'future' = 'single') {
  if (!state.editingRental) return;
  const target = state.editingRental;
  const isFutureScope = scope === 'future' && Boolean(target.recurrenceGroupId);

  confirm.require({
    message: isFutureScope
      ? 'Deseja apagar TODOS os horários de aluguel desta série recorrente que ainda não aconteceram? Horários anteriores serão mantidos.'
      : `Deseja apagar permanentemente o horário de aluguel das ${target.startTime}–${target.endTime} na ${target.court?.name ?? 'quadra'}?`,
    header: isFutureScope ? 'Encerrar Série Recorrente' : 'Apagar Aluguel',
    icon: 'pi pi-trash',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: isFutureScope ? 'Apagar Horários Futuros' : 'Apagar',
      severity: 'danger',
    },
    accept: async () => {
      try {
        const res = await rentalsApi.remove(target._id, scope);
        toast.add({
          severity: 'info',
          summary: isFutureScope ? 'Série encerrada' : 'Aluguel apagado',
          detail: isFutureScope
            ? (res.deletedCount ?? 0) > 0
              ? `${res.deletedCount} horário(s) futuro(s) de aluguel removido(s) desta série.`
              : 'Não havia horários futuros pendentes nesta série.'
            : 'O horário foi removido da grade de aluguel.',
          life: 3500,
        });
        notifyChanged();
        close();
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
</script>

<template>
  <Dialog
    v-model:visible="state.visible"
    modal
    :style="{ width: '36rem', maxWidth: '95vw' }"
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
          {{
            isEditing
              ? 'Gerenciar Aluguel'
              : isDuplicating
                ? 'Duplicar Aluguel'
                : 'Criar Aluguel'
          }}
        </span>
        <Tag
          v-if="isEditing && state.editingRental"
          :value="getRentalStatusMeta(state.editingRental.status).label"
          :severity="getRentalStatusMeta(state.editingRental.status).severity"
        />
        <Tag v-else-if="isDuplicating" value="Nova cópia" severity="info" />
      </div>
    </template>

    <form id="rental-form" class="form-grid" @submit.prevent="handleSubmit">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <Message v-if="isDuplicating" severity="info" :closable="false">
        Campos pré-preenchidos a partir do horário anterior. Ajuste data,
        quadra, horário, valor ou repetição e salve.
      </Message>

      <div class="form-row-court-date">
        <div class="form-field">
          <label for="rental-court">Quadra *</label>
          <Select
            id="rental-court"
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
          <label for="rental-date">Data *</label>
          <DatePicker
            id="rental-date"
            v-model="form.dateObj"
            dateFormat="dd/mm/yy"
            showIcon
            iconDisplay="input"
            class="compact-datepicker"
          />
        </div>
      </div>

      <div class="form-row-inline">
        <div class="form-field">
          <label for="rental-start-time">Horário Inicial *</label>
          <InputText
            id="rental-start-time"
            :modelValue="form.startTime"
            type="time"
            fluid
            @update:modelValue="handleStartTimeChange"
          />
        </div>

        <div class="form-field">
          <label for="rental-end-time">
            Horário Final *
            <span
              v-if="durationLabel && durationLabel !== '—'"
              class="tabular-nums"
              style="
                font-weight: 500;
                color: var(--ink-500);
                margin-left: 0.25rem;
              "
            >
              ({{ durationLabel }})
            </span>
          </label>
          <InputText
            id="rental-end-time"
            v-model="form.endTime"
            type="time"
            fluid
          />
        </div>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="rental-price">Valor do Aluguel (R$) *</label>
          <InputNumber
            inputId="rental-price"
            v-model="form.price"
            mode="currency"
            currency="BRL"
            locale="pt-BR"
            :min="0"
            :max="100000"
            placeholder="R$ 0,00"
            fluid
          />
        </div>

        <div v-if="isEditing" class="form-field">
          <label for="rental-status">Status</label>
          <Select
            id="rental-status"
            v-model="form.status"
            :options="statusOptions"
            optionLabel="label"
            optionValue="value"
            fluid
          />
        </div>
      </div>

      <!-- Active Student Reservation Box (Edit Mode) -->
      <div
        v-if="isEditing && state.editingRental?.reservedByStudent"
        class="rental-renter-box"
      >
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            flex-wrap: wrap;
          "
        >
          <span
            style="
              font-size: 0.82rem;
              font-weight: 700;
              color: #17664c;
              display: inline-flex;
              align-items: center;
              gap: 0.35rem;
            "
          >
            <i class="pi pi-check-circle" />
            Quadra Reservada
          </span>
          <Button
            v-if="state.editingRental.status === 'reserved'"
            type="button"
            label="Liberar horário"
            icon="pi pi-lock-open"
            severity="warn"
            outlined
            size="small"
            :loading="releasingReservation"
            @click="handleReleaseReservation"
          />
        </div>

        <div style="font-size: 0.84rem; color: var(--ink-900); font-weight: 600">
          {{ state.editingRental.reservedByStudent.name }}
        </div>
        <div
          style="
            display: flex;
            gap: 0.75rem;
            flex-wrap: wrap;
            font-size: 0.78rem;
            color: var(--ink-500);
          "
        >
          <span v-if="state.editingRental.reservedByStudent.phone">
            <i class="pi pi-phone" style="font-size: 0.72rem" />
            {{ state.editingRental.reservedByStudent.phone }}
          </span>
          <span v-if="state.editingRental.reservedByStudent.email">
            <i class="pi pi-envelope" style="font-size: 0.72rem" />
            {{ state.editingRental.reservedByStudent.email }}
          </span>
          <span
            v-if="state.editingRental.reservedAt"
            class="tabular-nums"
          >
            <i class="pi pi-clock" style="font-size: 0.72rem" />
            Reservado em
            {{ formatDateTimePtBR(state.editingRental.reservedAt) }}
          </span>
        </div>
      </div>

      <!-- Weekly Recurrence Controls (Create Mode) -->
      <div v-if="!isEditing" class="recurrence-box">
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            flex-wrap: wrap;
          "
        >
          <span
            style="
              font-size: 0.82rem;
              font-weight: 700;
              color: var(--ink-900);
              display: inline-flex;
              align-items: center;
              gap: 0.35rem;
            "
          >
            <i class="pi pi-replay" style="color: var(--sun-500)" />
            Repetir este horário nos dias da semana (opcional)
          </span>
          <Button
            v-if="form.repeatDaysOfWeek.length > 0"
            type="button"
            label="Limpar repetição"
            severity="secondary"
            text
            size="small"
            @click="
              form.repeatDaysOfWeek = [];
              form.repeatEndDateObj = null;
            "
          />
        </div>

        <div class="weekday-picker" role="group" aria-label="Dias da semana">
          <button
            v-for="day in WEEKDAY_OPTIONS"
            :key="day.value"
            type="button"
            class="weekday-btn"
            :class="{ active: form.repeatDaysOfWeek.includes(day.value) }"
            :aria-pressed="form.repeatDaysOfWeek.includes(day.value)"
            @click="toggleRepeatDay(day.value)"
          >
            {{ day.short }}
          </button>
        </div>

        <template v-if="form.repeatDaysOfWeek.length > 0">
          <div class="form-field" style="margin-top: 0.15rem">
            <label for="rental-repeat-end">
              Data de término da recorrência (opcional)
            </label>
            <DatePicker
              id="rental-repeat-end"
              v-model="form.repeatEndDateObj"
              :minDate="form.dateObj"
              dateFormat="dd/mm/yy"
              placeholder="Sem data de término (repete por 12 meses)"
              showIcon
              iconDisplay="input"
              showButtonBar
              fluid
            />
          </div>
          <div
            style="
              font-size: 0.78rem;
              color: var(--ocean-600);
              font-weight: 600;
            "
          >
            <i class="pi pi-info-circle" style="margin-right: 0.3rem" />
            {{ recurrencePreview }}
          </div>
        </template>
      </div>

      <!-- Recurring Series Info & End-Date Editor (Edit Mode) -->
      <div v-else-if="isEditingRecurring" class="recurrence-box">
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            flex-wrap: wrap;
          "
        >
          <span
            style="
              font-size: 0.82rem;
              font-weight: 700;
              color: var(--ink-900);
              display: inline-flex;
              align-items: center;
              gap: 0.35rem;
            "
          >
            <i class="pi pi-replay" style="color: var(--ocean-500)" />
            Aluguel Recorrente
            <span v-if="editingRecurrenceDaysLabel" class="recurrence-pill">
              {{ editingRecurrenceDaysLabel }}
            </span>
          </span>
          <span
            v-if="state.editingRental?.recurrenceEndDate"
            class="tabular-nums"
            style="font-size: 0.76rem; color: var(--ink-500); font-weight: 600"
          >
            Término atual:
            {{ formatDateShortPtBR(state.editingRental.recurrenceEndDate) }}
          </span>
        </div>

        <div
          style="
            display: flex;
            gap: 0.5rem;
            align-items: flex-end;
            flex-wrap: wrap;
          "
        >
          <div class="form-field" style="flex: 1; min-width: 190px">
            <label for="rental-edit-repeat-end">
              Alterar data de término da série
            </label>
            <DatePicker
              id="rental-edit-repeat-end"
              v-model="editRecurrenceEndObj"
              dateFormat="dd/mm/yy"
              placeholder="Selecione a data final"
              showIcon
              iconDisplay="input"
              fluid
            />
          </div>
          <Button
            type="button"
            label="Salvar término"
            icon="pi pi-calendar-times"
            severity="secondary"
            outlined
            size="small"
            :disabled="!editRecurrenceEndObj"
            :loading="updatingRecurrenceEnd"
            @click="handleUpdateRecurrenceEnd"
          />
        </div>

        <label
          style="
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            font-size: 0.8rem;
            font-weight: 600;
            color: var(--ink-700);
            cursor: pointer;
            margin-top: 0.15rem;
          "
        >
          <ToggleSwitch v-model="form.applyToFutureSeries" />
          <span>
            Aplicar novo valor e observações também aos horários futuros desta
            série
          </span>
        </label>
      </div>

      <!-- Cancellation Reason Section -->
      <div v-if="form.status === 'cancelled'" class="cancel-box">
        <label
          for="rental-cancel-reason"
          style="font-size: 0.82rem; font-weight: 700; color: #8a2c17"
        >
          Motivo do Cancelamento
        </label>
        <div
          style="display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0.4rem 0"
        >
          <Button
            v-for="preset in CANCELLATION_REASON_PRESETS"
            :key="preset"
            type="button"
            :label="preset"
            size="small"
            :severity="
              form.cancellationReason === preset ? 'warn' : 'secondary'
            "
            :outlined="form.cancellationReason !== preset"
            @click="form.cancellationReason = preset"
          />
        </div>
        <InputText
          id="rental-cancel-reason"
          v-model="form.cancellationReason"
          placeholder="Ex: Chuva forte, manutenção na quadra..."
          fluid
        />
      </div>

      <div class="form-field">
        <label for="rental-notes">Observações (opcional)</label>
        <Textarea
          id="rental-notes"
          v-model="form.notes"
          rows="2"
          placeholder="Ex: Inclui bolas e rede oficial, iluminação noturna..."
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
          flex-wrap: wrap;
        "
      >
        <div style="display: flex; gap: 0.25rem; flex-wrap: wrap">
          <Button
            v-if="isEditing"
            id="btn-modal-duplicate-rental"
            type="button"
            label="Duplicar"
            icon="pi pi-copy"
            severity="secondary"
            text
            @click="handleDuplicateCurrent"
          />
          <Button
            v-if="isEditing"
            type="button"
            label="Apagar"
            icon="pi pi-trash"
            severity="danger"
            text
            @click="handleDelete('single')"
          />
          <Button
            v-if="isEditingRecurring"
            type="button"
            label="Apagar Série Futura"
            icon="pi pi-calendar-minus"
            severity="danger"
            text
            @click="handleDelete('future')"
          />
          <Button
            v-if="isEditing && form.status !== 'cancelled'"
            type="button"
            label="Cancelar Aluguel"
            icon="pi pi-ban"
            severity="warn"
            text
            @click="triggerQuickCancel"
          />
        </div>

        <div style="display: flex; gap: 0.5rem">
          <Button
            type="button"
            label="Fechar"
            severity="secondary"
            outlined
            @click="close"
          />
          <Button
            type="submit"
            form="rental-form"
            :label="
              isEditing
                ? form.status === 'cancelled'
                  ? 'Confirmar Cancelamento'
                  : 'Salvar Alterações'
                : form.repeatDaysOfWeek.length > 0 && recurrenceCount > 1
                  ? `Criar ${recurrenceCount} Aluguéis Recorrentes`
                  : 'Criar Aluguel'
            "
            :severity="form.status === 'cancelled' ? 'warn' : undefined"
            icon="pi pi-check"
            :loading="saving"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>
