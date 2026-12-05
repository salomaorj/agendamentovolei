<script setup lang="ts">
import { computed } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Skeleton from 'primevue/skeleton';
import Tag from 'primevue/tag';
import type { WhatsAppConnectionStatus } from '../../types';

interface StatusPresentation {
  label: string;
  severity: 'success' | 'warn' | 'danger' | 'secondary';
  icon: string;
  headline: string;
  description: string;
  bannerClass: string;
}

const REQUIRED_ENV_VARS = [
  {
    name: 'EVOLUTION_API_URL',
    description: 'URL base da sua instância da Evolution API (ex: https://api.seudominio.com.br)',
  },
  {
    name: 'EVOLUTION_API_KEY',
    description: 'Chave global ou token da instância gerado na Evolution API',
  },
  {
    name: 'EVOLUTION_INSTANCE_NAME',
    description: 'Nome exato da instância conectada ao WhatsApp',
  },
  {
    name: 'EVOLUTION_DEFAULT_COUNTRY_CODE',
    description: 'Código DDI padrão (opcional, padrão: 55 para Brasil)',
  },
] as const;

const { status, loading, loadError, lastCheckedAt } = defineProps<{
  status: WhatsAppConnectionStatus | null;
  loading: boolean;
  loadError: string;
  lastCheckedAt: string;
}>();

const emit = defineEmits<{
  refresh: [];
}>();

const statusMeta = computed<StatusPresentation>(() => {
  if (!status) {
    return {
      label: 'Indisponível',
      severity: 'secondary',
      icon: 'pi pi-question-circle',
      headline: 'Status ainda não consultado',
      description: 'Clique em atualizar para verificar a conexão com a Evolution API.',
      bannerClass: 'status-banner-neutral',
    };
  }

  if (!status.configured) {
    return {
      label: 'Não configurado',
      severity: 'warn',
      icon: 'pi pi-sliders-h',
      headline: 'Variáveis de ambiente pendentes',
      description:
        'Configure as variáveis da Evolution API no Coolify para habilitar o envio automático de mensagens.',
      bannerClass: 'status-banner-warn',
    };
  }

  if (status.connected) {
    return {
      label: 'Conectado',
      severity: 'success',
      icon: 'pi pi-check-circle',
      headline: 'WhatsApp ativo e pronto para envio',
      description:
        'A instância da Evolution API está aberta (open). Alunos promovidos da fila de espera receberão o aviso automaticamente.',
      bannerClass: 'status-banner-success',
    };
  }

  if (status.state === 'connecting') {
    return {
      label: 'Conectando',
      severity: 'warn',
      icon: 'pi pi-spin pi-spinner',
      headline: 'Aguardando pareamento do WhatsApp',
      description:
        'A instância está em processo de conexão. Escaneie o QR Code no painel da Evolution API e clique em atualizar.',
      bannerClass: 'status-banner-warn',
    };
  }

  if (status.state === 'unreachable' || status.state.startsWith('http_')) {
    return {
      label: 'Falha de comunicação',
      severity: 'danger',
      icon: 'pi pi-exclamation-triangle',
      headline: 'Não foi possível comunicar com a Evolution API',
      description:
        'Verifique a URL, a API Key, o nome da instância e se o servidor da Evolution API está acessível a partir do backend.',
      bannerClass: 'status-banner-danger',
    };
  }

  return {
    label: 'Desconectado',
    severity: 'danger',
    icon: 'pi pi-times-circle',
    headline: 'Instância desconectada do WhatsApp',
    description:
      'A Evolution API respondeu, mas o aparelho não está conectado. Reconecte a sessão no painel da Evolution API.',
    bannerClass: 'status-banner-danger',
  };
});

const rawStateLabel = computed(() => {
  if (!status) return '—';
  switch (status.state) {
    case 'open':
      return 'open (conectado)';
    case 'close':
      return 'close (desconectado)';
    case 'connecting':
      return 'connecting (pareando)';
    case 'unconfigured':
      return 'unconfigured';
    case 'unreachable':
      return 'unreachable';
    default:
      return status.state || 'unknown';
  }
});
</script>

<template>
  <article class="surface-card wa-card">
    <div class="wa-card-header">
      <div class="wa-card-title-group">
        <div class="wa-card-icon wa-card-icon-status" aria-hidden="true">
          <i class="pi pi-whatsapp" />
        </div>
        <div>
          <h2 class="wa-card-title">Status da Conexão</h2>
          <p class="wa-card-subtitle">
            Diagnóstico em tempo real da instância Evolution API
          </p>
        </div>
      </div>

      <Button
        id="btn-refresh-whatsapp-status"
        label="Atualizar"
        icon="pi pi-refresh"
        severity="secondary"
        outlined
        size="small"
        :loading="loading"
        @click="emit('refresh')"
      />
    </div>

    <div v-if="loading && !status" class="wa-skeleton-stack">
      <Skeleton height="5.5rem" borderRadius="12px" />
      <div class="wa-meta-grid">
        <Skeleton height="4rem" borderRadius="10px" />
        <Skeleton height="4rem" borderRadius="10px" />
        <Skeleton height="4rem" borderRadius="10px" />
      </div>
    </div>

    <template v-else>
      <Message
        v-if="loadError"
        severity="error"
        :closable="false"
        class="wa-inline-message"
      >
        {{ loadError }}
      </Message>

      <div class="status-banner" :class="statusMeta.bannerClass">
        <div class="status-banner-top">
          <div class="status-banner-title-wrap">
            <i :class="statusMeta.icon" class="status-banner-icon" />
            <span class="status-banner-headline">{{ statusMeta.headline }}</span>
          </div>
          <Tag :value="statusMeta.label" :severity="statusMeta.severity" />
        </div>
        <p class="status-banner-desc">{{ statusMeta.description }}</p>
      </div>

      <div class="wa-meta-grid">
        <div class="wa-meta-item">
          <span class="wa-meta-label">Instância</span>
          <span class="wa-meta-value">
            {{ status?.instanceName || 'Não definida' }}
          </span>
        </div>

        <div class="wa-meta-item">
          <span class="wa-meta-label">Estado retornado</span>
          <span class="wa-meta-value wa-meta-mono">{{ rawStateLabel }}</span>
        </div>

        <div class="wa-meta-item">
          <span class="wa-meta-label">Última verificação</span>
          <span class="wa-meta-value tabular-nums">
            {{ lastCheckedAt || '—' }}
          </span>
        </div>
      </div>

      <Message
        v-if="status?.error"
        severity="error"
        :closable="false"
        class="wa-inline-message"
      >
        <span class="wa-error-detail">
          <strong>Detalhe retornado pela Evolution API:</strong>
          {{ status.error }}
        </span>
      </Message>

      <div v-if="status && !status.configured" class="env-guide">
        <div class="env-guide-heading">
          <i class="pi pi-cog env-guide-icon" />
          <span>Variáveis necessárias no Coolify</span>
        </div>
        <ul class="env-guide-list">
          <li
            v-for="envVar in REQUIRED_ENV_VARS"
            :key="envVar.name"
            class="env-guide-item"
          >
            <code class="env-var-code">{{ envVar.name }}</code>
            <span class="env-var-desc">{{ envVar.description }}</span>
          </li>
        </ul>
      </div>
    </template>
  </article>
</template>

<style scoped>
.wa-card {
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.wa-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.wa-card-title-group {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}

.wa-card-icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  font-size: 1.2rem;
  flex-shrink: 0;
}

.wa-card-icon-status {
  background: #dcfce7;
  color: #15803d;
}

.wa-card-title {
  font-size: 1.08rem;
  font-weight: 800;
  color: var(--ink-900);
}

.wa-card-subtitle {
  margin: 0.15rem 0 0;
  font-size: 0.82rem;
  color: var(--ink-500);
}

.wa-skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.wa-inline-message {
  margin: 0;
}

.status-banner {
  border-radius: var(--radius-md);
  padding: 1rem 1.1rem;
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.status-banner-success {
  background: #f0fdf4;
  border-color: #bbf7d0;
  color: #166534;
}

.status-banner-warn {
  background: #fffbeb;
  border-color: #fde68a;
  color: #92400e;
}

.status-banner-danger {
  background: #fef2f2;
  border-color: #fecaca;
  color: #991b1b;
}

.status-banner-neutral {
  background: var(--sand-50);
  border-color: var(--border);
  color: var(--ink-700);
}

.status-banner-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.status-banner-title-wrap {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.status-banner-icon {
  font-size: 1rem;
}

.status-banner-headline {
  font-weight: 700;
  font-size: 0.94rem;
}

.status-banner-desc {
  margin: 0;
  font-size: 0.84rem;
  line-height: 1.5;
  opacity: 0.92;
}

.wa-meta-grid {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.75rem;
}

.wa-meta-item {
  background: var(--sand-50);
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0.75rem 0.85rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  min-width: 0;
}

.wa-meta-label {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--ink-500);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.wa-meta-value {
  font-size: 0.88rem;
  font-weight: 700;
  color: var(--ink-900);
  overflow: hidden;
  text-overflow: ellipsis;
  white-space: nowrap;
}

.wa-meta-mono {
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.82rem;
}

.wa-error-detail {
  font-size: 0.84rem;
  word-break: break-word;
}

.env-guide {
  background: var(--sand-50);
  border: 1px dashed var(--border-strong);
  border-radius: var(--radius-md);
  padding: 0.95rem 1.05rem;
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.env-guide-heading {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink-900);
}

.env-guide-icon {
  color: var(--sun-600);
}

.env-guide-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.env-guide-item {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.env-var-code {
  align-self: flex-start;
  font-family: ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-900);
  background: var(--surface);
  border: 1px solid var(--border);
  border-radius: 6px;
  padding: 0.12rem 0.45rem;
}

.env-var-desc {
  font-size: 0.8rem;
  color: var(--ink-500);
}

@media (max-width: 640px) {
  .wa-meta-grid {
    grid-template-columns: 1fr;
  }
}
</style>
