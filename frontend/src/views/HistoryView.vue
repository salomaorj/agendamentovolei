<script setup lang="ts">
import { computed, onMounted, ref, watch } from 'vue';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import DatePicker from 'primevue/datepicker';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import {
  bookingsApi,
  courtsApi,
  extractErrorMessage,
} from '../services/api';
import {
  CLASS_LEVELS,
  MAX_STUDENTS_PER_CLASS,
  type Booking,
  type BookingStatus,
  type ClassHistoryResponse,
  type ClassLevel,
  type Court,
  type StudentAttendanceSummary,
} from '../types';
import {
  formatDateISO,
  formatDateShortPtBR,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
} from '../utils/date';
import CoachClassModal from '../components/CoachClassModal.vue';

const toast = useToast();

const activeTab = ref<'classes' | 'students'>('classes');

const history = ref<ClassHistoryResponse | null>(null);
const courts = ref<Court[]>([]);
const loading = ref(true);

const searchTerm = ref('');
const filterCourtId = ref<string | null>(null);
const filterLevel = ref<ClassLevel | null>(null);
const filterStatus = ref<BookingStatus | null>(null);
const filterStartDate = ref<Date | null>(null);
const filterEndDate = ref<Date | null>(null);
const includeFuture = ref(false);

const inspectModalVisible = ref(false);
const inspectingBooking = ref<Booking | null>(null);
const expandedStudentId = ref<string | null>(null);

const statusOptions: { label: string; value: BookingStatus }[] = [
  { label: 'Confirmada', value: 'confirmed' },
  { label: 'Concluída', value: 'completed' },
  { label: 'Pendente', value: 'pending' },
  { label: 'Cancelada', value: 'cancelled' },
];

const classesList = computed(() => history.value?.classes ?? []);
const attendanceList = computed(() => history.value?.studentAttendance ?? []);
const summary = computed(
  () =>
    history.value?.summary ?? {
      totalClasses: 0,
      playedClassesCount: 0,
      cancelledClassesCount: 0,
      totalParticipations: 0,
      uniqueStudentsCount: 0,
    },
);

const filteredClasses = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  if (!q) return classesList.value;
  return classesList.value.filter((b) => {
    const studentsText = (b.students ?? [])
      .map((s) => `${s.name} ${s.phone ?? ''} ${s.email ?? ''}`)
      .join(' ')
      .toLowerCase();
    return (
      studentsText.includes(q) ||
      (b.coachName ?? '').toLowerCase().includes(q) ||
      (b.court?.name ?? '').toLowerCase().includes(q) ||
      (b.classLevel ?? '').toLowerCase().includes(q) ||
      (b.classType || 'Aula').toLowerCase().includes(q) ||
      (b.notes ?? '').toLowerCase().includes(q) ||
      (b.cancellationReason ?? '').toLowerCase().includes(q)
    );
  });
});

const filteredAttendance = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  if (!q) return attendanceList.value;
  return attendanceList.value.filter(
    (s) =>
      s.name.toLowerCase().includes(q) ||
      s.phone.toLowerCase().includes(q) ||
      s.email.toLowerCase().includes(q) ||
      s.level.toLowerCase().includes(q),
  );
});

const hasActiveFilters = computed(() =>
  Boolean(
    searchTerm.value.trim() ||
      filterCourtId.value ||
      filterLevel.value ||
      filterStatus.value ||
      filterStartDate.value ||
      filterEndDate.value ||
      includeFuture.value,
  ),
);

async function fetchCourts() {
  try {
    courts.value = await courtsApi.list();
  } catch {
    // Non-blocking
  }
}

async function fetchHistory() {
  loading.value = true;
  try {
    history.value = await bookingsApi.getHistory({
      courtId: filterCourtId.value ?? undefined,
      classLevel: filterLevel.value ?? undefined,
      status: filterStatus.value ?? undefined,
      startDate: filterStartDate.value
        ? formatDateISO(filterStartDate.value)
        : undefined,
      endDate: filterEndDate.value
        ? formatDateISO(filterEndDate.value)
        : undefined,
      includeFuture: includeFuture.value ? 'true' : 'false',
    });
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar histórico',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loading.value = false;
  }
}

function clearFilters() {
  searchTerm.value = '';
  filterCourtId.value = null;
  filterLevel.value = null;
  filterStatus.value = null;
  filterStartDate.value = null;
  filterEndDate.value = null;
  includeFuture.value = false;
}

function filterByStudentName(name: string) {
  searchTerm.value = name;
  activeTab.value = 'classes';
}

function toggleExpandedStudent(item: StudentAttendanceSummary) {
  expandedStudentId.value =
    expandedStudentId.value === item.studentId ? null : item.studentId;
}

function openInspectModal(booking: Booking) {
  inspectingBooking.value = booking;
  inspectModalVisible.value = true;
}

watch(
  [
    filterCourtId,
    filterLevel,
    filterStatus,
    filterStartDate,
    filterEndDate,
    includeFuture,
  ],
  () => {
    fetchHistory();
  },
);

onMounted(async () => {
  await Promise.all([fetchCourts(), fetchHistory()]);
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Histórico de Aulas &amp; Alunos</h1>
        <p class="page-subtitle">
          Registro completo das aulas e dos alunos que jogaram — visível apenas
          para Administradores, Professores e Coordenadores.
        </p>
      </div>
      <Button
        icon="pi pi-refresh"
        label="Atualizar"
        severity="secondary"
        outlined
        size="small"
        @click="fetchHistory"
      />
    </div>

    <!-- Summary Strip -->
    <div class="occupancy-strip">
      <div class="occupancy-card">
        <div class="occupancy-header">
          <span class="occupancy-title">Aulas no Histórico</span>
          <Tag
            :value="`${summary.playedClassesCount} realizadas`"
            severity="success"
          />
        </div>
        <div class="occupancy-meta">
          <span class="occupancy-value tabular-nums">
            {{ summary.totalClasses }}
          </span>
          <span class="occupancy-detail tabular-nums">
            {{ summary.cancelledClassesCount }}
            {{ summary.cancelledClassesCount === 1 ? 'cancelada' : 'canceladas' }}
          </span>
        </div>
      </div>

      <div class="occupancy-card">
        <div class="occupancy-header">
          <span class="occupancy-title">Presenças Registradas</span>
          <Tag value="Jogadores" severity="info" />
        </div>
        <div class="occupancy-meta">
          <span class="occupancy-value tabular-nums">
            {{ summary.totalParticipations }}
          </span>
          <span class="occupancy-detail">
            participações em aulas não canceladas
          </span>
        </div>
      </div>

      <div class="occupancy-card">
        <div class="occupancy-header">
          <span class="occupancy-title">Alunos Únicos</span>
          <Tag value="Frequência" severity="secondary" />
        </div>
        <div class="occupancy-meta">
          <span class="occupancy-value tabular-nums">
            {{ summary.uniqueStudentsCount }}
          </span>
          <span class="occupancy-detail">
            alunos diferentes jogaram no período
          </span>
        </div>
      </div>
    </div>

    <!-- Tabs: Por Aula | Por Aluno -->
    <div class="page-tabs" role="tablist">
      <button
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: activeTab === 'classes' }"
        :aria-selected="activeTab === 'classes'"
        @click="activeTab = 'classes'"
      >
        <i class="pi pi-calendar" />
        <span>Aulas &amp; Jogadores</span>
        <span class="page-tab-count tabular-nums">
          {{ filteredClasses.length }}
        </span>
      </button>

      <button
        type="button"
        role="tab"
        class="page-tab"
        :class="{ active: activeTab === 'students' }"
        :aria-selected="activeTab === 'students'"
        @click="activeTab = 'students'"
      >
        <i class="pi pi-users" />
        <span>Frequência por Aluno</span>
        <span class="page-tab-count tabular-nums">
          {{ filteredAttendance.length }}
        </span>
      </button>
    </div>

    <div class="surface-card">
      <!-- Shared Filters -->
      <div class="filter-bar">
        <InputText
          id="history-search"
          v-model="searchTerm"
          placeholder="Buscar por aluno, professor, quadra ou observação..."
          style="min-width: 240px; flex: 1"
        />

        <DatePicker
          id="history-start-date"
          v-model="filterStartDate"
          dateFormat="dd/mm/yy"
          placeholder="De (data)"
          showIcon
          iconDisplay="input"
          showButtonBar
          :inputStyle="{ width: '132px' }"
        />

        <DatePicker
          id="history-end-date"
          v-model="filterEndDate"
          dateFormat="dd/mm/yy"
          placeholder="Até (data)"
          showIcon
          iconDisplay="input"
          showButtonBar
          :inputStyle="{ width: '132px' }"
        />

        <Select
          id="history-filter-court"
          v-model="filterCourtId"
          :options="courts"
          optionLabel="name"
          optionValue="_id"
          placeholder="Todas as quadras"
          showClear
          style="min-width: 155px"
        />

        <Select
          id="history-filter-level"
          v-model="filterLevel"
          :options="CLASS_LEVELS"
          placeholder="Todos os níveis"
          showClear
          style="min-width: 165px"
        />

        <Select
          id="history-filter-status"
          v-model="filterStatus"
          :options="statusOptions"
          optionLabel="label"
          optionValue="value"
          placeholder="Todos os status"
          showClear
          style="min-width: 155px"
        />

        <label
          style="
            display: inline-flex;
            align-items: center;
            gap: 0.45rem;
            font-size: 0.82rem;
            font-weight: 600;
            color: var(--ink-700);
            cursor: pointer;
          "
        >
          <ToggleSwitch v-model="includeFuture" />
          <span>Incluir futuras</span>
        </label>

        <Button
          v-if="hasActiveFilters"
          label="Limpar"
          icon="pi pi-filter-slash"
          severity="secondary"
          text
          @click="clearFilters"
        />
      </div>

      <!-- TAB 1: CLASSES & STUDENTS WHO PLAYED -->
      <DataTable
        v-if="activeTab === 'classes'"
        :value="filteredClasses"
        :loading="loading"
        paginator
        :rows="15"
        :rowsPerPageOptions="[15, 30, 50]"
        stripedRows
        responsiveLayout="scroll"
      >
        <template #empty>
          <div class="empty-state">
            <i class="pi pi-history" />
            <div>Nenhuma aula registrada no histórico para os filtros atuais.</div>
          </div>
        </template>

        <Column header="Data, Horário &amp; Nível" sortable sortField="date">
          <template #body="{ data }">
            <div style="display: flex; align-items: center; gap: 0.4rem">
              <span class="tabular-nums" style="font-weight: 700">
                {{ formatDateShortPtBR(data.date) }}
              </span>
              <span v-if="data.recurrenceGroupId" class="recurrence-pill">
                <i class="pi pi-replay" style="font-size: 0.65rem" />
                Recorrente
              </span>
            </div>
            <div
              style="
                display: flex;
                align-items: center;
                gap: 0.4rem;
                flex-wrap: wrap;
                margin-top: 0.2rem;
              "
            >
              <span
                class="time-range-nowrap"
                style="font-size: 0.8rem; color: var(--ink-500)"
              >
                {{ data.startTime }} – {{ data.endTime }}
              </span>
              <span
                class="level-pill"
                :style="getClassTypeStyle(data.classType || 'Aula')"
              >
                {{ data.classType || 'Aula' }}
              </span>
              <span
                class="level-pill"
                :style="getClassLevelStyle(data.classLevel || 'Iniciante')"
              >
                {{ data.classLevel || 'Iniciante' }}
              </span>
            </div>
          </template>
        </Column>

        <Column header="Quadra &amp; Professor">
          <template #body="{ data }">
            <div style="display: flex; align-items: center; gap: 0.45rem">
              <span
                class="court-badge-num"
                :class="`court-${data.court?.number ?? 1}`"
                style="width: 24px; height: 24px; font-size: 0.74rem"
              >
                Q{{ data.court?.number }}
              </span>
              <span style="font-weight: 600">{{ data.court?.name }}</span>
            </div>
            <div
              v-if="data.coachName"
              style="
                font-size: 0.78rem;
                color: var(--ink-500);
                margin-top: 0.2rem;
              "
            >
              {{ data.coachName }}
            </div>
          </template>
        </Column>

        <Column header="Alunos que Jogaram">
          <template #body="{ data }">
            <div style="display: flex; flex-direction: column; gap: 0.4rem">
              <div
                style="
                  display: flex;
                  align-items: center;
                  gap: 0.4rem;
                  flex-wrap: wrap;
                "
              >
                <span
                  class="capacity-badge tabular-nums"
                  :class="{
                    'is-full':
                      (data.students?.length ?? 0) >=
                      (data.maxStudents || MAX_STUDENTS_PER_CLASS),
                  }"
                >
                  <i class="pi pi-users" style="font-size: 0.72rem" />
                  {{ data.students?.length ?? 0 }} /
                  {{ data.maxStudents || MAX_STUDENTS_PER_CLASS }}
                </span>
                <span
                  v-if="(data.withdrawalHistory?.length ?? 0) > 0"
                  class="history-count-pill tabular-nums"
                >
                  {{ data.withdrawalHistory.length }}
                  {{ data.withdrawalHistory.length === 1 ? 'saída' : 'saídas' }}
                </span>
              </div>

              <div
                v-if="data.students?.length > 0"
                class="class-students-list"
              >
                <button
                  v-for="(student, idx) in data.students"
                  :key="student._id"
                  type="button"
                  class="class-student-row is-clickable"
                  v-tooltip.top="'Clique para filtrar aulas deste aluno'"
                  @click="filterByStudentName(student.name)"
                >
                  <span class="student-roster-index tabular-nums">
                    {{ Number(idx) + 1 }}.
                  </span>
                  <span class="student-roster-name">{{ student.name }}</span>
                </button>
              </div>
              <span v-else style="font-size: 0.78rem; color: var(--ink-400)">
                Nenhum aluno registrado nesta aula
              </span>
            </div>
          </template>
        </Column>

        <Column header="Status" sortable sortField="status">
          <template #body="{ data }">
            <Tag
              :value="getStatusMeta(data.status).label"
              :severity="getStatusMeta(data.status).severity"
            />
            <div
              v-if="data.status === 'cancelled' && data.cancellationReason"
              style="
                font-size: 0.74rem;
                color: #a92626;
                margin-top: 0.25rem;
                max-width: 180px;
              "
            >
              {{ data.cancellationReason }}
            </div>
          </template>
        </Column>

        <Column header="Detalhes" style="width: 90px">
          <template #body="{ data }">
            <Button
              icon="pi pi-eye"
              severity="secondary"
              text
              rounded
              size="small"
              v-tooltip.top="'Ver detalhes, fila e histórico de saídas'"
              @click="openInspectModal(data)"
            />
          </template>
        </Column>
      </DataTable>

      <!-- TAB 2: STUDENT ATTENDANCE SUMMARY -->
      <DataTable
        v-else
        :value="filteredAttendance"
        :loading="loading"
        paginator
        :rows="15"
        :rowsPerPageOptions="[15, 30, 50]"
        stripedRows
        responsiveLayout="scroll"
      >
        <template #empty>
          <div class="empty-state">
            <i class="pi pi-users" />
            <div>Nenhum aluno com participação registrada neste período.</div>
          </div>
        </template>

        <Column header="Aluno" sortable sortField="name">
          <template #body="{ data }">
            <div style="font-weight: 700; color: var(--ink-900)">
              {{ data.name }}
            </div>
            <div style="font-size: 0.78rem; color: var(--ink-500)">
              <span v-if="data.phone">{{ data.phone }}</span>
              <span v-if="data.phone && data.email"> · </span>
              <span v-if="data.email">{{ data.email }}</span>
            </div>
          </template>
        </Column>

        <Column header="Nível" sortable sortField="level">
          <template #body="{ data }">
            <span
              class="level-pill"
              :style="getClassLevelStyle(data.level || 'Iniciante')"
            >
              {{ data.level || 'Iniciante' }}
            </span>
          </template>
        </Column>

        <Column header="Aulas Jogadas" sortable sortField="classesCount">
          <template #body="{ data }">
            <span class="capacity-badge tabular-nums">
              {{ data.classesCount }}
              {{ data.classesCount === 1 ? 'aula' : 'aulas' }}
            </span>
          </template>
        </Column>

        <Column header="Última Aula" sortable sortField="lastClassDate">
          <template #body="{ data }">
            <span class="tabular-nums" style="font-weight: 600">
              {{ formatDateShortPtBR(data.lastClassDate) }}
            </span>
            <span
              class="tabular-nums"
              style="font-size: 0.8rem; color: var(--ink-500); margin-left: 0.35rem"
            >
              {{ data.lastClassTime }}
            </span>
          </template>
        </Column>

        <Column header="Aulas Participadas">
          <template #body="{ data }">
            <div>
              <Button
                :label="
                  expandedStudentId === data.studentId
                    ? 'Ocultar aulas'
                    : `Ver ${data.classes.length} ${data.classes.length === 1 ? 'aula' : 'aulas'}`
                "
                :icon="
                  expandedStudentId === data.studentId
                    ? 'pi pi-chevron-up'
                    : 'pi pi-chevron-down'
                "
                severity="secondary"
                text
                size="small"
                @click="toggleExpandedStudent(data)"
              />

              <div
                v-if="expandedStudentId === data.studentId"
                style="
                  display: flex;
                  flex-wrap: wrap;
                  gap: 0.35rem;
                  margin-top: 0.4rem;
                "
              >
                <span
                  v-for="cls in data.classes"
                  :key="cls._id"
                  class="player-chip tabular-nums"
                >
                  {{ formatDateShortPtBR(cls.date) }} · {{ cls.startTime }}–{{
                    cls.endTime
                  }}
                  ({{ cls.courtName }})
                </span>
              </div>
            </div>
          </template>
        </Column>
      </DataTable>
    </div>

    <CoachClassModal
      v-model:visible="inspectModalVisible"
      :booking="inspectingBooking"
      @updated="fetchHistory"
    />
  </section>
</template>
