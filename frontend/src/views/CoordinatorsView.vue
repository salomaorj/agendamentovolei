<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import InputText from 'primevue/inputtext';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { authApi, extractErrorMessage } from '../services/api';
import type { CoordinatorAccount } from '../types';
import CoordinatorsModal from '../components/CoordinatorsModal.vue';

const toast = useToast();
const confirm = useConfirm();

const coordinators = ref<CoordinatorAccount[]>([]);
const loading = ref(true);
const searchTerm = ref('');
const coordinatorModalVisible = ref(false);

const filteredCoordinators = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  if (!q) return coordinators.value;
  return coordinators.value.filter(
    (c) =>
      c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
  );
});

async function fetchCoordinators() {
  loading.value = true;
  try {
    coordinators.value = await authApi.listCoordinators();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar coordenadores',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loading.value = false;
  }
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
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
        fetchCoordinators();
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

onMounted(() => {
  fetchCoordinators();
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Coordenadores</h1>
        <p class="page-subtitle">
          Área exclusiva do Administrador. Coordenadores têm os mesmos poderes
          dos professores, sem aparecer nas demais listas do sistema. ·
          <strong class="tabular-nums">{{ coordinators.length }}</strong>
          {{ coordinators.length === 1 ? 'coordenador' : 'coordenadores' }}
        </p>
      </div>

      <div style="display: flex; gap: 0.5rem">
        <Button
          id="btn-new-coordinator"
          label="Cadastrar Coordenador"
          icon="pi pi-shield"
          @click="coordinatorModalVisible = true"
        />
      </div>
    </div>

    <div class="surface-card" style="margin-bottom: 1.25rem">
      <div class="filter-bar" style="border-bottom: none">
        <InputText
          id="coordinators-search"
          v-model="searchTerm"
          placeholder="Buscar coordenador por nome ou e-mail..."
          style="min-width: 240px; flex: 1"
        />
      </div>
    </div>

    <div v-if="loading" class="teams-grid">
      <Skeleton v-for="n in 3" :key="n" height="9rem" borderRadius="16px" />
    </div>

    <div v-else-if="filteredCoordinators.length === 0" class="surface-card">
      <div class="empty-state">
        <i class="pi pi-shield" />
        <div>Nenhum coordenador cadastrado ainda.</div>
        <Button
          label="Cadastrar Primeiro Coordenador"
          icon="pi pi-shield"
          size="small"
          @click="coordinatorModalVisible = true"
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
            <div
              class="team-avatar"
              style="background: linear-gradient(135deg, #4b3f72, #2b2447)"
            >
              {{ getInitials(coordinator.name) }}
            </div>
            <div style="min-width: 0">
              <h3
                style="
                  font-size: 1.02rem;
                  font-weight: 800;
                  overflow: hidden;
                  text-overflow: ellipsis;
                "
              >
                {{ coordinator.name }}
              </h3>
              <div
                style="
                  font-size: 0.8rem;
                  color: var(--ink-500);
                  word-break: break-all;
                "
              >
                {{ coordinator.email }}
              </div>
            </div>
          </div>

          <Tag value="Coordenador" severity="contrast" />
        </div>

        <div
          style="font-size: 0.82rem; color: var(--ink-500); line-height: 1.45"
        >
          Pode inserir alunos em aulas, acompanhar a fila de espera e consultar
          o histórico de saídas. Visível apenas para o Administrador.
        </div>

        <div class="team-card-footer">
          <span
            style="
              font-size: 0.78rem;
              color: var(--ink-500);
              font-weight: 500;
            "
          >
            Acesso ativo
          </span>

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

    <CoordinatorsModal
      v-model:visible="coordinatorModalVisible"
      @saved="fetchCoordinators"
    />
  </section>
</template>
