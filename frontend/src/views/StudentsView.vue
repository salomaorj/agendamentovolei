<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { authApi, extractErrorMessage, studentsApi } from '../services/api';
import { useAuth } from '../composables/useAuth';
import {
  STUDENT_LEVELS,
  type CoachAccount,
  type CoordinatorAccount,
  type Student,
} from '../types';
import { getClassLevelStyle } from '../utils/date';
import StudentModal from '../components/StudentModal.vue';
import CoachesModal from '../components/CoachesModal.vue';
import CoordinatorsModal from '../components/CoordinatorsModal.vue';

const toast = useToast();
const confirm = useConfirm();
const { isAdmin } = useAuth();

const activeTab = ref<'students' | 'coaches'>('students');

const students = ref<Student[]>([]);
const coaches = ref<CoachAccount[]>([]);
const coordinators = ref<CoordinatorAccount[]>([]);
const loadingStudents = ref(true);
const loadingCoaches = ref(true);
const loadingCoordinators = ref(false);

const searchTerm = ref('');
const filterLevel = ref<string | null>(null);
const filterActive = ref<string | null>(null);
const coachSearchTerm = ref('');
const coordinatorSearchTerm = ref('');

const studentModalVisible = ref(false);
const editingStudent = ref<Student | null>(null);
const coachModalVisible = ref(false);
const coordinatorModalVisible = ref(false);

const activeFilterOptions = [
  { label: 'Somente ativos', value: 'true' },
  { label: 'Somente inativos', value: 'false' },
];

const avatarPalette = [
  '#D9622B',
  '#197B7D',
  '#2B59C3',
  '#D9822B',
  '#2E7D5B',
  '#B84A62',
  '#6E56CF',
  '#0F766E',
];

const activeStudentsCount = computed(
  () => students.value.filter((s) => s.active).length,
);

const filteredStudents = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  return students.value.filter((s) => {
    if (filterLevel.value && s.level !== filterLevel.value) return false;
    if (filterActive.value === 'true' && !s.active) return false;
    if (filterActive.value === 'false' && s.active) return false;
    if (!q) return true;
    return (
      s.name.toLowerCase().includes(q) ||
      (s.phone ?? '').toLowerCase().includes(q) ||
      (s.email ?? '').toLowerCase().includes(q) ||
      (s.notes ?? '').toLowerCase().includes(q)
    );
  });
});

const filteredCoaches = computed(() => {
  const q = coachSearchTerm.value.trim().toLowerCase();
  if (!q) return coaches.value;
  return coaches.value.filter(
    (c) =>
      c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
  );
});

const filteredCoordinators = computed(() => {
  const q = coordinatorSearchTerm.value.trim().toLowerCase();
  if (!q) return coordinators.value;
  return coordinators.value.filter(
    (c) =>
      c.name.toLowerCase().includes(q) || c.email.toLowerCase().includes(q),
  );
});

async function fetchStudents() {
  loadingStudents.value = true;
  try {
    students.value = await studentsApi.list();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar alunos',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loadingStudents.value = false;
  }
}

async function fetchCoaches() {
  loadingCoaches.value = true;
  try {
    coaches.value = await authApi.listCoaches();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar professores',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loadingCoaches.value = false;
  }
}

async function fetchCoordinators() {
  if (!isAdmin.value) return;
  loadingCoordinators.value = true;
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
    loadingCoordinators.value = false;
  }
}

function openCreateStudent() {
  editingStudent.value = null;
  studentModalVisible.value = true;
}

function openEditStudent(student: Student) {
  editingStudent.value = student;
  studentModalVisible.value = true;
}

function getInitials(name: string): string {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
}

function getAvatarColor(name: string): string {
  let hash = 0;
  for (let i = 0; i < name.length; i += 1) {
    hash = (hash * 31 + name.charCodeAt(i)) % avatarPalette.length;
  }
  return avatarPalette[Math.abs(hash) % avatarPalette.length];
}

function confirmDeleteStudent(student: Student) {
  confirm.require({
    message: `Deseja excluir o aluno "${student.name}"? Ele também será removido das aulas e filas de espera.`,
    header: 'Excluir Aluno',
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
        await studentsApi.remove(student._id);
        toast.add({
          severity: 'info',
          summary: 'Aluno excluído',
          detail: `"${student.name}" foi removido.`,
          life: 3000,
        });
        fetchStudents();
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
        fetchCoaches();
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
  fetchStudents();
  fetchCoaches();
  if (isAdmin.value) {
    fetchCoordinators();
  }
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">
          {{ activeTab === 'students' ? 'Alunos' : 'Professores' }}
        </h1>
        <p class="page-subtitle">
          <template v-if="activeTab === 'students'">
            Lista de alunos da escolinha para matrícula nas aulas (até 16 alunos
            por aula). ·
            <strong class="tabular-nums">{{ activeStudentsCount }}</strong>
            ativos de
            <strong class="tabular-nums">{{ students.length }}</strong>
            cadastrados
          </template>
          <template v-else>
            Lista exclusiva de professores (visível somente para Administradores
            e Professores). ·
            <strong class="tabular-nums">{{ coaches.length }}</strong>
            {{ coaches.length === 1 ? 'professor' : 'professores' }}
          </template>
        </p>
      </div>

      <div v-if="isAdmin" style="display: flex; gap: 0.5rem; flex-wrap: wrap">
        <Button
          v-if="activeTab === 'students'"
          id="btn-new-student"
          label="Cadastrar Aluno"
          icon="pi pi-user-plus"
          @click="openCreateStudent"
        />
        <template v-else>
          <Button
            id="btn-new-coach"
            label="Cadastrar Professor"
            icon="pi pi-id-card"
            @click="coachModalVisible = true"
          />
          <Button
            id="btn-new-coordinator"
            label="Cadastrar Coordenador"
            icon="pi pi-shield"
            severity="secondary"
            outlined
            @click="coordinatorModalVisible = true"
          />
        </template>
      </div>
    </div>

    <!-- Separate Tabs in the Same Window (Visible ONLY to Admin & Professors) -->
    <div class="page-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: activeTab === 'students' }"
        :aria-selected="activeTab === 'students'"
        @click="activeTab = 'students'"
      >
        <i class="pi pi-users" />
        <span>Alunos</span>
        <span class="page-tab-count tabular-nums">{{ students.length }}</span>
      </button>

      <button
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: activeTab === 'coaches' }"
        :aria-selected="activeTab === 'coaches'"
        @click="activeTab = 'coaches'"
      >
        <i class="pi pi-id-card" />
        <span>Professores</span>
        <span class="page-tab-count tabular-nums">{{ coaches.length }}</span>
      </button>
    </div>

    <!-- TAB 1: STUDENTS -->
    <template v-if="activeTab === 'students'">
      <div class="surface-card" style="margin-bottom: 1.25rem">
        <div class="filter-bar" style="border-bottom: none">
          <InputText
            id="students-search"
            v-model="searchTerm"
            placeholder="Buscar por nome, telefone, e-mail ou observação..."
            style="min-width: 240px; flex: 1"
          />
          <Select
            id="students-filter-level"
            v-model="filterLevel"
            :options="STUDENT_LEVELS"
            placeholder="Todos os níveis"
            showClear
            style="min-width: 170px"
          />
          <Select
            id="students-filter-active"
            v-model="filterActive"
            :options="activeFilterOptions"
            optionLabel="label"
            optionValue="value"
            placeholder="Situação"
            showClear
            style="min-width: 155px"
          />
        </div>
      </div>

      <div v-if="loadingStudents" class="teams-grid">
        <Skeleton v-for="n in 6" :key="n" height="11rem" borderRadius="16px" />
      </div>

      <div v-else-if="filteredStudents.length === 0" class="surface-card">
        <div class="empty-state">
          <i class="pi pi-users" />
          <div>Nenhum aluno encontrado.</div>
          <Button
            v-if="isAdmin"
            label="Cadastrar Primeiro Aluno"
            icon="pi pi-user-plus"
            size="small"
            @click="openCreateStudent"
          />
        </div>
      </div>

      <div v-else class="teams-grid">
        <article
          v-for="student in filteredStudents"
          :key="student._id"
          class="team-card"
          :class="{ 'is-inactive': !student.active }"
        >
          <div class="team-card-header">
            <div class="team-identity">
              <div
                class="team-avatar"
                :style="{ background: getAvatarColor(student.name) }"
              >
                {{ getInitials(student.name) }}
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
                  {{ student.name }}
                </h3>
                <div
                  class="tabular-nums"
                  style="font-size: 0.8rem; color: var(--ink-500)"
                >
                  {{ student.phone }}
                </div>
              </div>
            </div>

            <div
              style="
                display: flex;
                flex-direction: column;
                align-items: flex-end;
                gap: 0.3rem;
              "
            >
              <span
                class="level-pill"
                :style="getClassLevelStyle(student.level)"
              >
                {{ student.level }}
              </span>
              <Tag
                v-if="!student.active"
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
            <div
              v-if="student.email"
              style="display: flex; align-items: center; gap: 0.5rem"
            >
              <i class="pi pi-envelope" style="color: var(--ink-400)" />
              <span style="word-break: break-all">{{ student.email }}</span>
            </div>
            <div
              v-if="student.notes"
              style="display: flex; align-items: flex-start; gap: 0.5rem"
            >
              <i
                class="pi pi-comment"
                style="color: var(--ink-400); margin-top: 0.15rem"
              />
              <span style="color: var(--ink-500)">{{ student.notes }}</span>
            </div>
          </div>

          <div class="team-card-footer">
            <span
              style="
                font-size: 0.78rem;
                color: var(--ink-500);
                font-weight: 500;
              "
            >
              {{
                student.active ? 'Disponível para aulas' : 'Matrícula pausada'
              }}
            </span>

            <div v-if="isAdmin" style="display: flex; gap: 0.25rem">
              <Button
                icon="pi pi-pencil"
                severity="secondary"
                text
                rounded
                size="small"
                v-tooltip.top="'Editar aluno'"
                @click="openEditStudent(student)"
              />
              <Button
                icon="pi pi-trash"
                severity="danger"
                text
                rounded
                size="small"
                v-tooltip.top="'Excluir aluno'"
                @click="confirmDeleteStudent(student)"
              />
            </div>
          </div>
        </article>
      </div>
    </template>

    <!-- TAB 2: COACHES / PROFESSORS (SEPARATED LIST, STAFF ONLY) -->
    <template v-else>
      <div class="surface-card" style="margin-bottom: 1.25rem">
        <div class="filter-bar" style="border-bottom: none">
          <InputText
            id="coaches-search"
            v-model="coachSearchTerm"
            placeholder="Buscar professor por nome ou e-mail..."
            style="min-width: 240px; flex: 1"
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
            @click="coachModalVisible = true"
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
              <div
                class="team-avatar"
                style="background: linear-gradient(135deg, #197b7d, #115759)"
              >
                {{ getInitials(coach.name) }}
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
                  {{ coach.name }}
                </h3>
                <div
                  style="
                    font-size: 0.8rem;
                    color: var(--ink-500);
                    word-break: break-all;
                  "
                >
                  {{ coach.email }}
                </div>
              </div>
            </div>

            <Tag value="Professor" severity="success" />
          </div>

          <div
            style="font-size: 0.82rem; color: var(--ink-500); line-height: 1.45"
          >
            Pode inserir alunos em aulas, acompanhar a fila de espera e
            consultar o histórico de saídas.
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
      <div
        v-if="isAdmin"
        style="
          margin-top: 2.25rem;
          padding-top: 1.75rem;
          border-top: 1px solid var(--border);
        "
      >
        <div class="page-header" style="margin-bottom: 1rem">
          <div>
            <h2
              style="
                font-size: 1.3rem;
                font-weight: 800;
                display: flex;
                align-items: center;
                gap: 0.5rem;
              "
            >
              <i class="pi pi-shield" style="color: #4b3f72; font-size: 1.1rem" />
              <span>Coordenadores</span>
              <span class="page-tab-count tabular-nums">
                {{ coordinators.length }}
              </span>
            </h2>
            <p class="page-subtitle">
              Visível somente para o Administrador. Possuem os mesmos poderes
              dos professores, sem aparecer no restante do sistema.
            </p>
          </div>
        </div>

        <div class="surface-card" style="margin-bottom: 1.25rem">
          <div class="filter-bar" style="border-bottom: none">
            <InputText
              id="coordinators-search"
              v-model="coordinatorSearchTerm"
              placeholder="Buscar coordenador por nome ou e-mail..."
              style="min-width: 240px; flex: 1"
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
              style="
                font-size: 0.82rem;
                color: var(--ink-500);
                line-height: 1.45;
              "
            >
              Pode inserir alunos em aulas, acompanhar a fila de espera e
              consultar o histórico de saídas. Visível apenas para o
              Administrador.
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
      </div>
    </template>

    <StudentModal
      v-if="isAdmin"
      v-model:visible="studentModalVisible"
      :student="editingStudent"
      @saved="fetchStudents"
    />

    <CoachesModal
      v-if="isAdmin"
      v-model:visible="coachModalVisible"
      @saved="fetchCoaches"
    />

    <CoordinatorsModal
      v-if="isAdmin"
      v-model:visible="coordinatorModalVisible"
      @saved="fetchCoordinators"
    />
  </section>
</template>
