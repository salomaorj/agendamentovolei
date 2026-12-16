<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue';
import { RouterLink } from 'vue-router';
import Tag from 'primevue/tag';
import { tournamentsApi } from '../../services/api';
import type { TournamentCategory, TournamentMatch } from '../../types';
import {
  extractCompletedPodiumHighlights,
  extractHomeUpcomingMatchesByCourt,
  extractOverviewMatches,
  FIM_DE_ANO_TOURNAMENT_CONFIG,
  getTournamentPollIntervalMs,
  TOURNAMENT_IDLE_POLL_MS,
  type TournamentSectionTab,
} from '../../utils/tournament';

const ERROR_RETRY_POLL_MS = 15_000;

const categories = shallowRef<TournamentCategory[]>([]);
let activeController: AbortController | null = null;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let disposed = false;

const liveMatches = computed(
  () => extractOverviewMatches(categories.value, 0).liveMatches,
);

const upcomingByCourt = computed(() =>
  extractHomeUpcomingMatchesByCourt(categories.value),
);

const podiumHighlights = computed(() =>
  extractCompletedPodiumHighlights(categories.value),
);

const hasLiveOrUpcoming = computed(
  () => liveMatches.value.length > 0 || upcomingByCourt.value.length > 0,
);

const hasAnyContent = computed(
  () => hasLiveOrUpcoming.value || podiumHighlights.value.length > 0,
);

const isSinglePodium = computed(() => podiumHighlights.value.length === 1);

const upcomingSectionLabel = computed(() => {
  const list = upcomingByCourt.value;
  if (
    list.length === 2 &&
    list.every(
      (item) =>
        item.match.courtNumber === 1 || item.match.courtNumber === 2,
    )
  ) {
    return 'Próximos jogos · 1 por quadra';
  }
  return list.length === 1 ? 'Próximo jogo' : 'Próximos jogos';
});

function getCategoryTargetSection(match: TournamentMatch): TournamentSectionTab {
  return match.stage === 'knockout' ? 'chaves' : 'grupos';
}

function clearPollTimer() {
  if (pollTimer !== null) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

function scheduleNextPoll(delayMs: number) {
  clearPollTimer();
  if (disposed || document.visibilityState === 'hidden') return;
  pollTimer = setTimeout(() => {
    void pollTournamentData();
  }, delayMs);
}

async function pollTournamentData() {
  if (disposed) return;
  clearPollTimer();
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  let nextDelay = TOURNAMENT_IDLE_POLL_MS;

  try {
    const list = await tournamentsApi.listCategories(controller.signal);
    if (!controller.signal.aborted && !disposed) {
      categories.value = list;
      nextDelay = getTournamentPollIntervalMs(list);
    }
  } catch {
    nextDelay = ERROR_RETRY_POLL_MS;
  } finally {
    if (activeController === controller) {
      activeController = null;
    }
    if (!controller.signal.aborted && !disposed) {
      scheduleNextPoll(nextDelay);
    }
  }
}

function handleVisibilityChange() {
  if (disposed) return;
  if (document.visibilityState === 'hidden') {
    clearPollTimer();
    activeController?.abort();
    activeController = null;
  } else {
    void pollTournamentData();
  }
}

onMounted(() => {
  disposed = false;
  document.addEventListener('visibilitychange', handleVisibilityChange);
  void pollTournamentData();
});

onBeforeUnmount(() => {
  disposed = true;
  clearPollTimer();
  activeController?.abort();
  activeController = null;
  document.removeEventListener('visibilitychange', handleVisibilityChange);
});
</script>

<template>
  <div v-if="hasAnyContent" class="home-tournament-stack">
    <!-- Live Matches & Next Up per Court -->
    <section
      v-if="hasLiveOrUpcoming"
      class="surface-card home-live-banner"
      aria-label="Jogos ao vivo e próximos jogos do torneio"
    >
      <div class="home-banner-header">
        <div class="home-banner-title-wrap">
          <span
            v-if="liveMatches.length > 0"
            class="live-pulse-dot"
            aria-hidden="true"
          />
          <i
            v-else
            class="pi pi-clock home-upcoming-icon"
            aria-hidden="true"
          />
          <h2 class="home-banner-heading">
            {{
              liveMatches.length > 0
                ? `Jogos ao vivo — ${FIM_DE_ANO_TOURNAMENT_CONFIG.name}`
                : `Próximos jogos — ${FIM_DE_ANO_TOURNAMENT_CONFIG.name}`
            }}
          </h2>
          <span v-if="liveMatches.length > 0" class="home-live-caption">
            Placar ponto a ponto
          </span>
        </div>

        <RouterLink
          :to="{
            name: 'tournament',
            query: { torneio: FIM_DE_ANO_TOURNAMENT_CONFIG.slug },
          }"
          class="home-banner-link"
        >
          <span>Ver torneio</span>
          <i class="pi pi-arrow-right" aria-hidden="true" />
        </RouterLink>
      </div>

      <!-- Live Scoreboard -->
      <div
        v-if="liveMatches.length > 0"
        class="home-live-subsection"
        aria-live="polite"
      >
        <div
          class="home-matches-grid"
          :class="{ 'is-single': liveMatches.length === 1 }"
        >
          <article
            v-for="item in liveMatches"
            :key="`live-${item.match.id}`"
            class="home-match-card is-live"
          >
            <div class="home-match-top">
              <div class="home-match-badges">
                <Tag value="Ao vivo" severity="warn" />
                <span
                  v-if="item.match.courtNumber"
                  class="match-court-pill tabular-nums"
                  :class="`is-court-${item.match.courtNumber}`"
                >
                  Quadra {{ item.match.courtNumber }}
                </span>
                <span
                  v-if="item.match.matchNumber > 0"
                  class="match-order-badge tabular-nums"
                >
                  #{{ item.match.matchNumber }}
                </span>
              </div>

              <RouterLink
                :to="{
                  name: 'tournament',
                  query: {
                    torneio: FIM_DE_ANO_TOURNAMENT_CONFIG.slug,
                    categoria: item.category.slug,
                    secao: getCategoryTargetSection(item.match),
                  },
                }"
                class="home-cat-link"
                :aria-label="`Ver ${item.category.name}`"
              >
                <span>Ver</span>
                <i class="pi pi-chevron-right" aria-hidden="true" />
              </RouterLink>
            </div>

            <div class="home-match-meta">
              <div class="home-match-category">{{ item.category.name }}</div>
              <div class="home-match-context">{{ item.contextLabel }}</div>
            </div>

            <div class="home-match-teams tabular-nums">
              <div class="home-team-row">
                <span class="home-team-name">{{ item.sideALabel }}</span>
                <span class="home-team-scores tabular-nums">
                  <span
                    v-for="(s, idx) in item.match.sets"
                    :key="`la-${idx}`"
                    class="set-chip"
                    :class="{
                      'is-current-set': idx === item.match.sets.length - 1,
                    }"
                  >
                    {{ s.scoreA }}
                  </span>
                  <span
                    v-if="item.match.sets.length === 0"
                    class="set-chip is-current-set"
                  >
                    0
                  </span>
                </span>
              </div>

              <div class="home-team-row">
                <span class="home-team-name">{{ item.sideBLabel }}</span>
                <span class="home-team-scores tabular-nums">
                  <span
                    v-for="(s, idx) in item.match.sets"
                    :key="`lb-${idx}`"
                    class="set-chip"
                    :class="{
                      'is-current-set': idx === item.match.sets.length - 1,
                    }"
                  >
                    {{ s.scoreB }}
                  </span>
                  <span
                    v-if="item.match.sets.length === 0"
                    class="set-chip is-current-set"
                  >
                    0
                  </span>
                </span>
              </div>
            </div>
          </article>
        </div>
      </div>

      <!-- Next Two Matches (1 per court) -->
      <div
        v-if="upcomingByCourt.length > 0"
        class="home-upcoming-subsection"
      >
        <div class="home-subsection-title">{{ upcomingSectionLabel }}</div>

        <div
          class="home-matches-grid"
          :class="{ 'is-single': upcomingByCourt.length === 1 }"
        >
          <article
            v-for="item in upcomingByCourt"
            :key="`up-${item.match.id}`"
            class="home-match-card is-upcoming"
          >
            <div class="home-match-top">
              <div class="home-match-badges">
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
                <span
                  v-if="item.match.matchNumber > 0"
                  class="match-order-badge tabular-nums"
                >
                  #{{ item.match.matchNumber }}
                </span>
              </div>

              <RouterLink
                :to="{
                  name: 'tournament',
                  query: {
                    torneio: FIM_DE_ANO_TOURNAMENT_CONFIG.slug,
                    categoria: item.category.slug,
                    secao: getCategoryTargetSection(item.match),
                  },
                }"
                class="home-cat-link"
                :aria-label="`Ver ${item.category.name}`"
              >
                <span>Ver</span>
                <i class="pi pi-chevron-right" aria-hidden="true" />
              </RouterLink>
            </div>

            <div class="home-match-meta">
              <div class="home-match-category">{{ item.category.name }}</div>
              <div class="home-match-context">{{ item.contextLabel }}</div>
            </div>

            <div class="home-match-teams">
              <div class="home-team-row">
                <span class="home-team-name">{{ item.sideALabel }}</span>
                <span class="set-empty">—</span>
              </div>
              <div class="home-team-row">
                <span class="home-team-name">{{ item.sideBLabel }}</span>
                <span class="set-empty">—</span>
              </div>
            </div>
          </article>
        </div>
      </div>
    </section>

    <!-- Completed Category Podiums -->
    <section
      v-if="podiumHighlights.length > 0"
      class="surface-card home-podium-banner"
      aria-label="Pódio dos vencedores do torneio"
    >
      <div class="home-banner-header">
        <div class="home-banner-title-wrap">
          <i class="pi pi-trophy home-podium-trophy" aria-hidden="true" />
          <h2 class="home-banner-heading">
            Vencedores — {{ FIM_DE_ANO_TOURNAMENT_CONFIG.name }}
          </h2>
        </div>

        <RouterLink
          :to="{
            name: 'tournament',
            query: { torneio: FIM_DE_ANO_TOURNAMENT_CONFIG.slug },
          }"
          class="home-banner-link"
        >
          <span>Ver torneio</span>
          <i class="pi pi-arrow-right" aria-hidden="true" />
        </RouterLink>
      </div>

      <div class="home-podium-grid" :class="{ 'is-single': isSinglePodium }">
        <article
          v-for="item in podiumHighlights"
          :key="item.key"
          class="podium-highlight-card"
        >
          <div class="podium-card-top">
            <div class="podium-card-heading">
              <h3 class="podium-cat-name">{{ item.categoryName }}</h3>
              <span class="podium-series-pill" :class="`is-${item.seriesKey}`">
                {{ item.seriesLabel }}
              </span>
            </div>

            <RouterLink
              :to="{
                name: 'tournament',
                query: {
                  torneio: item.tournamentSlug,
                  categoria: item.categorySlug,
                  secao: item.targetSection,
                },
              }"
              class="home-cat-link"
              :aria-label="`Ver ${item.seriesLabel} de ${item.categoryName}`"
            >
              <span>{{
                item.seriesKey === 'king' ? 'Ver fase final' : 'Ver chaves'
              }}</span>
              <i class="pi pi-chevron-right" aria-hidden="true" />
            </RouterLink>
          </div>

          <div
            class="podium-places-list"
            :class="{ 'is-horizontal': isSinglePodium }"
          >
            <div class="podium-place-row is-first">
              <span class="medal-badge is-gold tabular-nums">1º</span>
              <span class="podium-player-name">{{ item.first }}</span>
            </div>
            <div class="podium-place-row">
              <span class="medal-badge is-silver tabular-nums">2º</span>
              <span class="podium-player-name">{{ item.second }}</span>
            </div>
            <div class="podium-place-row">
              <span class="medal-badge is-bronze tabular-nums">3º</span>
              <span class="podium-player-name">{{ item.third }}</span>
            </div>
          </div>
        </article>
      </div>
    </section>
  </div>
</template>

<style scoped>
.home-tournament-stack {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  margin-bottom: 1.1rem;
}

.home-live-banner {
  padding: 0.85rem 1.05rem;
  border-color: var(--sun-500);
  background: linear-gradient(135deg, #fffaf6 0%, #ffffff 100%);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.home-podium-banner {
  padding: 0.85rem 1.05rem;
  border-color: #e9c46a;
  background: linear-gradient(135deg, #fffcf2 0%, #ffffff 100%);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.home-banner-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.home-banner-title-wrap {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
  min-width: 0;
}

.live-pulse-dot {
  width: 9px;
  height: 9px;
  border-radius: 999px;
  background: var(--sun-500);
  flex-shrink: 0;
  animation: homeLivePulse 1.6s ease-in-out infinite;
}

@keyframes homeLivePulse {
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

.home-upcoming-icon {
  color: var(--ocean-500);
  font-size: 0.96rem;
  flex-shrink: 0;
}

.home-podium-trophy {
  color: #d97706;
  font-size: 1rem;
  flex-shrink: 0;
}

.home-banner-heading {
  font-size: 0.98rem;
  font-weight: 800;
  color: var(--ink-900);
}

.home-live-caption {
  font-size: 0.74rem;
  font-weight: 700;
  color: var(--sun-600);
  background: var(--sun-100);
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
}

.home-banner-link {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  padding: 0.25rem 0.55rem;
  border-radius: 8px;
  font-size: 0.8rem;
  font-weight: 700;
  color: var(--sun-600);
  text-decoration: none;
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.home-banner-link:hover {
  background: rgba(217, 98, 43, 0.08);
  color: var(--sun-600);
}

.home-banner-link:focus-visible {
  outline: 2px solid var(--sun-500);
  outline-offset: 2px;
}

.home-live-subsection,
.home-upcoming-subsection {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.home-subsection-title {
  font-size: 0.74rem;
  font-weight: 800;
  text-transform: uppercase;
  letter-spacing: 0.04em;
  color: var(--ink-500);
}

.home-matches-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.65rem;
}

.home-matches-grid.is-single {
  grid-template-columns: 1fr;
}

@media (max-width: 720px) {
  .home-matches-grid {
    grid-template-columns: 1fr;
  }
}

.home-match-card {
  padding: 0.72rem 0.88rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  min-width: 0;
}

.home-match-card.is-live {
  border-color: var(--sun-500);
  background: #fffdfb;
}

.home-match-card.is-upcoming {
  background: var(--sand-50);
}

.home-match-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.45rem;
}

.home-match-badges {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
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

.home-cat-link {
  display: inline-flex;
  align-items: center;
  gap: 0.22rem;
  padding: 0.2rem 0.45rem;
  border-radius: 6px;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--ink-700);
  text-decoration: none;
  flex-shrink: 0;
  transition:
    background-color 0.16s ease,
    color 0.16s ease;
}

.home-cat-link:hover {
  background: var(--sand-100);
  color: var(--ink-900);
}

.home-cat-link:focus-visible {
  outline: 2px solid var(--sun-500);
  outline-offset: 2px;
}

.home-match-meta {
  display: flex;
  flex-direction: column;
  gap: 0.1rem;
  min-width: 0;
}

.home-match-category {
  font-size: 0.8rem;
  font-weight: 800;
  color: var(--ink-900);
  line-height: 1.25;
  word-break: break-word;
}

.home-match-context {
  font-size: 0.74rem;
  font-weight: 600;
  color: var(--ink-500);
}

.home-match-teams {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.home-team-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  padding: 0.34rem 0.52rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--surface);
  min-width: 0;
}

.home-team-name {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-900);
  min-width: 0;
  word-break: break-word;
}

.home-team-scores {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
}

.set-chip {
  min-width: 1.55rem;
  padding: 0.1rem 0.36rem;
  border-radius: 6px;
  background: var(--sand-100);
  text-align: center;
  font-weight: 800;
  font-size: 0.84rem;
  color: var(--ink-900);
}

.set-chip.is-current-set {
  background: var(--sun-100);
  color: var(--sun-600);
}

.set-empty {
  color: var(--ink-400);
  font-size: 0.8rem;
  flex-shrink: 0;
}

.home-podium-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(290px, 1fr));
  gap: 0.65rem;
}

.home-podium-grid.is-single {
  grid-template-columns: 1fr;
}

.podium-highlight-card {
  padding: 0.75rem 0.9rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
  min-width: 0;
}

.podium-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.podium-card-heading {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
  min-width: 0;
}

.podium-cat-name {
  font-size: 0.88rem;
  font-weight: 800;
  color: var(--ink-900);
  line-height: 1.3;
}

.podium-series-pill {
  display: inline-flex;
  align-items: center;
  padding: 0.12rem 0.48rem;
  border-radius: 999px;
  font-size: 0.7rem;
  font-weight: 800;
  flex-shrink: 0;
}

.podium-series-pill.is-king,
.podium-series-pill.is-ouro {
  background: #fef3c7;
  color: #92400e;
}

.podium-series-pill.is-prata {
  background: #e2e8f0;
  color: #334155;
}

.podium-places-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.podium-places-list.is-horizontal {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 0.5rem;
}

@media (max-width: 720px) {
  .podium-places-list.is-horizontal {
    grid-template-columns: 1fr;
  }
}

.podium-place-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  padding: 0.34rem 0.55rem;
  border-radius: 8px;
  border: 1px solid var(--border);
  background: var(--sand-50);
  min-width: 0;
}

.podium-place-row.is-first {
  border-color: #f5c68a;
  background: #fffbeb;
}

.medal-badge {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-width: 1.85rem;
  padding: 0.1rem 0.4rem;
  border-radius: 999px;
  font-size: 0.72rem;
  font-weight: 800;
  flex-shrink: 0;
}

.medal-badge.is-gold {
  background: #fef3c7;
  color: #92400e;
}

.medal-badge.is-silver {
  background: #e2e8f0;
  color: #334155;
}

.medal-badge.is-bronze {
  background: #ffedd5;
  color: #9a3412;
}

.podium-player-name {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-900);
  min-width: 0;
  word-break: break-word;
}

@media (prefers-reduced-motion: reduce) {
  .live-pulse-dot {
    animation: none;
  }

  .home-banner-link,
  .home-cat-link {
    transition: none;
  }
}
</style>
