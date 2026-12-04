<script setup lang="ts">
import { computed, onUnmounted, ref, watch } from 'vue';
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
  formatDateTimePtBR,
  getClassLevelStyle,
  getClassTypeStyle,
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
const nowMs = ref(Date.now());
let timerId: ReturnType<typeof setInterval> | null = null;

function stopTimer() {
  if (timerId !== null) {
    clearInterval(timerId);
    timerId = null;
  }
}

watch(
  () => [props.visible, props.booking] as const,
  ([open, booking]) => {
    stopTimer();
    if (open) {
      localBooking.value = booking;
      errorMessage.value = '';
      nowMs.value = Date.now();
      timerId = setInterval(() => {
        nowMs.value = Date.now();
      }, 5000);
    }
  },
  { immediate: true },
);

onUnmounted(() => {
  stopTimer();
});

const enrolledCount = computed(
  () =>
    localBooking.value?.enrolledCount ??
    localBooking.value?.students?.length ??
    0,
);
const waitlistEntries = computed(() => localBooking.value?.waitlist ?? []);
const waitlistCount = computed(
  () => localBooking.value?.waitlistCount ?? waitlistEntries.value.length,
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

const myWaitlistIndex = computed(() => {
  if (!studentId.value) return -1;
  return waitlistEntries.value.findIndex(
    (entry) => entry.student?._id === studentId.value,
  );
});

const isOnWaitlist = computed(() => myWaitlistIndex.value >= 0);

const myWaitlistPosition = computed(() =>
  myWaitlistIndex.value >= 0 ? myWaitlistIndex.value + 1 : 0,
);

const isCancelled = computed(
  () => localBooking.value?.status === 'cancelled',
);
const isCompleted = computed(
  () => localBooking.value?.status === 'completed',
);
const isFull = computed(() => enrolledCount.value >= maxStudents.value);

const checkinOpensAtDate = computed(() => {
  const raw = localBooking.value?.checkinOpensAt;
  if (!raw) return null;
  const parsed = new Date(raw);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
});

const isCheckinLocked = computed(() => {
  if (!checkinOpensAtDate.value) return false;
  return nowMs.value < checkinOpensAtDate.value.getTime();
});

const checkinOpensAtLabel = computed(() => {
  if (!checkinOpensAtDate.value) return '';
  return new Intl.DateTimeFormat('pt-BR', {
    timeZone: 'America/Sao_Paulo',
    day: '2-digit',
    month: '2-digit',
    year: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  }).format(checkinOpensAtDate.value);
});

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

async function handleJoinWaitlist() {
  if (!localBooking.value) return;
  errorMessage.value = '';
  submitting.value = true;
  try {
    const updated = await bookingsApi.joinWaitlist(localBooking.value._id);
    localBooking.value = updated;
    const pos =
      (updated.waitlist ?? []).findIndex(
        (e) => e.student?._id === studentId.value,
      ) + 1;
    toast.add({
      severity: 'info',
      summary: 'Você entrou na fila de espera!',
      detail:
        pos > 0
          ? `Você está em ${pos}º lugar. Se alguém sair, você entra automaticamente e recebe um e-mail.`
          : 'Se alguém sair, você entra automaticamente e recebe um e-mail.',
      life: 4200,
    });
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    submitting.value = false;
  }
}

async function handleLeaveWaitlist() {
  if (!localBooking.value) return;
  errorMessage.value = '';
  submitting.value = true;
  try {
    const updated = await bookingsApi.leaveWaitlist(localBooking.value._id);
    localBooking.value = updated;
    toast.add({
      severity: 'info',
      summary: 'Removido da fila de espera',
      detail: 'Você saiu da fila de espera desta aula.',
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
    :style="{ width: '36rem', maxWidth: '94vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
  >
    <template #header>
      <div v-if="localBooking" class="class-modal-header">
        <div class="class-modal-header-main">
          <span
            class="court-badge-num"
            :class="`court-${localBooking.court?.number ?? 1}`"
            style="width: 28px; height: 28px; font-size: 0.8rem; flex-shrink: 0"
          >
            Q{{ localBooking.court?.number }}
          </span>
          <span class="class-modal-header-title">
            <span>{{ localBooking.court?.name }}</span>
            <span style="color: var(--ink-400)">·</span>
            <span class="time-range-nowrap">
              {{ localBooking.startTime }} – {{ localBooking.endTime }}
            </span>
          </span>
        </div>
        <div class="class-modal-header-pills">
          <span
            class="level-pill"
            :style="getClassTypeStyle(localBooking.classType || 'Aula')"
          >
            {{ localBooking.classType || 'Aula' }}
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
          <span
            v-if="isAuthenticated && isEnrolled && !isCancelled"
            class="class-enrolled-pill"
          >
            Inscrito ✓
          </span>
        </div>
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
        v-else-if="!(isAuthenticated && isEnrolled) && isCheckinLocked && !isCompleted"
        severity="warn"
        :closable="false"
      >
        <div>
          <strong>Check-in ainda não liberado.</strong>
          <div style="font-size: 0.82rem; margin-top: 0.2rem">
            As inscrições para esta aula serão liberadas automaticamente em
            <strong class="tabular-nums">{{ checkinOpensAtLabel }}</strong>
            (horário de Brasília).
          </div>
        </div>
      </Message>

      <Message
        v-else-if="!(isAuthenticated && isEnrolled) && isAuthenticated && isOnWaitlist"
        severity="info"
        :closable="false"
      >
        <div>
          <strong>
            Você está em {{ myWaitlistPosition }}º lugar na fila de espera.
          </strong>
          <div style="font-size: 0.82rem; margin-top: 0.2rem">
            Assim que uma vaga abrir, você entra automaticamente na aula e
            recebe uma notificação por e-mail.
          </div>
        </div>
      </Message>

      <Message
        v-else-if="!(isAuthenticated && isEnrolled) && isFull && !isCompleted"
        severity="warn"
        :closable="false"
      >
        <div>
          <strong>Turma lotada ({{ maxStudents }}/{{ maxStudents }}).</strong>
          <div style="font-size: 0.82rem; margin-top: 0.2rem">
            <template v-if="isAuthenticated">
              Entre na fila de espera por ordem de chegada — se alguém sair,
              você entra automaticamente e é avisado por e-mail.
            </template>
            <template v-else>
              Entre ou crie sua conta de aluno para entrar na fila de espera.
            </template>
          </div>
        </div>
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
            gap: 0.5rem;
            flex-wrap: wrap;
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
            <template v-if="isFull">· Lotada</template>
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
            <div
              v-for="(student, idx) in localBooking.students"
              :key="student._id"
              class="student-roster-chip"
              :class="{ 'is-me': student._id === studentId }"
            >
              <span class="student-roster-index tabular-nums">
                {{ idx + 1 }}.
              </span>
              <span class="student-roster-name">
                {{ student.name }}
                <strong v-if="student._id === studentId">(Você)</strong>
              </span>
            </div>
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
          Entre ou crie sua conta de aluno para reservar sua vaga ou entrar na
          fila de espera.
        </div>
      </div>

      <!-- Waitlist Section (shown whenever waitlist has people or class is full) -->
      <div
        v-if="waitlistCount > 0 || (isFull && !isCancelled && !isCompleted)"
        class="waitlist-box"
      >
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            margin-bottom: 0.45rem;
            gap: 0.5rem;
            flex-wrap: wrap;
          "
        >
          <span style="font-weight: 700; font-size: 0.84rem; color: var(--ink-900)">
            <i class="pi pi-clock" style="color: #b55200; margin-right: 0.3rem" />
            Fila de Espera (por ordem de chegada)
          </span>
          <span class="waitlist-count-pill tabular-nums">
            {{ waitlistCount }}
            {{ waitlistCount === 1 ? 'na fila' : 'na fila' }}
          </span>
        </div>

        <template v-if="isAuthenticated">
          <div v-if="waitlistEntries.length > 0" class="waitlist-list">
            <div
              v-for="(entry, idx) in waitlistEntries"
              :key="entry.student?._id ?? idx"
              class="waitlist-row"
              :class="{ 'is-me': entry.student?._id === studentId }"
            >
              <div style="display: flex; align-items: baseline; gap: 0.45rem">
                <span class="waitlist-pos tabular-nums">{{ idx + 1 }}º</span>
                <span style="font-weight: 600">
                  {{ entry.student?.name ?? 'Aluno' }}
                  <strong v-if="entry.student?._id === studentId">(Você)</strong>
                </span>
              </div>
              <span class="tabular-nums" style="font-size: 0.74rem; color: var(--ink-500)">
                {{ formatDateTimePtBR(entry.joinedAt) }}
              </span>
            </div>
          </div>
          <div v-else style="font-size: 0.8rem; color: var(--ink-500)">
            Ninguém na fila ainda — você será o 1º da lista!
          </div>
        </template>
        <div v-else style="font-size: 0.8rem; color: var(--ink-500)">
          {{
            waitlistCount === 0
              ? 'Fila de espera aberta (nenhum aluno aguardando ainda).'
              : `${waitlistCount} ${waitlistCount === 1 ? 'aluno aguardando' : 'alunos aguardando'} na fila de espera.`
          }}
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
          flex-wrap: wrap;
        "
      >
        <template
          v-if="
            localBooking &&
            !isCancelled &&
            !isCompleted &&
            isAuthenticated &&
            (isEnrolled || isOnWaitlist)
          "
        >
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
            label="Sair da fila de espera"
            icon="pi pi-times"
            severity="warn"
            outlined
            :loading="submitting"
            @click="handleLeaveWaitlist"
          />
          <Button
            type="button"
            label="Fechar"
            severity="secondary"
            outlined
            @click="emit('update:visible', false)"
          />
        </template>

        <template v-else>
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
                  isCheckinLocked
                    ? `Check-in abre em ${checkinOpensAtLabel}`
                    : isFull
                      ? 'Entrar para fila de espera'
                      : 'Entrar para reservar vaga'
                "
                :icon="isCheckinLocked ? 'pi pi-lock' : 'pi pi-sign-in'"
                :disabled="isCheckinLocked"
                @click="goToLogin"
              />
            </template>
            <template v-else>
              <Button
                v-if="isCheckinLocked"
                type="button"
                :label="`Libera em ${checkinOpensAtLabel}`"
                icon="pi pi-lock"
                severity="secondary"
                disabled
              />
              <Button
                v-else-if="isFull"
                type="button"
                :label="`Entrar na fila de espera (${waitlistCount + 1}º lugar)`"
                icon="pi pi-clock"
                severity="warn"
                :loading="submitting"
                @click="handleJoinWaitlist"
              />
              <Button
                v-else
                type="button"
                label="Reservar minha vaga"
                icon="pi pi-check-circle"
                :loading="submitting"
                @click="handleCheckIn"
              />
            </template>
          </div>
        </template>
      </div>
    </template>
  </Dialog>
</template>
