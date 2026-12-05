<script setup lang="ts">
import Tag from 'primevue/tag';
import {
  MAX_STUDENTS_PER_CLASS,
  type CourtDailySchedule,
} from '../../types';

const {
  courts,
  totalBookings,
  totalEnrolledStudents,
  availableCourtsCount,
  activeStudentsCount,
  isAdmin,
} = defineProps<{
  courts: CourtDailySchedule[];
  totalBookings: number;
  totalEnrolledStudents: number;
  availableCourtsCount: number;
  activeStudentsCount: number;
  isAdmin: boolean;
}>();
</script>

<template>
  <div class="occupancy-strip">
    <div
      v-for="item in courts"
      :key="item.court._id"
      class="occupancy-card"
    >
      <div class="occupancy-header">
        <span class="occupancy-title">{{ item.court.name }}</span>
        <Tag
          :value="
            item.court.status === 'available' ? 'Disponível' : 'Manutenção'
          "
          :severity="item.court.status === 'available' ? 'success' : 'warn'"
        />
      </div>
      <div class="occupancy-meta">
        <span class="occupancy-value tabular-nums">
          {{ item.occupancyRate }}%
        </span>
        <span class="occupancy-detail tabular-nums">
          {{ item.activeBookingsCount ?? item.bookings.length }}
          {{
            (item.activeBookingsCount ?? item.bookings.length) === 1
              ? 'aula'
              : 'aulas'
          }}
          · {{ item.enrolledStudentsCount }}
          {{ item.enrolledStudentsCount === 1 ? 'aluno' : 'alunos' }}
        </span>
      </div>
      <div class="occupancy-track">
        <div
          class="occupancy-fill"
          :style="{ width: `${item.occupancyRate}%` }"
        />
      </div>
    </div>

    <div class="occupancy-card">
      <div class="occupancy-header">
        <span class="occupancy-title">Aulas &amp; Vagas do Dia</span>
        <Tag
          :value="`${availableCourtsCount}/${courts.length || 2} quadras ativas`"
          severity="info"
        />
      </div>
      <div class="occupancy-meta">
        <span class="occupancy-value tabular-nums">
          {{ totalBookings }}
        </span>
        <span class="occupancy-detail tabular-nums">
          {{ totalEnrolledStudents }} inscritos hoje
          <template v-if="isAdmin">
            · {{ activeStudentsCount }} alunos ativos
          </template>
        </span>
      </div>
      <div class="summary-footnote">
        Aulas de 1h (06:00 às 22:00) · Limite de
        {{ MAX_STUDENTS_PER_CLASS }} alunos/aula
      </div>
    </div>
  </div>
</template>

<style scoped>
.summary-footnote {
  font-size: 0.78rem;
  color: var(--ink-500);
}
</style>
