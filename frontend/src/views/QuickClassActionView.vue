<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { bookingsApi, extractErrorMessage } from '../services/api';
import type { QuickClassActionState } from '../types';
import {
  formatBrasiliaDateTimeShort,
  formatDateLongPtBR,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
} from '../utils/date';

const route = useRoute();
const router = useRouter();
const toast = useToast();
const confirm = useConfirm();

const token = shallowRef('');
const loading = shallowRef(true);
const submitting = shallowRef(false);
const errorMessage = shallowRef('');
const classState = shallowRef<QuickClassActionState | null>(null);

const isFull = computed(() => {
  if (!classState.value) return false;
  return classState.value.enrolledCount >= classState.value.maxStudents;
});

const spotsFree = computed(() => {
  if (!classState.value) return 0;
  return Math.max(
    0,
    classState.value.maxStudents - classState.value.enrolledCount,
  );
});

const canEnroll = computed(() => {
  const s = classState.value;
  if (!s || !s.studentActive || s.levelRestricted) return false;
  if (s.status === 'cancelled' || s.status === 'completed') return false;
  if (!s.isCheckinOpen || s.isEnrolled || isFull.value) return false;
  return true;
});

const canJoinWaitlist = computed(() => {
  const s = classState.value;
  if (!s || !s.studentActive || s.levelRestricted) return false;
  if (s.status === 'cancelled' || s.status === 'completed') return false;
  if (!s.isCheckinOpen || s.isEnrolled || s.waitlistPosition > 0 || !isFull.value) {
    return false;
  }
  return true;
});

const canLeaveClass = computed(() => {
  const s = classState.value;
  if (!s || !s.isEnrolled) return false;
  return s.status !== 'completed';
});

const canLeaveWaitlist = computed(() => {
  const s = classState.value;
  if (!s || s.waitlistPosition <= 0) return false;
  return s.status !== 'completed';
});

function captureAndScrubToken(): string {
  const queryToken = typeof route.query.t === 'string' ? route.query.t.trim() : '';
  if (queryToken) {
    token.value = queryToken;
    // Remove o token da barra de endereço após capturar em memória
    const url = new URL(window.location.href);
    url.searchParams.delete('t');
    window.history.replaceState({}, document.title, url.pathname + url.search + url.hash);
  }
  return token.value;
}

async function fetchState() {
  if (!token.value) {
    loading.value = false;
    errorMessage.value =
      'Link inválido ou incompleto. Abra o link mais recente recebido no WhatsApp ou acesse sua conta na grade.';
    return;
  }

  loading.value = true;
  errorMessage.value = '';
  try {
    classState.value = await bookingsApi.getQuickActionState(token.value);
  } catch (err) {
    classState.value = null;
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function runAction(
  fn: (t: string) => Promise<QuickClassActionState>,
  successTitle: string,
  successDetail: string,
  severity: 'success' | 'info' = 'success',
) {
  if (!token.value || submitting.value) return;
  submitting.value = true;
  errorMessage.value = '';
  try {
    classState.value = await fn(token.value);
    toast.add({
      severity,
      summary: successTitle,
      detail: successDetail,
      life: 3500,
    });
  } catch (err) {
    const msg = extractErrorMessage(err);
    errorMessage.value = msg;
    toast.add({
      severity: 'error',
      summary: 'Não foi possível concluir',
      detail: msg,
      life: 4500,
    });
    // Recarrega estado atualizado em caso de conflito/concorrência
    await fetchState();
  } finally {
    submitting.value = false;
  }
}

function handleCheckIn() {
  void runAction(
    bookingsApi.quickActionCheckIn,
    'Vaga confirmada!',
    'Seu nome foi adicionado à lista da aula.',
    'success',
  );
}

function handleJoinWaitlist() {
  void runAction(
    bookingsApi.quickActionJoinWaitlist,
    'Você entrou na fila de espera',
    'Avisaremos caso abra uma vaga.',
    'info',
  );
}

function handleLeaveWaitlist() {
  void runAction(
    bookingsApi.quickActionLeaveWaitlist,
    'Removido da fila',
    'Você saiu da fila de espera desta aula.',
    'info',
  );
}

function confirmCheckOut() {
  if (!classState.value) return;
  confirm.require({
    message: `Deseja retirar sua vaga da aula de ${formatDateLongPtBR(classState.value.date)} (${classState.value.startTime}–${classState.value.endTime})? Se houver alguém na fila de espera, a vaga será liberada automaticamente.`,
    header: 'Retirar minha vaga',
    icon: 'pi pi-exclamation-triangle',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Sim, retirar vaga',
      severity: 'danger',
    },
    accept: () => {
      void runAction(
        bookingsApi.quickActionCheckOut,
        'Vaga retirada',
        'Seu nome foi removido da lista desta aula.',
        'info',
      );
    },
  });
}

onMounted(() => {
  captureAndScrubToken();
  void fetchState();
});
</script>

<template>
  <section class="quick-action-page">
    <div class="quick-action-card surface-card">
      <header class="quick-action-header">
        <div class="quick-action-brand">
          <i class="pi pi-bolt" aria-hidden="true" />
          <span>Ação rápida pelo WhatsApp</span>
        </div>
        <h1 class="quick-action-title">Gerenciar Vaga na Aula</h1>
      </header>

      <div v-if="loading" class="quick-action-loading">
        <Skeleton height="2rem" border-radius="8px" />
        <Skeleton height="6rem" border-radius="10px" />
        <Skeleton height="2.75rem" border-radius="8px" />
      </div>

      <template v-else>
        <Message
          v-if="errorMessage"
          severity="error"
          :closable="false"
          class="quick-action-alert"
        >
          {{ errorMessage }}
        </Message>

        <template v-if="classState">
          <div class="quick-student-greeting">
            <span>Olá, <strong>{{ classState.studentName }}</strong>!</span>
            <Tag
              v-if="classState.isEnrolled"
              value="Você está inscrito(a)"
              severity="success"
              icon="pi pi-check-circle"
            />
            <Tag
              v-else-if="classState.waitlistPosition > 0"
              :value="`Na fila de espera (#${classState.waitlistPosition})`"
              severity="warn"
              icon="pi pi-clock"
            />
            <Tag
              v-else
              value="Não inscrito(a)"
              severity="secondary"
            />
          </div>

          <div class="quick-class-details">
            <div class="quick-badges-row">
              <Tag
                :value="getStatusMeta(classState.status).label"
                :severity="getStatusMeta(classState.status).severity"
              />
              <span
                class="level-pill"
                :style="getClassTypeStyle(classState.classType)"
              >
                {{ classState.classType }}
              </span>
              <span
                class="level-pill"
                :style="getClassLevelStyle(classState.classLevel)"
              >
                {{ classState.classLevel }}
              </span>
            </div>

            <div class="quick-detail-list">
              <div class="quick-detail-item">
                <i class="pi pi-map-marker" aria-hidden="true" />
                <span>
                  <strong>Quadra {{ classState.court.number }}:</strong>
                  {{ classState.court.name }}
                </span>
              </div>
              <div class="quick-detail-item">
                <i class="pi pi-calendar" aria-hidden="true" />
                <span>{{ formatDateLongPtBR(classState.date) }}</span>
              </div>
              <div class="quick-detail-item">
                <i class="pi pi-clock" aria-hidden="true" />
                <span class="tabular-nums">
                  {{ classState.startTime }} – {{ classState.endTime }}
                </span>
              </div>
              <div v-if="classState.coachName" class="quick-detail-item">
                <i class="pi pi-user" aria-hidden="true" />
                <span>Professor(a): {{ classState.coachName }}</span>
              </div>
              <div class="quick-detail-item">
                <i class="pi pi-users" aria-hidden="true" />
                <span class="tabular-nums">
                  <strong>{{ classState.enrolledCount }} / {{ classState.maxStudents }}</strong>
                  alunos
                  <template v-if="classState.status !== 'cancelled'">
                    ·
                    {{
                      isFull
                        ? `Turma lotada (${classState.waitlistCount} na fila)`
                        : `${spotsFree} ${spotsFree === 1 ? 'vaga disponível' : 'vagas disponíveis'}`
                    }}
                  </template>
                </span>
              </div>
            </div>
          </div>

          <Message
            v-if="classState.status === 'cancelled'"
            severity="error"
            :closable="false"
            class="quick-action-alert"
          >
            Esta aula foi cancelada<template v-if="classState.cancellationReason">
              : {{ classState.cancellationReason }}
            </template>.
          </Message>
          <Message
            v-else-if="classState.status === 'completed'"
            severity="info"
            :closable="false"
            class="quick-action-alert"
          >
            Esta aula já foi concluída e não aceita mais alterações.
          </Message>
          <Message
            v-else-if="!classState.isCheckinOpen && classState.checkinOpensAt"
            severity="warn"
            :closable="false"
            class="quick-action-alert"
          >
            O check-in desta aula abre em
            {{ formatBrasiliaDateTimeShort(classState.checkinOpensAt) }}.
          </Message>
          <Message
            v-else-if="!classState.studentActive"
            severity="warn"
            :closable="false"
            class="quick-action-alert"
          >
            Seu cadastro de aluno está inativo. Entre em contato com a recepção.
          </Message>
          <Message
            v-else-if="
              classState.levelRestricted &&
              !classState.isEnrolled &&
              classState.waitlistPosition === 0
            "
            severity="warn"
            :closable="false"
            class="quick-action-alert"
          >
            Alunos de nível
            <strong>{{ classState.studentLevel || 'Iniciante' }}</strong> não
            podem se inscrever por conta própria em aulas de nível
            <strong>{{ classState.classLevel }}</strong>. Solicite à recepção,
            professor ou administrador.
          </Message>

          <div class="quick-actions-stack">
            <Button
              v-if="canEnroll"
              id="btn-quick-checkin"
              label="Confirmar minha vaga"
              icon="pi pi-check"
              severity="success"
              size="large"
              :loading="submitting"
              @click="handleCheckIn"
            />
            <Button
              v-if="canJoinWaitlist"
              id="btn-quick-waitlist-join"
              label="Entrar na fila de espera"
              icon="pi pi-clock"
              severity="warn"
              size="large"
              :loading="submitting"
              @click="handleJoinWaitlist"
            />
            <Button
              v-if="canLeaveClass"
              id="btn-quick-checkout"
              label="Retirar minha vaga (Sair da aula)"
              icon="pi pi-sign-out"
              severity="danger"
              outlined
              size="large"
              :loading="submitting"
              @click="confirmCheckOut"
            />
            <Button
              v-if="canLeaveWaitlist"
              id="btn-quick-waitlist-leave"
              label="Sair da fila de espera"
              icon="pi pi-times"
              severity="secondary"
              outlined
              size="large"
              :loading="submitting"
              @click="handleLeaveWaitlist"
            />
          </div>
        </template>

        <footer class="quick-action-footer">
          <Button
            v-if="token"
            label="Atualizar status"
            icon="pi pi-refresh"
            severity="secondary"
            text
            size="small"
            :loading="loading"
            @click="fetchState"
          />
          <Button
            label="Ir para a Grade"
            icon="pi pi-calendar"
            severity="secondary"
            outlined
            size="small"
            @click="router.push({ name: 'schedule' })"
          />
        </footer>
      </template>
    </div>
  </section>
</template>

<style scoped>
.quick-action-page {
  min-height: calc(100dvh - 180px);
  display: flex;
  align-items: flex-start;
  justify-content: center;
  padding: 1.5rem 1rem 3rem;
}

.quick-action-card {
  width: 100%;
  max-width: 520px;
  padding: 1.5rem;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.quick-action-header {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.quick-action-brand {
  display: inline-flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--accent, #d9622b);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.quick-action-title {
  margin: 0;
  font-size: 1.35rem;
  color: var(--ink-900);
}

.quick-action-loading {
  display: grid;
  gap: 0.75rem;
}

.quick-student-greeting {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
  font-size: 0.96rem;
  color: var(--ink-800);
}

.quick-class-details {
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 1rem;
  background: var(--sand-50);
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.quick-badges-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.quick-detail-list {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  font-size: 0.9rem;
  color: var(--ink-700);
}

.quick-detail-item {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.quick-detail-item .pi {
  color: var(--ink-500);
  font-size: 0.9rem;
  flex-shrink: 0;
}

.quick-actions-stack {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.quick-action-alert {
  margin: 0;
}

.quick-action-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
  padding-top: 0.5rem;
  border-top: 1px solid var(--border);
}
</style>
