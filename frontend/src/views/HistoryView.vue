<script setup lang="ts">
import { computed, onBeforeUnmount, onMounted, shallowRef, watch } from 'vue';
import { useRoute, useRouter } from 'vue-router';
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
  isRequestCanceled,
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

const route = useRoute();
const router = useRouter();
const toast = useToast();

const activeTab = shallowRef<'classes' | 'students'>(
  route.query.tab === 'students' ? 'students' : 'classes',
);

watch(
  () => route.query.tab,
  (qTab) => {
    const nextTab = qTab === 'students' ? 'students' : 'classes';
    if (nextTab !== activeTab.value) {
      activeTab.value = nextTab;
    }
  },
);

watch(activeTab, (tab) => {
  const currentTab =
    typeof route.query.tab === 'string' ? route.query.tab : undefined;
  const desiredTab = tab === 'students' ? 'students' : undefined;
  if (currentTab === desiredTab) return;

  const nextQuery = { ...route.query };
  if (desiredTab) {
    nextQuery.tab = desiredTab;
  } else {
    delete nextQuery.tab;
  }
  void router.replace({ query: nextQuery });
});

const history = shallowRef<ClassHistoryResponse | null>(null);
const courts = shallowRef<Court[]>([]);
const loading = shallowRef(true);

const searchTerm = shallowRef('');
const filterCourtId = shallowRef<string | null>(null);
const filterLevel = shallowRef<ClassLevel | null>(null);
const filterStatus = shallowRef<BookingStatus | null>(null);
const filterStartDate = shallowRef<Date | null>(null);
const filterEndDate = shallowRef<Date | null>(null);
const includeFuture = shallowRef(false);

const inspectModalVisible = shallowRef(false);
const inspectingBooking = shallowRef<Booking | null>(null);
const expandedStudentId = shallowRef<string | null>(null);

let activeController: AbortController | null = null;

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
  activeController?.abort();
  const controller = new AbortController();
  activeController = controller;

  loading.value = true;
  try {
    const result = await bookingsApi.getHistory(
      {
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
      },
      controller.signal,
    );
    if (controller.signal.aborted) return;
    history.value = result;
  } catch (err) {
    if (isRequestCanceled(err)) return;
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar histórico',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    if (activeController === controller) {
      loading.value = false;
    }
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

onBeforeUnmount(() => {
  activeController?.abort();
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
          aria-label="Buscar no histórico por aluno, professor, quadra ou observação"
          placeholder="Buscar por aluno, professor, quadra ou observação…"
          class="filter-search"
        />

        <DatePicker
          id="history-start-date"
          v-model="filterStartDate"
          dateFormat="dd/mm/yy"
          ariaLabel="Data inicial do histórico"
          placeholder="De (data)"
          showIcon
          iconDisplay="input"
          showButtonBar
          class="compact-datepicker"
        />

        <DatePicker
          id="history-end-date"
          v-model="filterEndDate"
          dateFormat="dd/mm/yy"
          ariaLabel="Data final do histórico"
          placeholder="Até (data)"
          showIcon
          iconDisplay="input"
          showButtonBar
          class="compact-datepicker"
        />

        <Select
          id="history-filter-court"
          v-model="filterCourtId"
          :options="courts"
          optionLabel="name"
          optionValue="_id"
          aria-label="Filtrar histórico por quadra"
          placeholder="Todas as quadras"
          showClear
          class="filter-court"
        />

        <Select
          id="history-filter-level"
          v-model="filterLevel"
          :options="CLASS_LEVELS"
          aria-label="Filtrar histórico por nível"
          placeholder="Todos os níveis"
          showClear
          class="filter-level"
        />

        <Select
          id="history-filter-status"
          v-model="filterStatus"
          :options="statusOptions"
          optionLabel="label"
          optionValue="value"
          aria-label="Filtrar histórico por status"
          placeholder="Todos os status"
          showClear
          class="filter-status"
        />

        <label class="include-future-toggle">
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
            <div class="cell-date-row">
              <span class="tabular-nums cell-date">
                {{ formatDateShortPtBR(data.date) }}
              </span>
              <span v-if="data.recurrenceGroupId" class="recurrence-pill">
                <i class="pi pi-replay pill-icon-xs" />
                Recorrente
              </span>
            </div>
            <div class="cell-row-wrap cell-sub-row">
              <span class="time-range-nowrap cell-time">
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
            <div class="court-cell">
              <span
                class="court-badge-num table-court-badge"
                :class="`court-${data.court?.number ?? 1}`"
              >
                Q{{ data.court?.number }}
              </span>
              <span class="court-cell-name">{{ data.court?.name }}</span>
            </div>
            <div v-if="data.coachName" class="court-coach-sub">
              {{ data.coachName }}
            </div>
          </template>
        </Column>

        <Column header="Alunos que Jogaram">
          <template #body="{ data }">
            <div class="students-cell">
              <div class="cell-row-wrap">
                <span
                  class="capacity-badge tabular-nums"
                  :class="{
                    'is-full':
                      (data.students?.length ?? 0) >=
                      (data.maxStudents || MAX_STUDENTS_PER_CLASS),
                  }"
                >
                  <i class="pi pi-users users-icon-sm" />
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
              <span v-else class="cell-empty-text">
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
              class="cancel-reason-cell"
            >
              {{ data.cancellationReason }}
            </div>
          </template>
        </Column>

        <Column header="Detalhes" :style="{ width: '90px' }">
          <template #body="{ data }">
            <Button
              icon="pi pi-eye"
              severity="secondary"
              text
              rounded
              size="small"
              aria-label="Ver detalhes, fila e histórico de saídas"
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
            <div class="student-name-cell">{{ data.name }}</div>
            <div class="student-contact-cell">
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
            <span class="tabular-nums last-class-date">
              {{ formatDateShortPtBR(data.lastClassDate) }}
            </span>
            <span class="tabular-nums last-class-time">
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
                class="expanded-classes-list"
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

<style scoped>
.filter-search {
  min-width: 240px;
  flex: 1;
}

.filter-court,
.filter-status {
  min-width: 155px;
}

.filter-level {
  min-width: 165px;
}

.include-future-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ink-700);
  cursor: pointer;
}

.cell-date-row {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.cell-date {
  font-weight: 700;
}

.pill-icon-xs {
  font-size: 0.65rem;
}

.cell-row-wrap {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.cell-sub-row {
  margin-top: 0.2rem;
}

.cell-time {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.court-cell {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.table-court-badge {
  width: 24px;
  height: 24px;
  font-size: 0.74rem;
}

.court-cell-name {
  font-weight: 600;
}

.court-coach-sub {
  font-size: 0.78rem;
  color: var(--ink-500);
  margin-top: 0.2rem;
}

.students-cell {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.users-icon-sm {
  font-size: 0.72rem;
}

.cell-empty-text {
  font-size: 0.78rem;
  color: var(--ink-400);
}

.cancel-reason-cell {
  font-size: 0.74rem;
  color: #a92626;
  margin-top: 0.25rem;
  max-width: 180px;
}

.student-name-cell {
  font-weight: 700;
  color: var(--ink-900);
}

.student-contact-cell {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.last-class-date {
  font-weight: 600;
}

.last-class-time {
  font-size: 0.8rem;
  color: var(--ink-500);
  margin-left: 0.35rem;
}

.expanded-classes-list {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin-top: 0.4rem;
}
</style>
