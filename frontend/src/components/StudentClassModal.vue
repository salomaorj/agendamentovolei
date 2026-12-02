<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { useRouter } from 'vue-router';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { bookingsApi, extractErrorMessage } from '../services/api';
import { useAuth } from '../composables/useAuth';
import { MAX_STUDENTS_PER_CLASS, type Booking } from '../types';
import {
  formatDateLongPtBR,
  getClassLevelStyle,
  getStatusMeta,
} from '../utils/date';

const props = defineProps<{
  visible: boolean;
  booking: Booking | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
  (e: 'updated', booking: Booking): void;
}>();

const router = useRouter();
const toast = useToast();
const { isAuthenticated, studentId } = useAuth();

const localBooking = ref<Booking | null>(null);
const submitting = ref(false);
const errorMessage = ref('');

watch(
  () => [props.visible, props.booking] as const,
  ([open, booking]) => {
    if (open) {
      localBooking.value = booking;
      errorMessage.value = '';
    }
  },
  { immediate: true },
);

const enrolledCount = computed(
  () =>
    localBooking.value?.enrolledCount ??
    localBooking.value?.students?.length ??
    0,
);
const maxStudents = computed(
  () => localBooking.value?.maxStudents || MAX_STUDENTS_PER_CLASS,
);
const remainingSpots = computed(() =>
  Math.max(0, maxStudents.value - enrolledCount.value),
);
const capacityPercent = computed(() =>
  Math.min(100, Math.round((enrolledCount.value / maxStudents.value) * 100)),
);

const isEnrolled = computed(() => {
  if (!studentId.value || !localBooking.value) return false;
  return (localBooking.value.students ?? []).some(
    (s) => s._id === studentId.value,
  );
});

const isCancelled = computed(
  () => localBooking.value?.status === 'cancelled',
);
const isCompleted = computed(
  () => localBooking.value?.status === 'completed',
);
const isFull = computed(() => enrolledCount.value >= maxStudents.value);

function goToLogin() {
  emit('update:visible', false);
  router.push({ name: 'auth' });
}

async function handleCheckIn() {
  if (!localBooking.value) return;
  errorMessage.value = '';
  submitting.value = true;
  try {
    const updated = await bookingsApi.checkIn(localBooking.value._id);
    localBooking.value = updated;
    toast.add({
      severity: 'success',
      summary: 'Vaga reservada!',
      detail: `Check-in confirmado na ${updated.court?.name} (${updated.startTime}–${updated.endTime}).`,
      life: 3500,
    });
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    submitting.value = false;
  }
}

async function handleCheckOut() {
  if (!localBooking.value) return;
  errorMessage.value = '';
  submitting.value = true;
  try {
    const updated = await bookingsApi.checkOut(localBooking.value._id);
    localBooking.value = updated;
    toast.add({
      severity: 'info',
      summary: 'Reserva cancelada',
      detail: 'Sua vaga foi liberada para outros alunos.',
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
      <div
        v-if="localBooking"
        style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap"
      >
        <span
          class="court-badge-num"
          :class="`court-${localBooking.court?.number ?? 1}`"
          style="width: 28px; height: 28px; font-size: 0.8rem"
        >
          Q{{ localBooking.court?.number }}
        </span>
        <span
          style="
            font-family: var(--font-display);
            font-weight: 800;
            font-size: 1.1rem;
          "
        >
          {{ localBooking.court?.name }} ·
          <span class="tabular-nums">
            {{ localBooking.startTime }} – {{ localBooking.endTime }}
          </span>
        </span>
        <span
          class="level-pill"
          :style="getClassLevelStyle(localBooking.classLevel || 'Iniciante')"
        >
          {{ localBooking.classLevel || 'Iniciante' }}
        </span>
        <Tag
          :value="getStatusMeta(localBooking.status).label"
          :severity="getStatusMeta(localBooking.status).severity"
        />
      </div>
    </template>

    <div v-if="localBooking" class="form-grid">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <Message v-if="isCancelled" severity="warn" :closable="false">
        <div>
          <strong>Esta aula foi cancelada.</strong>
          <div v-if="localBooking.cancellationReason" style="margin-top: 0.2rem">
            Motivo: {{ localBooking.cancellationReason }}
          </div>
        </div>
      </Message>

      <Message
        v-else-if="isAuthenticated && isEnrolled"
        severity="success"
        :closable="false"
      >
        Você já está com vaga garantida nesta aula!
      </Message>

      <Message
        v-else-if="isFull && !isCompleted"
        severity="error"
        :closable="false"
      >
        Check-in encerrado: esta aula atingiu o limite máximo de
        {{ maxStudents }} alunos.
      </Message>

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
          <span>{{ formatDateLongPtBR(localBooking.date) }}</span>
        </div>
        <div
          v-if="localBooking.coachName"
          style="display: flex; align-items: center; gap: 0.5rem"
        >
          <i class="pi pi-user" style="color: var(--ocean-500)" />
          <span><strong>Professor:</strong> {{ localBooking.coachName }}</span>
        </div>
        <div
          v-if="localBooking.notes"
          style="display: flex; align-items: flex-start; gap: 0.5rem"
        >
          <i
            class="pi pi-info-circle"
            style="color: var(--ink-400); margin-top: 0.15rem"
          />
          <span>{{ localBooking.notes }}</span>
        </div>
      </div>

      <!-- Capacity Meter -->
      <div
        style="
          padding: 0.85rem 1rem;
          border-radius: 12px;
          background: var(--sand-50);
          border: 1px solid var(--border);
        "
      >
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 0.5rem;
          "
        >
          <span
            style="font-weight: 700; font-size: 0.85rem; color: var(--ink-900)"
          >
            Vagas da Aula
          </span>
          <span
            class="capacity-badge tabular-nums"
            :class="{ 'is-full': isFull }"
          >
            <i class="pi pi-users" style="font-size: 0.72rem" />
            {{ enrolledCount }} / {{ maxStudents }}
            <template v-if="isFull">· Check-in encerrado</template>
            <template v-else>
              · {{ remainingSpots }}
              {{ remainingSpots === 1 ? 'vaga livre' : 'vagas livres' }}
            </template>
          </span>
        </div>

        <div class="occupancy-track">
          <div
            class="occupancy-fill"
            :class="{ 'is-full': isFull }"
            :style="{ width: `${capacityPercent}%` }"
          />
        </div>

        <!-- Only authenticated users see student names; public visitors see count only -->
        <template v-if="isAuthenticated">
          <div
            v-if="localBooking.students && localBooking.students.length > 0"
            class="student-roster"
            style="margin-top: 0.75rem"
          >
            <span
              v-for="(student, idx) in localBooking.students"
              :key="student._id"
              class="student-roster-chip"
              :class="{ 'is-me': student._id === studentId }"
            >
              <span class="student-roster-index tabular-nums">
                {{ idx + 1 }}.
              </span>
              <span>
                {{ student.name }}
                <strong v-if="student._id === studentId">(Você)</strong>
              </span>
            </span>
          </div>
          <div
            v-else
            style="font-size: 0.8rem; color: var(--ink-500); margin-top: 0.6rem"
          >
            Nenhum aluno fez check-in ainda. Seja o primeiro a reservar!
          </div>
        </template>
        <div
          v-else
          style="font-size: 0.8rem; color: var(--ink-500); margin-top: 0.6rem"
        >
          Entre ou crie sua conta de aluno para reservar sua vaga nesta aula.
        </div>
      </div>
    </div>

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
        <Button
          type="button"
          label="Fechar"
          severity="secondary"
          outlined
          @click="emit('update:visible', false)"
        />

        <div v-if="localBooking && !isCancelled && !isCompleted">
          <template v-if="!isAuthenticated">
            <Button
              type="button"
              :label="
                isFull
                  ? 'Check-in Encerrado (16/16)'
                  : 'Entrar para reservar vaga'
              "
              :icon="isFull ? 'pi pi-lock' : 'pi pi-sign-in'"
              :disabled="isFull"
              @click="goToLogin"
            />
          </template>
          <template v-else>
            <Button
              v-if="isEnrolled"
              type="button"
              label="Cancelar minha vaga"
              icon="pi pi-times"
              severity="danger"
              outlined
              :loading="submitting"
              @click="handleCheckOut"
            />
            <Button
              v-else
              type="button"
              :label="
                isFull ? 'Check-in Encerrado (16/16)' : 'Reservar minha vaga'
              "
              :icon="isFull ? 'pi pi-lock' : 'pi pi-check-circle'"
              :disabled="isFull"
              :loading="submitting"
              @click="handleCheckIn"
            />
          </template>
        </div>
      </div>
    </template>
  </Dialog>
</template>
