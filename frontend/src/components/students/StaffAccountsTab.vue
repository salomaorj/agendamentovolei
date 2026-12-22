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
import { getInitials } from '../../utils/user';

const {
  coaches,
  coordinators,
  admins = [],
  loadingCoaches,
  loadingCoordinators,
  loadingAdmins = false,
  isAdmin,
  currentUserId = null,
} = defineProps<{
  coaches: CoachAccount[];
  coordinators: CoordinatorAccount[];
  admins?: CoachAccount[];
  loadingCoaches: boolean;
  loadingCoordinators: boolean;
  loadingAdmins?: boolean;
  isAdmin: boolean;
  currentUserId?: string | null;
}>();

const emit = defineEmits<{
  openCreateCoach: [];
  openCreateCoordinator: [];
  openCoachProfile: [coach: CoachAccount];
  openCoordinatorProfile: [coordinator: CoordinatorAccount];
  openAdminProfile: [admin: CoachAccount];
  coachesChanged: [];
  coordinatorsChanged: [];
}>();

const toast = useToast();
const confirm = useConfirm();

const coachSearchTerm = shallowRef('');
const coordinatorSearchTerm = shallowRef('');
const adminSearchTerm = shallowRef('');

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

const filteredAdmins = computed(() => {
  const q = adminSearchTerm.value.trim().toLowerCase();
  if (!q) return admins;
  return admins.filter(
    (a) =>
      a.name.toLowerCase().includes(q) || a.email.toLowerCase().includes(q),
  );
});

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
    message: `Deseja remover o acesso de recepção de "${coordinator.name}" (${coordinator.email})?`,
    header: 'Remover Recepção',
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
          summary: 'Recepção removida',
          detail: `"${coordinator.name}" não tem mais acesso de recepção.`,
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
          aria-label="Buscar professor por nome ou e-mail"
          placeholder="Buscar professor por nome ou e-mail…"
          class="search-input"
        />
      </div>
    </div>

    <div v-if="loadingCoaches" class="teams-grid">
      <Skeleton v-for="n in 3" :key="n" height="9rem" borderRadius="16px" />
    </div>

    <div v-else-if="filteredCoaches.length === 0" class="surface-card">
      <div class="empty-state">
        <i class="pi pi-id-card" aria-hidden="true" />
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
        :class="{ 'is-clickable-card': isAdmin }"
        :role="isAdmin ? 'button' : undefined"
        :tabindex="isAdmin ? 0 : undefined"
        :aria-label="isAdmin ? `Gerenciar professor ${coach.name}` : undefined"
        @click="isAdmin && emit('openCoachProfile', coach)"
        @keydown.enter.self="isAdmin && emit('openCoachProfile', coach)"
        @keydown.space.self.prevent="
          isAdmin && emit('openCoachProfile', coach)
        "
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

          <div v-if="isAdmin" class="staff-actions">
            <Button
              icon="pi pi-user"
              severity="secondary"
              text
              rounded
              size="small"
              aria-label="Ver perfil, alterar e-mail ou senha"
              v-tooltip.top="'Ver perfil, alterar e-mail ou senha'"
              @click.stop="emit('openCoachProfile', coach)"
            />
            <Button
              icon="pi pi-trash"
              severity="danger"
              text
              rounded
              size="small"
              aria-label="Remover acesso de professor"
              v-tooltip.top="'Remover acesso de professor'"
              @click.stop="confirmRemoveCoach(coach)"
            />
          </div>
        </div>
      </article>
    </div>

    <!-- ADMIN-ONLY COORDINATORS SECTION INSIDE PROFESSORES TAB -->
    <div v-if="isAdmin" class="coordinators-section">
      <div class="page-header coordinators-header">
        <div>
          <h2 class="coordinators-title">
            <i class="pi pi-shield coordinators-icon" aria-hidden="true" />
            <span>Recepção</span>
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
            aria-label="Buscar recepção por nome ou e-mail"
            placeholder="Buscar recepção por nome ou e-mail…"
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
          <i class="pi pi-shield" aria-hidden="true" />
          <div>Nenhuma conta de recepção cadastrada ainda.</div>
          <Button
            label="Cadastrar Primeira Recepção"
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
          class="team-card is-clickable-card"
          role="button"
          tabindex="0"
          :aria-label="`Gerenciar recepção ${coordinator.name}`"
          @click="emit('openCoordinatorProfile', coordinator)"
          @keydown.enter.self="emit('openCoordinatorProfile', coordinator)"
          @keydown.space.self.prevent="
            emit('openCoordinatorProfile', coordinator)
          "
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

            <Tag value="Recepção" severity="contrast" />
          </div>

          <div class="staff-description">
            Pode inserir alunos em aulas, acompanhar a fila de espera e
            consultar o histórico de saídas. Visível apenas para o
            Administrador.
          </div>

          <div class="team-card-footer">
            <span class="staff-status">Acesso ativo</span>

            <div class="staff-actions">
              <Button
                icon="pi pi-user"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Ver perfil, alterar e-mail ou senha"
                v-tooltip.top="'Ver perfil, alterar e-mail ou senha'"
                @click.stop="emit('openCoordinatorProfile', coordinator)"
              />
              <Button
                icon="pi pi-trash"
                severity="danger"
                text
                rounded
                size="small"
                aria-label="Remover acesso de recepção"
                v-tooltip.top="'Remover acesso de recepção'"
                @click.stop="confirmRemoveCoordinator(coordinator)"
              />
            </div>
          </div>
        </article>
      </div>
    </div>

    <!-- ADMIN-ONLY ADMINISTRATORS SECTION -->
    <div v-if="isAdmin" class="coordinators-section">
      <div class="page-header coordinators-header">
        <div>
          <h2 class="coordinators-title">
            <i class="pi pi-crown admins-icon" aria-hidden="true" />
            <span>Administradores</span>
            <span class="page-tab-count tabular-nums">
              {{ admins.length }}
            </span>
          </h2>
          <p class="page-subtitle">
            Visível somente para Administradores. Clique em um administrador
            para alterar o tipo de perfil dele (exceto o seu próprio).
          </p>
        </div>
      </div>

      <div class="surface-card search-card">
        <div class="filter-bar filter-bar-plain">
          <InputText
            id="admins-search"
            v-model="adminSearchTerm"
            aria-label="Buscar administrador por nome ou e-mail"
            placeholder="Buscar administrador por nome ou e-mail…"
            class="search-input"
          />
        </div>
      </div>

      <div v-if="loadingAdmins" class="teams-grid">
        <Skeleton v-for="n in 2" :key="n" height="9rem" borderRadius="16px" />
      </div>

      <div v-else-if="filteredAdmins.length === 0" class="surface-card">
        <div class="empty-state">
          <i class="pi pi-shield" aria-hidden="true" />
          <div>Nenhum administrador encontrado para este filtro.</div>
        </div>
      </div>

      <div v-else class="teams-grid">
        <article
          v-for="admin in filteredAdmins"
          :key="admin.id"
          class="team-card is-clickable-card"
          role="button"
          tabindex="0"
          :aria-label="`Gerenciar administrador ${admin.name}`"
          @click="emit('openAdminProfile', admin)"
          @keydown.enter.self="emit('openAdminProfile', admin)"
          @keydown.space.self.prevent="emit('openAdminProfile', admin)"
        >
          <div class="team-card-header">
            <div class="team-identity">
              <div class="team-avatar admin-avatar">
                {{ getInitials(admin.name) }}
              </div>
              <div class="staff-identity-text">
                <h3 class="staff-name">{{ admin.name }}</h3>
                <div class="staff-email">{{ admin.email }}</div>
              </div>
            </div>

            <div class="admin-tags">
              <Tag v-if="admin.id === currentUserId" value="Você" severity="info" />
              <Tag value="Administrador" severity="warn" />
            </div>
          </div>

          <div class="staff-description">
            Acesso total ao sistema, aluguéis de quadra, histórico de aulas,
            torneios e gestão de perfis.
          </div>

          <div class="team-card-footer">
            <span class="staff-status">
              {{ admin.active ? 'Acesso ativo' : 'Inativo' }}
            </span>

            <div class="staff-actions">
              <Button
                icon="pi pi-user"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Ver perfil e alterar tipo de perfil"
                v-tooltip.top="'Ver perfil e alterar tipo de perfil'"
                @click.stop="emit('openAdminProfile', admin)"
              />
            </div>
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

.is-clickable-card {
  cursor: pointer;
  transition:
    border-color 0.16s ease,
    box-shadow 0.16s ease,
    transform 0.16s ease;
}

.is-clickable-card:hover {
  border-color: var(--sun-400, #f59e0b);
  box-shadow: 0 8px 20px rgba(20, 30, 45, 0.07);
  transform: translateY(-1px);
}

.staff-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
}

.coach-avatar {
  background: linear-gradient(135deg, #197b7d, #115759);
}

.coordinator-avatar {
  background: linear-gradient(135deg, #4b3f72, #2b2447);
}

.admin-avatar {
  background: linear-gradient(135deg, #d9622b, #b54517);
}

.admin-tags {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  justify-content: flex-end;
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

.admins-icon {
  color: var(--sun-600);
  font-size: 1.1rem;
}
</style>
