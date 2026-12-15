<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onMounted,
  onUnmounted,
  shallowRef,
  watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import {
  extractErrorMessage,
  isRequestCanceled,
  tournamentsApi,
} from '../services/api';
import { useAuth } from '../composables/useAuth';
import type {
  TournamentCategory,
  TournamentMatch,
  TournamentSeriesPodium,
  TournamentStatus,
} from '../types';
import { formatDateShortPtBR } from '../utils/date';
import TournamentEntriesPanel from '../components/tournament/TournamentEntriesPanel.vue';
import TournamentGroupsPanel from '../components/tournament/TournamentGroupsPanel.vue';
import TournamentBracketPanel from '../components/tournament/TournamentBracketPanel.vue';

const TournamentScoreModal = defineAsyncComponent({
  loader: () =>
    import('../components/tournament/TournamentScoreModal.vue'),
  delay: 200,
  timeout: 15000,
});
const TournamentGuestsModal = defineAsyncComponent({
  loader: () =>
    import('../components/tournament/TournamentGuestsModal.vue'),
  delay: 200,
  timeout: 15000,
});
const TournamentConfigModal = defineAsyncComponent({
  loader: () =>
    import('../components/tournament/TournamentConfigModal.vue'),
  delay: 200,
  timeout: 15000,
});

type SectionTab = 'inscricoes' | 'grupos' | 'chaves';

const route = useRoute();
const router = useRouter();
const toast = useToast();
const confirm = useConfirm();
const { state: authState, isAdmin, isStaff, isStudent } = useAuth();

const categories = shallowRef<TournamentCategory[]>([]);
const loading = shallowRef(true);
const loadError = shallowRef('');
const actionBusy = shallowRef(false);

const selectedSlug = shallowRef<string>(
  typeof route.query.categoria === 'string' ? route.query.categoria : '',
);
const activeSection = shallowRef<SectionTab>(
  parseSectionParam(route.query.secao),
);

const scoreModalVisible = shallowRef(false);
const scoreModalLoaded = shallowRef(false);
const activeScoreMatchId = shallowRef<string | null>(null);

const guestsModalVisible = shallowRef(false);
const guestsModalLoaded = shallowRef(false);
const guestsRefreshKey = shallowRef(0);

const configModalVisible = shallowRef(false);
const configModalLoaded = shallowRef(false);

let fetchAbort: AbortController | null = null;

function parseSectionParam(raw: unknown): SectionTab {
  if (raw === 'grupos' || raw === 'chaves' || raw === 'inscricoes') {
    return raw;
  }
  return 'inscricoes';
}

const selectedCategory = computed<TournamentCategory | null>(() => {
  if (categories.value.length === 0) return null;
  return (
    categories.value.find((c) => c.slug === selectedSlug.value) ??
    categories.value[0]
  );
});

const activeScoreMatch = computed<TournamentMatch | null>(() => {
  if (!selectedCategory.value || !activeScoreMatchId.value) return null;
  return (
    selectedCategory.value.matches.find(
      (m) => m.id === activeScoreMatchId.value,
    ) ?? null
  );
});

const isKobSelected = computed(
  () => selectedCategory.value?.format === 'king_of_the_beach',
);

const hasAnyPodium = computed(() => {
  const p = selectedCategory.value?.podium;
  if (!p) return false;
  return Boolean(
    hasSeriesPodium(p.ouro) ||
      hasSeriesPodium(p.prata) ||
      hasSeriesPodium(p.king),
  );
});

function hasSeriesPodium(sp?: TournamentSeriesPodium): boolean {
  if (!sp) return false;
  return Boolean(sp.first || sp.second || sp.third);
}

function getStatusMeta(status: TournamentStatus): {
  label: string;
  severity: 'info' | 'warn' | 'success' | 'secondary';
} {
  switch (status) {
    case 'registration':
      return { label: 'Inscrições', severity: 'info' };
    case 'groups':
      return { label: 'Grupos', severity: 'warn' };
    case 'knockout':
      return { label: 'Mata-Mata', severity: 'warn' };
    case 'final_group':
      return { label: 'Fase Final', severity: 'warn' };
    case 'completed':
      return { label: 'Encerrado', severity: 'success' };
  }
}

function formatCategoryDate(date: string): string {
  if (!date) return 'Data a definir';
  return formatDateShortPtBR(date);
}

function syncUrlQuery(slug: string, section: SectionTab) {
  const curCat =
    typeof route.query.categoria === 'string' ? route.query.categoria : '';
  const curSec =
    typeof route.query.secao === 'string' ? route.query.secao : 'inscricoes';
  if (curCat === slug && curSec === section) return;

  const nextQuery = { ...route.query };
  if (slug) nextQuery.categoria = slug;
  else delete nextQuery.categoria;

  if (section !== 'inscricoes') nextQuery.secao = section;
  else delete nextQuery.secao;

  void router.replace({ query: nextQuery });
}

function selectCategory(cat: TournamentCategory) {
  selectedSlug.value = cat.slug;
  if (cat.format === 'king_of_the_beach' && activeSection.value === 'chaves') {
    activeSection.value = 'grupos';
  }
  syncUrlQuery(cat.slug, activeSection.value);
}

function selectSection(section: SectionTab) {
  activeSection.value = section;
  if (selectedCategory.value) {
    syncUrlQuery(selectedCategory.value.slug, section);
  }
}

watch(
  () => [route.query.categoria, route.query.secao] as const,
  ([qCat, qSec]) => {
    if (typeof qCat === 'string' && qCat !== selectedSlug.value) {
      selectedSlug.value = qCat;
    }
    const parsed = parseSectionParam(qSec);
    if (parsed !== activeSection.value) {
      activeSection.value = parsed;
    }
  },
);

async function fetchCategories() {
  fetchAbort?.abort();
  fetchAbort = new AbortController();
  loading.value = true;
  loadError.value = '';
  try {
    const list = await tournamentsApi.listCategories(fetchAbort.signal);
    categories.value = list;
    if (list.length > 0 && !list.some((c) => c.slug === selectedSlug.value)) {
      selectedSlug.value = list[0].slug;
    }
  } catch (err) {
    if (isRequestCanceled(err)) return;
    loadError.value = extractErrorMessage(
      err,
      'Não foi possível carregar os dados do torneio.',
    );
  } finally {
    loading.value = false;
  }
}

function replaceCategory(updated: TournamentCategory) {
  categories.value = categories.value.map((c) =>
    c._id === updated._id ? updated : c,
  );
}

function handleOpenScore(match: TournamentMatch) {
  if (!isStaff.value) return;
  activeScoreMatchId.value = match.id;
  scoreModalLoaded.value = true;
  scoreModalVisible.value = true;
}

function handleOpenGuests() {
  if (!isAdmin.value) return;
  guestsModalLoaded.value = true;
  guestsModalVisible.value = true;
}

function handleOpenConfig() {
  if (!isAdmin.value || !selectedCategory.value) return;
  configModalLoaded.value = true;
  configModalVisible.value = true;
}

function handleGuestsChanged() {
  guestsRefreshKey.value += 1;
  void fetchCategories();
}

function confirmDrawGroups() {
  const cat = selectedCategory.value;
  if (!cat) return;
  confirm.require({
    message: `Sortear os grupos de "${cat.name}" com os ${cat.entries.length} inscritos atuais? Após o sorteio as inscrições desta categoria serão encerradas.`,
    header: 'Sortear Grupos',
    icon: 'pi pi-sitemap',
    rejectProps: {
      label: 'Cancelar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Sortear agora',
    },
    accept: async () => {
      actionBusy.value = true;
      try {
        const updated = await tournamentsApi.drawGroups(cat._id);
        replaceCategory(updated);
        selectSection('grupos');
        toast.add({
          severity: 'success',
          summary: 'Grupos sorteados!',
          detail: `Confrontos de "${cat.name}" gerados.`,
          life: 3200,
        });
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao sortear grupos',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      } finally {
        actionBusy.value = false;
      }
    },
  });
}

async function handleResolveTie(groupId: string) {
  const cat = selectedCategory.value;
  if (!cat || actionBusy.value) return;
  actionBusy.value = true;
  try {
    const updated = await tournamentsApi.resolveGroupTie(cat._id, groupId);
    replaceCategory(updated);
    toast.add({
      severity: 'success',
      summary: 'Desempate sorteado',
      detail: 'A colocação do grupo foi definida por sorteio.',
      life: 3000,
    });
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro no sorteio de desempate',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    actionBusy.value = false;
  }
}

function confirmDrawNextPhase() {
  const cat = selectedCategory.value;
  if (!cat) return;
  const isKob = cat.format === 'king_of_the_beach';
  confirm.require({
    message: isKob
      ? `Sortear a Fase Final do Rei da Praia com os 4 melhores classificados (pontuação será zerada para a final)?`
      : `Sortear o chaveamento da Série Ouro e Série Prata para "${cat.name}"?`,
    header: isKob ? 'Sortear Fase Final' : 'Sortear Mata-Mata',
    icon: 'pi pi-sitemap',
    rejectProps: {
      label: 'Cancelar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Sortear próxima fase',
    },
    accept: async () => {
      actionBusy.value = true;
      try {
        const updated = await tournamentsApi.drawNextPhase(cat._id);
        replaceCategory(updated);
        selectSection(isKob ? 'grupos' : 'chaves');
        toast.add({
          severity: 'success',
          summary: isKob ? 'Fase Final sorteada!' : 'Mata-mata sorteado!',
          detail: isKob
            ? 'Jogos da Fase Final gerados com pontuação zerada.'
            : 'Chaves das Séries Ouro e Prata geradas.',
          life: 3400,
        });
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Não foi possível avançar de fase',
          detail: extractErrorMessage(err),
          life: 4200,
        });
      } finally {
        actionBusy.value = false;
      }
    },
  });
}

function confirmResetPhase() {
  const cat = selectedCategory.value;
  if (!cat) return;
  confirm.require({
    message: `Deseja voltar uma fase em "${cat.name}"? Os jogos e placares apenas da fase atual serão descartados.`,
    header: 'Voltar Fase',
    icon: 'pi pi-exclamation-triangle',
    rejectProps: {
      label: 'Cancelar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Sim, voltar fase',
      severity: 'danger',
    },
    accept: async () => {
      actionBusy.value = true;
      try {
        const updated = await tournamentsApi.resetPhase(cat._id);
        replaceCategory(updated);
        if (updated.status === 'registration') {
          selectSection('inscricoes');
        } else {
          selectSection('grupos');
        }
        toast.add({
          severity: 'info',
          summary: 'Fase revertida',
          detail: `"${cat.name}" voltou para a fase anterior.`,
          life: 2800,
        });
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao voltar fase',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      } finally {
        actionBusy.value = false;
      }
    },
  });
}

onMounted(() => {
  void fetchCategories();
});

onUnmounted(() => {
  fetchAbort?.abort();
});
</script>

<template>
  <section class="tournament-page">
    <div class="page-header">
      <div>
        <h1 class="page-title">Torneio de Fim de Ano</h1>
        <p class="page-subtitle">
          Datas previstas: <strong>26/12</strong> e <strong>27/12</strong> ·
          Escolinha Bernard de Vôlei - Arena Shopping Tijuca
        </p>
      </div>

      <div class="header-actions">
        <Button
          v-if="isAdmin"
          type="button"
          label="Convidados"
          icon="pi pi-id-card"
          severity="secondary"
          outlined
          size="small"
          @click="handleOpenGuests"
        />
        <Button
          v-if="isAdmin && selectedCategory"
          type="button"
          label="Configurar Categoria"
          icon="pi pi-cog"
          severity="secondary"
          outlined
          size="small"
          @click="handleOpenConfig"
        />
        <Button
          type="button"
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          size="small"
          aria-label="Atualizar dados do torneio"
          :loading="loading"
          @click="fetchCategories"
        />
      </div>
    </div>

    <Message v-if="loadError" severity="error" :closable="false">
      {{ loadError }}
    </Message>

    <!-- Category Selector -->
    <div v-if="loading && categories.length === 0" class="category-cards-grid">
      <Skeleton v-for="n in 4" :key="n" height="6.8rem" border-radius="14px" />
    </div>

    <div
      v-else-if="categories.length > 0"
      class="category-cards-grid"
      role="tablist"
      aria-label="Categorias do torneio"
    >
      <button
        v-for="cat in categories"
        :key="cat._id"
        type="button"
        role="tab"
        class="category-card"
        :class="{ active: selectedCategory?._id === cat._id }"
        :aria-selected="selectedCategory?._id === cat._id"
        @click="selectCategory(cat)"
      >
        <div class="cat-card-top">
          <span class="cat-date-pill">
            <i class="pi pi-calendar" aria-hidden="true" />
            {{ formatCategoryDate(cat.date) }}
          </span>
          <Tag
            :value="getStatusMeta(cat.status).label"
            :severity="getStatusMeta(cat.status).severity"
          />
        </div>

        <div class="cat-card-name">{{ cat.name }}</div>

        <div class="cat-card-meta tabular-nums">
          <span>
            {{ cat.entries.length }}/{{ cat.maxEntries }}
            {{ cat.format === 'king_of_the_beach' ? 'jogadores' : 'duplas' }}
          </span>
          <span>
            {{ cat.pointsToWin }} pts · {{ cat.setsToWin }}
            {{ cat.setsToWin === 1 ? 'set' : 'sets' }}
          </span>
        </div>
      </button>
    </div>

    <template v-if="selectedCategory">
      <!-- Podium Banner -->
      <div v-if="hasAnyPodium" class="surface-card podium-banner">
        <div class="podium-banner-header">
          <i class="pi pi-trophy podium-trophy" aria-hidden="true" />
          <h2 class="podium-banner-title">Pódio Oficial — {{ selectedCategory.name }}</h2>
        </div>

        <div class="podium-series-grid">
          <div
            v-if="hasSeriesPodium(selectedCategory.podium.king)"
            class="podium-series-box is-ouro"
          >
            <div class="podium-series-title">Rei da Praia</div>
            <div class="podium-places">
              <div class="podium-place">
                <span class="place-medal is-gold">1º · Rei</span>
                <span>{{ selectedCategory.podium.king?.first?.displayName || '—' }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-silver">2º · Vice</span>
                <span>{{ selectedCategory.podium.king?.second?.displayName || '—' }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-bronze">3º Lugar</span>
                <span>{{ selectedCategory.podium.king?.third?.displayName || '—' }}</span>
              </div>
            </div>
          </div>

          <div
            v-if="hasSeriesPodium(selectedCategory.podium.ouro)"
            class="podium-series-box is-ouro"
          >
            <div class="podium-series-title">Série Ouro</div>
            <div class="podium-places">
              <div class="podium-place">
                <span class="place-medal is-gold">1º · Campeã</span>
                <span>{{ selectedCategory.podium.ouro?.first?.displayName || '—' }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-silver">2º · Vice</span>
                <span>{{ selectedCategory.podium.ouro?.second?.displayName || '—' }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-bronze">3º Lugar</span>
                <span>{{ selectedCategory.podium.ouro?.third?.displayName || '—' }}</span>
              </div>
            </div>
          </div>

          <div
            v-if="hasSeriesPodium(selectedCategory.podium.prata)"
            class="podium-series-box is-prata"
          >
            <div class="podium-series-title">Série Prata</div>
            <div class="podium-places">
              <div class="podium-place">
                <span class="place-medal is-gold">1º · Campeã</span>
                <span>{{ selectedCategory.podium.prata?.first?.displayName || '—' }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-silver">2º · Vice</span>
                <span>{{ selectedCategory.podium.prata?.second?.displayName || '—' }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-bronze">3º Lugar</span>
                <span>{{ selectedCategory.podium.prata?.third?.displayName || '—' }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Sub-tabs -->
      <div class="page-tabs" role="tablist" aria-label="Seções da categoria">
        <button
          type="button"
          role="tab"
          class="page-tab"
          :class="{ active: activeSection === 'inscricoes' }"
          :aria-selected="activeSection === 'inscricoes'"
          @click="selectSection('inscricoes')"
        >
          <i class="pi pi-users" aria-hidden="true" />
          <span>Inscrições</span>
          <span class="page-tab-count tabular-nums">
            {{ selectedCategory.entries.length }}
          </span>
        </button>

        <button
          type="button"
          role="tab"
          class="page-tab"
          :class="{ active: activeSection === 'grupos' }"
          :aria-selected="activeSection === 'grupos'"
          @click="selectSection('grupos')"
        >
          <i class="pi pi-list" aria-hidden="true" />
          <span>{{ isKobSelected ? 'Grupos & Fase Final' : 'Grupos & Jogos' }}</span>
          <span
            v-if="selectedCategory.groups.length > 0"
            class="page-tab-count tabular-nums"
          >
            {{ selectedCategory.groups.length }}
          </span>
        </button>

        <button
          v-if="!isKobSelected"
          type="button"
          role="tab"
          class="page-tab"
          :class="{ active: activeSection === 'chaves' }"
          :aria-selected="activeSection === 'chaves'"
          @click="selectSection('chaves')"
        >
          <i class="pi pi-trophy" aria-hidden="true" />
          <span>Chaveamento Ouro &amp; Prata</span>
        </button>
      </div>

      <!-- Panels -->
      <TournamentEntriesPanel
        v-if="activeSection === 'inscricoes'"
        :category="selectedCategory"
        :is-admin="isAdmin"
        :is-student="isStudent"
        :current-student="authState.user?.student ?? null"
        :guests-refresh-key="guestsRefreshKey"
        :busy="actionBusy"
        @updated="replaceCategory"
        @draw-groups="confirmDrawGroups"
        @open-guests="handleOpenGuests"
      />

      <TournamentGroupsPanel
        v-else-if="activeSection === 'grupos'"
        :category="selectedCategory"
        :can-score="isStaff"
        :is-admin="isAdmin"
        :busy="actionBusy"
        @open-score="handleOpenScore"
        @resolve-tie="handleResolveTie"
        @draw-groups="confirmDrawGroups"
        @draw-next-phase="confirmDrawNextPhase"
        @reset-phase="confirmResetPhase"
      />

      <TournamentBracketPanel
        v-else-if="activeSection === 'chaves' && !isKobSelected"
        :category="selectedCategory"
        :can-score="isStaff"
        :is-admin="isAdmin"
        :busy="actionBusy"
        @open-score="handleOpenScore"
        @draw-next-phase="confirmDrawNextPhase"
        @reset-phase="confirmResetPhase"
      />
    </template>

    <!-- Modals -->
    <TournamentScoreModal
      v-if="isStaff && scoreModalLoaded"
      v-model:visible="scoreModalVisible"
      :category="selectedCategory"
      :match="activeScoreMatch"
      @updated="replaceCategory"
    />

    <TournamentGuestsModal
      v-if="isAdmin && guestsModalLoaded"
      v-model:visible="guestsModalVisible"
      @changed="handleGuestsChanged"
    />

    <TournamentConfigModal
      v-if="isAdmin && configModalLoaded"
      v-model:visible="configModalVisible"
      :category="selectedCategory"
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

.header-actions {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.category-cards-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.75rem;
}

.category-card {
  text-align: left;
  padding: 0.9rem 1rem;
  border-radius: 14px;
  background: var(--surface);
  border: 1.5px solid var(--border);
  cursor: pointer;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.category-card:hover {
  border-color: var(--sun-500);
  transform: translateY(-1px);
}

.category-card:focus-visible {
  outline: 2px solid var(--sun-500);
  outline-offset: 2px;
}

.category-card.active {
  border-color: var(--sun-500);
  background: linear-gradient(180deg, #fffaf6 0%, #ffffff 100%);
  box-shadow: 0 8px 22px rgba(217, 98, 43, 0.12);
}

.cat-card-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.cat-date-pill {
  display: inline-flex;
  align-items: center;
  gap: 0.35rem;
  font-size: 0.76rem;
  font-weight: 700;
  color: var(--ink-700);
}

.cat-card-name {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 0.94rem;
  color: var(--ink-900);
  line-height: 1.3;
}

.cat-card-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.78rem;
  color: var(--ink-500);
  font-weight: 600;
}

.podium-banner {
  padding: 1rem 1.15rem;
  border-color: #f59e0b;
  background: linear-gradient(135deg, #fffbeb 0%, #ffffff 100%);
  display: flex;
  flex-direction: column;
  gap: 0.8rem;
}

.podium-banner-header {
  display: flex;
  align-items: center;
  gap: 0.55rem;
}

.podium-trophy {
  color: #d97706;
  font-size: 1.15rem;
}

.podium-banner-title {
  font-size: 1rem;
  font-weight: 800;
  color: var(--ink-900);
}

.podium-series-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(240px, 1fr));
  gap: 0.75rem;
}

.podium-series-box {
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--surface);
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.podium-series-title {
  font-weight: 800;
  font-size: 0.86rem;
  color: var(--ink-900);
}

.podium-places {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
}

.podium-place {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink-900);
}

.place-medal {
  font-size: 0.74rem;
  padding: 0.12rem 0.5rem;
  border-radius: 999px;
  font-weight: 800;
  flex-shrink: 0;
}

.place-medal.is-gold {
  background: #fef3c7;
  color: #92400e;
}

.place-medal.is-silver {
  background: #e2e8f0;
  color: #334155;
}

.place-medal.is-bronze {
  background: #ffedd5;
  color: #9a3412;
}

@media (prefers-reduced-motion: reduce) {
  .category-card {
    transition: none;
  }
}
</style>
