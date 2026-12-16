<script setup lang="ts">
import { computed } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import type {
  TournamentCategory,
  TournamentEntry,
  TournamentGroupStandings,
  TournamentMatch,
} from '../../types';

const { category, canScore, isAdmin, busy } = defineProps<{
  category: TournamentCategory;
  canScore: boolean;
  isAdmin: boolean;
  busy: boolean;
}>();

const emit = defineEmits<{
  openScore: [match: TournamentMatch];
  resolveTie: [groupId: string];
  drawGroups: [];
  drawNextPhase: [];
  resetPhase: [];
}>();

const route = useRoute();
const router = useRouter();

const viewMode = computed<'groups' | 'order'>(() =>
  route.query.modo === 'ordem' ? 'order' : 'groups',
);

function setViewMode(mode: 'groups' | 'order') {
  const desired = mode === 'order' ? 'ordem' : undefined;
  const current =
    typeof route.query.modo === 'string' ? route.query.modo : undefined;
  if (current === desired) return;

  const nextQuery = { ...route.query };
  if (desired) nextQuery.modo = desired;
  else delete nextQuery.modo;
  void router.replace({ query: nextQuery });
}

const isKob = computed(() => category.format === 'king_of_the_beach');

const entryMap = computed(() => {
  const map = new Map<string, TournamentEntry>();
  for (const e of category.entries) {
    map.set(e.id, e);
  }
  return map;
});

const orderedStandings = computed<TournamentGroupStandings[]>(() => {
  if (!isKob.value) return category.standingsByGroup;
  const finals = category.standingsByGroup.filter(
    (s) => s.stage === 'final_group',
  );
  const groups = category.standingsByGroup.filter((s) => s.stage === 'group');
  return [...finals, ...groups];
});

interface OrderedScheduleSlot {
  slot: number;
  matches: TournamentMatch[];
  sameGroupName: string | null;
}

interface OrderedMatchSection {
  id: string;
  title: string;
  matches: TournamentMatch[];
  slots: OrderedScheduleSlot[];
}

const groupNameMap = computed(() => {
  const map = new Map<string, string>();
  for (const g of category.groups) {
    map.set(g.id, g.name);
  }
  return map;
});

function buildScheduleSlots(
  sectionMatches: readonly TournamentMatch[],
): OrderedScheduleSlot[] {
  if (
    sectionMatches.length === 0 ||
    !sectionMatches.every((m) => m.scheduleSlot != null)
  ) {
    return [];
  }

  const bySlot = new Map<number, TournamentMatch[]>();
  for (const m of sectionMatches) {
    const slot = m.scheduleSlot!;
    const list = bySlot.get(slot) ?? [];
    list.push(m);
    bySlot.set(slot, list);
  }

  return [...bySlot.entries()]
    .sort(([a], [b]) => a - b)
    .map(([slot, list]) => {
      const sorted = [...list].sort(
        (a, b) =>
          (a.courtNumber ?? 99) - (b.courtNumber ?? 99) ||
          a.matchNumber - b.matchNumber,
      );
      const gid = sorted[0]?.groupId;
      const sameGroupName =
        sorted.length === 2 && gid && sorted[1]?.groupId === gid
          ? (groupNameMap.value.get(gid) ?? null)
          : null;
      return {
        slot,
        matches: sorted,
        sameGroupName,
      };
    });
}

const orderedMatchSections = computed<OrderedMatchSection[]>(() => {
  const byOrder = (a: TournamentMatch, b: TournamentMatch) =>
    a.matchNumber - b.matchNumber;

  if (isKob.value) {
    const finals = category.matches
      .filter((m) => m.stage === 'final_group')
      .sort(byOrder);
    const firstStage = category.matches
      .filter((m) => m.stage === 'group')
      .sort(byOrder);

    const sections: OrderedMatchSection[] = [];
    if (finals.length > 0) {
      sections.push({
        id: 'final_group',
        title: 'Ordem dos Jogos — Fase Final',
        matches: finals,
        slots: buildScheduleSlots(finals),
      });
    }
    if (firstStage.length > 0) {
      sections.push({
        id: 'group',
        title: 'Ordem dos Jogos — 1ª Fase',
        matches: firstStage,
        slots: buildScheduleSlots(firstStage),
      });
    }
    return sections;
  }

  const groupMatches = category.matches
    .filter((m) => m.stage === 'group')
    .sort(byOrder);

  return groupMatches.length > 0
    ? [
        {
          id: 'group',
          title: 'Ordem dos Jogos — Fase de Grupos',
          matches: groupMatches,
          slots: buildScheduleSlots(groupMatches),
        },
      ]
    : [];
});

function formatSideNames(entryIds: readonly string[]): string {
  if (entryIds.length === 0) return 'A definir';
  return entryIds
    .map((id) => entryMap.value.get(id)?.displayName ?? 'Participante')
    .join(' & ');
}

function getMatchesForGroup(groupId: string): TournamentMatch[] {
  return category.matches
    .filter((m) => m.groupId === groupId)
    .sort((a, b) => a.matchNumber - b.matchNumber);
}

function canEditGroupMatch(match: TournamentMatch): boolean {
  if (!canScore) return false;
  if (match.stage === 'group' && category.status !== 'groups') return false;
  return true;
}

function getQualificationTag(
  gs: TournamentGroupStandings,
  positionIndex: number,
): { label: string; severity: 'success' | 'info' | 'warn' | 'secondary' } | null {
  if (gs.stage === 'final_group') {
    if (positionIndex === 0) return { label: '1º Lugar', severity: 'warn' };
    if (positionIndex === 1) return { label: '2º Lugar', severity: 'info' };
    if (positionIndex === 2) return { label: '3º Lugar', severity: 'secondary' };
    return null;
  }

  if (isKob.value) {
    const qualifiers =
      category.groups.filter((g) => g.stage === 'group').length === 1 ? 4 : 2;
    return positionIndex < qualifiers
      ? { label: 'Final', severity: 'success' }
      : null;
  }

  const groupCount = category.groups.length;
  if (groupCount === 1) {
    return positionIndex < 4 ? { label: 'Ouro', severity: 'warn' } : null;
  }
  if (positionIndex < 2) {
    return { label: 'Ouro', severity: 'warn' };
  }
  return { label: 'Prata', severity: 'info' };
}

function formatDiff(diff: number): string {
  return diff > 0 ? `+${diff}` : String(diff);
}
</script>

<template>
  <div class="groups-panel">
    <!-- Phase Control Bar (Admin) -->
    <div v-if="isAdmin" class="surface-card phase-control-bar">
      <div class="phase-control-info">
        <span class="phase-control-title">
          {{
            category.status === 'registration'
              ? 'Aguardando Sorteio dos Grupos'
              : isKob
                ? category.status === 'groups'
                  ? '1ª Fase — Grupos do Rei da Praia'
                  : 'Fase Final — Pontuação Zerada'
                : category.status === 'groups'
                  ? 'Fase de Grupos'
                  : 'Fase de Grupos (Concluída)'
          }}
        </span>
        <span class="phase-control-sub">
          <template v-if="category.status === 'registration'">
            {{
              category.entries.length < 4
                ? 'Mínimo de 4 inscrições para liberar o sorteio dos grupos.'
                : 'Tudo pronto para sortear os grupos e a ordem dos jogos.'
            }}
          </template>
          <template v-else>
            Critério: 1º Vitórias · 2º Saldo de pontos · 3º Pontos feitos · 4º
            Sorteio
          </template>
        </span>
      </div>

      <div class="phase-control-actions">
        <Button
          v-if="category.status === 'registration'"
          type="button"
          label="Sortear Grupos"
          icon="pi pi-sitemap"
          size="small"
          :disabled="!category.canDrawGroups || busy"
          :loading="busy"
          @click="emit('drawGroups')"
        />

        <Button
          v-if="category.canResetPhase"
          type="button"
          label="Voltar fase"
          icon="pi pi-replay"
          severity="secondary"
          outlined
          size="small"
          :disabled="busy"
          @click="emit('resetPhase')"
        />

        <Button
          v-if="category.status === 'groups'"
          type="button"
          :label="
            isKob
              ? 'Sortear Fase Final (Top 4)'
              : 'Sortear Mata-Mata (Ouro & Prata)'
          "
          icon="pi pi-sitemap"
          size="small"
          :disabled="!category.canDrawNextPhase || busy"
          :loading="busy"
          @click="emit('drawNextPhase')"
        />
      </div>
    </div>

    <div v-if="orderedStandings.length === 0" class="surface-card">
      <div class="empty-state">
        <i class="pi pi-sitemap" aria-hidden="true" />
        <div>
          Os grupos ainda não foram sorteados. Aguarde o sorteio do
          administrador.
        </div>
      </div>
    </div>

    <template v-else>
      <div class="groups-view-bar">
        <div
          class="page-tabs compact-tabs"
          role="tablist"
          aria-label="Modo de visualização dos jogos"
        >
          <button
            id="tab-groups-by-group"
            type="button"
            role="tab"
            class="page-tab"
            :class="{ active: viewMode === 'groups' }"
            :aria-selected="viewMode === 'groups'"
            aria-controls="panel-groups-view"
            @click="setViewMode('groups')"
          >
            <i class="pi pi-th-large" aria-hidden="true" />
            <span>Por Grupo</span>
          </button>
          <button
            id="tab-groups-by-order"
            type="button"
            role="tab"
            class="page-tab"
            :class="{ active: viewMode === 'order' }"
            :aria-selected="viewMode === 'order'"
            aria-controls="panel-groups-view"
            @click="setViewMode('order')"
          >
            <i class="pi pi-sort-numeric-down" aria-hidden="true" />
            <span>Ordem dos Jogos</span>
          </button>
        </div>
      </div>

      <div
        id="panel-groups-view"
        role="tabpanel"
        :aria-labelledby="
          viewMode === 'groups' ? 'tab-groups-by-group' : 'tab-groups-by-order'
        "
        class="groups-view-content"
      >
        <template v-if="viewMode === 'groups'">
        <section
          v-for="gs in orderedStandings"
          :key="gs.groupId"
          class="surface-card group-card"
          :class="{ 'is-final-group': gs.stage === 'final_group' }"
        >
          <div class="group-header">
            <div class="group-title-wrap">
              <h3 class="group-title">{{ gs.groupName }}</h3>
              <Tag
                v-if="gs.stage === 'final_group'"
                value="Pontos zerados para a Final"
                severity="warn"
              />
            </div>

            <Tag
              :value="
                gs.needsTieBreakDraw
                  ? 'Empate pendente'
                  : gs.allMatchesCompleted
                    ? 'Concluído'
                    : 'Em andamento'
              "
              :severity="
                gs.needsTieBreakDraw
                  ? 'warn'
                  : gs.allMatchesCompleted
                    ? 'success'
                    : 'info'
              "
            />
          </div>

          <Message
            v-if="gs.needsTieBreakDraw"
            severity="warn"
            :closable="false"
            class="tie-alert"
          >
            <div class="tie-alert-content">
              <span>
                Empate exato nos critérios numéricos (vitórias, saldo e pontos
                feitos).
              </span>
              <Button
                v-if="isAdmin"
                type="button"
                label="Sortear Desempate"
                icon="pi pi-sync"
                severity="warn"
                size="small"
                :loading="busy"
                @click="emit('resolveTie', gs.groupId)"
              />
            </div>
          </Message>

          <!-- Standings Table -->
          <div class="standings-scroll">
            <table class="standings-table">
              <thead>
                <tr>
                  <th class="col-pos">#</th>
                  <th>{{ isKob ? 'Jogador' : 'Dupla' }}</th>
                  <th class="col-num" title="Jogos">J</th>
                  <th class="col-num" title="Vitórias">V</th>
                  <th class="col-num" title="Pontuação">PTS</th>
                  <th class="col-num" title="Pontos feitos">PF</th>
                  <th class="col-num" title="Pontos sofridos">PS</th>
                  <th class="col-num" title="Saldo de pontos">SP</th>
                </tr>
              </thead>
              <tbody>
                <tr
                  v-for="(row, idx) in gs.rows"
                  :key="row.entryId"
                  :class="{
                    'is-top-row': getQualificationTag(gs, idx) !== null,
                  }"
                >
                  <td class="col-pos tabular-nums">{{ idx + 1 }}º</td>
                  <td class="col-name">
                    <div class="standing-name-cell">
                      <span class="standing-name">{{ row.displayName }}</span>
                      <Tag
                        v-if="getQualificationTag(gs, idx)"
                        :value="getQualificationTag(gs, idx)!.label"
                        :severity="getQualificationTag(gs, idx)!.severity"
                      />
                      <Tag
                        v-if="row.tieResolvedByDraw"
                        value="Sorteio"
                        severity="secondary"
                      />
                    </div>
                  </td>
                  <td class="col-num tabular-nums">{{ row.played }}</td>
                  <td class="col-num tabular-nums font-bold">{{ row.wins }}</td>
                  <td class="col-num tabular-nums">{{ row.tablePoints }}</td>
                  <td class="col-num tabular-nums">{{ row.pointsFor }}</td>
                  <td class="col-num tabular-nums">{{ row.pointsAgainst }}</td>
                  <td
                    class="col-num tabular-nums"
                    :class="{
                      'diff-pos': row.pointDiff > 0,
                      'diff-neg': row.pointDiff < 0,
                    }"
                  >
                    {{ formatDiff(row.pointDiff) }}
                  </td>
                </tr>
              </tbody>
            </table>
          </div>

          <!-- Group Matches -->
          <div class="group-matches-section">
            <div class="group-matches-title">Jogos do {{ gs.groupName }}</div>
            <div class="matches-grid">
              <article
                v-for="match in getMatchesForGroup(gs.groupId)"
                :key="match.id"
                class="match-card"
                :class="{
                  'is-completed': match.status === 'completed',
                  'is-live': match.status === 'in_progress',
                }"
              >
                <div class="match-card-header">
                  <div class="match-label-group">
                    <span
                      v-if="match.matchNumber > 0"
                      class="match-order-badge tabular-nums"
                    >
                      #{{ match.matchNumber }}
                    </span>
                    <span
                      v-if="match.courtNumber"
                      class="match-court-pill tabular-nums"
                      :class="`is-court-${match.courtNumber}`"
                    >
                      Q{{ match.courtNumber }}
                    </span>
                    <span class="match-label">{{ match.label }}</span>
                  </div>
                  <Tag
                    :value="
                      match.status === 'completed'
                        ? 'Encerrado'
                        : match.status === 'in_progress'
                          ? 'Ao vivo'
                          : 'Pendente'
                    "
                    :severity="
                      match.status === 'completed'
                        ? 'success'
                        : match.status === 'in_progress'
                          ? 'warn'
                          : 'secondary'
                    "
                  />
                </div>

                <div class="match-teams">
                  <div
                    class="match-team-row"
                    :class="{ 'is-winner': match.winnerSide === 'A' }"
                  >
                    <span class="match-team-name">
                      {{ formatSideNames(match.sideAEntryIds) }}
                    </span>
                    <span class="match-team-scores tabular-nums">
                      <span
                        v-for="(s, idx) in match.sets"
                        :key="`a-${idx}`"
                        class="set-chip"
                      >
                        {{ s.scoreA }}
                      </span>
                      <span v-if="match.sets.length === 0" class="set-empty">
                        —
                      </span>
                    </span>
                  </div>

                  <div
                    class="match-team-row"
                    :class="{ 'is-winner': match.winnerSide === 'B' }"
                  >
                    <span class="match-team-name">
                      {{ formatSideNames(match.sideBEntryIds) }}
                    </span>
                    <span class="match-team-scores tabular-nums">
                      <span
                        v-for="(s, idx) in match.sets"
                        :key="`b-${idx}`"
                        class="set-chip"
                      >
                        {{ s.scoreB }}
                      </span>
                      <span v-if="match.sets.length === 0" class="set-empty">
                        —
                      </span>
                    </span>
                  </div>
                </div>

                <div v-if="canEditGroupMatch(match)" class="match-card-footer">
                  <Button
                    type="button"
                    :label="
                      match.status === 'completed' ? 'Editar placar' : 'Lançar placar'
                    "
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
        </section>
      </template>

      <template v-else>
        <section
          v-for="section in orderedMatchSections"
          :key="section.id"
          class="surface-card group-card"
          :class="{ 'is-final-group': section.id === 'final_group' }"
        >
          <div class="group-header">
            <h3 class="group-title">{{ section.title }}</h3>
            <span class="ordered-count tabular-nums">
              {{ section.matches.length }}
              {{ section.matches.length === 1 ? 'jogo' : 'jogos' }}
            </span>
          </div>

          <div v-if="section.slots.length > 0" class="schedule-slots-list">
            <div
              v-for="slotItem in section.slots"
              :key="slotItem.slot"
              class="schedule-slot-row"
            >
              <div class="schedule-slot-header">
                <span class="schedule-slot-title tabular-nums">
                  Rodada {{ slotItem.slot }}
                </span>
                <span class="schedule-slot-meta">
                  <template v-if="slotItem.sameGroupName">
                    {{ slotItem.sameGroupName }} · 2 quadras simultâneas
                  </template>
                  <template v-else-if="slotItem.matches.length === 2">
                    2 quadras simultâneas
                  </template>
                  <template v-else>
                    Quadra {{ slotItem.matches[0]?.courtNumber ?? 1 }}
                  </template>
                </span>
              </div>

              <div class="slot-courts-grid">
                <article
                  v-for="match in slotItem.matches"
                  :key="match.id"
                  class="match-card"
                  :class="{
                    'is-completed': match.status === 'completed',
                    'is-live': match.status === 'in_progress',
                  }"
                >
                  <div class="match-card-header">
                    <div class="match-label-group">
                      <span
                        v-if="match.matchNumber > 0"
                        class="match-order-badge tabular-nums"
                      >
                        #{{ match.matchNumber }}
                      </span>
                      <span
                        v-if="match.courtNumber"
                        class="match-court-pill tabular-nums"
                        :class="`is-court-${match.courtNumber}`"
                      >
                        Quadra {{ match.courtNumber }}
                      </span>
                      <span class="match-label">{{ match.label }}</span>
                    </div>
                    <Tag
                      :value="
                        match.status === 'completed'
                          ? 'Encerrado'
                          : match.status === 'in_progress'
                            ? 'Ao vivo'
                            : 'Pendente'
                      "
                      :severity="
                        match.status === 'completed'
                          ? 'success'
                          : match.status === 'in_progress'
                            ? 'warn'
                            : 'secondary'
                      "
                    />
                  </div>

                  <div class="match-teams">
                    <div
                      class="match-team-row"
                      :class="{ 'is-winner': match.winnerSide === 'A' }"
                    >
                      <span class="match-team-name">
                        {{ formatSideNames(match.sideAEntryIds) }}
                      </span>
                      <span class="match-team-scores tabular-nums">
                        <span
                          v-for="(s, idx) in match.sets"
                          :key="`a-${idx}`"
                          class="set-chip"
                        >
                          {{ s.scoreA }}
                        </span>
                        <span v-if="match.sets.length === 0" class="set-empty">
                          —
                        </span>
                      </span>
                    </div>

                    <div
                      class="match-team-row"
                      :class="{ 'is-winner': match.winnerSide === 'B' }"
                    >
                      <span class="match-team-name">
                        {{ formatSideNames(match.sideBEntryIds) }}
                      </span>
                      <span class="match-team-scores tabular-nums">
                        <span
                          v-for="(s, idx) in match.sets"
                          :key="`b-${idx}`"
                          class="set-chip"
                        >
                          {{ s.scoreB }}
                        </span>
                        <span v-if="match.sets.length === 0" class="set-empty">
                          —
                        </span>
                      </span>
                    </div>
                  </div>

                  <div v-if="canEditGroupMatch(match)" class="match-card-footer">
                    <Button
                      type="button"
                      :label="
                        match.status === 'completed' ? 'Editar placar' : 'Lançar placar'
                      "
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
          </div>

          <div v-else class="matches-grid">
            <article
              v-for="match in section.matches"
              :key="match.id"
              class="match-card"
              :class="{
                'is-completed': match.status === 'completed',
                'is-live': match.status === 'in_progress',
              }"
            >
              <div class="match-card-header">
                <div class="match-label-group">
                  <span
                    v-if="match.matchNumber > 0"
                    class="match-order-badge tabular-nums"
                  >
                    #{{ match.matchNumber }}
                  </span>
                  <span class="match-label">{{ match.label }}</span>
                </div>
                <Tag
                  :value="
                    match.status === 'completed'
                      ? 'Encerrado'
                      : match.status === 'in_progress'
                        ? 'Ao vivo'
                        : 'Pendente'
                  "
                  :severity="
                    match.status === 'completed'
                      ? 'success'
                      : match.status === 'in_progress'
                        ? 'warn'
                        : 'secondary'
                  "
                />
              </div>

              <div class="match-teams">
                <div
                  class="match-team-row"
                  :class="{ 'is-winner': match.winnerSide === 'A' }"
                >
                  <span class="match-team-name">
                    {{ formatSideNames(match.sideAEntryIds) }}
                  </span>
                  <span class="match-team-scores tabular-nums">
                    <span
                      v-for="(s, idx) in match.sets"
                      :key="`a-${idx}`"
                      class="set-chip"
                    >
                      {{ s.scoreA }}
                    </span>
                    <span v-if="match.sets.length === 0" class="set-empty">
                      —
                    </span>
                  </span>
                </div>

                <div
                  class="match-team-row"
                  :class="{ 'is-winner': match.winnerSide === 'B' }"
                >
                  <span class="match-team-name">
                    {{ formatSideNames(match.sideBEntryIds) }}
                  </span>
                  <span class="match-team-scores tabular-nums">
                    <span
                      v-for="(s, idx) in match.sets"
                      :key="`b-${idx}`"
                      class="set-chip"
                    >
                      {{ s.scoreB }}
                    </span>
                    <span v-if="match.sets.length === 0" class="set-empty">
                      —
                    </span>
                  </span>
                </div>
              </div>

              <div v-if="canEditGroupMatch(match)" class="match-card-footer">
                <Button
                  type="button"
                  :label="
                    match.status === 'completed' ? 'Editar placar' : 'Lançar placar'
                  "
                  icon="pi pi-sliders-h"
                  severity="secondary"
                  outlined
                  size="small"
                  @click="emit('openScore', match)"
                />
              </div>
            </article>
          </div>
        </section>
      </template>
      </div>
    </template>
  </div>
</template>

<style scoped>
.groups-panel,
.groups-view-content {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.phase-control-bar {
  padding: 0.9rem 1.15rem;
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.phase-control-info {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
}

.phase-control-title {
  font-weight: 800;
  font-size: 0.96rem;
  color: var(--ink-900);
}

.phase-control-sub {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.phase-control-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.group-card {
  padding: 1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.group-card.is-final-group {
  border-color: var(--sun-500);
  box-shadow: 0 8px 24px rgba(217, 98, 43, 0.1);
}

.group-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.group-title-wrap {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.group-title {
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--ink-900);
}

.tie-alert-content {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  width: 100%;
}

.standings-scroll {
  overflow-x: auto;
}

.standings-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.84rem;
}

.standings-table th,
.standings-table td {
  padding: 0.55rem 0.6rem;
  border-bottom: 1px solid var(--border);
  text-align: left;
}

.standings-table th {
  font-size: 0.74rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-500);
  background: var(--sand-50);
}

.col-pos {
  width: 2.75rem;
  font-weight: 700;
  color: var(--ink-700);
}

.col-num {
  width: 3rem;
  text-align: center !important;
}

.font-bold {
  font-weight: 800;
  color: var(--ink-900);
}

.standing-name-cell {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.standing-name {
  font-weight: 700;
  color: var(--ink-900);
}

.diff-pos {
  color: #15803d;
  font-weight: 700;
}

.diff-neg {
  color: #b91c1c;
  font-weight: 600;
}

.group-matches-section {
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.group-matches-title {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-500);
  text-transform: uppercase;
  letter-spacing: 0.04em;
}

.matches-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(260px, 1fr));
  gap: 0.65rem;
}

.match-card {
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--sand-50);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.match-card.is-live {
  border-color: var(--sun-500);
  background: #fffaf5;
}

.match-card.is-completed {
  background: var(--surface);
}

.groups-view-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.compact-tabs {
  margin-bottom: 0;
}

.ordered-count {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-500);
}

.match-card-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.4rem;
}

.match-label-group {
  display: inline-flex;
  align-items: center;
  flex-wrap: wrap;
  gap: 0.35rem;
  min-width: 0;
}

.match-order-badge {
  display: inline-flex;
  align-items: center;
  padding: 0.08rem 0.4rem;
  border-radius: 6px;
  background: rgba(20, 45, 76, 0.08);
  color: var(--ink-700);
  font-size: 0.72rem;
  font-weight: 800;
  flex-shrink: 0;
}

.match-court-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.08rem 0.44rem;
  border-radius: 6px;
  font-size: 0.7rem;
  font-weight: 800;
  color: #ffffff;
  flex-shrink: 0;
}

.match-court-pill.is-court-1 {
  background: var(--sun-500);
}

.match-court-pill.is-court-2 {
  background: var(--ocean-500);
}

.schedule-slots-list {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.schedule-slot-row {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  background: var(--sand-50);
  border: 1px solid var(--border);
}

.schedule-slot-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.schedule-slot-title {
  font-size: 0.82rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-900);
}

.schedule-slot-meta {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--ink-500);
}

.slot-courts-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
}

@media (max-width: 680px) {
  .slot-courts-grid {
    grid-template-columns: 1fr;
  }
}

.match-label {
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--ink-500);
}

.match-teams {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.match-team-row {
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

.match-team-row.is-winner {
  border-color: #16a34a;
  background: #f0fdf4;
  font-weight: 700;
}

.match-team-name {
  font-size: 0.84rem;
  color: var(--ink-900);
  min-width: 0;
  word-break: break-word;
}

.match-team-scores {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
}

.set-chip {
  min-width: 1.55rem;
  padding: 0.1rem 0.35rem;
  border-radius: 6px;
  background: var(--sand-100);
  text-align: center;
  font-weight: 800;
  font-size: 0.82rem;
  color: var(--ink-900);
}

.set-empty {
  color: var(--ink-400);
  font-size: 0.82rem;
}

.match-card-footer {
  display: flex;
  justify-content: flex-end;
}
</style>
