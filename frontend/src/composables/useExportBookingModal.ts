import { reactive, shallowReadonly } from 'vue';
import type { ExportBookingInput } from '../utils/exportBooking';

const state = reactive<{
  visible: boolean;
  input: ExportBookingInput | null;
  openNonce: number;
}>({
  visible: false,
  input: null,
  openNonce: 0,
});

export function useExportBookingModal() {
  function openExport(input: ExportBookingInput) {
    state.input = {
      date: input.date,
      startTime: input.startTime,
      endTime: input.endTime,
      classLevel: input.classLevel,
      students: input.students.map((s) => ({ name: s.name })),
      waitlist: (input.waitlist ?? [])
        .map((w) => ({ name: w.name?.trim() ?? '' }))
        .filter((w) => w.name.length > 0),
    };
    state.openNonce += 1;
    state.visible = true;
  }

  function setVisible(visible: boolean) {
    state.visible = visible;
  }

  function close() {
    setVisible(false);
  }

  return {
    state: shallowReadonly(state),
    openExport,
    setVisible,
    close,
  };
}
