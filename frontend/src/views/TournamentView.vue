<script setup lang="ts">
import { computed, defineAsyncComponent, shallowRef } from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useAuth } from '../composables/useAuth';
import { useLiveTournamentCategories } from '../composables/useLiveTournamentCategories';
import type { TournamentCategory, TournamentMatch } from '../types';
import {
  buildTournamentEdition,
  FIM_DE_ANO_TOURNAMENT_CONFIG,
  selectFeaturedTournament,
  type TournamentEditionDescriptor,
  type TournamentSectionTab,
} from '../utils/tournament';
import TournamentOverviewPanel from '../components/tournament/TournamentOverviewPanel.vue';
import TournamentEditionSection from '../components/tournament/TournamentEditionSection.vue';

const TournamentScoreModal = defineAsyncComponent({
  loader: () => import('../components/tournament/TournamentScoreModal.vue'),
  delay: 200,
  timeout: 15000,
});

const route = useRoute();
const router = useRouter();
const { state: authState, isAdmin, isStaff, isStudent } = useAuth();

const scoreModalVisible = shallowRef(false);
const scoreModalLoaded = shallowRef(false);
const activeScoreCategoryId = shallowRef<string | null>(null);
const activeScoreMatchId = shallowRef<string | null>(null);

const { categories, loading, loadError, refresh, replaceCategory } =
  useLiveTournamentCategories({
    paused: scoreModalVisible,
    silentErrors: false,
  });

function parseSectionParam(raw: unknown): TournamentSectionTab {
  if (raw === 'grupos' || raw === 'chaves' || raw === 'inscricoes') {
    return raw;
  }
  return 'inscricoes';
}

const editions = computed<TournamentEditionDescriptor[]>(() => [
  buildTournamentEdition(FIM_DE_ANO_TOURNAMENT_CONFIG, categories.value),
]);

const featuredTournament = computed(() =>
  selectFeaturedTournament(editions.value),
);

const activeTournamentSlug = computed<string | null>(() => {
  const rawTorneio =
    typeof route.query.torneio === 'string' ? route.query.torneio : '';
  if (rawTorneio && editions.value.some((e) => e.slug === rawTorneio)) {
    return rawTorneio;
  }

  // Backward compatibility for deep links like /torneio?categoria=...&secao=...
  if (
    !rawTorneio &&
    (typeof route.query.categoria === 'string' ||
      typeof route.query.secao === 'string')
  ) {
    return editions.value[0]?.slug ?? null;
  }

  return null;
});

const activeEdition = computed<TournamentEditionDescriptor | null>(() => {
  if (!activeTournamentSlug.value) return null;
  return (
    editions.value.find((e) => e.slug === activeTournamentSlug.value) ?? null
  );
});

const selectedCategorySlug = computed<string>(() => {
  const list = activeEdition.value?.categories ?? [];
  if (list.length === 0) return '';
  const qCat =
    typeof route.query.categoria === 'string' ? route.query.categoria : '';
  return list.some((c) => c.slug === qCat) ? qCat : list[0].slug;
});

const activeSection = computed<TournamentSectionTab>(() =>
  parseSectionParam(route.query.secao),
);

const activeScoreCategory = computed<TournamentCategory | null>(() => {
  if (!activeScoreCategoryId.value) return null;
  return (
    categories.value.find((c) => c._id === activeScoreCategoryId.value) ?? null
  );
});

const activeScoreMatch = computed<TournamentMatch | null>(() => {
  if (!activeScoreCategory.value || !activeScoreMatchId.value) return null;
  return (
    activeScoreCategory.value.matches.find(
      (m) => m.id === activeScoreMatchId.value,
    ) ?? null
  );
});

function openOverview() {
  if (
    route.query.torneio === undefined &&
    route.query.categoria === undefined &&
    route.query.secao === undefined &&
    route.query.modo === undefined
  ) {
    return;
  }
  const nextQuery = { ...route.query };
  delete nextQuery.torneio;
  delete nextQuery.categoria;
  delete nextQuery.secao;
  delete nextQuery.modo;
  void router.push({ query: nextQuery });
}

function openTournament(slug: string) {
  const curTorneio =
    typeof route.query.torneio === 'string' ? route.query.torneio : '';
  if (
    curTorneio === slug &&
    route.query.categoria === undefined &&
    route.query.secao === undefined &&
    route.query.modo === undefined
  ) {
    return;
  }

  const nextQuery = { ...route.query };
  nextQuery.torneio = slug;
  delete nextQuery.categoria;
  delete nextQuery.secao;
  delete nextQuery.modo;

  if (activeTournamentSlug.value === slug) {
    void router.replace({ query: nextQuery });
  } else {
    void router.push({ query: nextQuery });
  }
}

function handleSelectCategory(slug: string) {
  const edition = activeEdition.value;
  if (!edition) return;

  const targetCat = edition.categories.find((c) => c.slug === slug);
  const nextSection: TournamentSectionTab =
    targetCat?.format === 'king_of_the_beach' && activeSection.value === 'chaves'
      ? 'grupos'
      : activeSection.value;

  const nextQuery = { ...route.query };
  nextQuery.torneio = edition.slug;
  nextQuery.categoria = slug;
  if (nextSection !== 'inscricoes') nextQuery.secao = nextSection;
  else {
    delete nextQuery.secao;
    delete nextQuery.modo;
  }

  void router.replace({ query: nextQuery });
}

function handleSelectSection(section: TournamentSectionTab) {
  const edition = activeEdition.value;
  if (!edition) return;

  const nextQuery = { ...route.query };
  nextQuery.torneio = edition.slug;
  if (selectedCategorySlug.value) {
    nextQuery.categoria = selectedCategorySlug.value;
  } else {
    delete nextQuery.categoria;
  }
  if (section !== 'inscricoes') {
    nextQuery.secao = section;
  } else {
    delete nextQuery.secao;
    delete nextQuery.modo;
  }

  void router.replace({ query: nextQuery });
}

function handleOpenScore(category: TournamentCategory, match: TournamentMatch) {
  if (!isStaff.value) return;
  activeScoreCategoryId.value = category._id;
  activeScoreMatchId.value = match.id;
  scoreModalLoaded.value = true;
  scoreModalVisible.value = true;
}
</script>

<template>
  <section class="tournament-page">
    <div class="page-header tournament-page-header">
      <div>
        <h1 class="page-title">Torneios</h1>
        <p class="page-subtitle">
          Escolinha Bernard de Vôlei - Arena Shopping Tijuca
        </p>
      </div>

      <div class="header-actions">
        <Button
          type="button"
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="small"
          aria-label="Atualizar dados dos torneios"
          :loading="loading"
          @click="refresh"
        />
      </div>
    </div>

    <!-- Hub Navigation Tabs -->
    <div
      class="page-tabs tournament-hub-tabs"
      role="tablist"
      aria-label="Seções de torneios"
    >
      <button
        id="tab-hub-overview"
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: !activeEdition }"
        :aria-selected="!activeEdition"
        aria-controls="panel-tournament-hub"
        @click="openOverview"
      >
        <i class="pi pi-home" aria-hidden="true" />
        <span>Visão Geral</span>
      </button>

      <button
        v-for="edition in editions"
        :id="`tab-hub-${edition.slug}`"
        :key="edition.slug"
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: activeEdition?.slug === edition.slug }"
        :aria-selected="activeEdition?.slug === edition.slug"
        aria-controls="panel-tournament-hub"
        @click="openTournament(edition.slug)"
      >
        <i class="pi pi-trophy" aria-hidden="true" />
        <span>{{ edition.name }}</span>
        <span
          v-if="edition.liveMatchesCount > 0"
          class="page-tab-count tabular-nums"
          :title="`${edition.liveMatchesCount} ${edition.liveMatchesCount === 1 ? 'jogo ao vivo' : 'jogos ao vivo'}`"
        >
          {{ edition.liveMatchesCount }} ao vivo
        </span>
      </button>
    </div>

    <Message v-if="loadError" severity="error" :closable="false">
      {{ loadError }}
    </Message>

    <div
      id="panel-tournament-hub"
      role="tabpanel"
      :aria-labelledby="
        activeEdition ? `tab-hub-${activeEdition.slug}` : 'tab-hub-overview'
      "
    >
      <TournamentOverviewPanel
        v-if="!activeEdition"
        :editions="editions"
        :featured-tournament="featuredTournament"
        :loading="loading"
        :can-score="isStaff"
        @open-score="handleOpenScore"
      />

      <TournamentEditionSection
        v-else
        :edition="activeEdition"
        :selected-category-slug="selectedCategorySlug"
        :active-section="activeSection"
        :loading="loading"
        :is-admin="isAdmin"
        :is-staff="isStaff"
        :is-student="isStudent"
        :current-student="authState.user?.student ?? null"
        @select-category="handleSelectCategory"
        @select-section="handleSelectSection"
        @open-score="handleOpenScore"
        @category-updated="replaceCategory"
        @refresh-requested="refresh"
        @back-to-overview="openOverview"
      />
    </div>

    <TournamentScoreModal
      v-if="isStaff && scoreModalLoaded"
      v-model:visible="scoreModalVisible"
      :category="activeScoreCategory"
      :match="activeScoreMatch"
      @updated="replaceCategory"
    />
  </section>
</template>

<style scoped>
.tournament-page {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.tournament-page-header {
  margin-bottom: 0;
}

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.tournament-hub-tabs {
  margin-bottom: 0;
  flex-wrap: wrap;
  max-width: 100%;
  align-self: flex-start;
}
</style>
