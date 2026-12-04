<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Select from 'primevue/select';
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
import { useExportBookingModal } from '../composables/useExportBookingModal';

const props = defineProps<{
  visible: boolean;
  booking: Booking | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
  (e: 'updated', booking: Booking): void;
}>();

const toast = useToast();
const { openExport } = useExportBookingModal();

const localBooking = ref<Booking | null>(null);
const allStudents = ref<Student[]>([]);
const loadingStudents = ref(false);
const selectedStudentId = ref<string | null>(null);
const addingStudent = ref(false);
const errorMessage = ref('');

watch(
  () => [props.visible, props.booking] as const,
  async ([open, booking]) => {
    if (!open) return;
    localBooking.value = booking;
    selectedStudentId.value = null;
    errorMessage.value = '';

    loadingStudents.value = true;
    try {
      allStudents.value = await studentsApi.list({ active: 'true' });
    } catch {
      allStudents.value = [];
    } finally {
      loadingStudents.value = false;
    }
  },
  { immediate: true },
);

const enrolledList = computed(() => localBooking.value?.students ?? []);
const waitlistEntries = computed(() => localBooking.value?.waitlist ?? []);
const withdrawalHistory = computed(
  () => localBooking.value?.withdrawalHistory ?? [],
);
const maxStudents = computed(
  () => localBooking.value?.maxStudents || MAX_STUDENTS_PER_CLASS,
);

const canAddStudent = computed(() => {
  if (!localBooking.value) return false;
  if (
    localBooking.value.status === 'cancelled' ||
    localBooking.value.status === 'completed'
  ) {
    return false;
  }
  return enrolledList.value.length < maxStudents.value;
});

const availableStudentsToAdd = computed(() => {
  const enrolledIds = new Set(enrolledList.value.map((s) => s._id));
  return allStudents.value.filter((s) => s.active && !enrolledIds.has(s._id));
});

async function handleAddStudent() {
  if (!localBooking.value || !selectedStudentId.value) return;
  errorMessage.value = '';
  addingStudent.value = true;
  try {
    const updated = await bookingsApi.addStudent(
      localBooking.value._id,
      selectedStudentId.value,
    );
    localBooking.value = updated;
    selectedStudentId.value = null;
    toast.add({
      severity: 'success',
      summary: 'Aluno inserido na aula',
      detail: `Turma agora com ${updated.students?.length ?? 0}/${maxStudents.value} alunos.`,
      life: 3000,
    });
    emit('updated', updated);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    addingStudent.value = false;
  }
}
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    :style="{ width: '38rem', maxWidth: '95vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
  >
    <template #header>
      <div v-if="localBooking" class="class-modal-header">
        <div class="class-modal-header-main">
          <span
            class="court-badge-num"
            :class="`court-${localBooking.court?.number ?? 1}`"
            style="width: 28px; height: 28px; font-size: 0.8rem; flex-shrink: 0"
          >
            Q{{ localBooking.court?.number }}
          </span>
          <span class="class-modal-header-title">
            <span>{{ localBooking.court?.name }}</span>
            <span style="color: var(--ink-400)">·</span>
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

      <div
        style="
          display: flex;
          flex-direction: column;
          gap: 0.35rem;
          font-size: 0.88rem;
          color: var(--ink-700);
        "
      >
        <div>
          <i
            class="pi pi-calendar"
            style="color: var(--sun-500); margin-right: 0.45rem"
          />
          {{ formatDateLongPtBR(localBooking.date) }}
        </div>
        <div v-if="localBooking.coachName">
          <i
            class="pi pi-user"
            style="color: var(--ocean-500); margin-right: 0.45rem"
          />
          <strong>Professor:</strong> {{ localBooking.coachName }}
        </div>
        <div v-if="localBooking.notes" style="color: var(--ink-500)">
          {{ localBooking.notes }}
        </div>
      </div>

      <!-- Enrolled Students + Professor Add Student Control -->
      <div class="staff-section-box">
        <div class="staff-section-header">
          <span>
            <i
              class="pi pi-users"
              style="color: var(--ocean-600); margin-right: 0.35rem"
            />
            Alunos Inscritos
          </span>
          <span
            class="capacity-badge tabular-nums"
            :class="{ 'is-full': enrolledList.length >= maxStudents }"
          >
            {{ enrolledList.length }} / {{ maxStudents }}
          </span>
        </div>

        <div
          v-if="canAddStudent"
          style="
            display: flex;
            gap: 0.5rem;
            align-items: center;
            margin-bottom: 0.65rem;
            flex-wrap: wrap;
          "
        >
          <Select
            v-model="selectedStudentId"
            :options="availableStudentsToAdd"
            optionLabel="name"
            optionValue="_id"
            placeholder="Inserir aluno cadastrado nesta aula..."
            filter
            filterPlaceholder="Buscar aluno..."
            :loading="loadingStudents"
            emptyMessage="Todos os alunos ativos já estão nesta aula."
            emptyFilterMessage="Nenhum aluno encontrado."
            style="flex: 1; min-width: 180px"
          >
            <template #option="{ option }">
              <div style="display: flex; align-items: center; justify-content: space-between; width: 100%; gap: 0.5rem">
                <span style="font-weight: 600">{{ option.name }}</span>
                <span class="level-pill" :style="getClassLevelStyle(option.level)">
                  {{ option.level }}
                </span>
              </div>
            </template>
          </Select>
          <Button
            type="button"
            label="Inserir"
            icon="pi pi-user-plus"
            size="small"
            :disabled="!selectedStudentId"
            :loading="addingStudent"
            style="flex-shrink: 0"
            @click="handleAddStudent"
          />
        </div>

        <div v-if="enrolledList.length > 0" class="student-roster">
          <div
            v-for="(student, idx) in enrolledList"
            :key="student._id"
            class="student-roster-chip"
          >
            <span class="student-roster-index tabular-nums">{{ idx + 1 }}.</span>
            <span class="student-roster-name">{{ student.name }}</span>
          </div>
        </div>
        <div v-else style="font-size: 0.8rem; color: var(--ink-500)">
          Nenhum aluno inscrito nesta aula.
        </div>
      </div>

      <!-- Waitlist -->
      <div class="waitlist-box">
        <div class="staff-section-header">
          <span>
            <i
              class="pi pi-clock"
              style="color: #b55200; margin-right: 0.35rem"
            />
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
            <div style="display: flex; align-items: center; gap: 0.45rem">
              <span class="waitlist-pos tabular-nums">{{ idx + 1 }}º</span>
              <span style="font-weight: 600">{{ entry.student?.name }}</span>
            </div>
            <span
              class="tabular-nums"
              style="font-size: 0.75rem; color: var(--ink-500)"
            >
              {{ formatDateTimePtBR(entry.joinedAt) }}
            </span>
          </div>
        </div>
        <div v-else style="font-size: 0.8rem; color: var(--ink-500)">
          Nenhum aluno na fila de espera.
        </div>
      </div>

      <!-- Withdrawal History (Visible ONLY to Admin & Professors) -->
      <div class="history-box">
        <div class="staff-section-header">
          <span>
            <i
              class="pi pi-history"
              style="color: #9b1c1c; margin-right: 0.35rem"
            />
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
            <div style="min-width: 0">
              <div
                style="
                  display: flex;
                  align-items: center;
                  gap: 0.4rem;
                  flex-wrap: wrap;
                "
              >
                <strong style="font-size: 0.83rem">{{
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
                style="font-size: 0.76rem; color: #17664c; margin-top: 0.2rem"
              >
                <i class="pi pi-arrow-right" style="font-size: 0.68rem" />
                Entrou automaticamente da fila:
                <strong>{{ record.promotedStudentName }}</strong>
              </div>
            </div>
            <span
              class="tabular-nums"
              style="font-size: 0.74rem; color: var(--ink-500); flex-shrink: 0"
            >
              {{ formatDateTimePtBR(record.removedAt) }}
            </span>
          </div>
        </div>
        <div v-else style="font-size: 0.8rem; color: var(--ink-500)">
          Nenhuma saída ou remoção registrada nesta aula.
        </div>
      </div>
    </div>

    <template #footer>
      <div
        style="
          display: flex;
          align-items: center;
          justify-content: space-between;
          width: 100%;
          gap: 0.5rem;
          flex-wrap: wrap;
        "
      >
        <Button
          v-if="localBooking"
          id="btn-coach-modal-export-booking"
          type="button"
          label="Exportar Lista"
          icon="pi pi-file-export"
          severity="secondary"
          outlined
          @click="
            openExport({
              date: localBooking.date,
              startTime: localBooking.startTime,
              endTime: localBooking.endTime,
              classLevel: localBooking.classLevel || 'Iniciante',
              students: enrolledList,
              waitlist: waitlistEntries
                .map((entry) => ({ name: entry.student?.name ?? '' }))
                .filter((w) => w.name.trim().length > 0),
            })
          "
        />
        <Button
          type="button"
          label="Fechar"
          severity="secondary"
          outlined
          @click="emit('update:visible', false)"
        />
      </div>
    </template>
  </Dialog>
</template>
