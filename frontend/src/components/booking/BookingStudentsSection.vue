<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import MultiSelect from 'primevue/multiselect';
import Select from 'primevue/select';
import InputText from 'primevue/inputtext';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import {
  bookingsApi,
  extractErrorMessage,
  studentsApi,
} from '../../services/api';
import {
  MAX_STUDENTS_PER_CLASS,
  STUDENT_GENDERS,
  type Booking,
  type ClassLevel,
  type Student,
  type StudentGender,
} from '../../types';
import {
  buildBatchEnrollmentToast,
  buildOverflowPreviewText,
  enrollOrWaitlistBatch,
  enrollOrWaitlistOnServer,
  formatBatchEnrollmentErrors,
} from '../../utils/liveEnrollment';

const studentIds = defineModel<string[]>('studentIds', { required: true });

const {
  students,
  enrolledStudentIds,
  classLevel,
  loadingOptions,
  resetNonce,
  bookingId = null,
  liveManageMode = false,
  enrolledStudentsSnapshot = [],
  waitlistStudentIds = [],
  externalCheckinStudentIds = [],
  canToggleExternalCheckin = false,
} = defineProps<{
  students: Student[];
  enrolledStudentIds: string[];
  classLevel: ClassLevel;
  loadingOptions: boolean;
  resetNonce: number;
  bookingId?: string | null;
  liveManageMode?: boolean;
  enrolledStudentsSnapshot?: Student[];
  waitlistStudentIds?: string[];
  externalCheckinStudentIds?: string[];
  canToggleExternalCheckin?: boolean;
}>();

const emit = defineEmits<{
  studentCreated: [student: Student];
  bookingUpdated: [booking: Booking];
  error: [message: string];
}>();

const toast = useToast();

const showQuickAdd = shallowRef(false);
const quickAddSaving = shallowRef(false);
const selectedLiveStudentIds = shallowRef<string[]>([]);
const addingLiveStudent = shallowRef(false);
const removingStudentId = shallowRef<string | null>(null);
const togglingCheckinId = shallowRef<string | null>(null);
const quickStudent = reactive<{
  name: string;
  phone: string;
  gender: StudentGender | null;
}>({
  name: '',
  phone: '',
  gender: null,
});

watch(
  () => resetNonce,
  () => {
    showQuickAdd.value = false;
    selectedLiveStudentIds.value = [];
    removingStudentId.value = null;
    togglingCheckinId.value = null;
    quickStudent.name = '';
    quickStudent.phone = '';
    quickStudent.gender = null;
  },
);

const selectableStudents = computed(() => {
  const enrolledSet = new Set(enrolledStudentIds);
  return students.filter((s) => s.active || enrolledSet.has(s._id));
});

const selectedStudentsList = computed(() => {
  const map = new Map<string, Student>();
  for (const s of enrolledStudentsSnapshot) {
    map.set(s._id, s);
  }
  for (const s of students) {
    map.set(s._id, s);
  }
  return studentIds.value
    .map((id) => map.get(id))
    .filter((s): s is Student => Boolean(s));
});

const enrolledCount = computed(() => studentIds.value.length);

const remainingSpots = computed(() =>
  Math.max(0, MAX_STUDENTS_PER_CLASS - enrolledCount.value),
);

const capacityPercent = computed(() =>
  Math.min(
    100,
    Math.round((enrolledCount.value / MAX_STUDENTS_PER_CLASS) * 100),
  ),
);

const isClassFull = computed(
  () => enrolledCount.value >= MAX_STUDENTS_PER_CLASS,
);

const externalCheckinSet = computed(() => new Set(externalCheckinStudentIds));

const checkedInCount = computed(
  () =>
    selectedStudentsList.value.filter((s) =>
      externalCheckinSet.value.has(s._id),
    ).length,
);

const isLiveMode = computed(() => Boolean(bookingId && liveManageMode));

const availableStudentsForLiveAdd = computed(() => {
  const enrolledSet = new Set(studentIds.value);
  const waitlistSet = isClassFull.value ? new Set(waitlistStudentIds) : null;

  return students.filter(
    (s) =>
      s.active &&
      !enrolledSet.has(s._id) &&
      (!waitlistSet || !waitlistSet.has(s._id)),
  );
});

watch(availableStudentsForLiveAdd, (available) => {
  if (selectedLiveStudentIds.value.length === 0) return;
  const availableIds = new Set(available.map((s) => s._id));
  const filtered = selectedLiveStudentIds.value.filter((id) =>
    availableIds.has(id),
  );
  if (filtered.length !== selectedLiveStudentIds.value.length) {
    selectedLiveStudentIds.value = filtered;
  }
});

const liveSelectPlaceholder = computed(() =>
  isClassFull.value
    ? 'Selecionar alunos para a fila de espera…'
    : 'Selecionar alunos para inserir nesta aula…',
);

const liveSelectEmptyMessage = computed(() =>
  isClassFull.value
    ? 'Todos os alunos ativos já estão inscritos ou na fila de espera.'
    : 'Todos os alunos ativos já estão inscritos nesta aula.',
);

const overflowPreviewText = computed(() =>
  buildOverflowPreviewText(
    remainingSpots.value,
    selectedLiveStudentIds.value.length,
  ),
);

const liveAddButtonLabel = computed(() => {
  const count = selectedLiveStudentIds.value.length;
  if (isClassFull.value) {
    return count > 0 ? `Inserir na fila (${count})` : 'Inserir na fila';
  }
  return count > 0 ? `Inserir (${count})` : 'Inserir';
});

const liveAddButtonSeverity = computed(() =>
  isClassFull.value || Boolean(overflowPreviewText.value) ? 'warn' : undefined,
);

async function handleLiveAddStudents() {
  if (!bookingId || selectedLiveStudentIds.value.length === 0) return;
  emit('error', '');
  addingLiveStudent.value = true;
  try {
    const studentNamesById = new Map(students.map((s) => [s._id, s.name]));
    const result = await enrollOrWaitlistBatch({
      bookingId,
      studentIds: selectedLiveStudentIds.value,
      initialIsFull: isClassFull.value,
      maxStudents: MAX_STUDENTS_PER_CLASS,
      studentNamesById,
    });

    selectedLiveStudentIds.value = result.failed.map((item) => item.studentId);

    if (result.latestBooking) {
      emit('bookingUpdated', result.latestBooking);
    }

    const summaryToast = buildBatchEnrollmentToast(
      result,
      MAX_STUDENTS_PER_CLASS,
    );
    if (summaryToast) {
      toast.add(summaryToast);
    }

    if (result.failed.length > 0) {
      emit('error', formatBatchEnrollmentErrors(result.failed));
    }
  } finally {
    addingLiveStudent.value = false;
  }
}

async function handleRemoveStudent(student: Student) {
  if (!isLiveMode.value || !bookingId) {
    studentIds.value = studentIds.value.filter((id) => id !== student._id);
    return;
  }

  if (removingStudentId.value) return;
  emit('error', '');
  removingStudentId.value = student._id;
  try {
    const updated = await bookingsApi.removeStudent(bookingId, student._id);
    emit('bookingUpdated', updated);

    const latestWithdrawal = updated.withdrawalHistory?.[0];
    const promotedName =
      latestWithdrawal &&
      latestWithdrawal.studentName === student.name &&
      latestWithdrawal.promotedStudentName
        ? latestWithdrawal.promotedStudentName
        : '';

    if (promotedName) {
      toast.add({
        severity: 'success',
        summary: 'Vaga preenchida pela fila!',
        detail: `"${student.name}" saiu da aula e "${promotedName}" entrou automaticamente da fila de espera (notificado por WhatsApp/e-mail).`,
        life: 4500,
      });
    } else {
      toast.add({
        severity: 'info',
        summary: 'Aluno removido da aula',
        detail: `"${student.name}" foi removido(a) (${updated.students?.length ?? 0}/${MAX_STUDENTS_PER_CLASS} alunos).`,
        life: 3200,
      });
    }
  } catch (err) {
    emit('error', extractErrorMessage(err));
  } finally {
    removingStudentId.value = null;
  }
}

async function handleToggleExternalCheckin(student: Student) {
  if (!bookingId || !canToggleExternalCheckin || togglingCheckinId.value) {
    return;
  }
  emit('error', '');
  const nextCheckedIn = !externalCheckinSet.value.has(student._id);
  togglingCheckinId.value = student._id;
  try {
    const updated = await bookingsApi.setStudentExternalCheckin(
      bookingId,
      student._id,
      nextCheckedIn,
    );
    emit('bookingUpdated', updated);
  } catch (err) {
    emit('error', extractErrorMessage(err));
  } finally {
    togglingCheckinId.value = null;
  }
}

async function handleQuickAddStudent() {
  if (
    !quickStudent.name.trim() ||
    !quickStudent.phone.trim() ||
    !quickStudent.gender
  ) {
    emit(
      'error',
      'Informe o nome, o telefone e o sexo para cadastrar o aluno rapidamente.',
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
      gender: quickStudent.gender,
      active: true,
    });
    emit('studentCreated', created);

    if (isLiveMode.value && bookingId) {
      const { updated, wentToWaitlist } = await enrollOrWaitlistOnServer(
        bookingId,
        created._id,
        isClassFull.value,
      );
      emit('bookingUpdated', updated);

      if (wentToWaitlist) {
        toast.add({
          severity: 'warn',
          summary: 'Aluno cadastrado na fila de espera',
          detail: `Aula lotada — "${created.name}" entrou na fila de espera.`,
          life: 3600,
        });
      } else {
        toast.add({
          severity: 'success',
          summary: 'Aluno cadastrado e inscrito',
          detail: `"${created.name}" foi inserido nesta aula.`,
          life: 3000,
        });
      }
    } else if (studentIds.value.length < MAX_STUDENTS_PER_CLASS) {
      studentIds.value = [...studentIds.value, created._id];
      toast.add({
        severity: 'success',
        summary: 'Aluno cadastrado e selecionado',
        detail: `"${created.name}" foi adicionado à seleção da aula.`,
        life: 2800,
      });
    } else {
      toast.add({
        severity: 'success',
        summary: 'Aluno cadastrado',
        detail: `"${created.name}" foi cadastrado no sistema.`,
        life: 2800,
      });
    }

    quickStudent.name = '';
    quickStudent.phone = '';
    quickStudent.gender = null;
    showQuickAdd.value = false;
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
      <label
        :for="isLiveMode ? 'booking-live-add-student' : 'booking-students'"
        class="students-label"
      >
        {{
          isLiveMode
            ? 'Alunos Inscritos na Aula'
            : 'Alunos Pré-Cadastrados / Inscritos na Aula'
        }}
      </label>
      <div class="students-actions">
        <span
          v-if="canToggleExternalCheckin && bookingId && selectedStudentsList.length > 0"
          class="checkin-progress-pill"
        >
          <i class="pi pi-check" aria-hidden="true" />
          Check-in: {{ checkedInCount }}/{{ selectedStudentsList.length }}
        </span>
        <span
          class="capacity-badge tabular-nums"
          :class="{ 'is-full': isClassFull }"
        >
          <i class="pi pi-users capacity-icon" aria-hidden="true" />
          {{ enrolledCount }} / {{ MAX_STUDENTS_PER_CLASS }}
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

    <!-- Live Management Mode (Editing an existing single class) -->
    <template v-if="isLiveMode">
      <Message
        v-if="isClassFull"
        severity="warn"
        :closable="false"
        class="waitlist-insert-message"
      >
        <strong>
          Aula lotada ({{ enrolledCount }}/{{ MAX_STUDENTS_PER_CLASS }}):
        </strong>
        os alunos inseridos abaixo ficarão na <strong>fila de espera</strong>
        por ordem de chegada.
      </Message>
      <Message
        v-else-if="overflowPreviewText"
        severity="warn"
        :closable="false"
        class="waitlist-insert-message"
      >
        {{ overflowPreviewText }}
      </Message>

      <div class="live-add-row">
        <MultiSelect
          id="booking-live-add-student"
          v-model="selectedLiveStudentIds"
          :options="availableStudentsForLiveAdd"
          option-label="name"
          option-value="_id"
          :aria-label="liveSelectPlaceholder"
          :placeholder="liveSelectPlaceholder"
          filter
          :filter-fields="['name', 'phone']"
          filter-placeholder="Buscar aluno pelo nome ou telefone…"
          :show-toggle-all="false"
          :max-selected-labels="2"
          selected-items-label="{0} alunos selecionados"
          :loading="loadingOptions"
          :disabled="addingLiveStudent || Boolean(removingStudentId)"
          :empty-message="liveSelectEmptyMessage"
          empty-filter-message="Nenhum aluno encontrado."
          class="live-add-select"
        >
          <template #option="{ option }">
            <div class="student-option-row">
              <div>
                <div class="student-option-name">{{ option.name }}</div>
                <div class="student-option-sub tabular-nums">
                  {{ option.phone }} · {{ option.level }}
                </div>
              </div>
            </div>
          </template>
        </MultiSelect>
        <Button
          id="btn-booking-live-add-student"
          type="button"
          :label="liveAddButtonLabel"
          :icon="isClassFull ? 'pi pi-clock' : 'pi pi-user-plus'"
          :severity="liveAddButtonSeverity"
          size="small"
          :disabled="
            selectedLiveStudentIds.length === 0 || Boolean(removingStudentId)
          "
          :loading="addingLiveStudent"
          class="live-add-btn"
          @click="handleLiveAddStudents"
        />
      </div>
    </template>

    <!-- Batch Mode (Create / Duplicate / Edit Future Series) -->
    <MultiSelect
      v-else
      id="booking-students"
      v-model="studentIds"
      :options="selectableStudents"
      option-label="name"
      option-value="_id"
      aria-label="Selecionar alunos para a aula"
      placeholder="Selecione até 16 alunos cadastrados…"
      filter
      :filter-fields="['name', 'phone']"
      filter-placeholder="Buscar aluno pelo nome ou telefone…"
      :selection-limit="MAX_STUDENTS_PER_CLASS"
      :loading="loadingOptions"
      :max-selected-labels="3"
      selected-items-label="{0} alunos selecionados"
      empty-message="Nenhum aluno cadastrado. Clique em 'Novo aluno' acima."
      empty-filter-message="Nenhum aluno encontrado."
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
          aria-label="Nome completo do aluno"
          autocomplete="off"
          placeholder="Nome completo *"
          size="small"
          fluid
        />
        <InputText
          v-model="quickStudent.phone"
          type="tel"
          inputmode="tel"
          autocomplete="off"
          aria-label="WhatsApp ou telefone do aluno"
          placeholder="WhatsApp / Telefone *"
          size="small"
          fluid
          @keydown.enter.prevent="handleQuickAddStudent"
        />
      </div>
      <div class="quick-add-footer">
        <Select
          v-model="quickStudent.gender"
          :options="STUDENT_GENDERS"
          aria-label="Sexo do aluno"
          placeholder="Sexo *"
          size="small"
          required
          class="quick-add-gender"
        />
        <Button
          type="button"
          :label="
            isLiveMode && isClassFull
              ? 'Cadastrar e inserir na fila'
              : 'Cadastrar e adicionar à aula'
          "
          :icon="isLiveMode && isClassFull ? 'pi pi-clock' : 'pi pi-check'"
          :severity="isLiveMode && isClassFull ? 'warn' : undefined"
          size="small"
          :loading="quickAddSaving"
          @click="handleQuickAddStudent"
        />
      </div>
    </div>

    <!-- Selected / Enrolled Students Roster with 1-click removal -->
    <div v-if="selectedStudentsList.length > 0" class="student-roster">
      <div
        v-for="(student, idx) in selectedStudentsList"
        :key="student._id"
        class="student-roster-chip"
        :class="{
          'is-checked-in':
            canToggleExternalCheckin && externalCheckinSet.has(student._id),
        }"
      >
        <span class="student-roster-index tabular-nums">{{ idx + 1 }}.</span>
        <span class="student-roster-name">{{ student.name }}</span>
        <button
          v-if="canToggleExternalCheckin && bookingId"
          type="button"
          class="student-roster-checkin"
          :class="{ 'is-checked': externalCheckinSet.has(student._id) }"
          :aria-pressed="externalCheckinSet.has(student._id)"
          :aria-label="
            externalCheckinSet.has(student._id)
              ? `Desmarcar check-in de ${student.name}`
              : `Marcar check-in de ${student.name}`
          "
          :disabled="
            togglingCheckinId !== null ||
            removingStudentId !== null ||
            addingLiveStudent
          "
          v-tooltip.top="
            externalCheckinSet.has(student._id)
              ? 'Check-in feito (clique para desmarcar)'
              : 'Marcar check-in feito'
          "
          @click="handleToggleExternalCheckin(student)"
        >
          <i
            class="pi remove-icon"
            :class="
              togglingCheckinId === student._id
                ? 'pi-spin pi-spinner'
                : 'pi-check'
            "
            aria-hidden="true"
          />
          <span>
            {{
              externalCheckinSet.has(student._id)
                ? 'Check-in feito'
                : 'Check-in'
            }}
          </span>
        </button>
        <button
          type="button"
          class="student-roster-remove"
          :aria-label="`Remover ${student.name} da aula`"
          :disabled="removingStudentId !== null || addingLiveStudent"
          v-tooltip.top="'Remover aluno da aula'"
          @click="handleRemoveStudent(student)"
        >
          <i
            class="pi remove-icon"
            :class="
              removingStudentId === student._id
                ? 'pi-spin pi-spinner'
                : 'pi-times'
            "
            aria-hidden="true"
          />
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

.waitlist-insert-message {
  margin: 0.35rem 0 0.1rem;
}

.live-add-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  margin-top: 0.35rem;
  flex-wrap: wrap;
}

.live-add-select {
  flex: 1;
  min-width: 200px;
}

.live-add-btn {
  flex-shrink: 0;
}

.quick-add-title {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ink-700);
  margin-bottom: 0.45rem;
}

.quick-add-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  margin-top: 0.5rem;
  flex-wrap: wrap;
}

.quick-add-gender {
  min-width: 9.5rem;
  flex: 1;
}

.remove-icon {
  font-size: 0.72rem;
}
</style>
