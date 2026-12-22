<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Skeleton from 'primevue/skeleton';
import Tag from 'primevue/tag';
import {
  extractErrorMessage,
  isRequestCanceled,
  studentsApi,
} from '../../services/api';
import type { Student, StudentParqViewerResponse } from '../../types';
import { formatBrasiliaDateTimeFull } from '../../utils/date';
import { resolveParqYear } from '../../utils/parq';
import StudentParqSummary from './StudentParqSummary.vue';

const visible = defineModel<boolean>('visible', { required: true });

const { student } = defineProps<{
  student: Student | null;
}>();

const loading = shallowRef(false);
const errorMessage = shallowRef('');
const data = shallowRef<StudentParqViewerResponse | null>(null);
const selectedIndex = shallowRef(0);

const allRecords = computed(() => {
  if (!data.value) return [];
  const items = [];
  if (data.value.parq) {
    items.push(data.value.parq);
  }
  if (Array.isArray(data.value.parqHistory)) {
    items.push(...data.value.parqHistory);
  }
  return items;
});

const selectedRecord = computed(
  () => allRecords.value[selectedIndex.value] ?? allRecords.value[0] ?? null,
);

watch(
  () => [visible.value, student?._id] as const,
  async ([isOpen, studentId], _prev, onCleanup) => {
    if (!isOpen || !studentId) return;

    const controller = new AbortController();
    let active = true;
    onCleanup(() => {
      active = false;
      controller.abort();
    });

    loading.value = true;
    errorMessage.value = '';
    data.value = null;
    selectedIndex.value = 0;

    try {
      const response = await studentsApi.getStudentParq(
        studentId,
        controller.signal,
      );
      if (!active) return;
      data.value = response;
    } catch (err) {
      if (!active || isRequestCanceled(err)) return;
      errorMessage.value = extractErrorMessage(
        err,
        'Não foi possível carregar o formulário PAR-Q do aluno.',
      );
    } finally {
      if (active) {
        loading.value = false;
      }
    }
  },
  { immediate: true },
);
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="student ? `PAR-Q — ${student.name}` : 'PAR-Q'"
    :style="{ width: '44rem', maxWidth: '95vw' }"
    :draggable="false"
  >
    <div v-if="loading" class="parq-modal-loading">
      <Skeleton height="2.4rem" borderRadius="10px" />
      <Skeleton height="8rem" borderRadius="12px" />
      <Skeleton height="10rem" borderRadius="12px" />
    </div>

    <Message v-else-if="errorMessage" severity="error" :closable="false">
      {{ errorMessage }}
    </Message>

    <div v-else class="parq-modal-body">
      <Message
        v-if="data?.needsAnnualRenewal && data?.parq"
        severity="warn"
        :closable="false"
      >
        Renovação anual pendente: o último PAR-Q preenchido foi em
        <strong>{{ resolveParqYear(data.parq) }}</strong>. O aluno precisa
        preencher o PAR-Q de <strong>{{ data.currentYear }}</strong>.
      </Message>

      <div v-if="allRecords.length > 1" class="parq-history-strip">
        <div class="parq-history-header">
          <i class="pi pi-history" aria-hidden="true" />
          <span>Histórico de PAR-Q ({{ allRecords.length }})</span>
        </div>
        <div
          class="parq-history-list"
          role="tablist"
          aria-label="Histórico de formulários PAR-Q"
        >
          <button
            v-for="(entry, idx) in allRecords"
            :key="`${entry.submittedAt}-${idx}`"
            type="button"
            role="tab"
            class="parq-history-item"
            :class="{ active: selectedIndex === idx }"
            :aria-selected="selectedIndex === idx"
            @click="selectedIndex = idx"
          >
            <div class="parq-history-item-top">
              <strong class="tabular-nums">PAR-Q {{ resolveParqYear(entry) }}</strong>
              <Tag
                v-if="idx === 0"
                value="Atual"
                severity="info"
              />
              <i
                v-if="entry.hasMedicalRisk"
                class="pi pi-exclamation-triangle parq-history-risk-icon"
                aria-label="Atenção médica"
                v-tooltip.top="'Atenção médica'"
              />
            </div>
            <span class="parq-history-date tabular-nums">
              {{ formatBrasiliaDateTimeFull(entry.submittedAt) }}
            </span>
          </button>
        </div>
      </div>

      <StudentParqSummary
        :parq="selectedRecord"
        :cpf-hidden="Boolean(data?.cpfHidden)"
        :student-name="data?.studentName || student?.name || ''"
        :current-year="data?.currentYear"
        :is-archived="selectedIndex > 0"
      />
    </div>

    <template #footer>
      <Button
        type="button"
        label="Fechar"
        severity="secondary"
        outlined
        size="small"
        @click="visible = false"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.parq-modal-loading {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}

.parq-modal-body {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.parq-history-strip {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: #ffffff;
}

.parq-history-header {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  font-size: 0.82rem;
  font-weight: 800;
  color: var(--ink-800);
}

.parq-history-list {
  display: flex;
  gap: 0.5rem;
  overflow-x: auto;
  padding-bottom: 0.2rem;
}

.parq-history-item {
  appearance: none;
  border: 1px solid var(--border);
  background: var(--sand-50, #faf9f6);
  border-radius: 10px;
  padding: 0.5rem 0.75rem;
  text-align: left;
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 10.5rem;
  flex-shrink: 0;
  color: var(--ink-800);
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;
}

.parq-history-item:hover {
  border-color: var(--ocean-500, #197b7d);
}

.parq-history-item:focus-visible {
  outline: 2px solid var(--ocean-500, #197b7d);
  outline-offset: 2px;
}

.parq-history-item.active {
  background: var(--ocean-50, #edf7f7);
  border-color: var(--ocean-500, #197b7d);
  color: var(--ocean-900, #0d3e40);
}

.parq-history-item-top {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.82rem;
}

.parq-history-risk-icon {
  color: #d97706;
  font-size: 0.82rem;
  margin-left: auto;
}

.parq-history-date {
  font-size: 0.72rem;
  color: var(--ink-500);
}

@media (prefers-reduced-motion: reduce) {
  .parq-history-item {
    transition: none;
  }
}
</style>
