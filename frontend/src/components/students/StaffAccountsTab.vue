<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import InputText from 'primevue/inputtext';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { authApi, extractErrorMessage } from '../../services/api';
import type { CoachAccount, CoordinatorAccount } from '../../types';

const {
  coaches,
  coordinators,
  loadingCoaches,
  loadingCoordinators,
  isAdmin,
} = defineProps<{
  coaches: CoachAccount[];
  coordinators: CoordinatorAccount[];
  loadingCoaches: boolean;
  loadingCoordinators: boolean;
  isAdmin: boolean;
}>();

const emit = defineEmits<{
  openCreateCoach: [];
  openCreateCoordinator: [];
  coachesChanged: [];
  coordinatorsChanged: [];
}>();

const toast = useToast();
const confirm = useConfirm();

const coachSearchTerm = shallowRef('');
const coordinatorSearchTerm = shallowRef('');

const filteredCoaches = computed(() => {
  const q = coachSearchTerm.value.trim().toLowerCase();
  if (!q) return coaches;
  return coaches.filter(
    (c) =>
      c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
  );
});

const filteredCoordinators = computed(() => {
  const q = coordinatorSearchTerm.value.trim().toLowerCase();
  if (!q) return coordinators;
  return coordinators.filter(
    (c) =>
      c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
  );
});

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function confirmRemoveCoach(coach: CoachAccount) {
  confirm.require({
    message: `Deseja remover o acesso de professor de "${coach.name}" (${coach.email})?`,
    header: 'Remover Professor',
    icon: 'pi pi-trash',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Remover',
      severity: 'danger',
    },
    accept: async () => {
      try {
        await authApi.removeCoach(coach.id);
        toast.add({
          severity: 'info',
          summary: 'Professor removido',
          detail: `"${coach.name}" não tem mais acesso de professor.`,
          life: 3000,
        });
        emit('coachesChanged');
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao remover',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}

function confirmRemoveCoordinator(coordinator: CoordinatorAccount) {
  confirm.require({
    message: `Deseja remover o acesso de coordenador de "${coordinator.name}" (${coordinator.email})?`,
    header: 'Remover Coordenador',
    icon: 'pi pi-trash',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Remover',
      severity: 'danger',
    },
    accept: async () => {
      try {
        await authApi.removeCoordinator(coordinator.id);
        toast.add({
          severity: 'info',
          summary: 'Coordenador removido',
          detail: `"${coordinator.name}" não tem mais acesso de coordenador.`,
          life: 3000,
        });
        emit('coordinatorsChanged');
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao remover',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}
</script>

<template>
  <div class="staff-tab">
    <div class="surface-card search-card">
      <div class="filter-bar filter-bar-plain">
        <InputText
          id="coaches-search"
          v-model="coachSearchTerm"
          placeholder="Buscar professor por nome ou e-mail..."
          class="search-input"
        />
      </div>
    </div>

    <div v-if="loadingCoaches" class="teams-grid">
      <Skeleton v-for="n in 3" :key="n" height="9rem" borderRadius="16px" />
    </div>

    <div v-else-if="filteredCoaches.length === 0" class="surface-card">
      <div class="empty-state">
        <i class="pi pi-id-card" />
        <div>Nenhum professor cadastrado ainda.</div>
        <Button
          v-if="isAdmin"
          label="Cadastrar Primeiro Professor"
          icon="pi pi-id-card"
          size="small"
          @click="emit('openCreateCoach')"
        />
      </div>
    </div>

    <div v-else class="teams-grid">
      <article
        v-for="coach in filteredCoaches"
        :key="coach.id"
        class="team-card"
      >
        <div class="team-card-header">
          <div class="team-identity">
            <div class="team-avatar coach-avatar">
              {{ getInitials(coach.name) }}
            </div>
            <div class="staff-identity-text">
              <h3 class="staff-name">{{ coach.name }}</h3>
              <div class="staff-email">{{ coach.email }}</div>
            </div>
          </div>

          <Tag value="Professor" severity="success" />
        </div>

        <div class="staff-description">
          Pode inserir alunos em aulas, acompanhar a fila de espera e consultar
          o histórico de saídas.
        </div>

        <div class="team-card-footer">
          <span class="staff-status">Acesso ativo</span>

          <Button
            v-if="isAdmin"
            icon="pi pi-trash"
            severity="danger"
            text
            rounded
            size="small"
            v-tooltip.top="'Remover acesso de professor'"
            @click="confirmRemoveCoach(coach)"
          />
        </div>
      </article>
    </div>

    <!-- ADMIN-ONLY COORDINATORS SECTION INSIDE PROFESSORES TAB -->
    <div v-if="isAdmin" class="coordinators-section">
      <div class="page-header coordinators-header">
        <div>
          <h2 class="coordinators-title">
            <i class="pi pi-shield coordinators-icon" />
            <span>Coordenadores</span>
            <span class="page-tab-count tabular-nums">
              {{ coordinators.length }}
            </span>
          </h2>
          <p class="page-subtitle">
            Visível somente para o Administrador. Possuem os mesmos poderes dos
            professores, sem aparecer no restante do sistema.
          </p>
        </div>
      </div>

      <div class="surface-card search-card">
        <div class="filter-bar filter-bar-plain">
          <InputText
            id="coordinators-search"
            v-model="coordinatorSearchTerm"
            placeholder="Buscar coordenador por nome ou e-mail..."
            class="search-input"
          />
        </div>
      </div>

      <div v-if="loadingCoordinators" class="teams-grid">
        <Skeleton v-for="n in 2" :key="n" height="9rem" borderRadius="16px" />
      </div>

      <div
        v-else-if="filteredCoordinators.length === 0"
        class="surface-card"
      >
        <div class="empty-state">
          <i class="pi pi-shield" />
          <div>Nenhum coordenador cadastrado ainda.</div>
          <Button
            label="Cadastrar Primeiro Coordenador"
            icon="pi pi-shield"
            size="small"
            @click="emit('openCreateCoordinator')"
          />
        </div>
      </div>

      <div v-else class="teams-grid">
        <article
          v-for="coordinator in filteredCoordinators"
          :key="coordinator.id"
          class="team-card"
        >
          <div class="team-card-header">
            <div class="team-identity">
              <div class="team-avatar coordinator-avatar">
                {{ getInitials(coordinator.name) }}
              </div>
              <div class="staff-identity-text">
                <h3 class="staff-name">{{ coordinator.name }}</h3>
                <div class="staff-email">{{ coordinator.email }}</div>
              </div>
            </div>

            <Tag value="Coordenador" severity="contrast" />
          </div>

          <div class="staff-description">
            Pode inserir alunos em aulas, acompanhar a fila de espera e
            consultar o histórico de saídas. Visível apenas para o
            Administrador.
          </div>

          <div class="team-card-footer">
            <span class="staff-status">Acesso ativo</span>

            <Button
              icon="pi pi-trash"
              severity="danger"
              text
              rounded
              size="small"
              v-tooltip.top="'Remover acesso de coordenador'"
              @click="confirmRemoveCoordinator(coordinator)"
            />
          </div>
        </article>
      </div>
    </div>
  </div>
</template>

<style scoped>
.search-card {
  margin-bottom: 1.25rem;
}

.filter-bar-plain {
  border-bottom: none;
}

.search-input {
  min-width: 240px;
  flex: 1;
}

.coach-avatar {
  background: linear-gradient(135deg, #197b7d, #115759);
}

.coordinator-avatar {
  background: linear-gradient(135deg, #4b3f72, #2b2447);
}

.staff-identity-text {
  min-width: 0;
}

.staff-name {
  font-size: 1.02rem;
  font-weight: 800;
  overflow: hidden;
  text-overflow: ellipsis;
}

.staff-email {
  font-size: 0.8rem;
  color: var(--ink-500);
  word-break: break-all;
}

.staff-description {
  font-size: 0.82rem;
  color: var(--ink-500);
  line-height: 1.45;
}

.staff-status {
  font-size: 0.78rem;
  color: var(--ink-500);
  font-weight: 500;
}

.coordinators-section {
  margin-top: 2.25rem;
  padding-top: 1.75rem;
  border-top: 1px solid var(--border);
}

.coordinators-header {
  margin-bottom: 1rem;
}

.coordinators-title {
  font-size: 1.3rem;
  font-weight: 800;
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.coordinators-icon {
  color: #4b3f72;
  font-size: 1.1rem;
}
</style>
