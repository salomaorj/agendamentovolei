<script setup lang="ts">
import { computed } from 'vue';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import type { StudentParq } from '../../types';
import { formatBrasiliaDateTimeFull } from '../../utils/date';
import {
  formatBirthDateBR,
  getCurrentBrasiliaYear,
  PARQ_DECLARATION_TEXT,
  PARQ_HEALTH_QUESTIONS,
  resolveParqYear,
} from '../../utils/parq';

const {
  parq,
  cpfHidden = false,
  studentName = '',
  currentYear,
  isArchived = false,
} = defineProps<{
  parq: StudentParq | null;
  cpfHidden?: boolean;
  studentName?: string;
  currentYear?: number;
  isArchived?: boolean;
}>();

const effectiveYear = computed(() => currentYear ?? getCurrentBrasiliaYear());
const parqYear = computed(() => (parq ? resolveParqYear(parq) : null));
const isExpired = computed(
  () =>
    !isArchived &&
    parqYear.value !== null &&
    parqYear.value < effectiveYear.value,
);
</script>

<template>
  <div v-if="!parq" class="empty-state parq-empty">
    <i class="pi pi-heart" aria-hidden="true" />
    <div>
      <strong>PAR-Q pendente</strong>
      <p class="parq-empty-text">
        {{
          studentName
            ? `${studentName} ainda não preencheu o formulário PAR-Q.`
            : 'Este aluno ainda não preencheu o formulário PAR-Q.'
        }}
      </p>
    </div>
  </div>

  <div v-else class="parq-summary">
    <div class="parq-summary-status">
      <div class="parq-summary-tags">
        <Tag
          v-if="parqYear !== null"
          :value="`PAR-Q ${parqYear}`"
          severity="info"
        />
        <Tag
          v-if="isArchived"
          value="Histórico arquivado"
          severity="secondary"
          icon="pi pi-history"
        />
        <Tag
          v-else-if="isExpired"
          value="Vencido — renovar"
          severity="warn"
          icon="pi pi-refresh"
        />
        <Tag
          v-if="parq.hasMedicalRisk"
          value="Atenção médica"
          severity="warn"
          icon="pi pi-exclamation-triangle"
        />
        <Tag
          v-else
          value="Sem alerta médico"
          severity="success"
          icon="pi pi-check-circle"
        />
      </div>
      <span class="parq-submitted-at tabular-nums">
        Preenchido em {{ formatBrasiliaDateTimeFull(parq.submittedAt) }}
      </span>
    </div>

    <Message v-if="isArchived" severity="secondary" :closable="false">
      Este é um registro histórico arquivado de um preenchimento anterior.
    </Message>

    <Message v-if="parq.hasMedicalRisk" severity="warn" :closable="false">
      Este aluno respondeu "Sim" em uma ou mais perguntas de saúde. Recomenda-se
      atenção e confirmação de avaliação médica.
    </Message>

    <div class="parq-block">
      <h4 class="parq-block-title">Dados pessoais e emergência</h4>
      <div class="profile-info-list">
        <div class="profile-info-row">
          <span class="profile-info-label">Nome completo</span>
          <span class="profile-info-value">{{ parq.fullName }}</span>
        </div>
        <div class="profile-info-row">
          <span class="profile-info-label">Telefone</span>
          <span class="profile-info-value tabular-nums">{{ parq.phone }}</span>
        </div>
        <div class="profile-info-row">
          <span class="profile-info-label">CPF</span>
          <span v-if="parq.cpf" class="profile-info-value tabular-nums">
            {{ parq.cpf }}
          </span>
          <span v-else-if="cpfHidden" class="profile-info-value parq-restricted">
            Restrito ao Administrador
          </span>
          <span v-else class="profile-info-value parq-restricted">
            Não informado
          </span>
        </div>
        <div class="profile-info-row">
          <span class="profile-info-label">Data de nascimento</span>
          <span class="profile-info-value tabular-nums">
            {{ formatBirthDateBR(parq.birthDate) }}
          </span>
        </div>
        <div class="profile-info-row">
          <span class="profile-info-label">Menor de idade</span>
          <span class="profile-info-value">
            <Tag
              :value="parq.isMinor ? 'Sim' : 'Não'"
              :severity="parq.isMinor ? 'info' : 'secondary'"
            />
          </span>
        </div>
        <div class="profile-info-row">
          <span class="profile-info-label">Contato de emergência</span>
          <span class="profile-info-value">{{ parq.emergencyContactName }}</span>
        </div>
        <div class="profile-info-row">
          <span class="profile-info-label">Telefone de emergência</span>
          <span class="profile-info-value tabular-nums">
            {{ parq.emergencyContactPhone }}
          </span>
        </div>
      </div>
    </div>

    <div class="parq-block">
      <h4 class="parq-block-title">Respostas de saúde (PAR-Q)</h4>
      <ol class="parq-answers-list">
        <li
          v-for="question in PARQ_HEALTH_QUESTIONS"
          :key="question.key"
          class="parq-answer-item"
          :class="{ 'is-risk': parq[question.key] }"
        >
          <span class="parq-answer-label">{{ question.label }}</span>
          <Tag
            :value="parq[question.key] ? 'Sim' : 'Não'"
            :severity="parq[question.key] ? 'warn' : 'secondary'"
          />
        </li>
      </ol>
    </div>

    <div class="parq-block">
      <div class="parq-term-head">
        <h4 class="parq-block-title">Declaração final</h4>
        <Tag
          :value="parq.declarationAccepted ? 'CONCORDO' : 'NÃO CONCORDO'"
          :severity="parq.declarationAccepted ? 'success' : 'danger'"
        />
      </div>
      <p class="parq-term-text is-strong">{{ PARQ_DECLARATION_TEXT }}</p>
    </div>
  </div>
</template>

<style scoped>
.parq-empty {
  padding: 1.75rem 1rem;
  text-align: center;
}

.parq-empty-text {
  margin: 0.25rem 0 0;
  font-size: 0.85rem;
  color: var(--ink-500);
}

.parq-summary {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.parq-summary-status {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.6rem;
  flex-wrap: wrap;
}

.parq-summary-tags {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.parq-submitted-at {
  font-size: 0.76rem;
  color: var(--ink-500);
}

.parq-block {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  padding: 0.85rem 0.95rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--sand-50, #faf9f6);
}

.parq-block-title {
  margin: 0;
  font-size: 0.88rem;
  font-weight: 800;
  color: var(--ink-900);
}

.parq-restricted {
  color: var(--ink-500);
  font-style: italic;
  font-size: 0.8rem;
}

.parq-answers-list {
  margin: 0;
  padding-left: 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.parq-answer-item {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.5rem 0.65rem;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid var(--border);
  font-size: 0.8rem;
  line-height: 1.4;
  color: var(--ink-800);
}

.parq-answer-item.is-risk {
  border-color: #f59e0b;
  background: #fffbeb;
}

.parq-answer-label {
  flex: 1;
}

.parq-term-head {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.parq-term-text {
  margin: 0;
  font-size: 0.76rem;
  line-height: 1.5;
  color: var(--ink-600);
}

.parq-term-text.is-strong {
  font-weight: 600;
  color: var(--ink-700);
}
</style>
