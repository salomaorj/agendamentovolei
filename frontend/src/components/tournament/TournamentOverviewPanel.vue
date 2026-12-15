<script setup lang="ts">
import { computed } from 'vue';
import Button from 'primevue/button';
import Skeleton from 'primevue/skeleton';
import Tag from 'primevue/tag';
import type { TournamentCategory, TournamentMatch } from '../../types';
import { formatDateShortPtBR } from '../../utils/date';
import {
  canScoreOverviewMatch,
  DEFAULT_UPCOMING_MATCHES_LIMIT,
  extractOverviewMatches,
  getCategoryStatusMeta,
  getPreferredCategorySection,
  getTournamentStatusMeta,
  type TournamentEditionDescriptor,
  type TournamentOverviewMatch,
  type TournamentSectionTab,
} from '../../utils/tournament';

const { editions, featuredTournament, loading, canScore } = defineProps<{
  editions: readonly TournamentEditionDescriptor[];
  featuredTournament: TournamentEditionDescriptor | null;
  loading: boolean;
  canScore: boolean;
}>();

const emit = defineEmits<{
  openTournament: [slug: string];
  openCategory: [
    tournamentSlug: string,
    categorySlug: string,
    section: TournamentSectionTab,
  ];
  openScore: [category: TournamentCategory, match: TournamentMatch];
}>();

const overviewMatches = computed(() =>
  extractOverviewMatches(
    featuredTournament?.categories ?? [],
    DEFAULT_UPCOMING_MATCHES_LIMIT,
  ),
);

const featuredStatusMeta = computed(() =>
  featuredTournament
    ? getTournamentStatusMeta(featuredTournament.status)
    : null,
);

const upcomingCountLabel = computed(() => {
  const shown = overviewMatches.value.upcomingMatches.length;
  const total = overviewMatches.value.totalPendingCount;
  if (total === 0) return '0 pendentes';
  if (total > shown) return `Mostrando ${shown} de ${total} pendentes`;
  return `${total} ${total === 1 ? 'pendente' : 'pendentes'}`;
});

const liveEmptyMessage = computed(() => {
  if (!featuredTournament) return '';
  if (featuredTournament.status === 'completed') {
    return 'Nenhum jogo ao vivo no momento — este torneio já foi encerrado.';
  }
  if (overviewMatches.value.upcomingMatches.length > 0) {
    return 'Nenhum jogo em andamento agora. Confira abaixo os próximos confrontos na fila.';
  }
  return 'Nenhum jogo em andamento no momento. Os confrontos aparecerão aqui após o sorteio dos grupos.';
});

const allGamesTarget = computed<{
  tournamentSlug: string;
  categorySlug: string;
  section: TournamentSectionTab;
} | null>(() => {
  if (!featuredTournament) return null;
  const firstMatch =
    overviewMatches.value.liveMatches[0] ??
    overviewMatches.value.upcomingMatches[0];
  if (firstMatch) {
    const section: TournamentSectionTab =
      firstMatch.match.stage === 'knockout' ? 'chaves' : 'grupos';
    return {
      tournamentSlug: featuredTournament.slug,
      categorySlug: firstMatch.category.slug,
      section,
    };
  }
  const firstCat = featuredTournament.categories[0];
  if (!firstCat) return null;
  return {
    tournamentSlug: featuredTournament.slug,
    categorySlug: firstCat.slug,
    section: getPreferredCategorySection(firstCat),
  };
});

function formatScheduledDate(date: string): string {
  if (!date) return 'Data a definir';
  return formatDateShortPtBR(date);
}

function getMatchSection(match: TournamentMatch): TournamentSectionTab {
  return match.stage === 'knockout' ? 'chaves' : 'grupos';
}

function handleOpenMatchCategory(item: TournamentOverviewMatch) {
  if (!featuredTournament) return;
  emit(
    'openCategory',
    featuredTournament.slug,
    item.category.slug,
    getMatchSection(item.match),
  );
}

function handleOpenAllGames() {
  if (!allGamesTarget.value) {
    if (featuredTournament) emit('openTournament', featuredTournament.slug);
    return;
  }
  emit(
    'openCategory',
    allGamesTarget.value.tournamentSlug,
    allGamesTarget.value.categorySlug,
    allGamesTarget.value.section,
  );
}

function handleOpenFirstCompletedCategory() {
  if (!featuredTournament) return;
  const target =
    featuredTournament.categories.find((c) => c.status === 'completed') ??
    featuredTournament.categories[0];
  if (!target) {
    emit('openTournament', featuredTournament.slug);
    return;
  }
  emit(
    'openCategory',
    featuredTournament.slug,
    target.slug,
    getPreferredCategorySection(target),
  );
}
</script>

<template>
  <div class="overview-panel">
    <div v-if="loading && !featuredTournament" class="overview-skeleton-wrap">
      <Skeleton height="9.5rem" border-radius="16px" />
      <Skeleton height="12rem" border-radius="16px" />
    </div>

    <template v-else-if="featuredTournament">
      <!-- Featured Tournament Card -->
      <section class="surface-card featured-card">
        <div class="featured-top">
          <div class="featured-heading-wrap">
            <div class="featured-badges">
              <Tag
                v-if="featuredStatusMeta"
                :value="featuredStatusMeta.label"
                :severity="featuredStatusMeta.severity"
              />
              <span class="featured-date-pill">
                <i class="pi pi-calendar" aria-hidden="true" />
                {{ featuredTournament.dateSummary }}
              </span>
            </div>

            <h2 class="featured-title">{{ featuredTournament.name }}</h2>
            <p class="featured-subtitle">{{ featuredTournament.subtitle }}</p>
          </div>

          <Button
            type="button"
            :label="`Abrir ${featuredTournament.name}`"
            icon="pi pi-arrow-right"
            icon-pos="right"
            @click="emit('openTournament', featuredTournament.slug)"
          />
        </div>

        <div class="featured-metrics tabular-nums">
          <div class="metric-chip">
            <span class="metric-label">Categorias</span>
            <span class="metric-value">
              {{ featuredTournament.categories.length }}
            </span>
          </div>

          <div class="metric-chip">
            <span class="metric-label">Inscritos</span>
            <span class="metric-value">
              {{ featuredTournament.totalEntries }}
            </span>
          </div>

          <div class="metric-chip">
            <span class="metric-label">Jogos</span>
            <span class="metric-value">
              <template v-if="featuredTournament.totalMatches > 0">
                {{ featuredTournament.completedMatches }}/{{
                  featuredTournament.totalMatches
                }}
              </template>
              <template v-else>Aguardando sorteio</template>
            </span>
          </div>

          <div
            v-if="featuredTournament.liveMatchesCount > 0"
            class="metric-chip is-live"
          >
            <span class="metric-label">Ao vivo agora</span>
            <span class="metric-value">
              {{ featuredTournament.liveMatchesCount }}
            </span>
          </div>
        </div>

        <div
          v-if="featuredTournament.categories.length > 0"
          class="featured-categories-row"
          aria-label="Atalhos das categorias"
        >
          <button
            v-for="cat in featuredTournament.categories"
            :key="cat._id"
            type="button"
            class="overview-cat-pill"
            @click="
              emit(
                'openCategory',
                featuredTournament.slug,
                cat.slug,
                getPreferredCategorySection(cat),
              )
            "
          >
            <span class="overview-cat-pill-name">{{ cat.name }}</span>
            <Tag
              :value="getCategoryStatusMeta(cat.status).label"
              :severity="getCategoryStatusMeta(cat.status).severity"
            />
          </button>
        </div>
      </section>

      <!-- Live Matches -->
      <section class="surface-card overview-section-card">
        <div class="overview-section-header">
          <div class="section-title-group">
            <span
              v-if="overviewMatches.liveMatches.length > 0"
              class="live-pulse-dot"
              aria-hidden="true"
            />
            <h3 class="overview-section-title">Jogos acontecendo agora</h3>
          </div>
          <span class="overview-section-count tabular-nums">
            {{ overviewMatches.liveMatches.length }}
            {{
              overviewMatches.liveMatches.length === 1 ? 'ao vivo' : 'ao vivo'
            }}
          </span>
        </div>

        <div
          v-if="overviewMatches.liveMatches.length > 0"
          class="overview-matches-grid"
        >
          <article
            v-for="item in overviewMatches.liveMatches"
            :key="item.match.id"
            class="overview-match-card is-live"
          >
            <div class="overview-match-top">
              <div class="overview-match-badges">
                <span
                  v-if="item.match.matchNumber > 0"
                  class="match-order-badge tabular-nums"
                >
                  #{{ item.match.matchNumber }}
                </span>
                <span
                  v-if="item.match.courtNumber"
                  class="match-court-pill tabular-nums"
                  :class="`is-court-${item.match.courtNumber}`"
                >
                  Quadra {{ item.match.courtNumber }}
                </span>
                <Tag value="Ao vivo" severity="warn" />
              </div>
              <span class="overview-match-category">{{ item.category.name }}</span>
            </div>

            <div class="overview-match-context">{{ item.contextLabel }}</div>

            <div class="overview-match-teams">
              <div class="overview-team-row">
                <span class="overview-team-name">{{ item.sideALabel }}</span>
                <span class="overview-team-scores tabular-nums">
                  <span
                    v-for="(s, idx) in item.match.sets"
                    :key="`la-${idx}`"
                    class="set-chip"
                  >
                    {{ s.scoreA }}
                  </span>
                  <span v-if="item.match.sets.length === 0" class="set-empty">
                    0
                  </span>
                </span>
              </div>

              <div class="overview-team-row">
                <span class="overview-team-name">{{ item.sideBLabel }}</span>
                <span class="overview-team-scores tabular-nums">
                  <span
                    v-for="(s, idx) in item.match.sets"
                    :key="`lb-${idx}`"
                    class="set-chip"
                  >
                    {{ s.scoreB }}
                  </span>
                  <span v-if="item.match.sets.length === 0" class="set-empty">
                    0
                  </span>
                </span>
              </div>
            </div>

            <div class="overview-match-footer">
              <Button
                v-if="canScoreOverviewMatch(item, canScore)"
                type="button"
                label="Lançar placar"
                icon="pi pi-sliders-h"
                severity="secondary"
                outlined
                size="small"
                @click="emit('openScore', item.category, item.match)"
              />
              <Button
                type="button"
                label="Ver categoria"
                icon="pi pi-external-link"
                text
                size="small"
                @click="handleOpenMatchCategory(item)"
              />
            </div>
          </article>
        </div>

        <div v-else class="overview-empty-inline">
          <i class="pi pi-clock" aria-hidden="true" />
          <span>{{ liveEmptyMessage }}</span>
        </div>
      </section>

      <!-- Upcoming Matches / Scheduled Categories -->
      <section class="surface-card overview-section-card">
        <div class="overview-section-header">
          <div>
            <h3 class="overview-section-title">Próximos jogos</h3>
            <p class="overview-section-sub tabular-nums">
              {{ upcomingCountLabel }}
            </p>
          </div>

          <Button
            v-if="overviewMatches.upcomingMatches.length > 0"
            type="button"
            label="Ver todos os jogos"
            icon="pi pi-arrow-right"
            icon-pos="right"
            severity="secondary"
            outlined
            size="small"
            @click="handleOpenAllGames"
          />
        </div>

        <div
          v-if="overviewMatches.upcomingMatches.length > 0"
          class="overview-matches-grid"
        >
          <article
            v-for="item in overviewMatches.upcomingMatches"
            :key="item.match.id"
            class="overview-match-card"
          >
            <div class="overview-match-top">
              <div class="overview-match-badges">
                <span
                  v-if="item.match.matchNumber > 0"
                  class="match-order-badge tabular-nums"
                >
                  #{{ item.match.matchNumber }}
                </span>
                <span
                  v-if="item.match.courtNumber"
                  class="match-court-pill tabular-nums"
                  :class="`is-court-${item.match.courtNumber}`"
                >
                  Quadra {{ item.match.courtNumber }}
                </span>
                <Tag
                  :value="item.isReady ? 'Próximo' : 'A definir'"
                  :severity="item.isReady ? 'info' : 'secondary'"
                />
              </div>
              <span class="overview-match-category">{{ item.category.name }}</span>
            </div>

            <div class="overview-match-context">{{ item.contextLabel }}</div>

            <div class="overview-match-teams">
              <div class="overview-team-row">
                <span class="overview-team-name">{{ item.sideALabel }}</span>
                <span class="set-empty">—</span>
              </div>
              <div class="overview-team-row">
                <span class="overview-team-name">{{ item.sideBLabel }}</span>
                <span class="set-empty">—</span>
              </div>
            </div>

            <div class="overview-match-footer">
              <Button
                v-if="item.isReady && canScoreOverviewMatch(item, canScore)"
                type="button"
                label="Lançar placar"
                icon="pi pi-sliders-h"
                severity="secondary"
                outlined
                size="small"
                @click="emit('openScore', item.category, item.match)"
              />
              <Button
                type="button"
                label="Ver categoria"
                icon="pi pi-external-link"
                text
                size="small"
                @click="handleOpenMatchCategory(item)"
              />
            </div>
          </article>
        </div>

        <div
          v-else-if="featuredTournament.status === 'scheduled'"
          class="scheduled-categories-block"
        >
          <h4 class="scheduled-block-title">Categorias programadas</h4>
          <div class="scheduled-categories-grid">
            <article
              v-for="cat in featuredTournament.categories"
              :key="cat._id"
              class="scheduled-cat-card"
            >
              <div class="scheduled-cat-top">
                <span class="scheduled-cat-date">
                  <i class="pi pi-calendar" aria-hidden="true" />
                  {{ formatScheduledDate(cat.date) }}
                </span>
                <Tag
                  :value="getCategoryStatusMeta(cat.status).label"
                  :severity="getCategoryStatusMeta(cat.status).severity"
                />
              </div>
              <div class="scheduled-cat-name">{{ cat.name }}</div>
              <div class="scheduled-cat-footer tabular-nums">
                <span class="scheduled-cat-count">
                  {{ cat.entries.length }}/{{ cat.maxEntries }}
                  {{
                    cat.format === 'king_of_the_beach' ? 'jogadores' : 'duplas'
                  }}
                </span>
                <Button
                  type="button"
                  label="Ver inscrições"
                  text
                  size="small"
                  @click="
                    emit(
                      'openCategory',
                      featuredTournament.slug,
                      cat.slug,
                      'inscricoes',
                    )
                  "
                />
              </div>
            </article>
          </div>
        </div>

        <div
          v-else-if="featuredTournament.status === 'completed'"
          class="overview-empty-inline is-between"
        >
          <span>
            Todos os jogos deste torneio foram concluídos. Confira os campeões
            no pódio oficial.
          </span>
          <Button
            type="button"
            label="Ver pódio oficial"
            icon="pi pi-trophy"
            severity="secondary"
            outlined
            size="small"
            @click="handleOpenFirstCompletedCategory"
          />
        </div>

        <div v-else class="overview-empty-inline is-between">
          <span>
            Não há confrontos pendentes no momento. Aguardando sorteio da próxima
            fase.
          </span>
          <Button
            type="button"
            label="Ir para o torneio"
            icon="pi pi-arrow-right"
            icon-pos="right"
            severity="secondary"
            outlined
            size="small"
            @click="emit('openTournament', featuredTournament.slug)"
          />
        </div>
      </section>
    </template>

    <!-- All Tournaments -->
    <section class="surface-card overview-section-card">
      <div class="overview-section-header">
        <div>
          <h3 class="overview-section-title">Todos os torneios</h3>
          <p class="overview-section-sub">
            Acesse o torneio atual ou acompanhe novas competições programadas.
          </p>
        </div>
      </div>

      <div class="editions-grid">
        <article
          v-for="edition in editions"
          :key="edition.slug"
          class="edition-card"
        >
          <div class="edition-card-top">
            <Tag
              :value="getTournamentStatusMeta(edition.status).label"
              :severity="getTournamentStatusMeta(edition.status).severity"
            />
            <span class="featured-date-pill">
              <i class="pi pi-calendar" aria-hidden="true" />
              {{ edition.dateSummary }}
            </span>
          </div>

          <h4 class="edition-card-title">{{ edition.name }}</h4>
          <p class="edition-card-meta tabular-nums">
            {{ edition.categories.length }} categorias ·
            {{ edition.totalEntries }} inscritos
            <template v-if="edition.totalMatches > 0">
              · {{ edition.completedMatches }}/{{ edition.totalMatches }} jogos
            </template>
          </p>

          <div class="edition-card-footer">
            <Button
              type="button"
              label="Acessar torneio"
              icon="pi pi-arrow-right"
              icon-pos="right"
              size="small"
              @click="emit('openTournament', edition.slug)"
            />
          </div>
        </article>

        <article class="edition-card is-upcoming-placeholder">
          <div class="edition-card-top">
            <Tag value="Em breve" severity="secondary" />
          </div>
          <h4 class="edition-card-title">Próximos torneios</h4>
          <p class="edition-card-meta">
            Novos torneios e etapas da Escolinha Bernard serão exibidos aqui
            assim que a programação for aberta.
          </p>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.overview-panel {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.overview-skeleton-wrap {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.featured-card {
  padding: 1.15rem 1.25rem;
  display: flex;
  flex-direction: column;
  gap: 0.95rem;
  border-color: var(--sun-500);
  background: linear-gradient(180deg, #fffaf6 0%, #ffffff 100%);
  box-shadow: 0 8px 24px rgba(217, 98, 43, 0.08);
}

.featured-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
  flex-wrap: wrap;
}

.featured-heading-wrap {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  min-width: 0;
}

.featured-badges {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.featured-date-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-700);
}

.featured-title {
  font-size: 1.28rem;
  font-weight: 800;
  color: var(--ink-900);
  line-height: 1.25;
}

.featured-subtitle {
  margin: 0;
  font-size: 0.85rem;
  color: var(--ink-500);
}

.featured-metrics {
  display: flex;
  align-items: stretch;
  gap: 0.65rem;
  flex-wrap: wrap;
}

.metric-chip {
  padding: 0.5rem 0.8rem;
  border-radius: 10px;
  background: var(--sand-50);
  border: 1px solid var(--border);
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 112px;
}

.metric-chip.is-live {
  border-color: var(--sun-500);
  background: #fff4ec;
}

.metric-label {
  font-size: 0.72rem;
  font-weight: 700;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-500);
}

.metric-value {
  font-family: var(--font-display);
  font-size: 1rem;
  font-weight: 800;
  color: var(--ink-900);
}

.featured-categories-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.overview-cat-pill {
  border: 1px solid var(--border);
  background: var(--surface);
  border-radius: 10px;
  padding: 0.42rem 0.7rem;
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  cursor: pointer;
  color: var(--ink-900);
  font-family: var(--font-sans);
  font-size: 0.8rem;
  font-weight: 700;
  min-width: 0;
  transition:
    border-color 0.16s ease,
    background-color 0.16s ease,
    transform 0.16s ease;
}

.overview-cat-pill:hover {
  border-color: var(--sun-500);
  background: #fffaf6;
  transform: translateY(-1px);
}

.overview-cat-pill:focus-visible {
  outline: 2px solid var(--sun-500);
  outline-offset: 2px;
}

.overview-cat-pill-name {
  min-width: 0;
  text-align: left;
}

.overview-section-card {
  padding: 1.05rem 1.2rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.overview-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.section-title-group {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.live-pulse-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: var(--sun-500);
  flex-shrink: 0;
  animation: livePulse 1.6s ease-in-out infinite;
}

@keyframes livePulse {
  0%,
  100% {
    opacity: 1;
    transform: scale(1);
  }
  50% {
    opacity: 0.45;
    transform: scale(0.82);
  }
}

.overview-section-title {
  font-size: 1.05rem;
  font-weight: 800;
  color: var(--ink-900);
}

.overview-section-sub {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  color: var(--ink-500);
  font-weight: 600;
}

.overview-section-count {
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--ink-500);
}

.overview-matches-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(290px, 1fr));
  gap: 0.75rem;
}

.overview-match-card {
  padding: 0.85rem 0.95rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--sand-50);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  min-width: 0;
}

.overview-match-card.is-live {
  border-color: var(--sun-500);
  background: #fffaf5;
}

.overview-match-top {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  min-width: 0;
}

.overview-match-badges {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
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

.overview-match-category {
  font-size: 0.78rem;
  font-weight: 800;
  color: var(--ink-900);
  line-height: 1.3;
  word-break: break-word;
}

.overview-match-context {
  font-size: 0.76rem;
  font-weight: 600;
  color: var(--ink-500);
}

.overview-match-teams {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.overview-team-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.36rem 0.55rem;
  border-radius: 8px;
  background: var(--surface);
  border: 1px solid var(--border);
  min-width: 0;
}

.overview-team-name {
  font-size: 0.84rem;
  font-weight: 600;
  color: var(--ink-900);
  min-width: 0;
  word-break: break-word;
}

.overview-team-scores {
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
  flex-shrink: 0;
}

.overview-match-footer {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.35rem;
  flex-wrap: wrap;
  margin-top: auto;
}

.overview-empty-inline {
  padding: 0.85rem 1rem;
  border-radius: 12px;
  background: var(--sand-50);
  border: 1px dashed var(--border-strong);
  display: flex;
  align-items: center;
  gap: 0.55rem;
  font-size: 0.85rem;
  color: var(--ink-500);
  font-weight: 600;
  flex-wrap: wrap;
}

.overview-empty-inline.is-between {
  justify-content: space-between;
}

.scheduled-categories-block {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.scheduled-block-title {
  font-size: 0.84rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-500);
}

.scheduled-categories-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(240px, 1fr));
  gap: 0.7rem;
}

.scheduled-cat-card {
  padding: 0.85rem 0.95rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--sand-50);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.scheduled-cat-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.scheduled-cat-date {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--ink-700);
}

.scheduled-cat-name {
  font-family: var(--font-display);
  font-size: 0.92rem;
  font-weight: 800;
  color: var(--ink-900);
  line-height: 1.3;
}

.scheduled-cat-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: auto;
}

.scheduled-cat-count {
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ink-500);
}

.editions-grid {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(270px, 1fr));
  gap: 0.75rem;
}

.edition-card {
  padding: 0.95rem 1.05rem;
  border-radius: 14px;
  border: 1px solid var(--border);
  background: var(--sand-50);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.edition-card.is-upcoming-placeholder {
  border-style: dashed;
  background: var(--surface);
}

.edition-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.edition-card-title {
  font-size: 1rem;
  font-weight: 800;
  color: var(--ink-900);
  line-height: 1.3;
}

.edition-card-meta {
  margin: 0;
  font-size: 0.82rem;
  color: var(--ink-500);
  line-height: 1.45;
}

.edition-card-footer {
  display: flex;
  justify-content: flex-start;
  margin-top: auto;
  padding-top: 0.2rem;
}

@media (prefers-reduced-motion: reduce) {
  .overview-cat-pill {
    transition: none;
  }

  .live-pulse-dot {
    animation: none;
  }
}
</style>
