<script setup lang="ts">
import { shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { bookingsApi, extractErrorMessage } from '../services/api';
import { CANCELLATION_REASON_PRESETS, type Booking } from '../types';
import { formatDateShortPtBR } from '../utils/date';

const visible = defineModel<boolean>('visible', { required: true });

const { booking } = defineProps<{
  booking: Booking | null;
}>();

const emit = defineEmits<{
  cancelled: [];
}>();

const toast = useToast();
const reason = shallowRef('');
const saving = shallowRef(false);
const errorMessage = shallowRef('');

watch(visible, (open) => {
  if (!open) return;
  errorMessage.value = '';
  reason.value =
    booking?.cancellationReason || CANCELLATION_REASON_PRESETS[0];
});

async function handleCancelClass() {
  if (!booking) return;
  errorMessage.value = '';
  if (!reason.value.trim()) {
    errorMessage.value = 'Informe o motivo do cancelamento da aula.';
    return;
  }

  saving.value = true;
  try {
    await bookingsApi.cancel(booking._id, reason.value.trim());
    toast.add({
      severity: 'warn',
      summary: 'Aula cancelada',
      detail: `Motivo registrado: ${reason.value.trim()}.`,
      life: 3500,
    });
    emit('cancelled');
    visible.value = false;
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    header="Cancelar Aula"
    :style="{ width: '32rem', maxWidth: '94vw' }"
    :draggable="false"
  >
    <div v-if="booking" class="form-grid">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <div class="cancel-summary-box">
        <strong>{{ booking.court?.name }}</strong> ·
        <span class="tabular-nums">
          {{ formatDateShortPtBR(booking.date) }} ({{ booking.startTime }} –
          {{ booking.endTime }})
        </span>
        <div class="cancel-summary-hint">
          {{ booking.students?.length ?? 0 }} aluno(s) inscrito(s) serão avisados
          na grade que a aula foi cancelada.
        </div>
      </div>

      <div class="form-field">
        <label>Motivos rápidos</label>
        <div class="cancel-presets">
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
        @click="visible = false"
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

<style scoped>
.cancel-summary-box {
  padding: 0.75rem 0.9rem;
  border-radius: 10px;
  background: var(--sand-50);
  border: 1px solid var(--border);
  font-size: 0.86rem;
}

.cancel-summary-hint {
  font-size: 0.78rem;
  color: var(--ink-500);
  margin-top: 0.2rem;
}

.cancel-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.4rem;
}
</style>
