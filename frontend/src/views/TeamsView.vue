<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { extractErrorMessage, teamsApi } from '../services/api';
import { TEAM_CATEGORIES, TEAM_LEVELS, type Team } from '../types';
import TeamModal from '../components/TeamModal.vue';
import { useBookingModal } from '../composables/useBookingModal';

const toast = useToast();
const confirm = useConfirm();
const { openCreate: openBookingModal } = useBookingModal();

const teams = ref<Team[]>([]);
const loading = ref(true);

const searchTerm = ref('');
const filterCategory = ref<string | null>(null);
const filterLevel = ref<string | null>(null);
const filterActive = ref<string | null>(null);

const teamModalVisible = ref(false);
const editingTeam = ref<Team | null>(null);

const activeFilterOptions = [
  { label: 'Somente ativos', value: 'true' },
  { label: 'Somente inativos', value: 'false' },
];

const filteredTeams = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  return teams.value.filter((t) => {
    if (filterCategory.value && t.category !== filterCategory.value)
      return false;
    if (filterLevel.value && t.level !== filterLevel.value) return false;
    if (filterActive.value === 'true' && !t.active) return false;
    if (filterActive.value === 'false' && t.active) return false;
    if (!q) return true;
    return (
      t.name.toLowerCase().includes(q) ||
      t.captainName.toLowerCase().includes(q) ||
      t.players.some((p) => p.toLowerCase().includes(q))
    );
  });
});

async function fetchTeams() {
  loading.value = true;
  try {
    teams.value = await teamsApi.list();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar times',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loading.value = false;
  }
}

function openCreateTeam() {
  editingTeam.value = null;
  teamModalVisible.value = true;
}

function openEditTeam(team: Team) {
  editingTeam.value = team;
  teamModalVisible.value = true;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getLevelSeverity(
  level: Team['level'],
): 'secondary' | 'info' | 'warn' | 'contrast' {
  switch (level) {
    case 'Iniciante':
      return 'secondary';
    case 'Intermediário':
      return 'info';
    case 'Avançado':
      return 'warn';
    case 'Competição':
      return 'contrast';
  }
}

function confirmDeleteTeam(team: Team) {
  confirm.require({
    message: `Deseja excluir o time "${team.name}"?`,
    header: 'Excluir Time',
    icon: 'pi pi-trash',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Excluir',
      severity: 'danger',
    },
    accept: async () => {
      try {
        await teamsApi.remove(team._id);
        toast.add({
          severity: 'info',
          summary: 'Time excluído',
          detail: `"${team.name}" foi removido.`,
          life: 3000,
        });
        fetchTeams();
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao excluir',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}

onMounted(() => {
  fetchTeams();
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Times &amp; Turmas</h1>
        <p class="page-subtitle">
          Cadastre duplas, quartetos e turmas da escola para agilizar os
          agendamentos nas 2 quadras.
        </p>
      </div>
      <Button
        id="btn-new-team"
        label="Cadastrar Time"
        icon="pi pi-plus"
        @click="openCreateTeam"
      />
    </div>

    <div class="surface-card" style="margin-bottom: 1.25rem">
      <div class="filter-bar" style="border-bottom: none">
        <InputText
          id="teams-search"
          v-model="searchTerm"
          placeholder="Buscar por nome do time, capitão ou atleta..."
          style="min-width: 240px; flex: 1"
        />
        <Select
          id="teams-filter-category"
          v-model="filterCategory"
          :options="TEAM_CATEGORIES"
          placeholder="Todas as categorias"
          showClear
          style="min-width: 190px"
        />
        <Select
          id="teams-filter-level"
          v-model="filterLevel"
          :options="TEAM_LEVELS"
          placeholder="Todos os níveis"
          showClear
          style="min-width: 170px"
        />
        <Select
          id="teams-filter-active"
          v-model="filterActive"
          :options="activeFilterOptions"
          optionLabel="label"
          optionValue="value"
          placeholder="Status"
          showClear
          style="min-width: 155px"
        />
      </div>
    </div>

    <div v-if="loading" class="teams-grid">
      <Skeleton v-for="n in 4" :key="n" height="14rem" borderRadius="16px" />
    </div>

    <div v-else-if="filteredTeams.length === 0" class="surface-card">
      <div class="empty-state">
        <i class="pi pi-users" />
        <div>Nenhum time encontrado.</div>
        <Button
          label="Cadastrar Primeiro Time"
          icon="pi pi-plus"
          size="small"
          @click="openCreateTeam"
        />
      </div>
    </div>

    <div v-else class="teams-grid">
      <article
        v-for="team in filteredTeams"
        :key="team._id"
        class="team-card"
        :class="{ 'is-inactive': !team.active }"
      >
        <div class="team-card-header">
          <div class="team-identity">
            <div class="team-avatar" :style="{ background: team.color }">
              {{ getInitials(team.name) }}
            </div>
            <div>
              <h3 style="font-size: 1.02rem; font-weight: 800">
                {{ team.name }}
              </h3>
              <div style="font-size: 0.78rem; color: var(--ink-500)">
                {{ team.category }}
              </div>
            </div>
          </div>

          <div style="display: flex; flex-direction: column; align-items: flex-end; gap: 0.3rem">
            <Tag :value="team.level" :severity="getLevelSeverity(team.level)" />
            <Tag
              v-if="!team.active"
              value="Inativo"
              severity="danger"
            />
          </div>
        </div>

        <div
          style="
            display: flex;
            flex-direction: column;
            gap: 0.3rem;
            font-size: 0.84rem;
            color: var(--ink-700);
          "
        >
          <div style="display: flex; align-items: center; gap: 0.5rem">
            <i class="pi pi-user" style="color: var(--ink-400)" />
            <span><strong>Capitão:</strong> {{ team.captainName }}</span>
          </div>
          <div style="display: flex; align-items: center; gap: 0.5rem">
            <i class="pi pi-phone" style="color: var(--ink-400)" />
            <span class="tabular-nums">{{ team.phone }}</span>
          </div>
          <div
            v-if="team.email"
            style="display: flex; align-items: center; gap: 0.5rem"
          >
            <i class="pi pi-envelope" style="color: var(--ink-400)" />
            <span>{{ team.email }}</span>
          </div>
        </div>

        <div v-if="team.players.length > 0">
          <div
            style="
              font-size: 0.74rem;
              font-weight: 600;
              text-transform: uppercase;
              letter-spacing: 0.05em;
              color: var(--ink-500);
              margin-bottom: 0.4rem;
            "
          >
            Atletas ({{ team.players.length }})
          </div>
          <div class="team-players-list">
            <span
              v-for="(player, idx) in team.players"
              :key="`${team._id}-${idx}`"
              class="player-chip"
            >
              {{ player }}
            </span>
          </div>
        </div>

        <div class="team-card-footer">
          <Button
            label="Agendar Quadra"
            icon="pi pi-calendar-plus"
            size="small"
            outlined
            :disabled="!team.active"
            @click="openBookingModal({ teamId: team._id })"
          />

          <div style="display: flex; gap: 0.25rem">
            <Button
              icon="pi pi-pencil"
              severity="secondary"
              text
              rounded
              size="small"
              v-tooltip.top="'Editar time'"
              @click="openEditTeam(team)"
            />
            <Button
              icon="pi pi-trash"
              severity="danger"
              text
              rounded
              size="small"
              v-tooltip.top="'Excluir time'"
              @click="confirmDeleteTeam(team)"
            />
          </div>
        </div>
      </article>
    </div>

    <TeamModal
      v-model:visible="teamModalVisible"
      :team="editingTeam"
      @saved="fetchTeams"
    />
  </section>
</template>
