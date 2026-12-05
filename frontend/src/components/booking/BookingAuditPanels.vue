<script setup lang="ts">
import Tag from 'primevue/tag';
import type { WaitlistEntry, WithdrawalRecord } from '../../types';
import { formatDateTimePtBR } from '../../utils/date';

const { waitlist, withdrawalHistory } = defineProps<{
  waitlist: WaitlistEntry[];
  withdrawalHistory: WithdrawalRecord[];
}>();

const emit = defineEmits<{
  removeWaitlist: [studentId: string];
}>();
</script>

<template>
  <!-- Waitlist (Admin view when editing) -->
  <div v-if="waitlist.length > 0" class="waitlist-box">
    <div class="staff-section-header">
      <span>
        <i class="pi pi-clock waitlist-icon" />
        Fila de Espera (ordem de chegada)
      </span>
      <span class="waitlist-count-pill tabular-nums">
        {{ waitlist.length }} na fila
      </span>
    </div>

    <div class="waitlist-list">
      <div
        v-for="(entry, idx) in waitlist"
        :key="entry.student?._id ?? idx"
        class="waitlist-row"
      >
        <div class="waitlist-identity">
          <span class="waitlist-pos tabular-nums">{{ idx + 1 }}º</span>
          <span class="waitlist-name">
            {{ entry.student?.name ?? 'Aluno' }}
          </span>
        </div>
        <div class="waitlist-meta">
          <span class="timestamp-text tabular-nums">
            {{ formatDateTimePtBR(entry.joinedAt) }}
          </span>
          <button
            v-if="entry.student?._id"
            type="button"
            class="student-roster-remove"
            aria-label="Remover da fila de espera"
            v-tooltip.top="'Remover da fila'"
            @click="emit('removeWaitlist', entry.student._id)"
          >
            <i class="pi pi-times remove-icon" />
          </button>
        </div>
      </div>
    </div>
  </div>

  <!-- Withdrawal History (Admin & Professors only) -->
  <div class="history-box">
    <div class="staff-section-header">
      <span>
        <i class="pi pi-history history-icon" />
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
        <div class="history-content">
          <div class="history-identity">
            <strong class="history-student-name">
              {{ record.studentName }}
            </strong>
            <Tag
              :value="
                record.removedBy === 'self'
                  ? 'Saiu da aula'
                  : 'Removido pelo Admin'
              "
              :severity="record.removedBy === 'self' ? 'warn' : 'danger'"
            />
          </div>
          <div v-if="record.promotedStudentName" class="promoted-note">
            <i class="pi pi-arrow-right promoted-icon" />
            Entrou automaticamente da fila:
            <strong>{{ record.promotedStudentName }}</strong>
          </div>
        </div>
        <span class="timestamp-text history-timestamp tabular-nums">
          {{ formatDateTimePtBR(record.removedAt) }}
        </span>
      </div>
    </div>
    <div v-else class="empty-history">
      Nenhum aluno saiu ou foi removido desta aula.
    </div>
  </div>
</template>

<style scoped>
.waitlist-icon {
  color: #b55200;
  margin-right: 0.35rem;
}

.history-icon {
  color: #9b1c1c;
  margin-right: 0.35rem;
}

.waitlist-identity {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.waitlist-name {
  font-weight: 600;
  font-size: 0.83rem;
}

.waitlist-meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
}

.timestamp-text {
  font-size: 0.73rem;
  color: var(--ink-500);
}

.remove-icon {
  font-size: 0.72rem;
}

.history-content {
  min-width: 0;
}

.history-identity {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.history-student-name {
  font-size: 0.82rem;
}

.promoted-note {
  font-size: 0.75rem;
  color: #17664c;
  margin-top: 0.2rem;
}

.promoted-icon {
  font-size: 0.68rem;
}

.history-timestamp {
  flex-shrink: 0;
}

.empty-history {
  font-size: 0.79rem;
  color: var(--ink-500);
}
</style>
