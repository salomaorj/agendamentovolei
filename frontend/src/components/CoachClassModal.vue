<script setup lang="ts">
import { computed } from 'vue';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Message from 'primevue/message';
import { MAX_STUDENTS_PER_CLASS, type Booking } from '../types';
import {
  formatDateLongPtBR,
  formatDateTimePtBR,
  getClassLevelStyle,
  getStatusMeta,
} from '../utils/date';

const props = defineProps<{
  visible: boolean;
  booking: Booking | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
}>();

const enrolledList = computed(() => props.booking?.students ?? []);
const waitlistEntries = computed(() => props.booking?.waitlist ?? []);
const withdrawalHistory = computed(() => props.booking?.withdrawalHistory ?? []);
const maxStudents = computed(
  () => props.booking?.maxStudents || MAX_STUDENTS_PER_CLASS,
);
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
      <div
        v-if="booking"
        style="display: flex; align-items: center; gap: 0.6rem; flex-wrap: wrap"
      >
        <span
          class="court-badge-num"
          :class="`court-${booking.court?.number ?? 1}`"
          style="width: 28px; height: 28px; font-size: 0.8rem"
        >
          Q{{ booking.court?.number }}
        </span>
        <span
          style="
            font-family: var(--font-display);
            font-weight: 800;
            font-size: 1.1rem;
          "
        >
          {{ booking.court?.name }} ·
          <span class="tabular-nums">
            {{ booking.startTime }} – {{ booking.endTime }}
          </span>
        </span>
        <span
          class="level-pill"
          :style="getClassLevelStyle(booking.classLevel || 'Iniciante')"
        >
          {{ booking.classLevel || 'Iniciante' }}
        </span>
        <Tag
          :value="getStatusMeta(booking.status).label"
          :severity="getStatusMeta(booking.status).severity"
        />
      </div>
    </template>

    <div v-if="booking" class="form-grid">
      <Message
        v-if="booking.status === 'cancelled'"
        severity="warn"
        :closable="false"
      >
        <strong>Aula cancelada</strong>
        <template v-if="booking.cancellationReason">
          — {{ booking.cancellationReason }}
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
          <i class="pi pi-calendar" style="color: var(--sun-500); margin-right: 0.45rem" />
          {{ formatDateLongPtBR(booking.date) }}
        </div>
        <div v-if="booking.coachName">
          <i class="pi pi-user" style="color: var(--ocean-500); margin-right: 0.45rem" />
          <strong>Professor:</strong> {{ booking.coachName }}
        </div>
        <div v-if="booking.notes" style="color: var(--ink-500)">
          {{ booking.notes }}
        </div>
      </div>

      <!-- Enrolled Students -->
      <div class="staff-section-box">
        <div class="staff-section-header">
          <span>
            <i class="pi pi-users" style="color: var(--ocean-600); margin-right: 0.35rem" />
            Alunos Inscritos
          </span>
          <span class="capacity-badge tabular-nums">
            {{ enrolledList.length }} / {{ maxStudents }}
          </span>
        </div>

        <div v-if="enrolledList.length > 0" class="student-roster">
          <span
            v-for="(student, idx) in enrolledList"
            :key="student._id"
            class="student-roster-chip"
          >
            <span class="student-roster-index tabular-nums">{{ idx + 1 }}.</span>
            <span>{{ student.name }}</span>
          </span>
        </div>
        <div v-else style="font-size: 0.8rem; color: var(--ink-500)">
          Nenhum aluno inscrito nesta aula.
        </div>
      </div>

      <!-- Waitlist -->
      <div class="waitlist-box">
        <div class="staff-section-header">
          <span>
            <i class="pi pi-clock" style="color: #b55200; margin-right: 0.35rem" />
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
            <span class="tabular-nums" style="font-size: 0.75rem; color: var(--ink-500)">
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
                <strong style="font-size: 0.83rem">{{ record.studentName }}</strong>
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
            <span class="tabular-nums" style="font-size: 0.74rem; color: var(--ink-500); flex-shrink: 0">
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
      <Button
        type="button"
        label="Fechar"
        severity="secondary"
        outlined
        @click="emit('update:visible', false)"
      />
    </template>
  </Dialog>
</template>
