<script setup lang="ts">
import { computed, defineAsyncComponent, shallowRef } from 'vue';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { extractErrorMessage, tournamentsApi } from '../../services/api';
import type {
  AuthUser,
  TournamentCategory,
  TournamentMatch,
  TournamentSeriesPodium,
} from '../../types';
import { formatDateShortPtBR } from '../../utils/date';
import {
  getCategoryStatusMeta,
  type TournamentEditionDescriptor,
  type TournamentSectionTab,
} from '../../utils/tournament';
import TournamentEntriesPanel from './TournamentEntriesPanel.vue';
import TournamentGroupsPanel from './TournamentGroupsPanel.vue';
import TournamentBracketPanel from './TournamentBracketPanel.vue';

const TournamentGuestsModal = defineAsyncComponent({
  loader: () => import('./TournamentGuestsModal.vue'),
  delay: 200,
  timeout: 15000,
});
const TournamentConfigModal = defineAsyncComponent({
  loader: () => import('./TournamentConfigModal.vue'),
  delay: 200,
  timeout: 15000,
});

const {
  edition,
  selectedCategorySlug,
  activeSection,
  loading,
  isAdmin,
  isStaff,
  isStudent,
  currentStudent,
} = defineProps<{
  edition: TournamentEditionDescriptor;
  selectedCategorySlug: string;
  activeSection: TournamentSectionTab;
  loading: boolean;
  isAdmin: boolean;
  isStaff: boolean;
  isStudent: boolean;
  currentStudent: AuthUser['student'] | null;
}>();

const emit = defineEmits<{
  selectCategory: [slug: string];
  selectSection: [section: TournamentSectionTab];
  openScore: [category: TournamentCategory, match: TournamentMatch];
  categoryUpdated: [category: TournamentCategory];
  refreshRequested: [];
  backToOverview: [];
}>();

const toast = useToast();
const confirm = useConfirm();

const actionBusy = shallowRef(false);
const guestsModalVisible = shallowRef(false);
const guestsModalLoaded = shallowRef(false);
const guestsRefreshKey = shallowRef(0);

const configModalVisible = shallowRef(false);
const configModalLoaded = shallowRef(false);

const categories = computed(() => edition.categories);

const selectedCategory = computed<TournamentCategory | null>(() => {
  if (categories.value.length === 0) return null;
  return (
    categories.value.find((c) => c.slug === selectedCategorySlug) ??
    categories.value[0]
  );
});

const isKobSelected = computed(
  () => selectedCategory.value?.format === 'king_of_the_beach',
);

const effectiveSection = computed<TournamentSectionTab>(() =>
  isKobSelected.value && activeSection === 'chaves' ? 'grupos' : activeSection,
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

function formatCategoryDate(date: string): string {
  if (!date) return 'Data a definir';
  return formatDateShortPtBR(date);
}

const categoryCards = computed(() =>
  categories.value.map((cat) => ({
    cat,
    dateLabel: formatCategoryDate(cat.date),
    statusMeta: getCategoryStatusMeta(cat.status),
  })),
);

function handleOpenGuests() {
  if (!isAdmin) return;
  guestsModalLoaded.value = true;
  guestsModalVisible.value = true;
}

function handleOpenConfig() {
  if (!isAdmin || !selectedCategory.value) return;
  configModalLoaded.value = true;
  configModalVisible.value = true;
}

function handleGuestsChanged() {
  guestsRefreshKey.value += 1;
  emit('refreshRequested');
}

function handlePanelOpenScore(match: TournamentMatch) {
  if (!isStaff || !selectedCategory.value) return;
  emit('openScore', selectedCategory.value, match);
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
        emit('categoryUpdated', updated);
        emit('selectSection', 'grupos');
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
    emit('categoryUpdated', updated);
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
      ? 'Sortear a Fase Final do Rei da Praia com os 4 melhores classificados (pontuação será zerada para a final)?'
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
        emit('categoryUpdated', updated);
        emit('selectSection', isKob ? 'grupos' : 'chaves');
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
        emit('categoryUpdated', updated);
        emit(
          'selectSection',
          updated.status === 'registration' ? 'inscricoes' : 'grupos',
        );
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
</script>

<template>
  <div class="edition-section">
    <div class="surface-card edition-header">
      <div class="edition-title-block">
        <div class="edition-back-row">
          <Button
            type="button"
            label="Voltar à visão geral"
            icon="pi pi-arrow-left"
            severity="secondary"
            text
            size="small"
            @click="emit('backToOverview')"
          />
        </div>
        <h2 class="edition-title">{{ edition.name }}</h2>
        <p class="edition-subtitle">
          Datas previstas: <strong>{{ edition.dateSummary }}</strong> ·
          {{ edition.subtitle }}
        </p>
      </div>

      <div v-if="isAdmin" class="edition-actions">
        <Button
          type="button"
          label="Convidados"
          icon="pi pi-id-card"
          severity="secondary"
          outlined
          size="small"
          @click="handleOpenGuests"
        />
        <Button
          v-if="selectedCategory"
          type="button"
          label="Configurar Categoria"
          icon="pi pi-cog"
          severity="secondary"
          outlined
          size="small"
          @click="handleOpenConfig"
        />
      </div>
    </div>

    <!-- Category Selector -->
    <div v-if="loading && categories.length === 0" class="category-cards-grid">
      <Skeleton v-for="n in 4" :key="n" height="6.8rem" border-radius="14px" />
    </div>

    <div
      v-else-if="categoryCards.length > 0"
      class="category-cards-grid"
      role="tablist"
      :aria-label="`Categorias — ${edition.name}`"
    >
      <button
        v-for="item in categoryCards"
        :id="`tab-cat-${item.cat.slug}`"
        :key="item.cat._id"
        type="button"
        role="tab"
        class="category-card"
        :class="{ active: selectedCategory?._id === item.cat._id }"
        :aria-selected="selectedCategory?._id === item.cat._id"
        aria-controls="panel-selected-category"
        @click="emit('selectCategory', item.cat.slug)"
      >
        <div class="cat-card-top">
          <span class="cat-date-pill">
            <i class="pi pi-calendar" aria-hidden="true" />
            {{ item.dateLabel }}
          </span>
          <Tag
            :value="item.statusMeta.label"
            :severity="item.statusMeta.severity"
          />
        </div>

        <div class="cat-card-name">{{ item.cat.name }}</div>

        <div class="cat-card-meta tabular-nums">
          <span>
            {{ item.cat.entries.length }}/{{ item.cat.maxEntries }}
            {{ item.cat.format === 'king_of_the_beach' ? 'jogadores' : 'duplas' }}
          </span>
          <span>
            {{ item.cat.pointsToWin }} pts · {{ item.cat.setsToWin }}
            {{ item.cat.setsToWin === 1 ? 'set' : 'sets' }}
          </span>
        </div>
      </button>
    </div>

    <div
      v-if="selectedCategory"
      id="panel-selected-category"
      role="tabpanel"
      :aria-labelledby="`tab-cat-${selectedCategory.slug}`"
      class="selected-category-panel"
    >
      <!-- Podium Banner -->
      <div v-if="hasAnyPodium" class="surface-card podium-banner">
        <div class="podium-banner-header">
          <i class="pi pi-trophy podium-trophy" aria-hidden="true" />
          <h3 class="podium-banner-title">
            Pódio Oficial — {{ selectedCategory.name }}
          </h3>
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
                <span>{{
                  selectedCategory.podium.king?.first?.displayName || '—'
                }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-silver">2º · Vice</span>
                <span>{{
                  selectedCategory.podium.king?.second?.displayName || '—'
                }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-bronze">3º Lugar</span>
                <span>{{
                  selectedCategory.podium.king?.third?.displayName || '—'
                }}</span>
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
                <span>{{
                  selectedCategory.podium.ouro?.first?.displayName || '—'
                }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-silver">2º · Vice</span>
                <span>{{
                  selectedCategory.podium.ouro?.second?.displayName || '—'
                }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-bronze">3º Lugar</span>
                <span>{{
                  selectedCategory.podium.ouro?.third?.displayName || '—'
                }}</span>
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
                <span>{{
                  selectedCategory.podium.prata?.first?.displayName || '—'
                }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-silver">2º · Vice</span>
                <span>{{
                  selectedCategory.podium.prata?.second?.displayName || '—'
                }}</span>
              </div>
              <div class="podium-place">
                <span class="place-medal is-bronze">3º Lugar</span>
                <span>{{
                  selectedCategory.podium.prata?.third?.displayName || '—'
                }}</span>
              </div>
            </div>
          </div>
        </div>
      </div>

      <!-- Sub-tabs -->
      <div class="page-tabs" role="tablist" aria-label="Seções da categoria">
        <button
          id="tab-section-inscricoes"
          type="button"
          role="tab"
          class="page-tab"
          :class="{ active: effectiveSection === 'inscricoes' }"
          :aria-selected="effectiveSection === 'inscricoes'"
          aria-controls="panel-category-section"
          @click="emit('selectSection', 'inscricoes')"
        >
          <i class="pi pi-users" aria-hidden="true" />
          <span>Inscrições</span>
          <span class="page-tab-count tabular-nums">
            {{ selectedCategory.entries.length }}
          </span>
        </button>

        <button
          id="tab-section-grupos"
          type="button"
          role="tab"
          class="page-tab"
          :class="{ active: effectiveSection === 'grupos' }"
          :aria-selected="effectiveSection === 'grupos'"
          aria-controls="panel-category-section"
          @click="emit('selectSection', 'grupos')"
        >
          <i class="pi pi-list" aria-hidden="true" />
          <span>{{
            isKobSelected ? 'Grupos & Fase Final' : 'Grupos & Jogos'
          }}</span>
          <span
            v-if="selectedCategory.groups.length > 0"
            class="page-tab-count tabular-nums"
          >
            {{ selectedCategory.groups.length }}
          </span>
        </button>

        <button
          v-if="!isKobSelected"
          id="tab-section-chaves"
          type="button"
          role="tab"
          class="page-tab"
          :class="{ active: effectiveSection === 'chaves' }"
          :aria-selected="effectiveSection === 'chaves'"
          aria-controls="panel-category-section"
          @click="emit('selectSection', 'chaves')"
        >
          <i class="pi pi-trophy" aria-hidden="true" />
          <span>Chaveamento Ouro &amp; Prata</span>
        </button>
      </div>

      <!-- Panels -->
      <div
        id="panel-category-section"
        role="tabpanel"
        :aria-labelledby="`tab-section-${effectiveSection}`"
      >
        <TournamentEntriesPanel
          v-if="effectiveSection === 'inscricoes'"
          :category="selectedCategory"
          :is-admin="isAdmin"
          :is-student="isStudent"
          :current-student="currentStudent"
          :guests-refresh-key="guestsRefreshKey"
          :busy="actionBusy"
          @updated="emit('categoryUpdated', $event)"
          @draw-groups="confirmDrawGroups"
          @open-guests="handleOpenGuests"
        />

        <TournamentGroupsPanel
          v-else-if="effectiveSection === 'grupos'"
          :category="selectedCategory"
          :can-score="isStaff"
          :is-admin="isAdmin"
          :busy="actionBusy"
          @open-score="handlePanelOpenScore"
          @resolve-tie="handleResolveTie"
          @draw-groups="confirmDrawGroups"
          @draw-next-phase="confirmDrawNextPhase"
          @reset-phase="confirmResetPhase"
        />

        <TournamentBracketPanel
          v-else-if="effectiveSection === 'chaves' && !isKobSelected"
          :category="selectedCategory"
          :can-score="isStaff"
          :is-admin="isAdmin"
          :busy="actionBusy"
          @open-score="handlePanelOpenScore"
          @draw-next-phase="confirmDrawNextPhase"
          @reset-phase="confirmResetPhase"
        />
      </div>
    </div>

    <!-- Modals -->
    <TournamentGuestsModal
      v-if="isAdmin && guestsModalLoaded"
      v-model:visible="guestsModalVisible"
      @changed="handleGuestsChanged"
    />

    <TournamentConfigModal
      v-if="isAdmin && configModalLoaded"
      v-model:visible="configModalVisible"
      :category="selectedCategory"
      @updated="emit('categoryUpdated', $event)"
    />
  </div>
</template>

<style scoped>
.edition-section,
.selected-category-panel {
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.edition-header {
  padding: 1rem 1.15rem;
  display: flex;
  align-items: flex-end;
  justify-content: space-between;
  gap: 0.9rem;
  flex-wrap: wrap;
}

.edition-title-block {
  display: flex;
  flex-direction: column;
  gap: 0.2rem;
  min-width: 0;
}

.edition-back-row {
  margin-left: -0.5rem;
}

.edition-title {
  font-size: 1.25rem;
  font-weight: 800;
  color: var(--ink-900);
  line-height: 1.25;
}

.edition-subtitle {
  margin: 0;
  font-size: 0.86rem;
  color: var(--ink-500);
}

.edition-actions {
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
