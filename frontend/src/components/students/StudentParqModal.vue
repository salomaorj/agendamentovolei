<script setup lang="ts">
import { shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Skeleton from 'primevue/skeleton';
import {
  extractErrorMessage,
  isRequestCanceled,
  studentsApi,
} from '../../services/api';
import type { Student, StudentParqViewerResponse } from '../../types';
import StudentParqSummary from './StudentParqSummary.vue';

const visible = defineModel<boolean>('visible', { required: true });

const { student } = defineProps<{
  student: Student | null;
}>();

const loading = shallowRef(false);
const errorMessage = shallowRef('');
const data = shallowRef<StudentParqViewerResponse | null>(null);

watch(
  () => [visible.value, student?._id] as const,
  async ([isOpen, studentId], _prev, onCleanup) => {
    if (!isOpen || !studentId) return;

    const controller = new AbortController();
    let active = true;
    onCleanup(() => {
      active = false;
      controller.abort();
    });

    loading.value = true;
    errorMessage.value = '';
    data.value = null;

    try {
      const response = await studentsApi.getStudentParq(
        studentId,
        controller.signal,
      );
      if (!active) return;
      data.value = response;
    } catch (err) {
      if (!active || isRequestCanceled(err)) return;
      errorMessage.value = extractErrorMessage(
        err,
        'Não foi possível carregar o formulário PAR-Q do aluno.',
      );
    } finally {
      if (active) {
        loading.value = false;
      }
    }
  },
  { immediate: true },
);
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="student ? `PAR-Q — ${student.name}` : 'PAR-Q'"
    :style="{ width: '42rem', maxWidth: '95vw' }"
    :draggable="false"
  >
    <div v-if="loading" class="parq-modal-loading">
      <Skeleton height="2.4rem" borderRadius="10px" />
      <Skeleton height="8rem" borderRadius="12px" />
      <Skeleton height="10rem" borderRadius="12px" />
    </div>

    <Message v-else-if="errorMessage" severity="error" :closable="false">
      {{ errorMessage }}
    </Message>

    <StudentParqSummary
      v-else
      :parq="data?.parq ?? null"
      :cpf-hidden="Boolean(data?.cpfHidden)"
      :student-name="data?.studentName || student?.name || ''"
    />

    <template #footer>
      <Button
        type="button"
        label="Fechar"
        severity="secondary"
        outlined
        size="small"
        @click="visible = false"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.parq-modal-loading {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
}
</style>
