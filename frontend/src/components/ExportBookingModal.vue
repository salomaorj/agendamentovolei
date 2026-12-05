<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Textarea from 'primevue/textarea';
import Button from 'primevue/button';
import { useToast } from 'primevue/usetoast';
import { useExportBookingModal } from '../composables/useExportBookingModal';
import {
  copyTextToClipboard,
  downloadExportTextFile,
  formatBookingExportText,
  getWeekdayPtBR,
} from '../utils/exportBooking';
import { formatDateShortPtBR, getClassLevelStyle } from '../utils/date';

const toast = useToast();
const { state, setVisible, close } = useExportBookingModal();

const exportText = shallowRef('');
const copied = shallowRef(false);

watch(
  () => [state.visible, state.openNonce] as const,
  ([isVisible]) => {
    if (!isVisible || !state.input) return;
    exportText.value = formatBookingExportText(state.input);
    copied.value = false;
  },
  { immediate: true },
);

const weekdayCapitalized = computed(() => {
  if (!state.input) return '';
  const w = getWeekdayPtBR(state.input.date);
  return w.charAt(0).toUpperCase() + w.slice(1);
});

const rowsCount = computed(() => {
  const lines = exportText.value.split('\n').length;
  return Math.min(22, Math.max(6, lines + 1));
});

async function handleCopy() {
  const ok = await copyTextToClipboard(exportText.value);
  if (ok) {
    copied.value = true;
    toast.add({
      severity: 'success',
      summary: 'Lista copiada',
      detail: 'Texto copiado para a área de transferência.',
      life: 2600,
    });
    setTimeout(() => {
      copied.value = false;
    }, 2500);
  } else {
    toast.add({
      severity: 'warn',
      summary: 'Cópia manual necessária',
      detail:
        'Selecione o texto acima e copie manualmente, ou clique em "Baixar .txt".',
      life: 4000,
    });
  }
}

function handleDownload() {
  if (!state.input) return;
  downloadExportTextFile(exportText.value, state.input);
  toast.add({
    severity: 'info',
    summary: 'Arquivo gerado',
    detail: 'Lista exportada em formato .txt.',
    life: 2400,
  });
}
</script>

<template>
  <Dialog
    :visible="state.visible"
    modal
    :style="{ width: '32rem', maxWidth: '95vw' }"
    :draggable="false"
    @update:visible="setVisible"
  >
    <template #header>
      <div class="export-header">
        <i class="pi pi-file-export export-header-icon" />
        <span class="export-header-title">Exportar Lista da Aula</span>
      </div>
    </template>

    <div v-if="state.input" class="form-grid export-body">
      <div class="export-meta">
        <span class="export-date">
          {{ weekdayCapitalized }}, {{ formatDateShortPtBR(state.input.date) }}
        </span>
        <span class="export-dot">·</span>
        <span class="time-range-nowrap export-time">
          {{ state.input.startTime }} – {{ state.input.endTime }}
        </span>
        <span
          class="level-pill"
          :style="getClassLevelStyle(state.input.classLevel)"
        >
          {{ state.input.classLevel }}
        </span>
        <span class="capacity-badge tabular-nums">
          <i class="pi pi-users export-users-icon" />
          {{ state.input.students.length }}
          {{ state.input.students.length === 1 ? 'aluno' : 'alunos' }}
        </span>
        <span
          v-if="(state.input.waitlist?.length ?? 0) > 0"
          class="waitlist-count-pill tabular-nums"
        >
          {{ state.input.waitlist?.length }} na fila
        </span>
      </div>

      <div class="form-field">
        <label for="export-booking-text">
          Lista pronta para copiar (ordem de inscrição)
        </label>
        <Textarea
          id="export-booking-text"
          v-model="exportText"
          :rows="rowsCount"
          class="export-textarea"
          fluid
        />
      </div>
    </div>

    <template #footer>
      <div class="export-footer">
        <Button
          id="btn-export-download-txt"
          type="button"
          label="Baixar .txt"
          icon="pi pi-download"
          severity="secondary"
          outlined
          @click="handleDownload"
        />
        <div class="export-footer-actions">
          <Button
            type="button"
            label="Fechar"
            severity="secondary"
            outlined
            @click="close"
          />
          <Button
            id="btn-export-copy-list"
            type="button"
            :label="copied ? 'Copiado!' : 'Copiar Lista'"
            :icon="copied ? 'pi pi-check' : 'pi pi-copy'"
            :severity="copied ? 'success' : undefined"
            @click="handleCopy"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>

<style scoped>
.export-header {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.export-header-icon {
  color: var(--sun-500);
}

.export-header-title {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.1rem;
}

.export-body {
  gap: 0.85rem;
}

.export-meta {
  display: flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.45rem;
  font-size: 0.82rem;
  color: var(--ink-700);
}

.export-date {
  font-weight: 700;
}

.export-dot {
  color: var(--ink-400);
}

.export-time {
  font-weight: 600;
}

.export-users-icon {
  font-size: 0.7rem;
}

.export-textarea {
  font-family: inherit;
  line-height: 1.5;
  font-size: 0.9rem;
}

.export-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.export-footer-actions {
  display: flex;
  gap: 0.5rem;
}
</style>
