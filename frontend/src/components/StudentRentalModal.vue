<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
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

const visible = defineModel<boolean>('visible', { required: true });

const { rental } = defineProps<{
  rental: CourtRental | null;
}>();

const emit = defineEmits<{
  updated: [rental: CourtRental];
}>();

const router = useRouter();
const toast = useToast();
const { isAuthenticated, isStudent, isStaff, studentId } = useAuth();

const localRental = shallowRef<CourtRental | null>(null);
const submitting = shallowRef(false);
const errorMessage = shallowRef('');

watch(
  [visible, () => rental] as const,
  ([open, nextRental]) => {
    if (open) {
      localRental.value = nextRental;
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
  visible.value = false;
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
    v-model:visible="visible"
    modal
    :style="{ width: '34rem', maxWidth: '94vw' }"
    :draggable="false"
  >
    <template #header>
      <div v-if="localRental" class="class-modal-header">
        <div class="class-modal-header-main">
          <span
            class="court-badge-num"
            :class="['modal-court-badge', `court-${localRental.court?.number ?? 1}`]"
          >
            Q{{ localRental.court?.number }}
          </span>
          <span class="class-modal-header-title">
            <span>{{ localRental.court?.name }}</span>
            <span class="header-dot">·</span>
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
          <div v-if="localRental.cancellationReason" class="message-sub">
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
        <div class="rental-duration-col">
          <div class="rental-duration-label">Duração</div>
          <div class="tabular-nums rental-duration-value">
            {{ durationLabel }}
          </div>
        </div>
      </div>

      <div class="rental-meta-list">
        <div class="rental-meta-row">
          <i class="pi pi-calendar icon-sun" />
          <span>{{ formatDateLongPtBR(localRental.date) }}</span>
        </div>
        <div class="rental-meta-row">
          <i class="pi pi-map-marker icon-ocean" />
          <span>
            {{ localRental.court?.name }} ·
            {{ localRental.court?.isCovered ? 'Coberta' : 'Ao ar livre' }}
          </span>
        </div>
        <div
          v-if="isReserved && isMine && localRental.reservedAt"
          class="rental-meta-row"
        >
          <i class="pi pi-check-circle icon-success" />
          <span class="tabular-nums">
            Reservado por você em
            <strong>{{ formatDateTimePtBR(localRental.reservedAt) }}</strong>
          </span>
        </div>
        <div
          v-if="isReserved && isStaff && localRental.reservedByStudent"
          class="rental-meta-row"
        >
          <i class="pi pi-user icon-success" />
          <span>
            <strong>Reservado por:</strong>
            {{ localRental.reservedByStudent.name }}
            <template v-if="localRental.reservedByStudent.phone">
              · {{ localRental.reservedByStudent.phone }}
            </template>
          </span>
        </div>
        <div v-if="localRental.notes" class="rental-meta-row is-notes">
          <i class="pi pi-info-circle icon-notes" />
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
      <div v-if="localRental" class="modal-footer-bar">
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

        <div class="modal-footer-right">
          <Button
            label="Fechar"
            severity="secondary"
            outlined
            @click="visible = false"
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

<style scoped>
.modal-court-badge {
  width: 28px;
  height: 28px;
  font-size: 0.8rem;
  flex-shrink: 0;
}

.header-dot {
  color: var(--ink-400);
}

.message-sub {
  margin-top: 0.2rem;
}

.rental-duration-col {
  text-align: right;
}

.rental-duration-label {
  font-size: 0.76rem;
  color: var(--ink-500);
  font-weight: 600;
}

.rental-duration-value {
  font-weight: 700;
  font-size: 0.92rem;
  color: var(--ink-900);
}

.rental-meta-list {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  font-size: 0.88rem;
  color: var(--ink-700);
}

.rental-meta-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.rental-meta-row.is-notes {
  align-items: flex-start;
}

.icon-sun {
  color: var(--sun-500);
}

.icon-ocean {
  color: var(--ocean-500);
}

.icon-success {
  color: #17664c;
}

.icon-notes {
  color: var(--ink-400);
  margin-top: 0.15rem;
}

.modal-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.modal-footer-right {
  display: flex;
  gap: 0.5rem;
}
</style>
