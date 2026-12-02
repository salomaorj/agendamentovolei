import { reactive } from 'vue';
import type { Booking } from '../types';

export interface BookingModalPreset {
  courtId?: string;
  teamId?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
}

const state = reactive<{
  visible: boolean;
  editingBooking: Booking | null;
  preset: BookingModalPreset;
  refreshCounter: number;
}>({
  visible: false,
  editingBooking: null,
  preset: {},
  refreshCounter: 0,
});

export function useBookingModal() {
  function openCreate(preset: BookingModalPreset = {}) {
    state.editingBooking = null;
    state.preset = { ...preset };
    state.visible = true;
  }

  function openEdit(booking: Booking) {
    state.editingBooking = booking;
    state.preset = {};
    state.visible = true;
  }

  function close() {
    state.visible = false;
  }

  function notifyChanged() {
    state.refreshCounter += 1;
  }

  return {
    state,
    openCreate,
    openEdit,
    close,
    notifyChanged,
  };
}
