import { reactive, shallowReadonly } from 'vue';
import type { CourtRental, RentalStatus } from '../types';

export interface RentalModalPreset {
  courtId?: string;
  date?: string;
  startTime?: string;
  endTime?: string;
  price?: number;
  notes?: string;
  status?: RentalStatus;
  repeatDaysOfWeek?: number[];
  repeatEndDate?: string;
  isDuplicate?: boolean;
}

const state = reactive<{
  visible: boolean;
  editingRental: CourtRental | null;
  preset: RentalModalPreset;
  openNonce: number;
  refreshCounter: number;
}>({
  visible: false,
  editingRental: null,
  preset: {},
  openNonce: 0,
  refreshCounter: 0,
});

export function useRentalModal() {
  function openCreate(preset: RentalModalPreset = {}) {
    state.editingRental = null;
    state.preset = { ...preset };
    state.openNonce += 1;
    state.visible = true;
  }

  function openEdit(rental: CourtRental) {
    state.editingRental = rental;
    state.preset = {};
    state.openNonce += 1;
    state.visible = true;
  }

  function openDuplicate(rental: CourtRental) {
    state.editingRental = null;
    state.preset = {
      courtId: rental.court?._id,
      date: rental.date,
      startTime: rental.startTime,
      endTime: rental.endTime,
      price: rental.price,
      notes: rental.notes ?? '',
      status: 'available',
      repeatDaysOfWeek: rental.recurrenceDaysOfWeek
        ? [...rental.recurrenceDaysOfWeek]
        : [],
      repeatEndDate:
        rental.recurrenceEndDate && rental.recurrenceEndDate > rental.date
          ? rental.recurrenceEndDate
          : undefined,
      isDuplicate: true,
    };
    state.openNonce += 1;
    state.visible = true;
  }

  function setVisible(visible: boolean) {
    state.visible = visible;
  }

  function setEditingRental(rental: CourtRental | null) {
    state.editingRental = rental;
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
    openDuplicate,
    setVisible,
    setEditingRental,
    close,
    notifyChanged,
  };
}
