<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef } from 'vue';
import { RouterLink } from 'vue-router';
import { tournamentsApi } from '../../services/api';
import type { TournamentCategory } from '../../types';
import {
  extractCompletedPodiumHighlights,
  FIM_DE_ANO_TOURNAMENT_CONFIG,
} from '../../utils/tournament';

const categories = shallowRef<TournamentCategory[]>([]);
let activeController: AbortController | null = null;

const podiumHighlights = computed(() =>
  extractCompletedPodiumHighlights(categories.value),
);

const isSingleCard = computed(() => podiumHighlights.value.length === 1);

async function fetchTournamentPodiums() {
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;
  try {
    const list = await tournamentsApi.listCategories(controller.signal);
    if (!controller.signal.aborted) {
      categories.value = list;
    }
  } catch {
    // Silent fallback so tournament podium fetching never blocks the schedule page
  } finally {
    if (activeController === controller) {
      activeController = null;
    }
  }
}

onMounted(() => {
  void fetchTournamentPodiums();
});

onBeforeUnmount(() => {
  activeController?.abort();
  activeController = null;
});
</script>

<template>
  <section
    v-if="podiumHighlights.length > 0"
    class="surface-card home-podium-banner"
    aria-label="Pódio dos vencedores do torneio"
  >
    <div class="home-podium-header">
      <div class="home-podium-title-wrap">
        <i class="pi pi-trophy home-podium-trophy" aria-hidden="true" />
        <h2 class="home-podium-heading">
          Vencedores — {{ FIM_DE_ANO_TOURNAMENT_CONFIG.name }}
        </h2>
      </div>

      <RouterLink
        :to="{
          name: 'tournament',
          query: { torneio: FIM_DE_ANO_TOURNAMENT_CONFIG.slug },
        }"
        class="home-podium-all-link"
      >
        <span>Ver torneio</span>
        <i class="pi pi-arrow-right" aria-hidden="true" />
      </RouterLink>
    </div>

    <div class="home-podium-grid" :class="{ 'is-single': isSingleCard }">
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
            class="podium-cat-link"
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
          :class="{ 'is-horizontal': isSingleCard }"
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
</template>

<style scoped>
.home-podium-banner {
  padding: 0.85rem 1.05rem;
  margin-bottom: 1.1rem;
  border-color: #e9c46a;
  background: linear-gradient(135deg, #fffcf2 0%, #ffffff 100%);
  display: flex;
  flex-direction: column;
  gap: 0.7rem;
}

.home-podium-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.home-podium-title-wrap {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  min-width: 0;
}

.home-podium-trophy {
  color: #d97706;
  font-size: 1rem;
  flex-shrink: 0;
}

.home-podium-heading {
  font-size: 0.98rem;
  font-weight: 800;
  color: var(--ink-900);
}

.home-podium-all-link {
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

.home-podium-all-link:hover {
  background: rgba(217, 98, 43, 0.08);
  color: var(--sun-600);
}

.home-podium-all-link:focus-visible {
  outline: 2px solid var(--sun-500);
  outline-offset: 2px;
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

.podium-cat-link {
  display: inline-flex;
  align-items: center;
  gap: 0.25rem;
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

.podium-cat-link:hover {
  background: var(--sand-100);
  color: var(--ink-900);
}

.podium-cat-link:focus-visible {
  outline: 2px solid var(--sun-500);
  outline-offset: 2px;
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
  .home-podium-all-link,
  .podium-cat-link {
    transition: none;
  }
}
</style>
