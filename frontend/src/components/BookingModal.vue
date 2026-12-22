<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Select from 'primevue/select';
import DatePicker from 'primevue/datepicker';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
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
  type Booking,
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
  countRecurringDates,
  formatDateISO,
  formatDateShortPtBR,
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
import BookingRecurrenceSection from './booking/BookingRecurrenceSection.vue';
import BookingCheckinSchedulerSection from './booking/BookingCheckinSchedulerSection.vue';
import BookingStudentsSection from './booking/BookingStudentsSection.vue';
import BookingAuditPanels from './booking/BookingAuditPanels.vue';

const toast = useToast();
const confirm = useConfirm();
const {
  state,
  setVisible,
  setEditingBooking,
  close,
  notifyChanged,
  openDuplicate,
} = useBookingModal();
const { openExport } = useExportBookingModal();

const courts = shallowRef<Court[]>([]);
const students = shallowRef<Student[]>([]);
const coaches = shallowRef<CoachAccount[]>([]);
const loadingOptions = shallowRef(false);
const saving = shallowRef(false);
const errorMessage = shallowRef('');

const statusOptions: { label: string; value: BookingStatus }[] = [
  { label: 'Confirmada', value: 'confirmed' },
  { label: 'Pendente', value: 'pending' },
  { label: 'Concluída', value: 'completed' },
  { label: 'Cancelada', value: 'cancelled' },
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

const isEditing = computed(() => Boolean(state.editingBooking));
const isEditingRecurring = computed(() =>
  Boolean(state.editingBooking?.recurrenceGroupId),
);
const isEditSeriesMode = computed(
  () => isEditing.value && isEditingRecurring.value && state.editSeriesMode,
);
const isDuplicating = computed(
  () => !isEditing.value && Boolean(state.preset.isDuplicate),
);

const modalTitle = computed(() => {
  if (isEditSeriesMode.value) return 'Editar Recorrência';
  if (isEditing.value) return 'Gerenciar Aula';
  if (isDuplicating.value) return 'Duplicar Aula';
  return 'Nova Aula';
});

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

const enrolledStudentIds = computed(() =>
  (state.editingBooking?.students ?? []).map((s) => s._id),
);

const selectedStudentsList = computed(() => {
  const map = new Map(students.value.map((s) => [s._id, s]));
  return form.studentIds
    .map((id) => map.get(id))
    .filter((s): s is Student => Boolean(s));
});

const waitlistEntries = computed(() => state.editingBooking?.waitlist ?? []);
const waitlistStudentIds = computed(() =>
  waitlistEntries.value
    .map((entry) => entry.student?._id)
    .filter((id): id is string => Boolean(id)),
);
const isLiveStudentManageMode = computed(
  () =>
    isEditing.value &&
    !isEditSeriesMode.value &&
    !form.applyToFutureSeries &&
    state.editingBooking?.status !== 'cancelled' &&
    state.editingBooking?.status !== 'completed' &&
    form.status !== 'cancelled' &&
    form.status !== 'completed',
);
const canToggleExternalCheckin = computed(
  () =>
    isEditing.value &&
    !isEditSeriesMode.value &&
    !form.applyToFutureSeries &&
    state.editingBooking?.status !== 'cancelled',
);
const withdrawalHistory = computed(
  () => state.editingBooking?.withdrawalHistory ?? [],
);

const recurrenceCount = computed(() => {
  if (form.repeatDaysOfWeek.length === 0) return 0;
  const startISO = formatDateISO(form.dateObj);
  const endISO = form.repeatEndDateObj
    ? formatDateISO(form.repeatEndDateObj)
    : addDaysISO(startISO, 364);
  return countRecurringDates(startISO, endISO, form.repeatDaysOfWeek);
});

const submitButtonLabel = computed(() => {
  if (isEditing.value) {
    if (form.status === 'cancelled') {
      return form.applyToFutureSeries && isEditingRecurring.value
        ? 'Cancelar Toda a Série Futura'
        : 'Confirmar Cancelamento';
    }
    return form.applyToFutureSeries && isEditingRecurring.value
      ? 'Salvar em Toda a Série Futura'
      : 'Salvar Alterações';
  }
  if (form.repeatDaysOfWeek.length > 0 && recurrenceCount.value > 1) {
    return `Criar ${recurrenceCount.value} Aulas Recorrentes`;
  }
  return 'Criar Aula';
});

function handleStudentCreated(created: Student) {
  students.value = [...students.value, created].sort((a, b) =>
    a.name.localeCompare(b.name, 'pt-BR'),
  );
}

function applyUpdatedBooking(updated: Booking) {
  setEditingBooking(updated);
  form.studentIds = (updated.students ?? []).map((s) => s._id);
  notifyChanged();
}

function handleRecurrenceEndUpdated(recurrenceEndDate: string) {
  if (!state.editingBooking) return;
  setEditingBooking({
    ...state.editingBooking,
    recurrenceEndDate,
  });
  notifyChanged();
}

async function handleRemoveFromWaitlist(studentId: string) {
  if (!state.editingBooking) return;
  errorMessage.value = '';
  try {
    const updated = await bookingsApi.adminRemoveFromWaitlist(
      state.editingBooking._id,
      studentId,
    );
    applyUpdatedBooking(updated);
    toast.add({
      severity: 'info',
      summary: 'Removido da fila de espera',
      life: 2600,
    });
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  }
}

async function loadOptions(isActive: () => boolean) {
  loadingOptions.value = true;
  try {
    const [courtList, studentList, coachList] = await Promise.all([
      courtsApi.list(),
      studentsApi.list(),
      authApi.listCoaches(),
    ]);
    if (!isActive()) return;
    courts.value = courtList;
    students.value = studentList;
    coaches.value = coachList;
  } catch (err) {
    if (isActive()) {
      errorMessage.value = extractErrorMessage(err);
    }
  } finally {
    if (isActive()) {
      loadingOptions.value = false;
    }
  }
}

function handleDuplicateCurrent() {
  if (!state.editingBooking) return;
  const current = state.editingBooking;
  const selectedCourtObj =
    courts.value.find((c) => c._id === form.courtId) ?? current.court;

  openDuplicate({
    ...current,
    court: selectedCourtObj,
    date: formatDateISO(form.dateObj),
    startTime: form.startTime,
    endTime: form.endTime,
    classLevel: form.classLevel,
    classType: form.classType,
    students: selectedStudentsList.value,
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
    externalCheckinStudentIds:
      state.editingBooking.externalCheckinStudents ?? [],
    waitlist: waitlistEntries.value
      .map((entry) => ({ name: entry.student?.name ?? '' }))
      .filter((w) => w.name.trim().length > 0),
  });
}

function hydrateFormFromModalState() {
  errorMessage.value = '';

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
  }
}

watch(
  () => [state.visible, state.openNonce] as const,
  async ([isVisible, nonce], _prev, onCleanup) => {
    if (!isVisible) return;
    let active = true;
    onCleanup(() => {
      active = false;
    });

    // Hydrate immediately and synchronously BEFORE awaiting network options
    // so fast clicks (e.g., selecting weekdays right after clicking Duplicar) are NEVER overwritten.
    hydrateFormFromModalState();

    await loadOptions(() => active);

    // Only fill default courtId if still empty and modal hasn't been reopened since
    if (
      active &&
      nonce === state.openNonce &&
      !form.courtId &&
      courts.value.length > 0
    ) {
      const firstAvailableCourt =
        courts.value.find((c) => c.status === 'available') ?? courts.value[0];
      form.courtId = firstAvailableCourt?._id || '';
    }
  },
  { immediate: true },
);

function triggerQuickCancel() {
  form.status = 'cancelled';
  if (!form.cancellationReason) {
    form.cancellationReason = CANCELLATION_REASON_PRESETS[0];
  }
}

async function handleSubmit() {
  errorMessage.value = '';

  if (!form.courtId) {
    errorMessage.value = 'Selecione uma quadra.';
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
  const isApplyingSeries = Boolean(
    isEditing.value && isEditingRecurring.value && form.applyToFutureSeries,
  );
  const currentServerIds = enrolledStudentIds.value;
  const shouldIncludeStudentIds =
    !isEditing.value ||
    isApplyingSeries ||
    form.studentIds.length !== currentServerIds.length ||
    form.studentIds.some((id, idx) => id !== currentServerIds[idx]);

  const payload = {
    courtId: form.courtId,
    ...(shouldIncludeStudentIds ? { studentIds: [...form.studentIds] } : {}),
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
    ...(isApplyingSeries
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
          summaryParts.push(`${skippedCount} com conflito de horário/quadra`);
        }
        toast.add({
          severity: skippedCount > 0 ? 'warn' : 'success',
          summary: 'Recorrência atualizada',
          detail:
            summaryParts.length > 0
              ? `Série futura atualizada: ${summaryParts.join(', ')}.`
              : 'Aula atualizada (não havia outras aulas futuras nesta série).',
          life: 5000,
        });
      } else {
        const finalCount = updated.students?.length ?? form.studentIds.length;
        toast.add({
          severity: payload.status === 'cancelled' ? 'warn' : 'success',
          summary:
            payload.status === 'cancelled'
              ? 'Aula cancelada'
              : 'Aula atualizada',
          detail:
            payload.status === 'cancelled'
              ? payload.cancellationReason || 'Cancelamento registrado.'
              : `Horário ${payload.startTime}–${payload.endTime} (${finalCount}/${MAX_STUDENTS_PER_CLASS} alunos) salvo.`,
          life: 3200,
        });
      }
    } else {
      const created = await bookingsApi.create({
        ...payload,
        studentIds: [...form.studentIds],
      });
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
          detail: `Aula de ${payload.startTime}–${payload.endTime} criada com ${form.studentIds.length}/${MAX_STUDENTS_PER_CLASS} alunos.`,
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
    :visible="state.visible"
    modal
    :style="{ width: '38rem', maxWidth: '95vw' }"
    :draggable="false"
    @update:visible="setVisible"
  >
    <template #header>
      <div class="modal-header-row">
        <span class="modal-title">{{ modalTitle }}</span>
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
              <div class="select-option-row">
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
          <span v-if="isEditSeriesMode" class="field-caption">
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
              class="duration-caption tabular-nums"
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

      <BookingRecurrenceSection
        v-model:repeat-days-of-week="form.repeatDaysOfWeek"
        v-model:repeat-end-date-obj="form.repeatEndDateObj"
        :is-editing="isEditing"
        :is-editing-recurring="isEditingRecurring"
        :is-edit-series-mode="isEditSeriesMode"
        :apply-to-future-series="form.applyToFutureSeries"
        :date-obj="form.dateObj"
        :editing-booking="state.editingBooking"
        @recurrence-end-updated="handleRecurrenceEndUpdated"
        @error="errorMessage = $event"
      />

      <BookingCheckinSchedulerSection
        v-model:checkin-open-days-before="form.checkinOpenDaysBefore"
        v-model:checkin-open-time="form.checkinOpenTime"
        v-model:apply-to-future-series="form.applyToFutureSeries"
        :date-obj="form.dateObj"
        :is-editing="isEditing"
        :is-editing-recurring="isEditingRecurring"
        :has-repeat-days="form.repeatDaysOfWeek.length > 0"
      />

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
            filterPlaceholder="Buscar professor…"
            showClear
            :loading="loadingOptions"
            emptyMessage="Nenhum professor cadastrado."
            emptyFilterMessage="Nenhum professor encontrado."
            fluid
          >
            <template #option="{ option }">
              <div class="select-option-row">
                <div class="option-text">
                  <div class="option-name">{{ option.name }}</div>
                  <div v-if="option.email" class="option-sub">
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
        <label for="booking-cancel-reason" class="cancel-label">
          Motivo do Cancelamento
        </label>
        <div class="cancel-presets">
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
          placeholder="Ex: Chuva forte, falta de alunos…"
          fluid
        />
      </div>

      <BookingStudentsSection
        v-model:student-ids="form.studentIds"
        :students="students"
        :enrolled-student-ids="enrolledStudentIds"
        :enrolled-students-snapshot="state.editingBooking?.students ?? []"
        :class-level="form.classLevel"
        :loading-options="loadingOptions"
        :reset-nonce="state.openNonce"
        :booking-id="state.editingBooking?._id ?? null"
        :live-manage-mode="isLiveStudentManageMode"
        :waitlist-student-ids="waitlistStudentIds"
        :external-checkin-student-ids="
          state.editingBooking?.externalCheckinStudents ?? []
        "
        :can-toggle-external-checkin="canToggleExternalCheckin"
        @student-created="handleStudentCreated"
        @booking-updated="applyUpdatedBooking"
        @error="errorMessage = $event"
      />

      <div class="form-field">
        <label for="booking-notes">Observações (opcional)</label>
        <Textarea
          id="booking-notes"
          v-model="form.notes"
          rows="2"
          placeholder="Foco técnico da aula, equipamentos extras…"
          autoResize
          fluid
        />
      </div>

      <BookingAuditPanels
        v-if="isEditing"
        :waitlist="waitlistEntries"
        :withdrawal-history="withdrawalHistory"
        @remove-waitlist="handleRemoveFromWaitlist"
      />
    </form>

    <template #footer>
      <div class="modal-footer-bar">
        <div class="modal-footer-secondary">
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

        <div class="modal-footer-primary">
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
            :label="submitButtonLabel"
            :severity="form.status === 'cancelled' ? 'warn' : undefined"
            icon="pi pi-check"
            :loading="saving"
          />
        </div>
      </div>
    </template>
  </Dialog>
</template>

<style scoped>
.modal-header-row {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.modal-title {
  font-family: var(--font-display);
  font-weight: 800;
  font-size: 1.15rem;
}

.select-option-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
}

.option-text {
  min-width: 0;
}

.option-name {
  font-weight: 600;
}

.option-sub {
  font-size: 0.74rem;
  color: var(--ink-500);
}

.field-caption {
  font-size: 0.72rem;
  color: var(--ink-500);
}

.duration-caption {
  font-weight: 500;
  color: var(--ink-500);
  margin-left: 0.25rem;
}

.cancel-label {
  font-size: 0.82rem;
  font-weight: 700;
  color: #8a2c17;
}

.cancel-presets {
  display: flex;
  flex-wrap: wrap;
  gap: 0.35rem;
  margin: 0.4rem 0;
}

.modal-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.modal-footer-secondary {
  display: flex;
  gap: 0.25rem;
  flex-wrap: wrap;
}

.modal-footer-primary {
  display: flex;
  gap: 0.5rem;
}
</style>
