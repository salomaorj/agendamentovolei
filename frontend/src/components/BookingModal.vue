<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Select from 'primevue/select';
import MultiSelect from 'primevue/multiselect';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import {
  authApi,
  bookingsApi,
  courtsApi,
  extractErrorMessage,
  studentsApi,
} from '../services/api';
import {
  CANCELLATION_REASON_PRESETS,
  CLASS_LEVELS,
  CLASS_TYPES,
  MAX_STUDENTS_PER_CLASS,
  WEEKDAY_OPTIONS,
  type BookingStatus,
  type ClassLevel,
  type ClassType,
  type CoachAccount,
  type Court,
  type Student,
} from '../types';
import {
  addDaysISO,
  addOneHour,
  formatDateISO,
  formatDateShortPtBR,
  formatDateTimePtBR,
  formatDurationLabel,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
  minutesToTime,
  parseDateISO,
  timeToMinutes,
} from '../utils/date';
import { useBookingModal } from '../composables/useBookingModal';
import { useExportBookingModal } from '../composables/useExportBookingModal';

const toast = useToast();
const confirm = useConfirm();
const { state, close, notifyChanged, openDuplicate } = useBookingModal();
const { openExport } = useExportBookingModal();

const courts = ref<Court[]>([]);
const students = ref<Student[]>([]);
const coaches = ref<CoachAccount[]>([]);
const loadingOptions = ref(false);
const saving = ref(false);
const updatingRecurrenceEnd = ref(false);
const errorMessage = ref('');

// Quick-register student inline inside the class modal
const showQuickAdd = ref(false);
const quickAddSaving = ref(false);
const quickStudent = reactive({
  name: '',
  phone: '',
});

const statusOptions: { label: string; value: BookingStatus }[] = [
  { label: 'Confirmada', value: 'confirmed' },
  { label: 'Pendente', value: 'pending' },
  { label: 'Concluída', value: 'completed' },
  { label: 'Cancelada', value: 'cancelled' },
];

const checkinReleaseDayOptions: { label: string; value: number | null }[] = [
  { label: 'Imediato (sempre liberado)', value: null },
  { label: 'No próprio dia da aula', value: 0 },
  { label: 'No dia anterior (1 dia antes)', value: 1 },
  { label: '2 dias antes', value: 2 },
  { label: '3 dias antes', value: 3 },
  { label: '7 dias antes', value: 7 },
];

const form = reactive<{
  courtId: string;
  studentIds: string[];
  classLevel: ClassLevel;
  classType: ClassType;
  dateObj: Date;
  startTime: string;
  endTime: string;
  coachName: string | null;
  status: BookingStatus;
  cancellationReason: string;
  notes: string;
  repeatDaysOfWeek: number[];
  repeatEndDateObj: Date | null;
  checkinOpenDaysBefore: number | null;
  checkinOpenTime: string;
  applyToFutureSeries: boolean;
}>({
  courtId: '',
  studentIds: [],
  classLevel: 'Iniciante',
  classType: 'Aula',
  dateObj: new Date(),
  startTime: '08:00',
  endTime: '09:00',
  coachName: null,
  status: 'confirmed',
  cancellationReason: '',
  notes: '',
  repeatDaysOfWeek: [],
  repeatEndDateObj: null,
  checkinOpenDaysBefore: null,
  checkinOpenTime: '08:00',
  applyToFutureSeries: false,
});

const editRecurrenceEndObj = ref<Date | null>(null);

const isEditing = computed(() => Boolean(state.editingBooking));
const isEditingRecurring = computed(() =>
  Boolean(state.editingBooking?.recurrenceGroupId),
);
const isEditSeriesMode = computed(
  () => isEditing.value && isEditingRecurring.value && state.editSeriesMode,
);

const selectedCourt = computed(() =>
  courts.value.find((c) => c._id === form.courtId),
);

const durationLabel = computed(() => {
  if (!form.startTime || !form.endTime) return '';
  return formatDurationLabel(form.startTime, form.endTime);
});

function handleStartTimeChange(nextStart: string | undefined) {
  const value = (nextStart ?? '').trim();
  form.startTime = value;
  if (!/^([01]\d|2[0-3]):[0-5]\d$/.test(value)) return;

  const startMins = timeToMinutes(value);
  const closeMins = selectedCourt.value?.closeTime
    ? timeToMinutes(selectedCourt.value.closeTime)
    : 23 * 60 + 59;
  const autoEndMins = Math.min(startMins + 60, closeMins);
  form.endTime =
    autoEndMins > startMins
      ? minutesToTime(autoEndMins)
      : minutesToTime(Math.min(startMins + 60, 23 * 60 + 59));
}

const selectableStudents = computed(() => {
  const enrolledIds = new Set(
    (state.editingBooking?.students ?? []).map((s) => s._id),
  );
  return students.value.filter((s) => s.active || enrolledIds.has(s._id));
});

interface CoachOption {
  name: string;
  email?: string;
  inactive?: boolean;
  legacy?: boolean;
}

const coachOptions = computed<CoachOption[]>(() => {
  const currentName = (form.coachName ?? '').trim();
  const seen = new Set<string>();
  const options: CoachOption[] = [];

  for (const coach of coaches.value) {
    const trimmed = coach.name.trim();
    if (!trimmed || seen.has(trimmed)) continue;
    if (coach.active || trimmed === currentName) {
      seen.add(trimmed);
      options.push({
        name: trimmed,
        email: coach.email,
        inactive: !coach.active,
      });
    }
  }

  if (currentName && !seen.has(currentName)) {
    options.unshift({
      name: currentName,
      legacy: true,
    });
  }

  return options;
});

const selectedStudentsList = computed(() => {
  const map = new Map(students.value.map((s) => [s._id, s]));
  return form.studentIds
    .map((id) => map.get(id))
    .filter((s): s is Student => Boolean(s));
});

const remainingSpots = computed(() =>
  Math.max(0, MAX_STUDENTS_PER_CLASS - form.studentIds.length),
);

const capacityPercent = computed(() =>
  Math.min(
    100,
    Math.round((form.studentIds.length / MAX_STUDENTS_PER_CLASS) * 100),
  ),
);

const isClassFull = computed(
  () => form.studentIds.length >= MAX_STUDENTS_PER_CLASS,
);

const waitlistEntries = computed(() => state.editingBooking?.waitlist ?? []);
const withdrawalHistory = computed(
  () => state.editingBooking?.withdrawalHistory ?? [],
);

function formatWeekdaysLabel(days: number[]): string {
  const sorted = [...days].sort((a, b) => a - b);
  return sorted
    .map((d) => WEEKDAY_OPTIONS.find((opt) => opt.value === d)?.short ?? '')
    .filter(Boolean)
    .join(', ');
}

const editingRecurrenceDaysLabel = computed(() => {
  const days =
    isEditSeriesMode.value || form.applyToFutureSeries
      ? form.repeatDaysOfWeek
      : (state.editingBooking?.recurrenceDaysOfWeek ?? []);
  return formatWeekdaysLabel(days);
});

const editSeriesWeekdaysChanged = computed(() => {
  if (!isEditingRecurring.value) return false;
  const original = [
    ...(state.editingBooking?.recurrenceDaysOfWeek ?? []),
  ].sort((a, b) => a - b);
  const current = [...form.repeatDaysOfWeek].sort((a, b) => a - b);
  return original.join(',') !== current.join(',');
});

const editSeriesWeekdaysHint = computed(() => {
  if (!isEditingRecurring.value) return '';
  if (form.repeatDaysOfWeek.length === 0) {
    return 'Selecione pelo menos um dia da semana para a recorrência.';
  }
  const daysText = formatWeekdaysLabel(form.repeatDaysOfWeek);
  const endText = state.editingBooking?.recurrenceEndDate
    ? ` até ${formatDateShortPtBR(state.editingBooking.recurrenceEndDate)}`
    : '';
  if (editSeriesWeekdaysChanged.value) {
    return `Novos dias: ${daysText}${endText}. Aulas futuras dos dias desmarcados serão removidas e novas aulas futuras serão criadas nos dias adicionados.`;
  }
  return `Aulas futuras acontecem em: ${daysText}${endText}. Marque ou desmarque os dias acima para alterar a recorrência.`;
});

const recurrenceCount = computed(() => {
  if (form.repeatDaysOfWeek.length === 0) return 0;
  const startISO = formatDateISO(form.dateObj);
  const endISO = form.repeatEndDateObj
    ? formatDateISO(form.repeatEndDateObj)
    : addDaysISO(startISO, 364);
  if (endISO < startISO) return 0;

  const daySet = new Set(form.repeatDaysOfWeek);
  const [sy, sm, sd] = startISO.split('-').map(Number);
  const [ey, em, ed] = endISO.split('-').map(Number);
  const cursor = new Date(Date.UTC(sy, sm - 1, sd));
  const endMs = Date.UTC(ey, em - 1, ed);
  let count = 0;
  while (cursor.getTime() <= endMs && count < 1000) {
    if (daySet.has(cursor.getUTCDay())) count += 1;
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return count;
});

const recurrencePreview = computed(() => {
  if (form.repeatDaysOfWeek.length === 0) return '';
  const startISO = formatDateISO(form.dateObj);
  const endISO = form.repeatEndDateObj
    ? formatDateISO(form.repeatEndDateObj)
    : addDaysISO(startISO, 364);
  if (endISO < startISO) {
    return 'A data de término deve ser igual ou posterior à data inicial.';
  }

  const count = recurrenceCount.value;
  const daysText = formatWeekdaysLabel(form.repeatDaysOfWeek);
  const rangeText = `${formatDateShortPtBR(startISO)} até ${formatDateShortPtBR(endISO)}`;
  return `Repete em ${daysText} (${rangeText}) — ${count} ${count === 1 ? 'aula será criada' : 'aulas serão criadas'} automaticamente.`;
});

function toggleRepeatDay(day: number) {
  if (form.repeatDaysOfWeek.includes(day)) {
    form.repeatDaysOfWeek = form.repeatDaysOfWeek.filter((d) => d !== day);
  } else {
    form.repeatDaysOfWeek = [...form.repeatDaysOfWeek, day].sort(
      (a, b) => a - b,
    );
  }
}

async function handleRemoveFromWaitlist(studentId: string) {
  if (!state.editingBooking) return;
  errorMessage.value = '';
  try {
    const updated = await bookingsApi.adminRemoveFromWaitlist(
      state.editingBooking._id,
      studentId,
    );
    state.editingBooking = updated;
    notifyChanged();
    toast.add({
      severity: 'info',
      summary: 'Removido da fila de espera',
      life: 2600,
    });
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  }
}

async function loadOptions() {
  loadingOptions.value = true;
  try {
    const [courtList, studentList, coachList] = await Promise.all([
      courtsApi.list(),
      studentsApi.list(),
      authApi.listCoaches(),
    ]);
    courts.value = courtList;
    students.value = studentList;
    coaches.value = coachList;
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loadingOptions.value = false;
  }
}

const checkinReleasePreview = computed(() => {
  if (form.checkinOpenDaysBefore === null) {
    return 'Check-in liberado imediatamente assim que a aula for publicada.';
  }
  const classDateISO = formatDateISO(form.dateObj);
  const releaseDateISO = addDaysISO(classDateISO, -form.checkinOpenDaysBefore);
  const openTime = form.checkinOpenTime?.trim() || '08:00';
  const dayLabel =
    form.checkinOpenDaysBefore === 0
      ? 'no próprio dia'
      : form.checkinOpenDaysBefore === 1
        ? 'no dia anterior'
        : `${form.checkinOpenDaysBefore} dias antes`;

  if (!isEditing.value && form.repeatDaysOfWeek.length > 0) {
    return `Cada aula da série libera automaticamente ${dayLabel} às ${openTime} (ex: aula de ${formatDateShortPtBR(classDateISO)} libera em ${formatDateShortPtBR(releaseDateISO)} às ${openTime}).`;
  }
  return `O check-in para esta aula abre automaticamente em ${formatDateShortPtBR(releaseDateISO)} às ${openTime} (${dayLabel}, horário de Brasília).`;
});

const isDuplicating = computed(
  () => !isEditing.value && Boolean(state.preset.isDuplicate),
);

function handleDuplicateCurrent() {
  if (!state.editingBooking) return;
  const current = state.editingBooking;
  const selectedCourtObj =
    courts.value.find((c) => c._id === form.courtId) ?? current.court;
  const studentMap = new Map(students.value.map((s) => [s._id, s]));
  const selectedStudentObjs = form.studentIds
    .map((id) => studentMap.get(id))
    .filter((s): s is Student => Boolean(s));

  openDuplicate({
    ...current,
    court: selectedCourtObj,
    date: formatDateISO(form.dateObj),
    startTime: form.startTime,
    endTime: form.endTime,
    classLevel: form.classLevel,
    classType: form.classType,
    students: selectedStudentObjs,
    coachName: (form.coachName ?? '').trim(),
    notes: form.notes.trim(),
    status: form.status,
    checkinOpenDaysBefore: form.checkinOpenDaysBefore,
    checkinOpenTime: form.checkinOpenTime,
  });

  toast.add({
    severity: 'info',
    summary: 'Duplicando aula',
    detail:
      'Campos pré-preenchidos. Ajuste data, horário, quadra ou repetição e salve.',
    life: 3200,
  });
}

function handleExportCurrent() {
  if (!state.editingBooking) return;
  const studentsForExport =
    selectedStudentsList.value.length > 0 || form.studentIds.length === 0
      ? selectedStudentsList.value
      : (state.editingBooking.students ?? []);

  openExport({
    date: formatDateISO(form.dateObj),
    startTime: form.startTime,
    endTime: form.endTime,
    classLevel: form.classLevel,
    students: studentsForExport,
    waitlist: waitlistEntries.value
      .map((entry) => ({ name: entry.student?.name ?? '' }))
      .filter((w) => w.name.trim().length > 0),
  });
}

function hydrateFormFromModalState() {
  errorMessage.value = '';
  showQuickAdd.value = false;
  quickStudent.name = '';
  quickStudent.phone = '';

  if (state.editingBooking) {
    const b = state.editingBooking;
    form.courtId = b.court?._id ?? '';
    form.studentIds = (b.students ?? []).map((s) => s._id);
    form.classLevel = b.classLevel || 'Iniciante';
    form.classType = b.classType || 'Aula';
    form.dateObj = parseDateISO(b.date);
    form.startTime = b.startTime;
    form.endTime = b.endTime || addOneHour(b.startTime);
    form.coachName = b.coachName?.trim() || null;
    form.status = b.status;
    form.cancellationReason = b.cancellationReason ?? '';
    form.notes = b.notes ?? '';
    form.repeatDaysOfWeek =
      b.recurrenceDaysOfWeek && b.recurrenceDaysOfWeek.length > 0
        ? [...b.recurrenceDaysOfWeek].sort((a, d) => a - d)
        : b.recurrenceGroupId
          ? [parseDateISO(b.date).getDay()]
          : [];
    form.repeatEndDateObj = null;
    form.checkinOpenDaysBefore =
      b.checkinOpenDaysBefore !== undefined && b.checkinOpenDaysBefore !== null
        ? b.checkinOpenDaysBefore
        : null;
    form.checkinOpenTime = b.checkinOpenTime || '08:00';
    form.applyToFutureSeries = Boolean(
      state.editSeriesMode && b.recurrenceGroupId,
    );
    editRecurrenceEndObj.value = b.recurrenceEndDate
      ? parseDateISO(b.recurrenceEndDate)
      : null;
  } else {
    const firstAvailableCourt =
      courts.value.find((c) => c.status === 'available') ?? courts.value[0];

    form.courtId = state.preset.courtId || firstAvailableCourt?._id || '';
    form.studentIds = state.preset.studentIds
      ? [...state.preset.studentIds]
      : [];
    form.classLevel = state.preset.classLevel || 'Iniciante';
    form.classType = state.preset.classType || 'Aula';
    form.dateObj = state.preset.date
      ? parseDateISO(state.preset.date)
      : new Date();
    form.startTime = state.preset.startTime || '08:00';
    form.endTime = state.preset.endTime || addOneHour(form.startTime);
    form.coachName = state.preset.coachName?.trim() || null;
    form.status = state.preset.status || 'confirmed';
    form.cancellationReason = '';
    form.notes = state.preset.notes ?? '';
    form.repeatDaysOfWeek = state.preset.repeatDaysOfWeek
      ? [...state.preset.repeatDaysOfWeek]
      : [];
    form.repeatEndDateObj = state.preset.repeatEndDate
      ? parseDateISO(state.preset.repeatEndDate)
      : null;
    form.checkinOpenDaysBefore =
      state.preset.checkinOpenDaysBefore !== undefined &&
      state.preset.checkinOpenDaysBefore !== null
        ? state.preset.checkinOpenDaysBefore
        : null;
    form.checkinOpenTime = state.preset.checkinOpenTime || '08:00';
    form.applyToFutureSeries = false;
    editRecurrenceEndObj.value = null;
  }
}

watch(
  () => [state.visible, state.openNonce] as const,
  async ([isVisible, nonce]) => {
    if (!isVisible) return;
    // Hydrate immediately and synchronously BEFORE awaiting network options
    // so fast clicks (e.g., selecting weekdays right after clicking Duplicar) are NEVER overwritten.
    hydrateFormFromModalState();

    await loadOptions();

    // Only fill default courtId if still empty and modal hasn't been reopened since
    if (nonce === state.openNonce && !form.courtId && courts.value.length > 0) {
      const firstAvailableCourt =
        courts.value.find((c) => c.status === 'available') ?? courts.value[0];
      form.courtId = firstAvailableCourt?._id || '';
    }
  },
);

function removeStudent(studentId: string) {
  form.studentIds = form.studentIds.filter((id) => id !== studentId);
}

function triggerQuickCancel() {
  form.status = 'cancelled';
  if (!form.cancellationReason) {
    form.cancellationReason = CANCELLATION_REASON_PRESETS[0];
  }
}

async function handleQuickAddStudent() {
  if (!quickStudent.name.trim() || !quickStudent.phone.trim()) {
    errorMessage.value =
      'Informe o nome e o telefone para cadastrar o aluno rapidamente.';
    return;
  }
  errorMessage.value = '';
  quickAddSaving.value = true;
  try {
    const created = await studentsApi.create({
      name: quickStudent.name.trim(),
      phone: quickStudent.phone.trim(),
      level: form.classLevel,
      active: true,
    });
    students.value = [...students.value, created].sort((a, b) =>
      a.name.localeCompare(b.name, 'pt-BR'),
    );
    if (form.studentIds.length < MAX_STUDENTS_PER_CLASS) {
      form.studentIds = [...form.studentIds, created._id];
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
    errorMessage.value = extractErrorMessage(err);
  } finally {
    quickAddSaving.value = false;
  }
}

async function handleUpdateRecurrenceEnd() {
  if (!state.editingBooking || !editRecurrenceEndObj.value) return;
  errorMessage.value = '';
  updatingRecurrenceEnd.value = true;
  try {
    const repeatEndDate = formatDateISO(editRecurrenceEndObj.value);
    const res = await bookingsApi.updateRecurrenceEnd(
      state.editingBooking._id,
      repeatEndDate,
    );
    state.editingBooking = {
      ...state.editingBooking,
      recurrenceEndDate: res.recurrenceEndDate,
    };
    const parts: string[] = [];
    if (res.removedCount > 0) parts.push(`${res.removedCount} removida(s)`);
    if (res.addedCount > 0) parts.push(`${res.addedCount} criada(s)`);
    toast.add({
      severity: 'success',
      summary: 'Término da recorrência atualizado',
      detail: `Série definida até ${formatDateShortPtBR(res.recurrenceEndDate)}${parts.length ? ` (${parts.join(', ')})` : ''}.`,
      life: 4000,
    });
    notifyChanged();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    updatingRecurrenceEnd.value = false;
  }
}

async function handleSubmit() {
  errorMessage.value = '';

  if (!form.courtId) {
    errorMessage.value = 'Selecione Quadra 1 ou Quadra 2.';
    return;
  }
  if (
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.startTime) ||
    !/^([01]\d|2[0-3]):[0-5]\d$/.test(form.endTime)
  ) {
    errorMessage.value = 'Informe horários inicial e final válidos (HH:MM).';
    return;
  }
  if (timeToMinutes(form.endTime) <= timeToMinutes(form.startTime)) {
    errorMessage.value =
      'O horário final da aula deve ser posterior ao horário inicial.';
    return;
  }
  if (form.studentIds.length > MAX_STUDENTS_PER_CLASS) {
    errorMessage.value = `Cada aula permite no máximo ${MAX_STUDENTS_PER_CLASS} alunos.`;
    return;
  }

  const startDateISO = formatDateISO(form.dateObj);
  const repeatEndDateISO = form.repeatEndDateObj
    ? formatDateISO(form.repeatEndDateObj)
    : undefined;
  const repeatDays = [...form.repeatDaysOfWeek].sort((a, b) => a - b);

  if (
    isEditing.value &&
    isEditingRecurring.value &&
    form.applyToFutureSeries &&
    repeatDays.length === 0
  ) {
    errorMessage.value =
      'Selecione pelo menos um dia da semana para a recorrência.';
    return;
  }

  if (
    !isEditing.value &&
    repeatDays.length > 0 &&
    repeatEndDateISO &&
    repeatEndDateISO < startDateISO
  ) {
    errorMessage.value =
      'A data de término da repetição deve ser igual ou posterior à data inicial.';
    return;
  }

  saving.value = true;
  const payload = {
    courtId: form.courtId,
    studentIds: [...form.studentIds],
    classLevel: form.classLevel,
    classType: form.classType,
    date: startDateISO,
    startTime: form.startTime,
    endTime: form.endTime,
    coachName: (form.coachName ?? '').trim(),
    status: form.status,
    cancellationReason:
      form.status === 'cancelled' ? form.cancellationReason.trim() : '',
    notes: form.notes.trim(),
    checkinOpenDaysBefore: form.checkinOpenDaysBefore,
    checkinOpenTime:
      form.checkinOpenDaysBefore !== null
        ? form.checkinOpenTime?.trim() || '08:00'
        : '',
    ...(isEditing.value && isEditingRecurring.value && form.applyToFutureSeries
      ? {
          applyToFutureSeries: true,
          repeatDaysOfWeek: repeatDays,
        }
      : {}),
    ...(!isEditing.value && repeatDays.length > 0
      ? {
          repeatDaysOfWeek: repeatDays,
          ...(repeatEndDateISO ? { repeatEndDate: repeatEndDateISO } : {}),
        }
      : {}),
  };

  try {
    if (state.editingBooking) {
      const updated = await bookingsApi.update(
        state.editingBooking._id,
        payload,
      );
      if (payload.applyToFutureSeries) {
        const futureCount = updated.updatedFutureCount ?? 0;
        const addedCount = updated.addedFutureCount ?? 0;
        const removedCount = updated.removedFutureCount ?? 0;
        const skippedCount = updated.skippedFutureCount ?? 0;
        const summaryParts: string[] = [];
        if (futureCount > 0) summaryParts.push(`${futureCount} atualizada(s)`);
        if (addedCount > 0) summaryParts.push(`${addedCount} criada(s)`);
        if (removedCount > 0) summaryParts.push(`${removedCount} removida(s)`);
        if (skippedCount > 0) {
          summaryParts.push(
            `${skippedCount} com conflito de horário/quadra`,
          );
        }
        toast.add({
          severity: skippedCount > 0 ? 'warn' : 'success',
          summary: 'Recorrência atualizada',
          detail:
            summaryParts.length > 0
              ? `Série futura atualizada: ${summaryParts.join(', ')}.`
              : `Aula atualizada (não havia outras aulas futuras nesta série).`,
          life: 5000,
        });
      } else {
        toast.add({
          severity: payload.status === 'cancelled' ? 'warn' : 'success',
          summary:
            payload.status === 'cancelled'
              ? 'Aula cancelada'
              : 'Aula atualizada',
          detail:
            payload.status === 'cancelled'
              ? payload.cancellationReason || 'Cancelamento registrado.'
              : `Horário ${payload.startTime}–${payload.endTime} (${payload.studentIds.length}/${MAX_STUDENTS_PER_CLASS} alunos) salvo.`,
          life: 3200,
        });
      }
    } else {
      const created = await bookingsApi.create(payload);
      const createdCount = created.createdCount ?? 1;
      const skippedCount = created.skippedCount ?? 0;

      if (repeatDays.length > 0) {
        const skippedNote =
          skippedCount > 0
            ? ` (${skippedCount} data(s) pulada(s) por já estarem ocupadas nesse horário/quadra ou por conflito de aluno)`
            : '';
        toast.add({
          severity: skippedCount > 0 && createdCount <= 1 ? 'warn' : 'success',
          summary:
            createdCount === 1
              ? '1 aula criada na série'
              : `${createdCount} aulas recorrentes criadas`,
          detail: `Horário ${payload.startTime}–${payload.endTime} até ${formatDateShortPtBR(created.recurrenceEndDate || startDateISO)}${skippedNote}.`,
          life: 5200,
        });
      } else {
        toast.add({
          severity: 'success',
          summary: 'Aula criada',
          detail: `Aula de ${payload.startTime}–${payload.endTime} criada com ${payload.studentIds.length}/${MAX_STUDENTS_PER_CLASS} alunos.`,
          life: 3200,
        });
      }
    }
    notifyChanged();
    close();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}

function handleDelete(scope: 'single' | 'future' = 'single') {
  if (!state.editingBooking) return;
  const target = state.editingBooking;

  const isFutureScope = scope === 'future' && Boolean(target.recurrenceGroupId);

  confirm.require({
    message: isFutureScope
      ? 'Deseja apagar TODAS as aulas desta série recorrente que ainda não aconteceram? Aulas já realizadas serão mantidas no histórico.'
      : `Deseja apagar permanentemente a aula das ${target.startTime}–${target.endTime} na ${target.court?.name ?? 'quadra'}?`,
    header: isFutureScope ? 'Encerrar Série Recorrente' : 'Apagar Aula',
    icon: 'pi pi-trash',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: isFutureScope ? 'Apagar Aulas Futuras' : 'Apagar',
      severity: 'danger',
    },
    accept: async () => {
      try {
        const res = await bookingsApi.remove(target._id, scope);
        toast.add({
          severity: 'info',
          summary: isFutureScope ? 'Série encerrada' : 'Aula apagada',
          detail: isFutureScope
            ? (res.deletedCount ?? 0) > 0
              ? `${res.deletedCount} aula(s) futura(s) removida(s) desta série recorrente.`
              : 'Não havia aulas futuras pendentes nesta série.'
            : 'O horário foi liberado na grade da quadra.',
          life: 3500,
        });
        notifyChanged();
        close();
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao apagar',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}
</script>

<template>
  <Dialog
    v-model:visible="state.visible"
    modal
    :style="{ width: '38rem', maxWidth: '95vw' }"
    :draggable="false"
  >
    <template #header>
      <div style="display: flex; align-items: center; gap: 0.65rem">
        <span
          style="
            font-family: var(--font-display);
            font-weight: 800;
            font-size: 1.15rem;
          "
        >
          {{
            isEditSeriesMode
              ? 'Editar Recorrência'
              : isEditing
                ? 'Gerenciar Aula'
                : isDuplicating
                  ? 'Duplicar Aula'
                  : 'Nova Aula'
          }}
        </span>
        <Tag
          v-if="isEditSeriesMode"
          value="Série Futura"
          severity="info"
        />
        <Tag
          v-else-if="isEditing && state.editingBooking"
          :value="getStatusMeta(state.editingBooking.status).label"
          :severity="getStatusMeta(state.editingBooking.status).severity"
        />
        <Tag v-else-if="isDuplicating" value="Nova cópia" severity="info" />
      </div>
    </template>

    <form id="booking-form" class="form-grid" @submit.prevent="handleSubmit">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <Message v-if="isEditSeriesMode" severity="info" :closable="false">
        <strong>Modo Editar Recorrência:</strong> todas as alterações feitas nos
        campos abaixo (quadra, dias da semana, horários, classificação, nível,
        professor, check-in, status, alunos e observações) serão aplicadas
        automaticamente a <strong>todas as aulas futuras</strong> desta
        recorrência.
      </Message>

      <Message v-if="isDuplicating" severity="info" :closable="false">
        Campos pré-preenchidos a partir da aula anterior. Edite o que desejar
        (data, quadra, horário, alunos ou repetição) e salve para criar uma nova
        aula.
      </Message>

      <div class="form-row-court-date">
        <div class="form-field">
          <label for="booking-court">Quadra *</label>
          <Select
            id="booking-court"
            v-model="form.courtId"
            :options="courts"
            optionLabel="name"
            optionValue="_id"
            placeholder="Escolha a quadra"
            :loading="loadingOptions"
            fluid
          >
            <template #option="{ option }">
              <div
                style="
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  width: 100%;
                  gap: 0.5rem;
                "
              >
                <span>{{ option.name }}</span>
                <Tag
                  v-if="option.status === 'maintenance'"
                  value="Manutenção"
                  severity="warn"
                />
              </div>
            </template>
          </Select>
        </div>

        <div class="form-field">
          <label for="booking-date">Data *</label>
          <DatePicker
            id="booking-date"
            v-model="form.dateObj"
            dateFormat="dd/mm/yy"
            showIcon
            iconDisplay="input"
            class="compact-datepicker"
            :disabled="isEditSeriesMode"
          />
          <span
            v-if="isEditSeriesMode"
            style="font-size: 0.72rem; color: var(--ink-500)"
          >
            Cada aula futura mantém sua própria data
          </span>
        </div>
      </div>

      <div class="form-row-inline">
        <div class="form-field">
          <label for="booking-start-time">Horário Inicial *</label>
          <InputText
            id="booking-start-time"
            :modelValue="form.startTime"
            type="time"
            fluid
            @update:modelValue="handleStartTimeChange"
          />
        </div>

        <div class="form-field">
          <label for="booking-end-time">
            Horário Final *
            <span
              v-if="durationLabel && durationLabel !== '—'"
              class="tabular-nums"
              style="
                font-weight: 500;
                color: var(--ink-500);
                margin-left: 0.25rem;
              "
            >
              ({{ durationLabel }})
            </span>
          </label>
          <InputText
            id="booking-end-time"
            v-model="form.endTime"
            type="time"
            fluid
          />
        </div>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="booking-type">Classificação *</label>
          <Select
            id="booking-type"
            v-model="form.classType"
            :options="CLASS_TYPES"
            placeholder="Selecione o tipo"
            fluid
          >
            <template #value="{ value }">
              <span
                v-if="value"
                class="level-pill"
                :style="getClassTypeStyle(value)"
              >
                {{ value }}
              </span>
            </template>
            <template #option="{ option }">
              <span class="level-pill" :style="getClassTypeStyle(option)">
                {{ option }}
              </span>
            </template>
          </Select>
        </div>

        <div class="form-field">
          <label for="booking-level">Nível da Turma *</label>
          <Select
            id="booking-level"
            v-model="form.classLevel"
            :options="CLASS_LEVELS"
            placeholder="Selecione o nível"
            fluid
          >
            <template #value="{ value }">
              <span
                v-if="value"
                class="level-pill"
                :style="getClassLevelStyle(value)"
              >
                {{ value }}
              </span>
            </template>
            <template #option="{ option }">
              <span class="level-pill" :style="getClassLevelStyle(option)">
                {{ option }}
              </span>
            </template>
          </Select>
        </div>
      </div>

      <!-- Weekly Recurrence Controls (Create Mode) -->
      <div v-if="!isEditing" class="recurrence-box">
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            flex-wrap: wrap;
          "
        >
          <span
            style="
              font-size: 0.82rem;
              font-weight: 700;
              color: var(--ink-900);
              display: inline-flex;
              align-items: center;
              gap: 0.35rem;
            "
          >
            <i class="pi pi-replay" style="color: var(--sun-500)" />
            Repetir esta aula nos dias da semana (opcional)
          </span>
          <Button
            v-if="form.repeatDaysOfWeek.length > 0"
            type="button"
            label="Limpar repetição"
            severity="secondary"
            text
            size="small"
            @click="
              form.repeatDaysOfWeek = [];
              form.repeatEndDateObj = null;
            "
          />
        </div>

        <div class="weekday-picker" role="group" aria-label="Dias da semana">
          <button
            v-for="day in WEEKDAY_OPTIONS"
            :key="day.value"
            type="button"
            class="weekday-btn"
            :class="{ active: form.repeatDaysOfWeek.includes(day.value) }"
            :aria-pressed="form.repeatDaysOfWeek.includes(day.value)"
            @click="toggleRepeatDay(day.value)"
          >
            {{ day.short }}
          </button>
        </div>

        <template v-if="form.repeatDaysOfWeek.length > 0">
          <div class="form-field" style="margin-top: 0.15rem">
            <label for="booking-repeat-end">
              Data de término da aula recorrente (opcional)
            </label>
            <DatePicker
              id="booking-repeat-end"
              v-model="form.repeatEndDateObj"
              :minDate="form.dateObj"
              dateFormat="dd/mm/yy"
              placeholder="Sem data de término (repete por 12 meses)"
              showIcon
              iconDisplay="input"
              showButtonBar
              fluid
            />
          </div>
          <div
            style="
              font-size: 0.78rem;
              color: var(--ocean-600);
              font-weight: 600;
            "
          >
            <i class="pi pi-info-circle" style="margin-right: 0.3rem" />
            {{ recurrencePreview }}
          </div>
        </template>
      </div>

      <!-- Recurring Series Info & End-Date Editor (Edit Mode) -->
      <div v-else-if="isEditingRecurring" class="recurrence-box">
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            flex-wrap: wrap;
          "
        >
          <span
            style="
              font-size: 0.82rem;
              font-weight: 700;
              color: var(--ink-900);
              display: inline-flex;
              align-items: center;
              gap: 0.35rem;
            "
          >
            <i class="pi pi-replay" style="color: var(--ocean-500)" />
            Aula Recorrente
            <span v-if="editingRecurrenceDaysLabel" class="recurrence-pill">
              {{ editingRecurrenceDaysLabel }}
            </span>
          </span>
          <span
            v-if="state.editingBooking?.recurrenceEndDate"
            class="tabular-nums"
            style="font-size: 0.76rem; color: var(--ink-500); font-weight: 600"
          >
            Término atual:
            {{ formatDateShortPtBR(state.editingBooking.recurrenceEndDate) }}
          </span>
        </div>

        <div
          v-if="isEditSeriesMode || form.applyToFutureSeries"
          class="form-field"
          style="gap: 0.45rem"
        >
          <label style="font-size: 0.8rem">
            Dias da semana em que as aulas acontecem *
          </label>
          <div
            class="weekday-picker"
            role="group"
            aria-label="Dias da semana da recorrência"
          >
            <button
              v-for="day in WEEKDAY_OPTIONS"
              :key="day.value"
              type="button"
              class="weekday-btn"
              :class="{ active: form.repeatDaysOfWeek.includes(day.value) }"
              :aria-pressed="form.repeatDaysOfWeek.includes(day.value)"
              @click="toggleRepeatDay(day.value)"
            >
              {{ day.short }}
            </button>
          </div>
          <div
            v-if="editSeriesWeekdaysHint"
            :style="{
              fontSize: '0.78rem',
              fontWeight: 600,
              color:
                form.repeatDaysOfWeek.length === 0
                  ? '#b42318'
                  : 'var(--ocean-600)',
            }"
          >
            <i
              :class="
                form.repeatDaysOfWeek.length === 0
                  ? 'pi pi-exclamation-triangle'
                  : 'pi pi-info-circle'
              "
              style="margin-right: 0.3rem"
            />
            {{ editSeriesWeekdaysHint }}
          </div>
        </div>

        <div
          style="
            display: flex;
            gap: 0.5rem;
            align-items: flex-end;
            flex-wrap: wrap;
          "
        >
          <div class="form-field" style="flex: 1; min-width: 190px">
            <label for="booking-edit-repeat-end">
              Alterar data de término da série
            </label>
            <DatePicker
              id="booking-edit-repeat-end"
              v-model="editRecurrenceEndObj"
              dateFormat="dd/mm/yy"
              placeholder="Selecione a data final"
              showIcon
              iconDisplay="input"
              fluid
            />
          </div>
          <Button
            type="button"
            label="Salvar término"
            icon="pi pi-calendar-times"
            severity="secondary"
            outlined
            size="small"
            :disabled="!editRecurrenceEndObj"
            :loading="updatingRecurrenceEnd"
            @click="handleUpdateRecurrenceEnd"
          />
        </div>
      </div>

      <!-- Check-in Release Scheduler (Available in Create & Edit Modes) -->
      <div class="recurrence-box">
        <span
          style="
            font-size: 0.82rem;
            font-weight: 700;
            color: var(--ink-900);
            display: inline-flex;
            align-items: center;
            gap: 0.35rem;
          "
        >
          <i class="pi pi-clock" style="color: var(--sun-500)" />
          Scheduler de Liberação do Check-in para Alunos
        </span>

        <div class="form-row">
          <div class="form-field">
            <label for="booking-checkin-days">Dia de liberação</label>
            <Select
              id="booking-checkin-days"
              v-model="form.checkinOpenDaysBefore"
              :options="checkinReleaseDayOptions"
              optionLabel="label"
              optionValue="value"
              fluid
            />
          </div>

          <div v-if="form.checkinOpenDaysBefore !== null" class="form-field">
            <label for="booking-checkin-time">
              Horário de liberação (Brasília)
            </label>
            <InputText
              id="booking-checkin-time"
              v-model="form.checkinOpenTime"
              type="time"
              fluid
            />
          </div>
        </div>

        <div
          style="
            font-size: 0.78rem;
            color: var(--ocean-600);
            font-weight: 600;
          "
        >
          <i class="pi pi-info-circle" style="margin-right: 0.3rem" />
          {{ checkinReleasePreview }}
        </div>

        <label
          v-if="isEditing && isEditingRecurring"
          style="
            display: inline-flex;
            align-items: center;
            gap: 0.5rem;
            font-size: 0.8rem;
            font-weight: 600;
            color: var(--ink-700);
            cursor: pointer;
            margin-top: 0.15rem;
          "
        >
          <ToggleSwitch v-model="form.applyToFutureSeries" />
          <span>
            Aplicar todas as alterações feitas nesta aula também em todas as
            aulas futuras desta série
          </span>
        </label>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="booking-status">Status</label>
          <Select
            id="booking-status"
            v-model="form.status"
            :options="statusOptions"
            optionLabel="label"
            optionValue="value"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="booking-coach">Professor (opcional)</label>
          <Select
            id="booking-coach"
            v-model="form.coachName"
            :options="coachOptions"
            optionLabel="name"
            optionValue="name"
            placeholder="Selecione o professor"
            filter
            filterPlaceholder="Buscar professor..."
            showClear
            :loading="loadingOptions"
            emptyMessage="Nenhum professor cadastrado."
            emptyFilterMessage="Nenhum professor encontrado."
            fluid
          >
            <template #option="{ option }">
              <div
                style="
                  display: flex;
                  align-items: center;
                  justify-content: space-between;
                  width: 100%;
                  gap: 0.5rem;
                "
              >
                <div style="min-width: 0">
                  <div style="font-weight: 600">{{ option.name }}</div>
                  <div
                    v-if="option.email"
                    style="font-size: 0.74rem; color: var(--ink-500)"
                  >
                    {{ option.email }}
                  </div>
                </div>
                <Tag
                  v-if="option.inactive"
                  value="Inativo"
                  severity="danger"
                />
                <Tag
                  v-else-if="option.legacy"
                  value="Atual"
                  severity="secondary"
                />
              </div>
            </template>
          </Select>
        </div>
      </div>

      <!-- Cancellation Reason Section (shown when status is cancelled) -->
      <div v-if="form.status === 'cancelled'" class="cancel-box">
        <label for="booking-cancel-reason" style="font-size: 0.82rem; font-weight: 700; color: #8a2c17">
          Motivo do Cancelamento
        </label>
        <div style="display: flex; flex-wrap: wrap; gap: 0.35rem; margin: 0.4rem 0">
          <Button
            v-for="preset in CANCELLATION_REASON_PRESETS"
            :key="preset"
            type="button"
            :label="preset"
            size="small"
            :severity="form.cancellationReason === preset ? 'warn' : 'secondary'"
            :outlined="form.cancellationReason !== preset"
            @click="form.cancellationReason = preset"
          />
        </div>
        <InputText
          id="booking-cancel-reason"
          v-model="form.cancellationReason"
          placeholder="Ex: Chuva forte, falta de alunos..."
          fluid
        />
      </div>

      <!-- Student Selection (Pre-enrolled / Enrolled up to 16 per class) -->
      <div class="form-field">
        <div
          style="
            display: flex;
            align-items: center;
            justify-content: space-between;
            gap: 0.5rem;
            flex-wrap: wrap;
          "
        >
          <label for="booking-students" style="margin: 0">
            Alunos Pré-Cadastrados / Inscritos na Aula
          </label>
          <div style="display: flex; align-items: center; gap: 0.5rem">
            <span
              class="capacity-badge tabular-nums"
              :class="{ 'is-full': isClassFull }"
            >
              <i class="pi pi-users" style="font-size: 0.72rem" />
              {{ form.studentIds.length }} / {{ MAX_STUDENTS_PER_CLASS }}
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

        <div class="occupancy-track" style="height: 6px; margin-bottom: 0.15rem">
          <div
            class="occupancy-fill"
            :class="{ 'is-full': isClassFull }"
            :style="{ width: `${capacityPercent}%` }"
          />
        </div>

        <MultiSelect
          id="booking-students"
          v-model="form.studentIds"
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
            <div
              style="
                display: flex;
                align-items: center;
                justify-content: space-between;
                width: 100%;
                gap: 0.75rem;
              "
            >
              <div>
                <div style="font-weight: 600">{{ option.name }}</div>
                <div
                  class="tabular-nums"
                  style="font-size: 0.76rem; color: var(--ink-500)"
                >
                  {{ option.phone }} · {{ option.level }}
                </div>
              </div>
              <Tag
                v-if="!option.active"
                value="Inativo"
                severity="danger"
              />
            </div>
          </template>
        </MultiSelect>

        <!-- Inline Quick Student Registration -->
        <div v-if="showQuickAdd" class="quick-add-box">
          <div
            style="
              font-size: 0.78rem;
              font-weight: 700;
              color: var(--ink-700);
              margin-bottom: 0.45rem;
            "
          >
            Cadastro rápido de aluno
          </div>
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
          <div
            style="
              display: flex;
              justify-content: flex-end;
              margin-top: 0.5rem;
            "
          >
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
              <i class="pi pi-times" style="font-size: 0.72rem" />
            </button>
          </div>
        </div>
      </div>

      <div class="form-field">
        <label for="booking-notes">Observações (opcional)</label>
        <Textarea
          id="booking-notes"
          v-model="form.notes"
          rows="2"
          placeholder="Foco técnico da aula, equipamentos extras..."
          autoResize
          fluid
        />
      </div>

      <!-- Waitlist (Admin view when editing) -->
      <div v-if="isEditing && waitlistEntries.length > 0" class="waitlist-box">
        <div class="staff-section-header">
          <span>
            <i class="pi pi-clock" style="color: #b55200; margin-right: 0.35rem" />
            Fila de Espera (ordem de chegada)
          </span>
          <span class="waitlist-count-pill tabular-nums">
            {{ waitlistEntries.length }} na fila
          </span>
        </div>

        <div class="waitlist-list">
          <div
            v-for="(entry, idx) in waitlistEntries"
            :key="entry.student?._id ?? idx"
            class="waitlist-row"
          >
            <div style="display: flex; align-items: center; gap: 0.45rem">
              <span class="waitlist-pos tabular-nums">{{ idx + 1 }}º</span>
              <span style="font-weight: 600; font-size: 0.83rem">
                {{ entry.student?.name ?? 'Aluno' }}
              </span>
            </div>
            <div style="display: flex; align-items: center; gap: 0.4rem">
              <span class="tabular-nums" style="font-size: 0.73rem; color: var(--ink-500)">
                {{ formatDateTimePtBR(entry.joinedAt) }}
              </span>
              <button
                v-if="entry.student?._id"
                type="button"
                class="student-roster-remove"
                aria-label="Remover da fila de espera"
                v-tooltip.top="'Remover da fila'"
                @click="handleRemoveFromWaitlist(entry.student._id)"
              >
                <i class="pi pi-times" style="font-size: 0.72rem" />
              </button>
            </div>
          </div>
        </div>
      </div>

      <!-- Withdrawal History (Admin & Professors only) -->
      <div v-if="isEditing" class="history-box">
        <div class="staff-section-header">
          <span>
            <i class="pi pi-history" style="color: #9b1c1c; margin-right: 0.35rem" />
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
              <div style="display: flex; align-items: center; gap: 0.4rem; flex-wrap: wrap">
                <strong style="font-size: 0.82rem">{{ record.studentName }}</strong>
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
                style="font-size: 0.75rem; color: #17664c; margin-top: 0.2rem"
              >
                <i class="pi pi-arrow-right" style="font-size: 0.68rem" />
                Entrou automaticamente da fila:
                <strong>{{ record.promotedStudentName }}</strong>
              </div>
            </div>
            <span class="tabular-nums" style="font-size: 0.73rem; color: var(--ink-500); flex-shrink: 0">
              {{ formatDateTimePtBR(record.removedAt) }}
            </span>
          </div>
        </div>
        <div v-else style="font-size: 0.79rem; color: var(--ink-500)">
          Nenhum aluno saiu ou foi removido desta aula.
        </div>
      </div>
    </form>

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
        <div style="display: flex; gap: 0.25rem; flex-wrap: wrap">
          <Button
            v-if="isEditing"
            id="btn-modal-export-booking"
            type="button"
            label="Exportar"
            icon="pi pi-file-export"
            severity="secondary"
            text
            @click="handleExportCurrent"
          />
          <Button
            v-if="isEditing"
            id="btn-modal-duplicate-booking"
            type="button"
            label="Duplicar"
            icon="pi pi-copy"
            severity="secondary"
            text
            @click="handleDuplicateCurrent"
          />
          <Button
            v-if="isEditing"
            type="button"
            label="Apagar"
            icon="pi pi-trash"
            severity="danger"
            text
            @click="handleDelete('single')"
          />
          <Button
            v-if="isEditingRecurring"
            type="button"
            label="Apagar Série Futura"
            icon="pi pi-calendar-minus"
            severity="danger"
            text
            @click="handleDelete('future')"
          />
          <Button
            v-if="isEditing && form.status !== 'cancelled'"
            type="button"
            label="Cancelar Aula"
            icon="pi pi-ban"
            severity="warn"
            text
            @click="triggerQuickCancel"
          />
        </div>

        <div style="display: flex; gap: 0.5rem">
          <Button
            type="button"
            label="Fechar"
            severity="secondary"
            outlined
            @click="close"
          />
          <Button
            type="submit"
            form="booking-form"
            :label="
              isEditing
                ? form.status === 'cancelled'
                  ? form.applyToFutureSeries && isEditingRecurring
                    ? 'Cancelar Toda a Série Futura'
                    : 'Confirmar Cancelamento'
                  : form.applyToFutureSeries && isEditingRecurring
                    ? 'Salvar em Toda a Série Futura'
                    : 'Salvar Alterações'
                : form.repeatDaysOfWeek.length > 0 && recurrenceCount > 1
                  ? `Criar ${recurrenceCount} Aulas Recorrentes`
                  : 'Criar Aula'
            "
            :severity="form.status === 'cancelled' ? 'warn' : undefined"
            icon="pi pi-check"
            :loading="saving"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>
