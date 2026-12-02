<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { extractErrorMessage, studentsApi } from '../services/api';
import { STUDENT_LEVELS, type Student } from '../types';
import { getClassLevelStyle } from '../utils/date';
import StudentModal from '../components/StudentModal.vue';
import CoachesModal from '../components/CoachesModal.vue';

const toast = useToast();
const confirm = useConfirm();

const students = ref<Student[]>([]);
const loading = ref(true);

const searchTerm = ref('');
const filterLevel = ref<string | null>(null);
const filterActive = ref<string | null>(null);

const studentModalVisible = ref(false);
const editingStudent = ref<Student | null>(null);
const coachesModalVisible = ref(false);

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

const activeCount = computed(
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
  loading.value = true;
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
    loading.value = false;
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
    message: `Deseja excluir o aluno "${student.name}"? Ele também será removido das aulas em que estiver inscrito.`,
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

onMounted(() => {
  fetchStudents();
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Alunos</h1>
        <p class="page-subtitle">
          Cadastre os alunos da escolinha para selecioná-los nas aulas de hora
          em hora (até 16 alunos por aula). ·
          <strong class="tabular-nums">{{ activeCount }}</strong> ativos de
          <strong class="tabular-nums">{{ students.length }}</strong>
          cadastrados
        </p>
      </div>
      <div style="display: flex; gap: 0.5rem; flex-wrap: wrap">
        <Button
          id="btn-manage-coaches"
          label="Professores"
          icon="pi pi-id-card"
          severity="secondary"
          outlined
          @click="coachesModalVisible = true"
        />
        <Button
          id="btn-new-student"
          label="Cadastrar Aluno"
          icon="pi pi-user-plus"
          @click="openCreateStudent"
        />
      </div>
    </div>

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

    <div v-if="loading" class="teams-grid">
      <Skeleton v-for="n in 6" :key="n" height="11rem" borderRadius="16px" />
    </div>

    <div v-else-if="filteredStudents.length === 0" class="surface-card">
      <div class="empty-state">
        <i class="pi pi-users" />
        <div>Nenhum aluno encontrado.</div>
        <Button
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
            style="font-size: 0.78rem; color: var(--ink-500); font-weight: 500"
          >
            {{
              student.active ? 'Disponível para aulas' : 'Matrícula pausada'
            }}
          </span>

          <div style="display: flex; gap: 0.25rem">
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

    <StudentModal
      v-model:visible="studentModalVisible"
      :student="editingStudent"
      @saved="fetchStudents"
    />

    <CoachesModal v-model:visible="coachesModalVisible" />
  </section>
</template>
