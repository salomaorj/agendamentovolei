<script setup lang="ts">
import { computed, ref, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import InputNumber from 'primevue/inputnumber';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, tournamentsApi } from '../../services/api';
import type {
  TournamentCategory,
  TournamentEntry,
  TournamentMatch,
  TournamentSetScore,
} from '../../types';

const visible = defineModel<boolean>('visible', { required: true });

const { category, match } = defineProps<{
  category: TournamentCategory | null;
  match: TournamentMatch | null;
}>();

const emit = defineEmits<{
  updated: [category: TournamentCategory];
}>();

const toast = useToast();
const mode = shallowRef<'point' | 'final'>('point');
const saving = shallowRef(false);
const errorMessage = shallowRef('');
const finalSets = ref<TournamentSetScore[]>([]);

const entryMap = computed(() => {
  const map = new Map<string, TournamentEntry>();
  for (const entry of category?.entries ?? []) {
    map.set(entry.id, entry);
  }
  return map;
});

function formatSideNames(entryIds: readonly string[]): string {
  if (entryIds.length === 0) return 'A definir';
  return entryIds
    .map((id) => entryMap.value.get(id)?.displayName ?? 'Participante')
    .join(' & ');
}

const sideALabel = computed(() =>
  match ? formatSideNames(match.sideAEntryIds) : '',
);
const sideBLabel = computed(() =>
  match ? formatSideNames(match.sideBEntryIds) : '',
);

const maxSets = computed(() =>
  category ? category.setsToWin * 2 - 1 : 1,
);

const activeSetIndex = computed(() => {
  if (!match || match.sets.length === 0) return 0;
  return match.sets.length - 1;
});

const currentSet = computed<TournamentSetScore>(() => {
  if (!match || match.sets.length === 0) {
    return { scoreA: 0, scoreB: 0 };
  }
  return match.sets[match.sets.length - 1];
});

const closedSets = computed(() => {
  if (!match || match.sets.length <= 1) return [];
  if (match.status === 'completed') return match.sets;
  return match.sets.slice(0, -1);
});

const setWinsSummary = computed(() => {
  if (!match || !category) return { winsA: 0, winsB: 0 };
  let winsA = 0;
  let winsB = 0;
  for (const s of match.sets) {
    if (s.scoreA >= category.pointsToWin && s.scoreA - s.scoreB >= 2) {
      winsA += 1;
    } else if (s.scoreB >= category.pointsToWin && s.scoreB - s.scoreA >= 2) {
      winsB += 1;
    }
  }
  return { winsA, winsB };
});

function syncFinalSetsFromMatch(currentMatch: TournamentMatch | null) {
  if (!category) return;
  if (currentMatch && currentMatch.sets.length > 0) {
    finalSets.value = currentMatch.sets.map((s) => ({
      scoreA: s.scoreA,
      scoreB: s.scoreB,
    }));
  } else {
    finalSets.value = Array.from({ length: category.setsToWin }, () => ({
      scoreA: 0,
      scoreB: 0,
    }));
  }
}

watch(
  () => [visible.value, match?.id] as const,
  ([isOpen]) => {
    if (!isOpen) return;
    errorMessage.value = '';
    mode.value = 'point';
    syncFinalSetsFromMatch(match);
  },
  { immediate: true },
);

watch(
  () => match?.sets,
  () => {
    if (visible.value && mode.value === 'point') {
      syncFinalSetsFromMatch(match);
    }
  },
  { deep: true },
);

function addFinalSetRow() {
  if (finalSets.value.length >= maxSets.value) return;
  finalSets.value.push({ scoreA: 0, scoreB: 0 });
}

function removeLastFinalSetRow() {
  if (!category || finalSets.value.length <= category.setsToWin) return;
  finalSets.value.pop();
}

async function handlePointDelta(side: 'A' | 'B', delta: 1 | -1) {
  if (!category || !match || saving.value) return;
  errorMessage.value = '';
  saving.value = true;
  try {
    const updated = await tournamentsApi.updateMatchScore(
      category._id,
      match.id,
      { mode: 'point', side, delta },
    );
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}

async function handleSaveFinalSets() {
  if (!category || !match || saving.value) return;
  errorMessage.value = '';
  saving.value = true;
  try {
    const updated = await tournamentsApi.updateMatchScore(
      category._id,
      match.id,
      {
        mode: 'final',
        sets: finalSets.value.map((s) => ({
          scoreA: Number(s.scoreA ?? 0),
          scoreB: Number(s.scoreB ?? 0),
        })),
      },
    );
    emit('updated', updated);
    toast.add({
      severity: 'success',
      summary: 'Placar registrado',
      detail: `${match.label} atualizado com sucesso.`,
      life: 2500,
    });
    visible.value = false;
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}

async function handleResetMatch() {
  if (!category || !match || saving.value) return;
  errorMessage.value = '';
  saving.value = true;
  try {
    const updated = await tournamentsApi.updateMatchScore(
      category._id,
      match.id,
      { mode: 'reset' },
    );
    emit('updated', updated);
    syncFinalSetsFromMatch(null);
    toast.add({
      severity: 'info',
      summary: 'Placar zerado',
      detail: `${match.label} voltou para pendente.`,
      life: 2500,
    });
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="match ? `Placar — ${match.label}` : 'Placar do Jogo'"
    :style="{ width: '34rem', maxWidth: '95vw' }"
    :draggable="false"
  >
    <div v-if="category && match" class="score-modal-body">
      <div class="score-rule-bar">
        <Tag
          :value="
            match.status === 'completed'
              ? 'Encerrado'
              : match.status === 'in_progress'
                ? 'Em andamento'
                : 'Aguardando início'
          "
          :severity="
            match.status === 'completed'
              ? 'success'
              : match.status === 'in_progress'
                ? 'warn'
                : 'secondary'
          "
        />
        <span class="score-rule-text">
          {{ category.pointsToWin }} pts (vai a 2) ·
          {{ category.setsToWin }}
          {{ category.setsToWin === 1 ? 'set' : 'sets' }} para vencer
        </span>
      </div>

      <div class="score-mode-tabs" role="tablist" aria-label="Modo de placar">
        <button
          type="button"
          role="tab"
          class="score-mode-tab"
          :class="{ active: mode === 'point' }"
          :aria-selected="mode === 'point'"
          @click="mode = 'point'"
        >
          <i class="pi pi-bolt" aria-hidden="true" />
          Ponto a ponto
        </button>
        <button
          type="button"
          role="tab"
          class="score-mode-tab"
          :class="{ active: mode === 'final' }"
          :aria-selected="mode === 'final'"
          @click="mode = 'final'"
        >
          <i class="pi pi-pencil" aria-hidden="true" />
          Placar final
        </button>
      </div>

      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <!-- LIVE POINT-BY-POINT TAB -->
      <div v-if="mode === 'point'" class="point-board">
        <div v-if="category.setsToWin > 1" class="sets-won-banner tabular-nums">
          <span>Sets: <strong>{{ setWinsSummary.winsA }}</strong></span>
          <span>×</span>
          <span><strong>{{ setWinsSummary.winsB }}</strong></span>
        </div>

        <div v-if="closedSets.length > 0" class="closed-sets-row">
          <span
            v-for="(s, idx) in closedSets"
            :key="idx"
            class="closed-set-pill tabular-nums"
          >
            {{ idx + 1 }}º set: {{ s.scoreA }} × {{ s.scoreB }}
          </span>
        </div>

        <div
          v-if="match.status !== 'completed' || match.sets.length > 0"
          class="point-set-caption"
        >
          {{
            match.status === 'completed'
              ? 'Placar final do último set'
              : `${activeSetIndex + 1}º Set em andamento`
          }}
        </div>

        <div class="scoreboard-grid">
          <div
            class="scoreboard-side"
            :class="{ 'is-winner': match.winnerSide === 'A' }"
          >
            <div class="side-name">{{ sideALabel }}</div>
            <div class="side-score tabular-nums">{{ currentSet.scoreA }}</div>
            <div class="side-controls">
              <Button
                type="button"
                label="-1"
                severity="secondary"
                outlined
                size="small"
                :aria-label="`Remover 1 ponto de ${sideALabel}`"
                :disabled="saving || currentSet.scoreA === 0 && match.sets.length <= 1"
                @click="handlePointDelta('A', -1)"
              />
              <Button
                type="button"
                label="+1"
                icon="pi pi-plus"
                :aria-label="`Adicionar 1 ponto para ${sideALabel}`"
                :disabled="saving || match.status === 'completed'"
                @click="handlePointDelta('A', 1)"
              />
            </div>
          </div>

          <div
            class="scoreboard-side"
            :class="{ 'is-winner': match.winnerSide === 'B' }"
          >
            <div class="side-name">{{ sideBLabel }}</div>
            <div class="side-score tabular-nums">{{ currentSet.scoreB }}</div>
            <div class="side-controls">
              <Button
                type="button"
                label="-1"
                severity="secondary"
                outlined
                size="small"
                :aria-label="`Remover 1 ponto de ${sideBLabel}`"
                :disabled="saving || currentSet.scoreB === 0 && match.sets.length <= 1"
                @click="handlePointDelta('B', -1)"
              />
              <Button
                type="button"
                label="+1"
                icon="pi pi-plus"
                :aria-label="`Adicionar 1 ponto para ${sideBLabel}`"
                :disabled="saving || match.status === 'completed'"
                @click="handlePointDelta('B', 1)"
              />
            </div>
          </div>
        </div>
      </div>

      <!-- DIRECT FINAL SCORE TAB -->
      <form
        v-else
        id="tournament-final-score-form"
        class="form-grid"
        @submit.prevent="handleSaveFinalSets"
      >
        <div class="final-sides-header">
          <span class="final-side-title">{{ sideALabel }}</span>
          <span class="final-vs">×</span>
          <span class="final-side-title">{{ sideBLabel }}</span>
        </div>

        <div
          v-for="(setItem, idx) in finalSets"
          :key="idx"
          class="final-set-row"
        >
          <span class="final-set-label">{{ idx + 1 }}º Set</span>
          <InputNumber
            v-model="setItem.scoreA"
            :min="0"
            :max="99"
            :aria-label="`Pontos de ${sideALabel} no ${idx + 1}º set`"
            input-class="tabular-nums text-center"
            fluid
          />
          <span class="final-vs">×</span>
          <InputNumber
            v-model="setItem.scoreB"
            :min="0"
            :max="99"
            :aria-label="`Pontos de ${sideBLabel} no ${idx + 1}º set`"
            input-class="tabular-nums text-center"
            fluid
          />
        </div>

        <div v-if="maxSets > 1" class="final-set-actions">
          <Button
            v-if="finalSets.length < maxSets"
            type="button"
            label="Adicionar set"
            icon="pi pi-plus"
            severity="secondary"
            text
            size="small"
            @click="addFinalSetRow"
          />
          <Button
            v-if="finalSets.length > category.setsToWin"
            type="button"
            label="Remover último set"
            icon="pi pi-minus"
            severity="secondary"
            text
            size="small"
            @click="removeLastFinalSetRow"
          />
        </div>

        <Button
          type="submit"
          label="Salvar Placar Final"
          icon="pi pi-check"
          :loading="saving"
          fluid
        />
      </form>
    </div>

    <template #footer>
      <div class="modal-footer-bar">
        <Button
          v-if="match && (match.status !== 'pending' || match.sets.length > 0)"
          type="button"
          label="Zerar placar"
          icon="pi pi-replay"
          severity="danger"
          text
          size="small"
          :disabled="saving"
          @click="handleResetMatch"
        />
        <span v-else />
        <Button
          type="button"
          label="Fechar"
          severity="secondary"
          outlined
          size="small"
          @click="visible = false"
        />
      </div>
    </template>
  </Dialog>
</template>

<style scoped>
.score-modal-body {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.score-rule-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.score-rule-text {
  font-size: 0.8rem;
  color: var(--ink-500);
  font-weight: 600;
}

.score-mode-tabs {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.35rem;
  background: var(--sand-100);
  padding: 0.25rem;
  border-radius: 10px;
  border: 1px solid var(--border);
}

.score-mode-tab {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  gap: 0.4rem;
  padding: 0.45rem 0.75rem;
  border: none;
  border-radius: 8px;
  background: transparent;
  color: var(--ink-700);
  font-weight: 600;
  font-size: 0.84rem;
  cursor: pointer;
  transition:
    background-color 0.15s ease,
    color 0.15s ease;
}

.score-mode-tab:focus-visible {
  outline: 2px solid var(--sun-500);
  outline-offset: 2px;
}

.score-mode-tab.active {
  background: var(--surface);
  color: var(--sun-600);
  box-shadow: var(--shadow-sm);
}

.point-board {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.sets-won-banner {
  display: flex;
  justify-content: center;
  gap: 0.6rem;
  font-size: 0.85rem;
  color: var(--ink-700);
}

.closed-sets-row {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.4rem;
}

.closed-set-pill {
  padding: 0.2rem 0.6rem;
  border-radius: 999px;
  background: var(--sand-100);
  border: 1px solid var(--border);
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--ink-700);
}

.point-set-caption {
  text-align: center;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-500);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.scoreboard-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
}

.scoreboard-side {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.55rem;
  padding: 0.9rem 0.75rem;
  border-radius: 14px;
  background: var(--sand-50);
  border: 1px solid var(--border);
  min-width: 0;
}

.scoreboard-side.is-winner {
  border-color: #16a34a;
  background: #f0fdf4;
}

.side-name {
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink-900);
  text-align: center;
  word-break: break-word;
  min-height: 2.3em;
  display: flex;
  align-items: center;
}

.side-score {
  font-family: var(--font-display);
  font-size: 2.5rem;
  font-weight: 800;
  line-height: 1;
  color: var(--ink-900);
}

.side-controls {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.final-sides-header {
  display: grid;
  grid-template-columns: 1fr auto 1fr;
  align-items: center;
  gap: 0.5rem;
  padding: 0.4rem 0.6rem;
  border-radius: 10px;
  background: var(--sand-100);
}

.final-side-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-900);
  text-align: center;
  word-break: break-word;
}

.final-vs {
  font-weight: 700;
  color: var(--ink-500);
  text-align: center;
}

.final-set-row {
  display: grid;
  grid-template-columns: 4.5rem 1fr auto 1fr;
  align-items: center;
  gap: 0.5rem;
}

.final-set-label {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink-700);
}

.final-set-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
  flex-wrap: wrap;
}

@media (prefers-reduced-motion: reduce) {
  .score-mode-tab {
    transition: none;
  }
}
</style>
