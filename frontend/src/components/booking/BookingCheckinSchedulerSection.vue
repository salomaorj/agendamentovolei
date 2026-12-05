<script setup lang="ts">
import { computed } from 'vue';
import Select from 'primevue/select';
import InputText from 'primevue/inputtext';
import ToggleSwitch from 'primevue/toggleswitch';
import {
  addDaysISO,
  formatDateISO,
  formatDateShortPtBR,
} from '../../utils/date';

const checkinOpenDaysBefore = defineModel<number | null>(
  'checkinOpenDaysBefore',
  { required: true },
);
const checkinOpenTime = defineModel<string>('checkinOpenTime', {
  required: true,
});
const applyToFutureSeries = defineModel<boolean>('applyToFutureSeries', {
  required: true,
});

const { dateObj, isEditing, isEditingRecurring, hasRepeatDays } = defineProps<{
  dateObj: Date;
  isEditing: boolean;
  isEditingRecurring: boolean;
  hasRepeatDays: boolean;
}>();

const checkinReleaseDayOptions: { label: string; value: number | null }[] = [
  { label: 'Imediato (sempre liberado)', value: null },
  { label: 'No próprio dia da aula', value: 0 },
  { label: 'No dia anterior (1 dia antes)', value: 1 },
  { label: '2 dias antes', value: 2 },
  { label: '3 dias antes', value: 3 },
  { label: '7 dias antes', value: 7 },
];

const checkinReleasePreview = computed(() => {
  if (checkinOpenDaysBefore.value === null) {
    return 'Check-in liberado imediatamente assim que a aula for publicada.';
  }
  const classDateISO = formatDateISO(dateObj);
  const releaseDateISO = addDaysISO(classDateISO, -checkinOpenDaysBefore.value);
  const openTime = checkinOpenTime.value?.trim() || '08:00';
  const dayLabel =
    checkinOpenDaysBefore.value === 0
      ? 'no próprio dia'
      : checkinOpenDaysBefore.value === 1
        ? 'no dia anterior'
        : `${checkinOpenDaysBefore.value} dias antes`;

  if (!isEditing && hasRepeatDays) {
    return `Cada aula da série libera automaticamente ${dayLabel} às ${openTime} (ex: aula de ${formatDateShortPtBR(classDateISO)} libera em ${formatDateShortPtBR(releaseDateISO)} às ${openTime}).`;
  }
  return `O check-in para esta aula abre automaticamente em ${formatDateShortPtBR(releaseDateISO)} às ${openTime} (${dayLabel}, horário de Brasília).`;
});
</script>

<template>
  <div class="recurrence-box">
    <span class="scheduler-title">
      <i class="pi pi-clock scheduler-icon" />
      Scheduler de Liberação do Check-in para Alunos
    </span>

    <div class="form-row">
      <div class="form-field">
        <label for="booking-checkin-days">Dia de liberação</label>
        <Select
          id="booking-checkin-days"
          v-model="checkinOpenDaysBefore"
          :options="checkinReleaseDayOptions"
          optionLabel="label"
          optionValue="value"
          fluid
        />
      </div>

      <div v-if="checkinOpenDaysBefore !== null" class="form-field">
        <label for="booking-checkin-time">
          Horário de liberação (Brasília)
        </label>
        <InputText
          id="booking-checkin-time"
          v-model="checkinOpenTime"
          type="time"
          fluid
        />
      </div>
    </div>

    <div class="scheduler-preview">
      <i class="pi pi-info-circle preview-icon" />
      {{ checkinReleasePreview }}
    </div>

    <label v-if="isEditing && isEditingRecurring" class="series-toggle-label">
      <ToggleSwitch v-model="applyToFutureSeries" />
      <span>
        Aplicar todas as alterações feitas nesta aula também em todas as aulas
        futuras desta série
      </span>
    </label>
  </div>
</template>

<style scoped>
.scheduler-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-900);
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
}

.scheduler-icon {
  color: var(--sun-500);
}

.scheduler-preview {
  font-size: 0.78rem;
  color: var(--ocean-600);
  font-weight: 600;
}

.preview-icon {
  margin-right: 0.3rem;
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
