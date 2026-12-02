<script setup lang="ts">
import { ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { bookingsApi, extractErrorMessage } from '../services/api';
import { CANCELLATION_REASON_PRESETS, type Booking } from '../types';
import { formatDateShortPtBR } from '../utils/date';

const props = defineProps<{
  visible: boolean;
  booking: Booking | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
  (e: 'cancelled'): void;
}>();

const toast = useToast();
const reason = ref('');
const saving = ref(false);
const errorMessage = ref('');

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    errorMessage.value = '';
    reason.value =
      props.booking?.cancellationReason || CANCELLATION_REASON_PRESETS[0];
  },
);

async function handleCancelClass() {
  if (!props.booking) return;
  errorMessage.value = '';
  if (!reason.value.trim()) {
    errorMessage.value = 'Informe o motivo do cancelamento da aula.';
    return;
  }

  saving.value = true;
  try {
    await bookingsApi.cancel(props.booking._id, reason.value.trim());
    toast.add({
      severity: 'warn',
      summary: 'Aula cancelada',
      detail: `Motivo registrado: ${reason.value.trim()}.`,
      life: 3500,
    });
    emit('cancelled');
    emit('update:visible', false);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    header="Cancelar Aula"
    :style="{ width: '32rem', maxWidth: '94vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
  >
    <div v-if="booking" class="form-grid">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <div
        style="
          padding: 0.75rem 0.9rem;
          border-radius: 10px;
          background: var(--sand-50);
          border: 1px solid var(--border);
          font-size: 0.86rem;
        "
      >
        <strong>{{ booking.court?.name }}</strong> ·
        <span class="tabular-nums">
          {{ formatDateShortPtBR(booking.date) }} ({{ booking.startTime }} –
          {{ booking.endTime }})
        </span>
        <div style="font-size: 0.78rem; color: var(--ink-500); margin-top: 0.2rem">
          {{ booking.students?.length ?? 0 }} aluno(s) inscrito(s) serão avisados
          na grade que a aula foi cancelada.
        </div>
      </div>

      <div class="form-field">
        <label>Motivos rápidos</label>
        <div style="display: flex; flex-wrap: wrap; gap: 0.4rem">
          <Button
            v-for="preset in CANCELLATION_REASON_PRESETS"
            :key="preset"
            type="button"
            :label="preset"
            size="small"
            :severity="reason === preset ? 'warn' : 'secondary'"
            :outlined="reason !== preset"
            @click="reason = preset"
          />
        </div>
      </div>

      <div class="form-field">
        <label for="cancel-reason-input">Motivo do Cancelamento *</label>
        <InputText
          id="cancel-reason-input"
          v-model="reason"
          placeholder="Ex: Chuva forte, falta de alunos..."
          fluid
        />
      </div>
    </div>

    <template #footer>
      <Button
        type="button"
        label="Voltar"
        severity="secondary"
        outlined
        @click="emit('update:visible', false)"
      />
      <Button
        type="button"
        label="Confirmar Cancelamento"
        icon="pi pi-ban"
        severity="warn"
        :loading="saving"
        @click="handleCancelClass"
      />
    </template>
  </Dialog>
</template>
