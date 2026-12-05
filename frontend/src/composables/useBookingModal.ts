import { reactive, shallowReadonly } from 'vue';
import type {
  Booking,
  BookingStatus,
  ClassLevel,
  ClassType,
} from '../types';

export interface BookingModalPreset {
  courtId?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  classLevel?: ClassLevel;
  classType?: ClassType;
  studentIds?: string[];
  coachName?: string;
  notes?: string;
  status?: BookingStatus;
  repeatDaysOfWeek?: number[];
  repeatEndDate?: string;
  checkinOpenDaysBefore?: number | null;
  checkinOpenTime?: string;
  isDuplicate?: boolean;
}

const state = reactive<{
  visible: boolean;
  editingBooking: Booking | null;
  editSeriesMode: boolean;
  preset: BookingModalPreset;
  openNonce: number;
  refreshCounter: number;
}>({
  visible: false,
  editingBooking: null,
  editSeriesMode: false,
  preset: {},
  openNonce: 0,
  refreshCounter: 0,
});

export function useBookingModal() {
  function openCreate(preset: BookingModalPreset = {}) {
    state.editingBooking = null;
    state.editSeriesMode = false;
    state.preset = { ...preset };
    state.openNonce += 1;
    state.visible = true;
  }

  function openEdit(booking: Booking) {
    state.editingBooking = booking;
    state.editSeriesMode = false;
    state.preset = {};
    state.openNonce += 1;
    state.visible = true;
  }

  function openEditSeries(booking: Booking) {
    state.editingBooking = booking;
    state.editSeriesMode = Boolean(booking.recurrenceGroupId);
    state.preset = {};
    state.openNonce += 1;
    state.visible = true;
  }

  function openDuplicate(booking: Booking) {
    const activeStudentIds = (booking.students ?? [])
      .filter((s) => s.active !== false)
      .map((s) => s._id);

    const nextStatus: BookingStatus =
      booking.status === 'cancelled' || booking.status === 'completed'
        ? 'confirmed'
        : booking.status;

    state.editingBooking = null;
    state.editSeriesMode = false;
    state.preset = {
      courtId: booking.court?._id,
      date: booking.date,
      startTime: booking.startTime,
      endTime: booking.endTime,
      classLevel: booking.classLevel || 'Iniciante',
      classType: booking.classType || 'Aula',
      studentIds: activeStudentIds,
      coachName: booking.coachName ?? '',
      notes: booking.notes ?? '',
      status: nextStatus,
      repeatDaysOfWeek: booking.recurrenceDaysOfWeek
        ? [...booking.recurrenceDaysOfWeek]
        : [],
      repeatEndDate:
        booking.recurrenceEndDate && booking.recurrenceEndDate > booking.date
          ? booking.recurrenceEndDate
          : undefined,
      checkinOpenDaysBefore:
        booking.checkinOpenDaysBefore !== undefined &&
        booking.checkinOpenDaysBefore !== null
          ? booking.checkinOpenDaysBefore
          : null,
      checkinOpenTime: booking.checkinOpenTime || '08:00',
      isDuplicate: true,
    };
    state.openNonce += 1;
    state.visible = true;
  }

  function setVisible(visible: boolean) {
    state.visible = visible;
    if (!visible) {
      state.editSeriesMode = false;
    }
  }

  function setEditingBooking(booking: Booking | null) {
    state.editingBooking = booking;
  }

  function close() {
    setVisible(false);
  }

  function notifyChanged() {
    state.refreshCounter += 1;
  }

  return {
    state: shallowReadonly(state),
    openCreate,
    openEdit,
    openEditSeries,
    openDuplicate,
    setVisible,
    setEditingBooking,
    close,
    notifyChanged,
  };
}
