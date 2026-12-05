<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import MultiSelect from 'primevue/multiselect';
import InputText from 'primevue/inputtext';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, studentsApi } from '../../services/api';
import {
  MAX_STUDENTS_PER_CLASS,
  type ClassLevel,
  type Student,
} from '../../types';

const studentIds = defineModel<string[]>('studentIds', { required: true });

const {
  students,
  enrolledStudentIds,
  classLevel,
  loadingOptions,
  resetNonce,
} = defineProps<{
  students: Student[];
  enrolledStudentIds: string[];
  classLevel: ClassLevel;
  loadingOptions: boolean;
  resetNonce: number;
}>();

const emit = defineEmits<{
  studentCreated: [student: Student];
  error: [message: string];
}>();

const toast = useToast();

const showQuickAdd = shallowRef(false);
const quickAddSaving = shallowRef(false);
const quickStudent = reactive({
  name: '',
  phone: '',
});

watch(
  () => resetNonce,
  () => {
    showQuickAdd.value = false;
    quickStudent.name = '';
    quickStudent.phone = '';
  },
);

const selectableStudents = computed(() => {
  const enrolledSet = new Set(enrolledStudentIds);
  return students.filter((s) => s.active || enrolledSet.has(s._id));
});

const selectedStudentsList = computed(() => {
  const map = new Map(students.map((s) => [s._id, s]));
  return studentIds.value
    .map((id) => map.get(id))
    .filter((s): s is Student => Boolean(s));
});

const remainingSpots = computed(() =>
  Math.max(0, MAX_STUDENTS_PER_CLASS - studentIds.value.length),
);

const capacityPercent = computed(() =>
  Math.min(
    100,
    Math.round((studentIds.value.length / MAX_STUDENTS_PER_CLASS) * 100),
  ),
);

const isClassFull = computed(
  () => studentIds.value.length >= MAX_STUDENTS_PER_CLASS,
);

function removeStudent(studentId: string) {
  studentIds.value = studentIds.value.filter((id) => id !== studentId);
}

async function handleQuickAddStudent() {
  if (!quickStudent.name.trim() || !quickStudent.phone.trim()) {
    emit(
      'error',
      'Informe o nome e o telefone para cadastrar o aluno rapidamente.',
    );
    return;
  }
  emit('error', '');
  quickAddSaving.value = true;
  try {
    const created = await studentsApi.create({
      name: quickStudent.name.trim(),
      phone: quickStudent.phone.trim(),
      level: classLevel,
      active: true,
    });
    emit('studentCreated', created);
    if (studentIds.value.length < MAX_STUDENTS_PER_CLASS) {
      studentIds.value = [...studentIds.value, created._id];
    }
    quickStudent.name = '';
    quickStudent.phone = '';
    showQuickAdd.value = false;
    toast.add({
      severity: 'success',
      summary: 'Aluno cadastrado e adicionado',
      detail: `"${created.name}" foi incluído nesta aula.`,
      life: 2800,
    });
  } catch (err) {
    emit('error', extractErrorMessage(err));
  } finally {
    quickAddSaving.value = false;
  }
}
</script>

<template>
  <div class="form-field">
    <div class="students-header">
      <label for="booking-students" class="students-label">
        Alunos Pré-Cadastrados / Inscritos na Aula
      </label>
      <div class="students-actions">
        <span
          class="capacity-badge tabular-nums"
          :class="{ 'is-full': isClassFull }"
        >
          <i class="pi pi-users capacity-icon" />
          {{ studentIds.length }} / {{ MAX_STUDENTS_PER_CLASS }}
          <template v-if="isClassFull">· Lotada</template>
          <template v-else>
            · {{ remainingSpots }}
            {{ remainingSpots === 1 ? 'vaga' : 'vagas' }}
          </template>
        </span>
        <Button
          type="button"
          :label="showQuickAdd ? 'Fechar' : 'Novo aluno'"
          :icon="showQuickAdd ? 'pi pi-times' : 'pi pi-user-plus'"
          size="small"
          severity="secondary"
          text
          @click="showQuickAdd = !showQuickAdd"
        />
      </div>
    </div>

    <div class="occupancy-track capacity-track">
      <div
        class="occupancy-fill"
        :class="{ 'is-full': isClassFull }"
        :style="{ width: `${capacityPercent}%` }"
      />
    </div>

    <MultiSelect
      id="booking-students"
      v-model="studentIds"
      :options="selectableStudents"
      optionLabel="name"
      optionValue="_id"
      placeholder="Selecione até 16 alunos cadastrados..."
      filter
      filterPlaceholder="Buscar aluno pelo nome ou telefone..."
      :selectionLimit="MAX_STUDENTS_PER_CLASS"
      :loading="loadingOptions"
      :maxSelectedLabels="3"
      selectedItemsLabel="{0} alunos selecionados"
      emptyMessage="Nenhum aluno cadastrado. Clique em 'Novo aluno' acima."
      emptyFilterMessage="Nenhum aluno encontrado."
      fluid
    >
      <template #option="{ option }">
        <div class="student-option-row">
          <div>
            <div class="student-option-name">{{ option.name }}</div>
            <div class="student-option-sub tabular-nums">
              {{ option.phone }} · {{ option.level }}
            </div>
          </div>
          <Tag v-if="!option.active" value="Inativo" severity="danger" />
        </div>
      </template>
    </MultiSelect>

    <!-- Inline Quick Student Registration -->
    <div v-if="showQuickAdd" class="quick-add-box">
      <div class="quick-add-title">Cadastro rápido de aluno</div>
      <div class="form-row">
        <InputText
          v-model="quickStudent.name"
          placeholder="Nome completo *"
          size="small"
          fluid
        />
        <InputText
          v-model="quickStudent.phone"
          placeholder="WhatsApp / Telefone *"
          size="small"
          fluid
          @keydown.enter.prevent="handleQuickAddStudent"
        />
      </div>
      <div class="quick-add-actions">
        <Button
          type="button"
          label="Cadastrar e adicionar à aula"
          icon="pi pi-check"
          size="small"
          :loading="quickAddSaving"
          @click="handleQuickAddStudent"
        />
      </div>
    </div>

    <!-- Selected Students Roster with 1-click removal -->
    <div v-if="selectedStudentsList.length > 0" class="student-roster">
      <div
        v-for="(student, idx) in selectedStudentsList"
        :key="student._id"
        class="student-roster-chip"
      >
        <span class="student-roster-index tabular-nums">{{ idx + 1 }}.</span>
        <span class="student-roster-name">{{ student.name }}</span>
        <button
          type="button"
          class="student-roster-remove"
          :aria-label="`Remover ${student.name}`"
          v-tooltip.top="'Remover aluno da aula'"
          @click="removeStudent(student._id)"
        >
          <i class="pi pi-times remove-icon" />
        </button>
      </div>
    </div>
  </div>
</template>

<style scoped>
.students-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.students-label {
  margin: 0;
}

.students-actions {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.capacity-icon {
  font-size: 0.72rem;
}

.capacity-track {
  height: 6px;
  margin-bottom: 0.15rem;
}

.student-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.75rem;
}

.student-option-name {
  font-weight: 600;
}

.student-option-sub {
  font-size: 0.76rem;
  color: var(--ink-500);
}

.quick-add-title {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-700);
  margin-bottom: 0.45rem;
}

.quick-add-actions {
  display: flex;
  justify-content: flex-end;
  margin-top: 0.5rem;
}

.remove-icon {
  font-size: 0.72rem;
}
</style>
