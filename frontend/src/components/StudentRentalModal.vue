<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, rentalsApi } from '../services/api';
import { useAuth } from '../composables/useAuth';
import type { CourtRental } from '../types';
import {
  formatCurrencyBRL,
  formatDateLongPtBR,
  formatDateTimePtBR,
  formatDurationLabel,
  getRentalStatusMeta,
} from '../utils/date';

const props = defineProps<{
  visible: boolean;
  rental: CourtRental | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
  (e: 'updated', rental: CourtRental): void;
}>();

const router = useRouter();
const toast = useToast();
const { isAuthenticated, isStudent, isStaff, studentId } = useAuth();

const localRental = ref<CourtRental | null>(null);
const submitting = ref(false);
const errorMessage = ref('');

watch(
  () => [props.visible, props.rental] as const,
  ([open, rental]) => {
    if (open) {
      localRental.value = rental;
      errorMessage.value = '';
    }
  },
  { immediate: true },
);

const isCancelled = computed(() => localRental.value?.status === 'cancelled');
const isAvailable = computed(() => localRental.value?.status === 'available');
const isReserved = computed(() => localRental.value?.status === 'reserved');

const isMine = computed(() => {
  if (!localRental.value) return false;
  if (localRental.value.isMine) return true;
  if (studentId.value && localRental.value.reservedByStudent?._id) {
    return localRental.value.reservedByStudent._id === studentId.value;
  }
  return false;
});

const durationLabel = computed(() => {
  if (!localRental.value) return '';
  return formatDurationLabel(
    localRental.value.startTime,
    localRental.value.endTime,
  );
});

function goToLogin() {
  emit('update:visible', false);
  router.push({ name: 'auth' });
}

async function handleReserve() {
  if (!localRental.value) return;
  errorMessage.value = '';
  submitting.value = true;
  try {
    const updated = await rentalsApi.reserve(localRental.value._id);
    localRental.value = updated;
    toast.add({
      severity: 'success',
      summary: 'Quadra reservada!',
      detail: `${updated.court?.name} reservada das ${updated.startTime} às ${updated.endTime} (${formatCurrencyBRL(updated.price)}).`,
      life: 3800,
    });
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    submitting.value = false;
  }
}

async function handleCancelReservation() {
  if (!localRental.value) return;
  errorMessage.value = '';
  submitting.value = true;
  try {
    const updated = await rentalsApi.cancelReservation(localRental.value._id);
    localRental.value = updated;
    toast.add({
      severity: 'info',
      summary: 'Reserva cancelada',
      detail: 'O horário de aluguel foi liberado na grade.',
      life: 3200,
    });
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    submitting.value = false;
  }
}
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    :style="{ width: '34rem', maxWidth: '94vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
  >
    <template #header>
      <div v-if="localRental" class="class-modal-header">
        <div class="class-modal-header-main">
          <span
            class="court-badge-num"
            :class="`court-${localRental.court?.number ?? 1}`"
            style="width: 28px; height: 28px; font-size: 0.8rem; flex-shrink: 0"
          >
            Q{{ localRental.court?.number }}
          </span>
          <span class="class-modal-header-title">
            <span>{{ localRental.court?.name }}</span>
            <span style="color: var(--ink-400)">·</span>
            <span class="time-range-nowrap">
              {{ localRental.startTime }} – {{ localRental.endTime }}
            </span>
          </span>
        </div>

        <div class="class-modal-header-pills">
          <span class="rental-price-pill tabular-nums">
            {{ formatCurrencyBRL(localRental.price) }}
          </span>
          <Tag
            :value="getRentalStatusMeta(localRental.status).label"
            :severity="getRentalStatusMeta(localRental.status).severity"
          />
          <span
            v-if="isAuthenticated && isMine && isReserved"
            class="class-enrolled-pill"
          >
            Reservado por você ✓
          </span>
        </div>
      </div>
    </template>

    <div v-if="localRental" class="form-grid">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <Message v-if="isCancelled" severity="warn" :closable="false">
        <div>
          <strong>Este horário de aluguel foi cancelado.</strong>
          <div v-if="localRental.cancellationReason" style="margin-top: 0.2rem">
            Motivo: {{ localRental.cancellationReason }}
          </div>
        </div>
      </Message>

      <Message
        v-else-if="isReserved && !isMine && !isStaff"
        severity="secondary"
        :closable="false"
      >
        Este horário já foi reservado por outro aluno.
      </Message>

      <!-- Price Highlight Card -->
      <div class="rental-price-card">
        <div>
          <div class="rental-price-card-label">Valor do aluguel da quadra</div>
          <div class="rental-price-card-value tabular-nums">
            {{ formatCurrencyBRL(localRental.price) }}
          </div>
        </div>
        <div style="text-align: right">
          <div style="font-size: 0.76rem; color: var(--ink-500); font-weight: 600">
            Duração
          </div>
          <div
            class="tabular-nums"
            style="font-weight: 700; font-size: 0.92rem; color: var(--ink-900)"
          >
            {{ durationLabel }}
          </div>
        </div>
      </div>

      <div
        style="
          display: flex;
          flex-direction: column;
          gap: 0.45rem;
          font-size: 0.88rem;
          color: var(--ink-700);
        "
      >
        <div style="display: flex; align-items: center; gap: 0.5rem">
          <i class="pi pi-calendar" style="color: var(--sun-500)" />
          <span>{{ formatDateLongPtBR(localRental.date) }}</span>
        </div>
        <div style="display: flex; align-items: center; gap: 0.5rem">
          <i class="pi pi-map-marker" style="color: var(--ocean-500)" />
          <span>
            {{ localRental.court?.name }} ·
            {{ localRental.court?.isCovered ? 'Coberta' : 'Ao ar livre' }}
          </span>
        </div>
        <div
          v-if="isReserved && isMine && localRental.reservedAt"
          style="display: flex; align-items: center; gap: 0.5rem"
        >
          <i class="pi pi-check-circle" style="color: #17664c" />
          <span class="tabular-nums">
            Reservado por você em
            <strong>{{ formatDateTimePtBR(localRental.reservedAt) }}</strong>
          </span>
        </div>
        <div
          v-if="isReserved && isStaff && localRental.reservedByStudent"
          style="display: flex; align-items: center; gap: 0.5rem"
        >
          <i class="pi pi-user" style="color: #17664c" />
          <span>
            <strong>Reservado por:</strong>
            {{ localRental.reservedByStudent.name }}
            <template v-if="localRental.reservedByStudent.phone">
              · {{ localRental.reservedByStudent.phone }}
            </template>
          </span>
        </div>
        <div
          v-if="localRental.notes"
          style="display: flex; align-items: flex-start; gap: 0.5rem"
        >
          <i
            class="pi pi-info-circle"
            style="color: var(--ink-400); margin-top: 0.15rem"
          />
          <span>{{ localRental.notes }}</span>
        </div>
      </div>

      <Message
        v-if="!isAuthenticated && isAvailable"
        severity="info"
        :closable="false"
      >
        Entre com sua conta de aluno para reservar este horário de quadra.
      </Message>
    </div>

    <template #footer>
      <div
        v-if="localRental"
        style="
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
          gap: 0.5rem;
          flex-wrap: wrap;
        "
      >
        <div>
          <Button
            v-if="isStudent && isReserved && isMine"
            id="btn-cancel-my-rental"
            label="Cancelar minha reserva"
            icon="pi pi-times"
            severity="danger"
            outlined
            :loading="submitting"
            @click="handleCancelReservation"
          />
        </div>

        <div style="display: flex; gap: 0.5rem">
          <Button
            label="Fechar"
            severity="secondary"
            outlined
            @click="emit('update:visible', false)"
          />
          <Button
            v-if="isStudent && isAvailable"
            id="btn-reserve-rental"
            label="Reservar Quadra"
            icon="pi pi-check"
            :loading="submitting"
            @click="handleReserve"
          />
          <Button
            v-else-if="!isAuthenticated && isAvailable"
            id="btn-login-to-reserve-rental"
            label="Entrar para reservar"
            icon="pi pi-sign-in"
            @click="goToLogin"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>
