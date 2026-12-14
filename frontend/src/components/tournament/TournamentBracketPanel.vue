<script setup lang="ts">
import { computed } from 'vue';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import type {
  TournamentCategory,
  TournamentEntry,
  TournamentMatch,
  TournamentSeries,
} from '../../types';

const { category, canScore, isAdmin, busy } = defineProps<{
  category: TournamentCategory;
  canScore: boolean;
  isAdmin: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  openScore: [match: TournamentMatch];
  resetPhase: [];
}>();

const entryMap = computed(() => {
  const map = new Map<string, TournamentEntry>();
  for (const e of category.entries) {
    map.set(e.id, e);
  }
  return map;
});

const knockoutMatches = computed(() =>
  category.matches.filter((m) => m.stage === 'knockout'),
);

interface BracketSeriesSection {
  series: TournamentSeries;
  title: string;
  qfs: TournamentMatch[];
  sfs: TournamentMatch[];
  finalMatch: TournamentMatch | null;
  thirdMatch: TournamentMatch | null;
}

const seriesSections = computed<BracketSeriesSection[]>(() => {
  const defs: Array<{ series: TournamentSeries; title: string }> = [
    { series: 'ouro', title: 'Série Ouro' },
    { series: 'prata', title: 'Série Prata' },
  ];

  return defs
    .map((def) => {
      const list = knockoutMatches.value.filter((m) => m.series === def.series);
      if (list.length === 0) return null;
      return {
        series: def.series,
        title: def.title,
        qfs: list.filter((m) => m.round === 'qf'),
        sfs: list.filter((m) => m.round === 'sf'),
        finalMatch: list.find((m) => m.round === 'final') ?? null,
        thirdMatch: list.find((m) => m.round === 'third_place') ?? null,
      };
    })
    .filter((s): s is BracketSeriesSection => Boolean(s));
});

function formatSide(
  entryIds: readonly string[],
  isBye: boolean,
  isSideB: boolean,
): string {
  if (isBye && isSideB) return 'BYE (avança direto)';
  if (entryIds.length === 0) return 'A definir';
  return entryIds
    .map((id) => entryMap.value.get(id)?.displayName ?? 'Participante')
    .join(' & ');
}

function canEditMatch(match: TournamentMatch): boolean {
  return (
    canScore &&
    !match.isBye &&
    match.sideAEntryIds.length > 0 &&
    match.sideBEntryIds.length > 0
  );
}
</script>

<template>
  <div class="bracket-panel">
    <div v-if="isAdmin && category.canResetPhase" class="surface-card bracket-admin-bar">
      <span class="bracket-admin-text">
        Chaveamento gerado a partir da classificação dos grupos.
      </span>
      <Button
        type="button"
        label="Voltar para Grupos"
        icon="pi pi-replay"
        severity="secondary"
        outlined
        size="small"
        :disabled="busy"
        @click="emit('resetPhase')"
      />
    </div>

    <div v-if="seriesSections.length === 0" class="surface-card">
      <div class="empty-state">
        <i class="pi pi-trophy" aria-hidden="true" />
        <div>
          O chaveamento do mata-mata será gerado após a conclusão da fase de
          grupos.
        </div>
      </div>
    </div>

    <section
      v-for="sec in seriesSections"
      :key="sec.series"
      class="surface-card series-card"
      :class="`is-${sec.series}`"
    >
      <div class="series-header">
        <h3 class="series-title">
          <i class="pi pi-trophy series-icon" aria-hidden="true" />
          {{ sec.title }}
        </h3>
        <Tag
          :value="sec.series === 'ouro' ? 'Melhores dos grupos' : 'Repescagem'"
          :severity="sec.series === 'ouro' ? 'warn' : 'info'"
        />
      </div>

      <div class="bracket-columns">
        <!-- Quartas de Final -->
        <div v-if="sec.qfs.length > 0" class="bracket-col">
          <div class="bracket-col-title">Quartas de Final</div>
          <div class="bracket-col-matches">
            <article
              v-for="match in sec.qfs"
              :key="match.id"
              class="ko-match-card"
              :class="{ 'is-completed': match.status === 'completed' }"
            >
              <div class="ko-match-top">
                <span class="ko-match-label">{{ match.label }}</span>
                <Tag
                  v-if="match.isBye"
                  value="BYE"
                  severity="secondary"
                />
              </div>

              <div
                class="ko-team-row"
                :class="{ 'is-winner': match.winnerSide === 'A' }"
              >
                <span class="ko-team-name">
                  {{ formatSide(match.sideAEntryIds, match.isBye, false) }}
                </span>
                <span class="ko-team-score tabular-nums">
                  <span v-for="(s, idx) in match.sets" :key="idx" class="set-chip">
                    {{ s.scoreA }}
                  </span>
                </span>
              </div>

              <div
                class="ko-team-row"
                :class="{ 'is-winner': match.winnerSide === 'B' }"
              >
                <span class="ko-team-name">
                  {{ formatSide(match.sideBEntryIds, match.isBye, true) }}
                </span>
                <span class="ko-team-score tabular-nums">
                  <span v-for="(s, idx) in match.sets" :key="idx" class="set-chip">
                    {{ s.scoreB }}
                  </span>
                </span>
              </div>

              <div v-if="canEditMatch(match)" class="ko-match-footer">
                <Button
                  type="button"
                  :label="match.status === 'completed' ? 'Editar' : 'Placar'"
                  icon="pi pi-sliders-h"
                  severity="secondary"
                  outlined
                  size="small"
                  @click="emit('openScore', match)"
                />
              </div>
            </article>
          </div>
        </div>

        <!-- Semifinais -->
        <div v-if="sec.sfs.length > 0" class="bracket-col">
          <div class="bracket-col-title">Semifinais</div>
          <div class="bracket-col-matches">
            <article
              v-for="match in sec.sfs"
              :key="match.id"
              class="ko-match-card"
              :class="{ 'is-completed': match.status === 'completed' }"
            >
              <div class="ko-match-top">
                <span class="ko-match-label">{{ match.label }}</span>
                <Tag
                  v-if="match.isBye"
                  value="BYE"
                  severity="secondary"
                />
              </div>

              <div
                class="ko-team-row"
                :class="{ 'is-winner': match.winnerSide === 'A' }"
              >
                <span class="ko-team-name">
                  {{ formatSide(match.sideAEntryIds, match.isBye, false) }}
                </span>
                <span class="ko-team-score tabular-nums">
                  <span v-for="(s, idx) in match.sets" :key="idx" class="set-chip">
                    {{ s.scoreA }}
                  </span>
                </span>
              </div>

              <div
                class="ko-team-row"
                :class="{ 'is-winner': match.winnerSide === 'B' }"
              >
                <span class="ko-team-name">
                  {{ formatSide(match.sideBEntryIds, match.isBye, true) }}
                </span>
                <span class="ko-team-score tabular-nums">
                  <span v-for="(s, idx) in match.sets" :key="idx" class="set-chip">
                    {{ s.scoreB }}
                  </span>
                </span>
              </div>

              <div v-if="canEditMatch(match)" class="ko-match-footer">
                <Button
                  type="button"
                  :label="match.status === 'completed' ? 'Editar' : 'Placar'"
                  icon="pi pi-sliders-h"
                  severity="secondary"
                  outlined
                  size="small"
                  @click="emit('openScore', match)"
                />
              </div>
            </article>
          </div>
        </div>

        <!-- Final & 3º Lugar -->
        <div class="bracket-col">
          <div class="bracket-col-title">Finais</div>
          <div class="bracket-col-matches">
            <article
              v-if="sec.finalMatch"
              class="ko-match-card is-final-match"
              :class="{ 'is-completed': sec.finalMatch.status === 'completed' }"
            >
              <div class="ko-match-top">
                <span class="ko-match-label">{{ sec.finalMatch.label }}</span>
                <Tag value="Final" severity="warn" />
              </div>

              <div
                class="ko-team-row"
                :class="{ 'is-winner': sec.finalMatch.winnerSide === 'A' }"
              >
                <span class="ko-team-name">
                  {{ formatSide(sec.finalMatch.sideAEntryIds, false, false) }}
                </span>
                <span class="ko-team-score tabular-nums">
                  <span
                    v-for="(s, idx) in sec.finalMatch.sets"
                    :key="idx"
                    class="set-chip"
                  >
                    {{ s.scoreA }}
                  </span>
                </span>
              </div>

              <div
                class="ko-team-row"
                :class="{ 'is-winner': sec.finalMatch.winnerSide === 'B' }"
              >
                <span class="ko-team-name">
                  {{ formatSide(sec.finalMatch.sideBEntryIds, false, true) }}
                </span>
                <span class="ko-team-score tabular-nums">
                  <span
                    v-for="(s, idx) in sec.finalMatch.sets"
                    :key="idx"
                    class="set-chip"
                  >
                    {{ s.scoreB }}
                  </span>
                </span>
              </div>

              <div v-if="canEditMatch(sec.finalMatch)" class="ko-match-footer">
                <Button
                  type="button"
                  :label="
                    sec.finalMatch.status === 'completed' ? 'Editar' : 'Placar'
                  "
                  icon="pi pi-sliders-h"
                  severity="secondary"
                  outlined
                  size="small"
                  @click="emit('openScore', sec.finalMatch)"
                />
              </div>
            </article>

            <article
              v-if="sec.thirdMatch"
              class="ko-match-card"
              :class="{ 'is-completed': sec.thirdMatch.status === 'completed' }"
            >
              <div class="ko-match-top">
                <span class="ko-match-label">{{ sec.thirdMatch.label }}</span>
                <Tag value="3º Lugar" severity="secondary" />
              </div>

              <div
                class="ko-team-row"
                :class="{ 'is-winner': sec.thirdMatch.winnerSide === 'A' }"
              >
                <span class="ko-team-name">
                  {{ formatSide(sec.thirdMatch.sideAEntryIds, false, false) }}
                </span>
                <span class="ko-team-score tabular-nums">
                  <span
                    v-for="(s, idx) in sec.thirdMatch.sets"
                    :key="idx"
                    class="set-chip"
                  >
                    {{ s.scoreA }}
                  </span>
                </span>
              </div>

              <div
                class="ko-team-row"
                :class="{ 'is-winner': sec.thirdMatch.winnerSide === 'B' }"
              >
                <span class="ko-team-name">
                  {{ formatSide(sec.thirdMatch.sideBEntryIds, false, true) }}
                </span>
                <span class="ko-team-score tabular-nums">
                  <span
                    v-for="(s, idx) in sec.thirdMatch.sets"
                    :key="idx"
                    class="set-chip"
                  >
                    {{ s.scoreB }}
                  </span>
                </span>
              </div>

              <div v-if="canEditMatch(sec.thirdMatch)" class="ko-match-footer">
                <Button
                  type="button"
                  :label="
                    sec.thirdMatch.status === 'completed' ? 'Editar' : 'Placar'
                  "
                  icon="pi pi-sliders-h"
                  severity="secondary"
                  outlined
                  size="small"
                  @click="emit('openScore', sec.thirdMatch)"
                />
              </div>
            </article>
          </div>
        </div>
      </div>
    </section>
  </div>
</template>

<style scoped>
.bracket-panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.bracket-admin-bar {
  padding: 0.8rem 1.15rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.bracket-admin-text {
  font-size: 0.84rem;
  color: var(--ink-700);
  font-weight: 600;
}

.series-card {
  padding: 1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.series-card.is-ouro {
  border-top: 3px solid var(--sun-500);
}

.series-card.is-prata {
  border-top: 3px solid var(--ocean-500);
}

.series-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.series-title {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--ink-900);
}

.series-icon {
  color: var(--sun-600);
}

.series-card.is-prata .series-icon {
  color: var(--ocean-600);
}

.bracket-columns {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(250px, 1fr));
  gap: 1rem;
  align-items: start;
}

.bracket-col {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.bracket-col-title {
  font-size: 0.76rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.05em;
  color: var(--ink-500);
}

.bracket-col-matches {
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.ko-match-card {
  padding: 0.7rem 0.8rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--sand-50);
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.ko-match-card.is-final-match {
  border-color: var(--sun-500);
  background: #fffaf5;
}

.ko-match-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.ko-match-label {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--ink-500);
}

.ko-team-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.35rem 0.5rem;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  min-width: 0;
}

.ko-team-row.is-winner {
  border-color: #16a34a;
  background: #f0fdf4;
  font-weight: 700;
}

.ko-team-name {
  font-size: 0.83rem;
  color: var(--ink-900);
  word-break: break-word;
  min-width: 0;
}

.ko-team-score {
  display: inline-flex;
  gap: 0.25rem;
  flex-shrink: 0;
}

.set-chip {
  min-width: 1.5rem;
  padding: 0.1rem 0.35rem;
  border-radius: 6px;
  background: var(--sand-100);
  text-align: center;
  font-weight: 800;
  font-size: 0.8rem;
}

.ko-match-footer {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.15rem;
}
</style>
