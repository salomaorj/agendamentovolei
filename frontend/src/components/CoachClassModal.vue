<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import MultiSelect from 'primevue/multiselect';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { bookingsApi, extractErrorMessage, studentsApi } from '../services/api';
import { MAX_STUDENTS_PER_CLASS, type Booking, type Student } from '../types';
import {
  formatDateLongPtBR,
  formatDateTimePtBR,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
} from '../utils/date';
import {
  buildBatchEnrollmentToast,
  buildOverflowPreviewText,
  enrollOrWaitlistBatch,
  formatBatchEnrollmentErrors,
} from '../utils/liveEnrollment';
import { useExportBookingModal } from '../composables/useExportBookingModal';

const visible = defineModel<boolean>('visible', { required: true });

const { booking } = defineProps<{
  booking: Booking | null;
}>();

const emit = defineEmits<{
  updated: [booking: Booking];
}>();

const toast = useToast();
const { openExport } = useExportBookingModal();

const localBooking = shallowRef<Booking | null>(null);
const allStudents = shallowRef<Student[]>([]);
const loadingStudents = shallowRef(false);
const selectedStudentIds = shallowRef<string[]>([]);
const addingStudent = shallowRef(false);
const removingStudentId = shallowRef<string | null>(null);
const togglingCheckinId = shallowRef<string | null>(null);
const removingWaitlistId = shallowRef<string | null>(null);
const errorMessage = shallowRef('');

watch(
  [visible, () => booking] as const,
  async ([open, nextBooking], _prev, onCleanup) => {
    if (!open) return;
    let active = true;
    onCleanup(() => {
      active = false;
    });
    localBooking.value = nextBooking;
    selectedStudentIds.value = [];
    removingStudentId.value = null;
    togglingCheckinId.value = null;
    removingWaitlistId.value = null;
    errorMessage.value = '';

    loadingStudents.value = true;
    try {
      const result = await studentsApi.list({ active: 'true' });
      if (active) allStudents.value = result;
    } catch {
      if (active) allStudents.value = [];
    } finally {
      if (active) loadingStudents.value = false;
    }
  },
  { immediate: true },
);

const enrolledList = computed(() => localBooking.value?.students ?? []);
const waitlistEntries = computed(() => localBooking.value?.waitlist ?? []);
const withdrawalHistory = computed(
  () => localBooking.value?.withdrawalHistory ?? [],
);
const externalCheckinSet = computed(
  () => new Set(localBooking.value?.externalCheckinStudents ?? []),
);
const checkedInCount = computed(
  () =>
    enrolledList.value.filter((s) => externalCheckinSet.value.has(s._id))
      .length,
);
const canToggleExternalCheckin = computed(() =>
  Boolean(localBooking.value && localBooking.value.status !== 'cancelled'),
);
const maxStudents = computed(
  () => localBooking.value?.maxStudents || MAX_STUDENTS_PER_CLASS,
);
const remainingSpots = computed(() =>
  Math.max(0, maxStudents.value - enrolledList.value.length),
);

const isClassEditable = computed(() => {
  if (!localBooking.value) return false;
  return (
    localBooking.value.status !== 'cancelled' &&
    localBooking.value.status !== 'completed'
  );
});

const isClassFull = computed(
  () => enrolledList.value.length >= maxStudents.value,
);

const availableStudentsToAdd = computed(() => {
  const enrolledIds = new Set(enrolledList.value.map((s) => s._id));
  const waitlistedIds = isClassFull.value
    ? new Set(
        waitlistEntries.value
          .map((entry) => entry.student?._id)
          .filter((id): id is string => Boolean(id)),
      )
    : null;

  return allStudents.value.filter(
    (s) =>
      s.active &&
      !enrolledIds.has(s._id) &&
      (!waitlistedIds || !waitlistedIds.has(s._id)),
  );
});

watch(availableStudentsToAdd, (available) => {
  if (selectedStudentIds.value.length === 0) return;
  const availableIds = new Set(available.map((s) => s._id));
  const filtered = selectedStudentIds.value.filter((id) =>
    availableIds.has(id),
  );
  if (filtered.length !== selectedStudentIds.value.length) {
    selectedStudentIds.value = filtered;
  }
});

const studentSelectPlaceholder = computed(() =>
  isClassFull.value
    ? 'Selecionar alunos para a fila de espera…'
    : 'Selecionar alunos cadastrados para esta aula…',
);

const studentSelectEmptyMessage = computed(() =>
  isClassFull.value
    ? 'Todos os alunos ativos já estão inscritos ou na fila de espera.'
    : 'Todos os alunos ativos já estão nesta aula.',
);

const overflowPreviewText = computed(() =>
  buildOverflowPreviewText(
    remainingSpots.value,
    selectedStudentIds.value.length,
  ),
);

const addButtonLabel = computed(() => {
  const count = selectedStudentIds.value.length;
  if (isClassFull.value) {
    return count > 0 ? `Inserir na fila (${count})` : 'Inserir na fila';
  }
  return count > 0 ? `Inserir (${count})` : 'Inserir';
});

const addButtonSeverity = computed(() =>
  isClassFull.value || Boolean(overflowPreviewText.value) ? 'warn' : undefined,
);

function handleExportCurrent() {
  if (!localBooking.value) return;
  openExport({
    date: localBooking.value.date,
    startTime: localBooking.value.startTime,
    endTime: localBooking.value.endTime,
    classLevel: localBooking.value.classLevel || 'Iniciante',
    students: enrolledList.value,
    externalCheckinStudentIds: localBooking.value.externalCheckinStudents ?? [],
    waitlist: waitlistEntries.value
      .map((entry) => ({ name: entry.student?.name ?? '' }))
      .filter((w) => w.name.trim().length > 0),
  });
}

async function handleAddStudents() {
  if (!localBooking.value || selectedStudentIds.value.length === 0) return;
  errorMessage.value = '';
  addingStudent.value = true;

  try {
    const studentNamesById = new Map(
      allStudents.value.map((s) => [s._id, s.name]),
    );
    const result = await enrollOrWaitlistBatch({
      bookingId: localBooking.value._id,
      studentIds: selectedStudentIds.value,
      initialIsFull: isClassFull.value,
      maxStudents: maxStudents.value,
      studentNamesById,
    });

    selectedStudentIds.value = result.failed.map((item) => item.studentId);

    if (result.latestBooking) {
      localBooking.value = result.latestBooking;
      emit('updated', result.latestBooking);
    }

    const summaryToast = buildBatchEnrollmentToast(result, maxStudents.value);
    if (summaryToast) {
      toast.add(summaryToast);
    }

    if (result.failed.length > 0) {
      errorMessage.value = formatBatchEnrollmentErrors(result.failed);
    }
  } finally {
    addingStudent.value = false;
  }
}

async function handleRemoveStudent(student: Student) {
  if (!localBooking.value || removingStudentId.value) return;
  errorMessage.value = '';
  removingStudentId.value = student._id;
  try {
    const updated = await bookingsApi.removeStudent(
      localBooking.value._id,
      student._id,
    );
    localBooking.value = updated;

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
        detail: `"${student.name}" foi removido(a) (${updated.students?.length ?? 0}/${maxStudents.value} alunos).`,
        life: 3200,
      });
    }
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    removingStudentId.value = null;
  }
}

async function handleRemoveFromWaitlist(studentId: string) {
  if (!localBooking.value || removingWaitlistId.value) return;
  errorMessage.value = '';
  removingWaitlistId.value = studentId;
  try {
    const updated = await bookingsApi.adminRemoveFromWaitlist(
      localBooking.value._id,
      studentId,
    );
    localBooking.value = updated;
    toast.add({
      severity: 'info',
      summary: 'Removido da fila de espera',
      life: 2600,
    });
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    removingWaitlistId.value = null;
  }
}

async function handleToggleExternalCheckin(student: Student) {
  if (!localBooking.value || togglingCheckinId.value) return;
  errorMessage.value = '';
  const nextCheckedIn = !externalCheckinSet.value.has(student._id);
  togglingCheckinId.value = student._id;
  try {
    const updated = await bookingsApi.setStudentExternalCheckin(
      localBooking.value._id,
      student._id,
      nextCheckedIn,
    );
    localBooking.value = updated;
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    togglingCheckinId.value = null;
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :style="{ width: '38rem', maxWidth: '95vw' }"
    :draggable="false"
  >
    <template #header>
      <div v-if="localBooking" class="class-modal-header">
        <div class="class-modal-header-main">
          <span
            class="court-badge-num"
            :class="['modal-court-badge', `court-${localBooking.court?.number ?? 1}`]"
          >
            Q{{ localBooking.court?.number }}
          </span>
          <span class="class-modal-header-title">
            <span>{{ localBooking.court?.name }}</span>
            <span class="header-dot">·</span>
            <span class="time-range-nowrap">
              {{ localBooking.startTime }} – {{ localBooking.endTime }}
            </span>
          </span>
        </div>
        <div class="class-modal-header-pills">
          <span
            class="level-pill"
            :style="getClassTypeStyle(localBooking.classType || 'Aula')"
          >
            {{ localBooking.classType || 'Aula' }}
          </span>
          <span
            class="level-pill"
            :style="getClassLevelStyle(localBooking.classLevel || 'Iniciante')"
          >
            {{ localBooking.classLevel || 'Iniciante' }}
          </span>
          <Tag
            :value="getStatusMeta(localBooking.status).label"
            :severity="getStatusMeta(localBooking.status).severity"
          />
        </div>
      </div>
    </template>

    <div v-if="localBooking" class="form-grid">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <Message
        v-if="localBooking.status === 'cancelled'"
        severity="warn"
        :closable="false"
      >
        <strong>Aula cancelada</strong>
        <template v-if="localBooking.cancellationReason">
          — {{ localBooking.cancellationReason }}
        </template>
      </Message>

      <div class="class-meta-list">
        <div>
          <i class="pi pi-calendar icon-sun" />
          {{ formatDateLongPtBR(localBooking.date) }}
        </div>
        <div v-if="localBooking.coachName">
          <i class="pi pi-user icon-ocean" />
          <strong>Professor:</strong> {{ localBooking.coachName }}
        </div>
        <div v-if="localBooking.notes" class="class-notes">
          {{ localBooking.notes }}
        </div>
      </div>

      <!-- Enrolled Students + Staff Add Student / Waitlist Control -->
      <div class="staff-section-box">
        <div class="staff-section-header">
          <span>
            <i class="pi pi-users icon-section-ocean" />
            Alunos Inscritos
          </span>
          <div class="staff-header-badges">
            <span
              v-if="canToggleExternalCheckin && enrolledList.length > 0"
              class="checkin-progress-pill"
            >
              <i class="pi pi-check" aria-hidden="true" />
              Check-in: {{ checkedInCount }}/{{ enrolledList.length }}
            </span>
            <span
              class="capacity-badge tabular-nums"
              :class="{ 'is-full': isClassFull }"
            >
              {{ enrolledList.length }} / {{ maxStudents }}
            </span>
          </div>
        </div>

        <template v-if="isClassEditable">
          <Message
            v-if="isClassFull"
            severity="warn"
            :closable="false"
            class="waitlist-insert-notice"
          >
            <strong>Aula lotada ({{ enrolledList.length }}/{{ maxStudents }}):</strong>
            os alunos inseridos abaixo ficarão na <strong>fila de espera</strong>
            por ordem de chegada.
          </Message>
          <Message
            v-else-if="overflowPreviewText"
            severity="warn"
            :closable="false"
            class="waitlist-insert-notice"
          >
            {{ overflowPreviewText }}
          </Message>

          <div class="add-student-row">
            <MultiSelect
              v-model="selectedStudentIds"
              :options="availableStudentsToAdd"
              option-label="name"
              option-value="_id"
              :aria-label="studentSelectPlaceholder"
              :placeholder="studentSelectPlaceholder"
              filter
              :filter-fields="['name', 'phone']"
              filter-placeholder="Buscar aluno pelo nome ou telefone…"
              :show-toggle-all="false"
              :max-selected-labels="2"
              selected-items-label="{0} alunos selecionados"
              :loading="loadingStudents"
              :disabled="addingStudent || Boolean(removingStudentId)"
              :empty-message="studentSelectEmptyMessage"
              empty-filter-message="Nenhum aluno encontrado."
              class="add-student-select"
            >
              <template #option="{ option }">
                <div class="student-option-row">
                  <span class="student-option-name">{{ option.name }}</span>
                  <span
                    class="level-pill"
                    :style="getClassLevelStyle(option.level)"
                  >
                    {{ option.level }}
                  </span>
                </div>
              </template>
            </MultiSelect>
            <Button
              type="button"
              :label="addButtonLabel"
              :icon="isClassFull ? 'pi pi-clock' : 'pi pi-user-plus'"
              :severity="addButtonSeverity"
              size="small"
              :disabled="
                selectedStudentIds.length === 0 || Boolean(removingStudentId)
              "
              :loading="addingStudent"
              class="add-student-btn"
              @click="handleAddStudents"
            />
          </div>
        </template>

        <div v-if="enrolledList.length > 0" class="student-roster">
          <div
            v-for="(student, idx) in enrolledList"
            :key="student._id"
            class="student-roster-chip"
            :class="{ 'is-checked-in': externalCheckinSet.has(student._id) }"
          >
            <span class="student-roster-index tabular-nums">{{ idx + 1 }}.</span>
            <span class="student-roster-name">{{ student.name }}</span>
            <button
              v-if="canToggleExternalCheckin"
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
                addingStudent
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
              v-if="isClassEditable"
              type="button"
              class="student-roster-remove"
              :aria-label="`Remover ${student.name} da aula`"
              :disabled="removingStudentId !== null || addingStudent"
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
        <div v-else class="section-empty-hint">
          Nenhum aluno inscrito nesta aula.
        </div>
      </div>

      <!-- Waitlist -->
      <div class="waitlist-box">
        <div class="staff-section-header">
          <span>
            <i class="pi pi-clock icon-section-amber" aria-hidden="true" />
            Fila de Espera (ordem de chegada)
          </span>
          <span class="waitlist-count-pill tabular-nums">
            {{ waitlistEntries.length }} na fila
          </span>
        </div>

        <div v-if="waitlistEntries.length > 0" class="waitlist-list">
          <div
            v-for="(entry, idx) in waitlistEntries"
            :key="entry.student?._id ?? idx"
            class="waitlist-row"
          >
            <div class="waitlist-entry-identity">
              <span class="waitlist-pos tabular-nums">{{ idx + 1 }}º</span>
              <span class="waitlist-entry-name">{{ entry.student?.name }}</span>
            </div>
            <div class="waitlist-entry-actions">
              <span class="tabular-nums waitlist-entry-time">
                {{ formatDateTimePtBR(entry.joinedAt) }}
              </span>
              <button
                v-if="isClassEditable && entry.student?._id"
                type="button"
                class="student-roster-remove"
                :aria-label="`Remover ${entry.student.name} da fila de espera`"
                :disabled="removingWaitlistId !== null"
                v-tooltip.top="'Remover da fila de espera'"
                @click="handleRemoveFromWaitlist(entry.student._id)"
              >
                <i
                  class="pi remove-icon"
                  :class="
                    removingWaitlistId === entry.student._id
                      ? 'pi-spin pi-spinner'
                      : 'pi-times'
                  "
                  aria-hidden="true"
                />
              </button>
            </div>
          </div>
        </div>
        <div v-else class="section-empty-hint">
          Nenhum aluno na fila de espera.
        </div>
      </div>

      <!-- Withdrawal History (Visible ONLY to Admin & Professors) -->
      <div class="history-box">
        <div class="staff-section-header">
          <span>
            <i class="pi pi-history icon-section-danger" />
            Histórico de Saídas / Remoções
          </span>
          <span class="history-count-pill tabular-nums">
            {{ withdrawalHistory.length }}
            {{ withdrawalHistory.length === 1 ? 'registro' : 'registros' }}
          </span>
        </div>

        <div v-if="withdrawalHistory.length > 0" class="history-list">
          <div
            v-for="(record, idx) in withdrawalHistory"
            :key="`${record.student}-${record.removedAt}-${idx}`"
            class="history-row"
          >
            <div class="history-entry-content">
              <div class="history-entry-header">
                <strong class="history-entry-name">{{
                  record.studentName
                }}</strong>
                <Tag
                  :value="
                    record.removedBy === 'self'
                      ? 'Saiu da aula'
                      : 'Removido pelo Admin'
                  "
                  :severity="record.removedBy === 'self' ? 'warn' : 'danger'"
                />
              </div>
              <div
                v-if="record.promotedStudentName"
                class="history-promoted-line"
              >
                <i class="pi pi-arrow-right history-promoted-icon" />
                Entrou automaticamente da fila:
                <strong>{{ record.promotedStudentName }}</strong>
              </div>
            </div>
            <span class="tabular-nums history-entry-time">
              {{ formatDateTimePtBR(record.removedAt) }}
            </span>
          </div>
        </div>
        <div v-else class="section-empty-hint">
          Nenhuma saída ou remoção registrada nesta aula.
        </div>
      </div>
    </div>

    <template #footer>
      <div class="modal-footer-bar">
        <Button
          v-if="localBooking"
          id="btn-coach-modal-export-booking"
          type="button"
          label="Exportar Lista"
          icon="pi pi-file-export"
          severity="secondary"
          outlined
          @click="handleExportCurrent"
        />
        <Button
          type="button"
          label="Fechar"
          severity="secondary"
          outlined
          @click="visible = false"
        />
      </div>
    </template>
  </Dialog>
</template>

<style scoped>
.modal-court-badge {
  width: 28px;
  height: 28px;
  font-size: 0.8rem;
  flex-shrink: 0;
}

.header-dot {
  color: var(--ink-400);
}

.class-meta-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.88rem;
  color: var(--ink-700);
}

.icon-sun {
  color: var(--sun-500);
  margin-right: 0.45rem;
}

.icon-ocean {
  color: var(--ocean-500);
  margin-right: 0.45rem;
}

.class-notes {
  color: var(--ink-500);
}

.icon-section-ocean {
  color: var(--ocean-600);
  margin-right: 0.35rem;
}

.icon-section-amber {
  color: #b55200;
  margin-right: 0.35rem;
}

.icon-section-danger {
  color: #9b1c1c;
  margin-right: 0.35rem;
}

.staff-header-badges {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.waitlist-insert-notice {
  margin: 0 0 0.55rem;
}

.add-student-row {
  display: flex;
  gap: 0.5rem;
  align-items: center;
  margin-bottom: 0.65rem;
  flex-wrap: wrap;
}

.add-student-select {
  flex: 1;
  min-width: 180px;
}

.student-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
}

.student-option-name {
  font-weight: 600;
}

.add-student-btn {
  flex-shrink: 0;
}

.section-empty-hint {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.waitlist-entry-identity {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.waitlist-entry-name {
  font-weight: 600;
}

.waitlist-entry-actions {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.waitlist-entry-time {
  font-size: 0.75rem;
  color: var(--ink-500);
}

.remove-icon {
  font-size: 0.72rem;
}

.history-entry-content {
  min-width: 0;
}

.history-entry-header {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.history-entry-name {
  font-size: 0.83rem;
}

.history-promoted-line {
  font-size: 0.76rem;
  color: #17664c;
  margin-top: 0.2rem;
}

.history-promoted-icon {
  font-size: 0.68rem;
}

.history-entry-time {
  font-size: 0.74rem;
  color: var(--ink-500);
  flex-shrink: 0;
}

.modal-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
  flex-wrap: wrap;
}
</style>
