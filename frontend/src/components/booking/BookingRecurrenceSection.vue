<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import DatePicker from 'primevue/datepicker';
import Button from 'primevue/button';
import { useToast } from 'primevue/usetoast';
import { bookingsApi, extractErrorMessage } from '../../services/api';
import { WEEKDAY_OPTIONS, type Booking } from '../../types';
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

const {
  isEditing,
  isEditingRecurring,
  isEditSeriesMode,
  applyToFutureSeries,
  dateObj,
  editingBooking,
} = defineProps<{
  isEditing: boolean;
  isEditingRecurring: boolean;
  isEditSeriesMode: boolean;
  applyToFutureSeries: boolean;
  dateObj: Date;
  editingBooking: Booking | null;
}>();

const emit = defineEmits<{
  recurrenceEndUpdated: [recurrenceEndDate: string];
  error: [message: string];
}>();

const toast = useToast();
const editRecurrenceEndObj = shallowRef<Date | null>(null);
const updatingRecurrenceEnd = shallowRef(false);

watch(
  () => editingBooking,
  (booking) => {
    editRecurrenceEndObj.value = booking?.recurrenceEndDate
      ? parseDateISO(booking.recurrenceEndDate)
      : null;
  },
  { immediate: true },
);

const editingRecurrenceDaysLabel = computed(() => {
  const days =
    isEditSeriesMode || applyToFutureSeries
      ? repeatDaysOfWeek.value
      : (editingBooking?.recurrenceDaysOfWeek ?? []);
  return formatWeekdaysLabel(days);
});

const editSeriesWeekdaysChanged = computed(() => {
  if (!isEditingRecurring) return false;
  const original = [...(editingBooking?.recurrenceDaysOfWeek ?? [])].sort(
    (a, b) => a - b,
  );
  const current = [...repeatDaysOfWeek.value].sort((a, b) => a - b);
  return original.join(',') !== current.join(',');
});

const editSeriesWeekdaysHint = computed(() => {
  if (!isEditingRecurring) return '';
  if (repeatDaysOfWeek.value.length === 0) {
    return 'Selecione pelo menos um dia da semana para a recorrência.';
  }
  const daysText = formatWeekdaysLabel(repeatDaysOfWeek.value);
  const endText = editingBooking?.recurrenceEndDate
    ? ` até ${formatDateShortPtBR(editingBooking.recurrenceEndDate)}`
    : '';
  if (editSeriesWeekdaysChanged.value) {
    return `Novos dias: ${daysText}${endText}. Aulas futuras dos dias desmarcados serão removidas e novas aulas futuras serão criadas nos dias adicionados.`;
  }
  return `Aulas futuras acontecem em: ${daysText}${endText}. Marque ou desmarque os dias acima para alterar a recorrência.`;
});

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
  return `Repete em ${daysText} (${rangeText}) — ${count} ${count === 1 ? 'aula será criada' : 'aulas serão criadas'} automaticamente.`;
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
  if (!editingBooking || !editRecurrenceEndObj.value) return;
  emit('error', '');
  updatingRecurrenceEnd.value = true;
  try {
    const repeatEndDate = formatDateISO(editRecurrenceEndObj.value);
    const res = await bookingsApi.updateRecurrenceEnd(
      editingBooking._id,
      repeatEndDate,
    );
    const parts: string[] = [];
    if (res.removedCount > 0) parts.push(`${res.removedCount} removida(s)`);
    if (res.addedCount > 0) parts.push(`${res.addedCount} criada(s)`);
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
        Repetir esta aula nos dias da semana (opcional)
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
        <label for="booking-repeat-end">
          Data de término da aula recorrente (opcional)
        </label>
        <DatePicker
          id="booking-repeat-end"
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

  <!-- Recurring Series Info, Weekday & End-Date Editor (Edit Mode) -->
  <div v-else-if="isEditingRecurring" class="recurrence-box">
    <div class="recurrence-header">
      <span class="recurrence-title">
        <i class="pi pi-replay recurrence-icon-edit" />
        Aula Recorrente
        <span v-if="editingRecurrenceDaysLabel" class="recurrence-pill">
          {{ editingRecurrenceDaysLabel }}
        </span>
      </span>
      <span
        v-if="editingBooking?.recurrenceEndDate"
        class="recurrence-end-caption tabular-nums"
      >
        Término atual:
        {{ formatDateShortPtBR(editingBooking.recurrenceEndDate) }}
      </span>
    </div>

    <div
      v-if="isEditSeriesMode || applyToFutureSeries"
      class="form-field weekday-editor-block"
    >
      <label class="weekday-editor-label">
        Dias da semana em que as aulas acontecem *
      </label>
      <div
        class="weekday-picker"
        role="group"
        aria-label="Dias da semana da recorrência"
      >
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
      <div
        v-if="editSeriesWeekdaysHint"
        class="recurrence-hint"
        :class="{ 'is-error': repeatDaysOfWeek.length === 0 }"
      >
        <i
          :class="
            repeatDaysOfWeek.length === 0
              ? 'pi pi-exclamation-triangle'
              : 'pi pi-info-circle'
          "
          class="hint-icon"
        />
        {{ editSeriesWeekdaysHint }}
      </div>
    </div>

    <div class="recurrence-end-row">
      <div class="form-field recurrence-end-input">
        <label for="booking-edit-repeat-end">
          Alterar data de término da série
        </label>
        <DatePicker
          id="booking-edit-repeat-end"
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

.weekday-editor-block {
  gap: 0.45rem;
}

.weekday-editor-label {
  font-size: 0.8rem;
}

.recurrence-hint {
  font-size: 0.78rem;
  color: var(--ocean-600);
  font-weight: 600;
}

.recurrence-hint.is-error {
  color: #b42318;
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
</style>
