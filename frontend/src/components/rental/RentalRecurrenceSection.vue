<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, rentalsApi } from '../../services/api';
import { WEEKDAY_OPTIONS, type CourtRental } from '../../types';
import {
  addDaysISO,
  countRecurringDates,
  formatDateISO,
  formatDateShortPtBR,
  formatWeekdaysLabel,
  parseDateISO,
} from '../../utils/date';

const repeatDaysOfWeek = defineModel<number[]>('repeatDaysOfWeek', {
  required: true,
});
const repeatEndDateObj = defineModel<Date | null>('repeatEndDateObj', {
  required: true,
});
const applyToFutureSeries = defineModel<boolean>('applyToFutureSeries', {
  required: true,
});

const { isEditing, isEditingRecurring, dateObj, editingRental } = defineProps<{
  isEditing: boolean;
  isEditingRecurring: boolean;
  dateObj: Date;
  editingRental: CourtRental | null;
}>();

const emit = defineEmits<{
  recurrenceEndUpdated: [recurrenceEndDate: string];
  error: [message: string];
}>();

const toast = useToast();
const editRecurrenceEndObj = shallowRef<Date | null>(null);
const updatingRecurrenceEnd = shallowRef(false);

watch(
  () => editingRental,
  (rental) => {
    editRecurrenceEndObj.value = rental?.recurrenceEndDate
      ? parseDateISO(rental.recurrenceEndDate)
      : null;
  },
  { immediate: true },
);

const editingRecurrenceDaysLabel = computed(() =>
  formatWeekdaysLabel(editingRental?.recurrenceDaysOfWeek ?? []),
);

const recurrenceCount = computed(() => {
  if (repeatDaysOfWeek.value.length === 0) return 0;
  const startISO = formatDateISO(dateObj);
  const endISO = repeatEndDateObj.value
    ? formatDateISO(repeatEndDateObj.value)
    : addDaysISO(startISO, 364);
  return countRecurringDates(startISO, endISO, repeatDaysOfWeek.value);
});

const recurrencePreview = computed(() => {
  if (repeatDaysOfWeek.value.length === 0) return '';
  const startISO = formatDateISO(dateObj);
  const endISO = repeatEndDateObj.value
    ? formatDateISO(repeatEndDateObj.value)
    : addDaysISO(startISO, 364);
  if (endISO < startISO) {
    return 'A data de término deve ser igual ou posterior à data inicial.';
  }

  const count = recurrenceCount.value;
  const daysText = formatWeekdaysLabel(repeatDaysOfWeek.value);
  const rangeText = `${formatDateShortPtBR(startISO)} até ${formatDateShortPtBR(endISO)}`;
  return `Repete em ${daysText} (${rangeText}) — ${count} ${count === 1 ? 'horário de aluguel será criado' : 'horários de aluguel serão criados'} automaticamente.`;
});

function toggleRepeatDay(day: number) {
  if (repeatDaysOfWeek.value.includes(day)) {
    repeatDaysOfWeek.value = repeatDaysOfWeek.value.filter((d) => d !== day);
  } else {
    repeatDaysOfWeek.value = [...repeatDaysOfWeek.value, day].sort(
      (a, b) => a - b,
    );
  }
}

function clearRecurrence() {
  repeatDaysOfWeek.value = [];
  repeatEndDateObj.value = null;
}

async function handleUpdateRecurrenceEnd() {
  if (!editingRental || !editRecurrenceEndObj.value) return;
  emit('error', '');
  updatingRecurrenceEnd.value = true;
  try {
    const repeatEndDate = formatDateISO(editRecurrenceEndObj.value);
    const res = await rentalsApi.updateRecurrenceEnd(
      editingRental._id,
      repeatEndDate,
    );
    const parts: string[] = [];
    if (res.removedCount > 0) parts.push(`${res.removedCount} removido(s)`);
    if (res.addedCount > 0) parts.push(`${res.addedCount} criado(s)`);
    toast.add({
      severity: 'success',
      summary: 'Término da recorrência atualizado',
      detail: `Série definida até ${formatDateShortPtBR(res.recurrenceEndDate)}${parts.length ? ` (${parts.join(', ')})` : ''}.`,
      life: 4000,
    });
    emit('recurrenceEndUpdated', res.recurrenceEndDate);
  } catch (err) {
    emit('error', extractErrorMessage(err));
  } finally {
    updatingRecurrenceEnd.value = false;
  }
}
</script>

<template>
  <!-- Weekly Recurrence Controls (Create Mode) -->
  <div v-if="!isEditing" class="recurrence-box">
    <div class="recurrence-header">
      <span class="recurrence-title">
        <i class="pi pi-replay recurrence-icon-create" />
        Repetir este horário nos dias da semana (opcional)
      </span>
      <Button
        v-if="repeatDaysOfWeek.length > 0"
        type="button"
        label="Limpar repetição"
        severity="secondary"
        text
        size="small"
        @click="clearRecurrence"
      />
    </div>

    <div class="weekday-picker" role="group" aria-label="Dias da semana">
      <button
        v-for="day in WEEKDAY_OPTIONS"
        :key="day.value"
        type="button"
        class="weekday-btn"
        :class="{ active: repeatDaysOfWeek.includes(day.value) }"
        :aria-pressed="repeatDaysOfWeek.includes(day.value)"
        @click="toggleRepeatDay(day.value)"
      >
        {{ day.short }}
      </button>
    </div>

    <template v-if="repeatDaysOfWeek.length > 0">
      <div class="form-field repeat-end-field">
        <label for="rental-repeat-end">
          Data de término da recorrência (opcional)
        </label>
        <DatePicker
          id="rental-repeat-end"
          v-model="repeatEndDateObj"
          :minDate="dateObj"
          dateFormat="dd/mm/yy"
          placeholder="Sem data de término (repete por 12 meses)"
          showIcon
          iconDisplay="input"
          showButtonBar
          fluid
        />
      </div>
      <div class="recurrence-hint">
        <i class="pi pi-info-circle hint-icon" />
        {{ recurrencePreview }}
      </div>
    </template>
  </div>

  <!-- Recurring Series Info & End-Date Editor (Edit Mode) -->
  <div v-else-if="isEditingRecurring" class="recurrence-box">
    <div class="recurrence-header">
      <span class="recurrence-title">
        <i class="pi pi-replay recurrence-icon-edit" />
        Aluguel Recorrente
        <span v-if="editingRecurrenceDaysLabel" class="recurrence-pill">
          {{ editingRecurrenceDaysLabel }}
        </span>
      </span>
      <span
        v-if="editingRental?.recurrenceEndDate"
        class="recurrence-end-caption tabular-nums"
      >
        Término atual:
        {{ formatDateShortPtBR(editingRental.recurrenceEndDate) }}
      </span>
    </div>

    <div class="recurrence-end-row">
      <div class="form-field recurrence-end-input">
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

    <label class="series-toggle-label">
      <ToggleSwitch v-model="applyToFutureSeries" />
      <span>
        Aplicar novo valor e observações também aos horários futuros desta série
      </span>
    </label>
  </div>
</template>

<style scoped>
.recurrence-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.recurrence-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-900);
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.recurrence-icon-create {
  color: var(--sun-500);
}

.recurrence-icon-edit {
  color: var(--ocean-500);
}

.recurrence-end-caption {
  font-size: 0.76rem;
  color: var(--ink-500);
  font-weight: 600;
}

.repeat-end-field {
  margin-top: 0.15rem;
}

.recurrence-hint {
  font-size: 0.78rem;
  color: var(--ocean-600);
  font-weight: 600;
}

.hint-icon {
  margin-right: 0.3rem;
}

.recurrence-end-row {
  display: flex;
  gap: 0.5rem;
  align-items: flex-end;
  flex-wrap: wrap;
}

.recurrence-end-input {
  flex: 1;
  min-width: 190px;
}

.series-toggle-label {
  display: inline-flex;
  align-items: center;
  gap: 0.5rem;
  font-size: 0.8rem;
  font-weight: 600;
  color: var(--ink-700);
  cursor: pointer;
  margin-top: 0.15rem;
}
</style>
