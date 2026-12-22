<script setup lang="ts">
import {
  computed,
  defineAsyncComponent,
  onMounted,
  shallowRef,
  watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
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
  type StudentRegistrationLogItem,
  type UserRole,
} from '../types';
import { getClassLevelStyle } from '../utils/date';
import { getParqAnnualStatus } from '../utils/parq';
import { getInitials } from '../utils/user';
import StudentModal from '../components/StudentModal.vue';
import CoachesModal from '../components/CoachesModal.vue';
import CoordinatorsModal from '../components/CoordinatorsModal.vue';
import StaffAccountsTab from '../components/students/StaffAccountsTab.vue';
import StudentRegistrationLogsTab from '../components/students/StudentRegistrationLogsTab.vue';
import type { AdminProfileTarget } from '../components/students/AdminUserProfileModal.vue';

const AdminUserProfileModal = defineAsyncComponent({
  loader: () => import('../components/students/AdminUserProfileModal.vue'),
  delay: 200,
  timeout: 15000,
});

const StudentParqModal = defineAsyncComponent({
  loader: () => import('../components/students/StudentParqModal.vue'),
  delay: 200,
  timeout: 15000,
});

const route = useRoute();
const router = useRouter();
const toast = useToast();
const confirm = useConfirm();
const { state: authState, isAdmin } = useAuth();

type StudentsPageTab = 'students' | 'coaches' | 'registrations';

function resolveTab(value: unknown): StudentsPageTab {
  if (value === 'coaches') return 'coaches';
  if (value === 'registrations' && isAdmin.value) return 'registrations';
  return 'students';
}

const activeTab = shallowRef<StudentsPageTab>(resolveTab(route.query.tab));

watch(
  () => route.query.tab,
  (qTab) => {
    const nextTab = resolveTab(qTab);
    if (nextTab !== activeTab.value) {
      activeTab.value = nextTab;
    }
  },
);

watch(activeTab, (tab) => {
  const currentTab =
    typeof route.query.tab === 'string' ? route.query.tab : undefined;
  const desiredTab = tab === 'students' ? undefined : tab;
  if (currentTab !== desiredTab) {
    const nextQuery = { ...route.query };
    if (desiredTab) {
      nextQuery.tab = desiredTab;
    } else {
      delete nextQuery.tab;
    }
    void router.replace({ query: nextQuery });
  }
  if (tab === 'registrations' && isAdmin.value) {
    void fetchRegistrationLogs();
  }
});

const students = shallowRef<Student[]>([]);
const coaches = shallowRef<CoachAccount[]>([]);
const coordinators = shallowRef<CoordinatorAccount[]>([]);
const admins = shallowRef<CoachAccount[]>([]);
const registrationLogs = shallowRef<StudentRegistrationLogItem[]>([]);
const loadingStudents = shallowRef(true);
const loadingCoaches = shallowRef(true);
const loadingCoordinators = shallowRef(false);
const loadingAdmins = shallowRef(false);
const loadingRegistrationLogs = shallowRef(false);

const searchTerm = shallowRef('');
const filterLevel = shallowRef<string | null>(null);
const filterActive = shallowRef<string | null>(null);

const studentModalVisible = shallowRef(false);
const editingStudent = shallowRef<Student | null>(null);
const coachModalVisible = shallowRef(false);
const coordinatorModalVisible = shallowRef(false);
const profileModalVisible = shallowRef(false);
const profileModalLoaded = shallowRef(false);
const profileTarget = shallowRef<AdminProfileTarget | null>(null);
const parqModalVisible = shallowRef(false);
const parqModalLoaded = shallowRef(false);
const parqStudent = shallowRef<Student | null>(null);

function openStudentParq(student: Student) {
  parqStudent.value = student;
  parqModalLoaded.value = true;
  parqModalVisible.value = true;
}

function openStudentProfile(student: Student) {
  if (!isAdmin.value) return;
  profileTarget.value = { kind: 'student', student };
  profileModalLoaded.value = true;
  profileModalVisible.value = true;
}

function openCoachProfile(coach: CoachAccount) {
  if (!isAdmin.value) return;
  profileTarget.value = { kind: 'coach', account: coach };
  profileModalLoaded.value = true;
  profileModalVisible.value = true;
}

function openCoordinatorProfile(coordinator: CoordinatorAccount) {
  if (!isAdmin.value) return;
  profileTarget.value = { kind: 'coordinator', account: coordinator };
  profileModalLoaded.value = true;
  profileModalVisible.value = true;
}

function openAdminProfile(admin: CoachAccount) {
  if (!isAdmin.value) return;
  profileTarget.value = { kind: 'admin', account: admin };
  profileModalLoaded.value = true;
  profileModalVisible.value = true;
}

function handleProfileEmailUpdated(role: UserRole) {
  if (role === 'admin') {
    void fetchAdmins();
  } else if (role === 'coach') {
    void fetchCoaches();
  } else if (role === 'coordinator') {
    void fetchCoordinators();
  } else {
    void fetchStudents();
  }
}

function handleUserRoleChanged() {
  void Promise.all([
    fetchStudents(),
    fetchCoaches(),
    fetchCoordinators(),
    fetchAdmins(),
  ]);
}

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
      summary: 'Erro ao carregar recepção',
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
        if (isAdmin.value) {
          void fetchRegistrationLogs();
        }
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

async function fetchAdmins() {
  if (!isAdmin.value) return;
  loadingAdmins.value = true;
  try {
    admins.value = await authApi.listAdmins();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar administradores',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loadingAdmins.value = false;
  }
}

async function fetchRegistrationLogs() {
  if (!isAdmin.value) return;
  loadingRegistrationLogs.value = true;
  try {
    registrationLogs.value = await studentsApi.listRegistrationLogs();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar log de cadastros',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loadingRegistrationLogs.value = false;
  }
}

onMounted(() => {
  fetchStudents();
  fetchCoaches();
  if (isAdmin.value) {
    fetchCoordinators();
    fetchAdmins();
    fetchRegistrationLogs();
  }
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">
          {{
            activeTab === 'students'
              ? 'Alunos'
              : activeTab === 'coaches'
                ? 'Professores'
                : 'Log de Cadastros'
          }}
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
          <template v-else-if="activeTab === 'coaches'">
            Lista exclusiva de professores (visível somente para Administradores
            e Professores). ·
            <strong class="tabular-nums">{{ coaches.length }}</strong>
            {{ coaches.length === 1 ? 'professor' : 'professores' }}
          </template>
          <template v-else>
            Histórico completo de cadastros de alunos pelo site, Google e
            administração (visível apenas para Administradores).
          </template>
        </p>
      </div>

      <div v-if="isAdmin" class="header-actions">
        <Button
          v-if="activeTab === 'students' || activeTab === 'registrations'"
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
            label="Cadastrar Recepção"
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
        <i class="pi pi-users" aria-hidden="true" />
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
        <i class="pi pi-id-card" aria-hidden="true" />
        <span>Professores</span>
        <span class="page-tab-count tabular-nums">{{ coaches.length }}</span>
      </button>

      <button
        v-if="isAdmin"
        id="tab-students-registrations"
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: activeTab === 'registrations' }"
        :aria-selected="activeTab === 'registrations'"
        @click="activeTab = 'registrations'"
      >
        <i class="pi pi-history" aria-hidden="true" />
        <span>Log de Cadastros</span>
        <span class="page-tab-count tabular-nums">
          {{ registrationLogs.length }}
        </span>
      </button>
    </div>

    <!-- TAB 1: STUDENTS -->
    <template v-if="activeTab === 'students'">
      <div class="surface-card filters-card">
        <div class="filter-bar filter-bar-plain">
          <InputText
            id="students-search"
            v-model="searchTerm"
            aria-label="Buscar aluno por nome, telefone, e-mail ou observação"
            placeholder="Buscar por nome, telefone, e-mail ou observação…"
            class="students-search-input"
          />
          <Select
            id="students-filter-level"
            v-model="filterLevel"
            :options="STUDENT_LEVELS"
            aria-label="Filtrar alunos por nível"
            placeholder="Todos os níveis"
            showClear
            class="filter-level-select"
          />
          <Select
            id="students-filter-active"
            v-model="filterActive"
            :options="activeFilterOptions"
            optionLabel="label"
            optionValue="value"
            aria-label="Filtrar alunos por situação"
            placeholder="Situação"
            showClear
            class="filter-active-select"
          />
        </div>
      </div>

      <div v-if="loadingStudents" class="teams-grid">
        <Skeleton v-for="n in 6" :key="n" height="11rem" borderRadius="16px" />
      </div>

      <div v-else-if="filteredStudents.length === 0" class="surface-card">
        <div class="empty-state">
          <i class="pi pi-users" aria-hidden="true" />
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
          :class="{
            'is-inactive': !student.active,
            'is-clickable-card': isAdmin,
          }"
          :role="isAdmin ? 'button' : undefined"
          :tabindex="isAdmin ? 0 : undefined"
          :aria-label="isAdmin ? `Ver perfil de ${student.name}` : undefined"
          @click="isAdmin && openStudentProfile(student)"
          @keydown.enter.self="isAdmin && openStudentProfile(student)"
          @keydown.space.self.prevent="isAdmin && openStudentProfile(student)"
        >
          <div class="team-card-header">
            <div class="team-identity">
              <div
                class="team-avatar"
                :style="{ background: getAvatarColor(student.name) }"
              >
                {{ getInitials(student.name) }}
              </div>
              <div class="student-identity-text">
                <h3 class="student-name">{{ student.name }}</h3>
                <div class="tabular-nums student-phone">
                  {{ student.phone }}
                </div>
              </div>
            </div>

            <div class="student-badges">
              <span
                class="level-pill"
                :style="getClassLevelStyle(student.level)"
              >
                {{ student.level }}
              </span>
              <Tag
                :value="getParqAnnualStatus(student.parq).shortLabel"
                :severity="getParqAnnualStatus(student.parq).severity"
                :icon="
                  getParqAnnualStatus(student.parq).state === 'attention'
                    ? 'pi pi-exclamation-triangle'
                    : getParqAnnualStatus(student.parq).state === 'expired'
                      ? 'pi pi-refresh'
                      : undefined
                "
              />
              <Tag
                v-if="!student.active"
                value="Inativo"
                severity="danger"
              />
            </div>
          </div>

          <div class="student-details">
            <div v-if="student.gender" class="student-detail-row">
              <i class="pi pi-users student-detail-icon" aria-hidden="true" />
              <span>{{ student.gender }}</span>
            </div>
            <div v-if="student.email" class="student-detail-row">
              <i class="pi pi-envelope student-detail-icon" aria-hidden="true" />
              <span class="student-email">{{ student.email }}</span>
            </div>
            <div v-if="student.notes" class="student-detail-row is-notes">
              <i class="pi pi-comment student-detail-icon is-notes-icon" aria-hidden="true" />
              <span class="student-notes">{{ student.notes }}</span>
            </div>
          </div>

          <div class="team-card-footer">
            <span class="student-status">
              {{
                student.active ? 'Disponível para aulas' : 'Matrícula pausada'
              }}
            </span>

            <div class="student-actions">
              <Button
                icon="pi pi-heart"
                :severity="
                  getParqAnnualStatus(student.parq).state === 'attention' ||
                  getParqAnnualStatus(student.parq).state === 'expired'
                    ? 'warn'
                    : 'secondary'
                "
                text
                rounded
                size="small"
                :aria-label="`Ver questionário PAR-Q de ${student.name}`"
                v-tooltip.top="
                  (student.parqHistory?.length ?? 0) > 0
                    ? 'Ver PAR-Q e histórico'
                    : 'Ver questionário PAR-Q'
                "
                @click.stop="openStudentParq(student)"
              />
              <template v-if="isAdmin">
                <Button
                  icon="pi pi-user"
                  severity="secondary"
                  text
                  rounded
                  size="small"
                  aria-label="Ver perfil do aluno"
                  v-tooltip.top="'Ver perfil do aluno'"
                  @click.stop="openStudentProfile(student)"
                />
                <Button
                  icon="pi pi-pencil"
                  severity="secondary"
                  text
                  rounded
                  size="small"
                  aria-label="Editar aluno, celular, e-mail e senha"
                  v-tooltip.top="'Editar aluno (dados, celular, e-mail e senha)'"
                  @click.stop="openEditStudent(student)"
                />
                <Button
                  icon="pi pi-trash"
                  severity="danger"
                  text
                  rounded
                  size="small"
                  aria-label="Excluir aluno"
                  v-tooltip.top="'Excluir aluno'"
                  @click.stop="confirmDeleteStudent(student)"
                />
              </template>
            </div>
          </div>
        </article>
      </div>
    </template>

    <!-- TAB 2: COACHES / PROFESSORS & COORDINATORS -->
    <StaffAccountsTab
      v-else-if="activeTab === 'coaches'"
      :coaches="coaches"
      :coordinators="coordinators"
      :admins="admins"
      :loading-coaches="loadingCoaches"
      :loading-coordinators="loadingCoordinators"
      :loading-admins="loadingAdmins"
      :is-admin="isAdmin"
      :current-user-id="authState.user?.id ?? null"
      @open-create-coach="coachModalVisible = true"
      @open-create-coordinator="coordinatorModalVisible = true"
      @open-coach-profile="openCoachProfile"
      @open-coordinator-profile="openCoordinatorProfile"
      @open-admin-profile="openAdminProfile"
      @coaches-changed="fetchCoaches"
      @coordinators-changed="fetchCoordinators"
    />

    <!-- TAB 3: REGISTRATION LOGS (ADMIN ONLY) -->
    <StudentRegistrationLogsTab
      v-else-if="activeTab === 'registrations' && isAdmin"
      :logs="registrationLogs"
      :loading="loadingRegistrationLogs"
      @refresh="fetchRegistrationLogs"
    />

    <StudentModal
      v-if="isAdmin"
      v-model:visible="studentModalVisible"
      :student="editingStudent"
      @saved="
        () => {
          fetchStudents();
          fetchRegistrationLogs();
        }
      "
      @email-updated="fetchStudents"
      @role-changed="handleUserRoleChanged"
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

    <AdminUserProfileModal
      v-if="isAdmin && profileModalLoaded"
      v-model:visible="profileModalVisible"
      :target="profileTarget"
      @edit-student="openEditStudent"
      @view-parq="openStudentParq"
      @email-updated="handleProfileEmailUpdated"
      @role-changed="handleUserRoleChanged"
    />

    <StudentParqModal
      v-if="parqModalLoaded"
      v-model:visible="parqModalVisible"
      :student="parqStudent"
    />
  </section>
</template>

<style scoped>
.header-actions {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.filters-card {
  margin-bottom: 1.25rem;
}

.filter-bar-plain {
  border-bottom: none;
}

.students-search-input {
  min-width: 240px;
  flex: 1;
}

.filter-level-select {
  min-width: 170px;
}

.filter-active-select {
  min-width: 155px;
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

.student-identity-text {
  min-width: 0;
}

.student-name {
  font-size: 1.02rem;
  font-weight: 800;
  overflow: hidden;
  text-overflow: ellipsis;
}

.student-phone {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.student-badges {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.3rem;
}

.student-details {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
  font-size: 0.84rem;
  color: var(--ink-700);
}

.student-detail-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.student-detail-row.is-notes {
  align-items: flex-start;
}

.student-detail-icon {
  color: var(--ink-400);
}

.student-detail-icon.is-notes-icon {
  margin-top: 0.15rem;
}

.student-email {
  word-break: break-all;
}

.student-notes {
  color: var(--ink-500);
}

.student-status {
  font-size: 0.78rem;
  color: var(--ink-500);
  font-weight: 500;
}

.student-actions {
  display: flex;
  gap: 0.25rem;
}
</style>
