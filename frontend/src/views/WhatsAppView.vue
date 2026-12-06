<script setup lang="ts">
import { computed, onMounted, onUnmounted, shallowRef } from 'vue';
import { useToast } from 'primevue/usetoast';
import {
  extractErrorMessage,
  isRequestCanceled,
  whatsappApi,
  type WhatsAppDispatchLogEntry,
} from '../services/api';
import type { WhatsAppConnectionStatus } from '../types';
import WhatsAppStatusCard from '../components/whatsapp/WhatsAppStatusCard.vue';
import WhatsAppTestFormCard from '../components/whatsapp/WhatsAppTestFormCard.vue';

const TRIGGER_SCENARIOS = [
  {
    id: 'waitlist',
    icon: 'pi pi-arrow-up-right',
    title: 'Promoção da fila de espera',
    description:
      'Quando um aluno sai da lista de espera e entra na lista dos 16 alunos (por desistência, remoção ou promoção manual).',
  },
  {
    id: 'coach-changed',
    icon: 'pi pi-user-edit',
    title: 'Troca de professor',
    description:
      'Quando o professor responsável por uma aula ativa é alterado, os alunos inscritos são notificados.',
  },
  {
    id: 'class-cancelled',
    icon: 'pi pi-calendar-times',
    title: 'Aula cancelada',
    description:
      'Quando uma aula é cancelada ou removida pela administração, todos os alunos inscritos recebem o aviso com o motivo.',
  },
  {
    id: 'checkin-opened',
    icon: 'pi pi-bell',
    title: 'Aula liberada para check-in',
    description:
      'Quando o check-in de uma aula abre, alunos ativos do mesmo nível (ainda não inscritos) recebem o aviso.',
  },
  {
    id: 'enrollment-changed',
    icon: 'pi pi-users',
    title: 'Nome inserido ou retirado pela equipe',
    description:
      'Quando a equipe insere ou retira o nome de um aluno na aula (ações feitas pelo próprio aluno não disparam aviso).',
  },
] as const;

const toast = useToast();

const status = shallowRef<WhatsAppConnectionStatus | null>(null);
const loading = shallowRef(true);
const loadError = shallowRef('');
const lastCheckedAt = shallowRef('');
const dispatches = shallowRef<WhatsAppDispatchLogEntry[]>([]);

async function fetchDispatches() {
  try {
    dispatches.value = await whatsappApi.getDispatches();
  } catch {
    dispatches.value = [];
  }
}

const dtf = new Intl.DateTimeFormat('pt-BR', {
  dateStyle: 'short',
  timeStyle: 'medium',
});
const STATUS_LABEL = {
  sent: 'Enviado',
  failed: 'Falhou',
  not_configured: 'Não configurado',
} as const;

let statusController: AbortController | null = null;

const isConfigured = computed(() => Boolean(status.value?.configured));
const isConnected = computed(() => Boolean(status.value?.connected));

function formatCheckedTime(date: Date): string {
  return date.toLocaleTimeString('pt-BR', {
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
  });
}

async function fetchStatus(showFeedback = false) {
  statusController?.abort();
  const controller = new AbortController();
  statusController = controller;

  loading.value = true;
  loadError.value = '';

  try {
    const data = await whatsappApi.getStatus(controller.signal);
    if (controller.signal.aborted) return;

    status.value = data;
    lastCheckedAt.value = formatCheckedTime(new Date());

    if (showFeedback) {
      toast.add({
        severity: data.connected ? 'success' : 'info',
        summary: 'Status atualizado',
        detail: data.connected
          ? `Instância "${data.instanceName}" conectada.`
          : `Estado atual: ${data.state}.`,
        life: 3000,
      });
    }
  } catch (err) {
    if (isRequestCanceled(err)) return;
    const msg = extractErrorMessage(
      err,
      'Não foi possível consultar o status da integração com o WhatsApp.',
    );
    loadError.value = msg;
    toast.add({
      severity: 'error',
      summary: 'Erro ao consultar WhatsApp',
      detail: msg,
      life: 4000,
    });
  } finally {
    if (statusController === controller) {
      loading.value = false;
    }
  }
}

onMounted(() => {
  fetchStatus(false);
  fetchDispatches();
});

onUnmounted(() => {
  statusController?.abort();
  statusController = null;
});
</script>

<template>
  <section class="whatsapp-page">
    <div class="page-header">
      <div>
        <h1 class="page-title">Integração WhatsApp</h1>
        <p class="page-subtitle">
          Acompanhe a conexão com a Evolution API e envie mensagens de teste
          para validar os avisos automáticos da fila de espera.
        </p>
      </div>
    </div>

    <div class="wa-main-grid">
      <WhatsAppStatusCard
        :status="status"
        :loading="loading"
        :load-error="loadError"
        :last-checked-at="lastCheckedAt"
        @refresh="fetchStatus(true)"
      />

      <WhatsAppTestFormCard
        :configured="isConfigured"
        :connected="isConnected"
      />
    </div>

    <article class="surface-card wa-info-card">
      <div class="wa-section-heading">
        <i class="pi pi-history wa-section-icon" aria-hidden="true" />
        <h2 class="wa-section-title">Últimos envios (diagnóstico)</h2>
        <button
          type="button"
          class="p-button p-button-text p-button-sm"
          aria-label="Atualizar últimos envios"
          @click="fetchDispatches"
        >
          Atualizar
        </button>
      </div>
      <p v-if="dispatches.length === 0" class="wa-section-subtitle">
        Nenhum envio registrado desde o último deploy.
      </p>
      <ul v-else class="wa-dispatch-list">
        <li v-for="d in dispatches" :key="d.at + d.number + d.status">
          <strong>{{ STATUS_LABEL[d.status] }}</strong> ·
          {{ dtf.format(new Date(d.at)) }} · {{ d.number }} · {{ d.event }}
          <span v-if="d.detail"> — {{ d.detail }}</span>
        </li>
      </ul>
    </article>

    <article class="surface-card wa-info-card">
      <div class="wa-info-grid">
        <div class="wa-triggers-col">
          <div class="wa-section-heading">
            <i class="pi pi-bolt wa-section-icon" />
            <h2 class="wa-section-title">
              Quando o WhatsApp é disparado automaticamente
            </h2>
          </div>
          <p class="wa-section-subtitle">
            Os avisos abaixo são enviados automaticamente para o telefone
            cadastrado do aluno. Cada aluno pode ativar ou desativar
            individualmente essas notificações no painel
            <strong>Meu Perfil</strong>.
          </p>

          <ul class="wa-triggers-list">
            <li
              v-for="item in TRIGGER_SCENARIOS"
              :key="item.id"
              class="wa-trigger-item"
            >
              <div class="wa-trigger-icon" aria-hidden="true">
                <i :class="item.icon" />
              </div>
              <div class="wa-trigger-copy">
                <span class="wa-trigger-title">{{ item.title }}</span>
                <span class="wa-trigger-desc">{{ item.description }}</span>
              </div>
            </li>
          </ul>
        </div>

        <div class="wa-preview-col">
          <div class="wa-preview-header">
            <i class="pi pi-whatsapp wa-preview-header-icon" />
            <span>Prévia da mensagem enviada ao aluno</span>
          </div>

          <div class="wa-chat-canvas">
            <div class="wa-chat-bubble">
              <p class="wa-bubble-line wa-bubble-strong">
                🏐 Vaga confirmada na aula!
              </p>
              <p class="wa-bubble-line">Olá, <strong>Camila Ferreira</strong>!</p>
              <p class="wa-bubble-line">
                Boa notícia: abriu uma vaga na aula em que você estava na fila
                de espera e você entrou automaticamente na lista de alunos!
              </p>
              <div class="wa-bubble-details">
                <span>📍 <strong>Local:</strong> Escolinha Bernard de Vôlei - Arena Shopping Tijuca</span>
                <span>🏟️ <strong>Quadra:</strong> Quadra 1</span>
                <span>📅 <strong>Data:</strong> 15/06/2026</span>
                <span>⏰ <strong>Horário:</strong> 19:00 às 20:00</span>
                <span>⭐ <strong>Nível:</strong> Intermediário</span>
              </div>
              <p class="wa-bubble-line">
                Caso não possa comparecer, lembre-se de cancelar sua vaga no
                sistema para liberar o lugar para o próximo da fila.
              </p>
              <span class="wa-bubble-time tabular-nums">19:02 ✓✓</span>
            </div>
          </div>
        </div>
      </div>
    </article>
  </section>
</template>

<style scoped>
.wa-dispatch-list {
  margin: 0;
  padding-left: 1.1rem;
  font-size: 0.85rem;
  overflow-wrap: anywhere;
}

.whatsapp-page {
  display: flex;
  flex-direction: column;
  gap: 1.25rem;
}

.wa-main-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.25rem;
  align-items: start;
}

.wa-info-card {
  padding: 1.35rem;
}

.wa-info-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 1.5rem;
  align-items: stretch;
}

.wa-triggers-col {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.wa-section-heading {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.wa-section-icon {
  color: var(--sun-600);
  font-size: 1rem;
}

.wa-section-title {
  font-size: 1.04rem;
  font-weight: 800;
  color: var(--ink-900);
}

.wa-section-subtitle {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-500);
  line-height: 1.55;
}

.wa-triggers-list {
  margin: 0.25rem 0 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.wa-trigger-item {
  display: flex;
  align-items: flex-start;
  gap: 0.75rem;
  padding: 0.75rem 0.85rem;
  border-radius: 10px;
  background: var(--sand-50);
  border: 1px solid var(--border);
}

.wa-trigger-icon {
  width: 32px;
  height: 32px;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  color: var(--ocean-600);
  display: grid;
  place-items: center;
  flex-shrink: 0;
  font-size: 0.86rem;
}

.wa-trigger-copy {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.wa-trigger-title {
  font-size: 0.86rem;
  font-weight: 700;
  color: var(--ink-900);
}

.wa-trigger-desc {
  font-size: 0.8rem;
  color: var(--ink-500);
  line-height: 1.45;
}

.wa-preview-col {
  display: flex;
  flex-direction: column;
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid var(--border);
}

.wa-preview-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  padding: 0.75rem 1rem;
  background: #075e54;
  color: #ffffff;
  font-size: 0.84rem;
  font-weight: 700;
}

.wa-preview-header-icon {
  font-size: 1rem;
}

.wa-chat-canvas {
  flex: 1;
  background: #efeae2;
  padding: 1rem;
  display: flex;
  align-items: flex-start;
}

.wa-chat-bubble {
  background: #d9fdd3;
  color: #111b21;
  border-radius: 10px 10px 2px 10px;
  padding: 0.85rem 0.95rem 0.6rem;
  box-shadow: 0 1px 2px rgba(17, 27, 33, 0.12);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  font-size: 0.82rem;
  line-height: 1.48;
  width: 100%;
}

.wa-bubble-line {
  margin: 0;
}

.wa-bubble-strong {
  font-weight: 700;
  font-size: 0.86rem;
}

.wa-bubble-details {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
}

.wa-bubble-time {
  align-self: flex-end;
  font-size: 0.7rem;
  color: #54656f;
}

@media (max-width: 960px) {
  .wa-main-grid,
  .wa-info-grid {
    grid-template-columns: 1fr;
  }
}
</style>
