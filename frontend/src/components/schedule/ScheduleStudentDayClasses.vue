<script setup lang="ts">
import { RouterLink } from 'vue-router';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import { MAX_STUDENTS_PER_CLASS, type Booking } from '../../types';
import {
  formatDateLongPtBR,
  formatDateTimePtBR,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
} from '../../utils/date';

const { formattedLongDate, enrolledClasses, waitlistedClasses, studentId } =
  defineProps<{
    formattedLongDate: string;
    enrolledClasses: Booking[];
    waitlistedClasses: Booking[];
    studentId: string | null;
  }>();

const emit = defineEmits<{
  selectBooking: [booking: Booking];
  leaveWaitlist: [booking: Booking];
}>();

function getEnrolledCount(booking: Booking): number {
  return booking.enrolledCount ?? booking.students?.length ?? 0;
}

function getMyWaitlistEntry(booking: Booking) {
  if (!studentId) return null;
  const list = booking.waitlist ?? [];
  const index = list.findIndex((w) => w.student?._id === studentId);
  if (index < 0) return null;
  return {
    position: index + 1,
    joinedAt: list[index].joinedAt,
  };
}
</script>

<template>
  <div class="student-day-classes">
    <div class="student-day-classes-header">
      <div class="header-identity">
        <h2 class="section-heading">Minhas Aulas do Dia</h2>
        <Tag
          :value="`${enrolledClasses.length + waitlistedClasses.length}`"
          severity="success"
        />
        <span class="section-date">· {{ formattedLongDate }}</span>
      </div>
      <RouterLink to="/minhas-aulas" class="nav-link-reset">
        <Button
          label="Ver todas em Minhas Aulas"
          icon="pi pi-arrow-right"
          iconPos="right"
          severity="secondary"
          text
          size="small"
        />
      </RouterLink>
    </div>

    <div class="teams-grid">
      <!-- Enrolled Classes -->
      <article
        v-for="item in enrolledClasses"
        :key="`my-day-${item._id}`"
        class="team-card student-day-card"
        :class="{ 'is-cancelled-card': item.status === 'cancelled' }"
        role="button"
        tabindex="0"
        :aria-label="`Ver detalhes da aula ${item.court?.name || ''} das ${item.startTime} às ${item.endTime}`"
        @click="emit('selectBooking', item)"
        @keydown.enter.self="emit('selectBooking', item)"
        @keydown.space.self.prevent="emit('selectBooking', item)"
      >
        <div class="team-card-header">
          <div class="class-card-identity">
            <span
              class="court-badge-num badge-fixed"
              :class="`court-${item.court?.number ?? 1}`"
            >
              Q{{ item.court?.number }}
            </span>
            <div class="identity-text">
              <h3 class="class-card-title-row">
                <span>{{ item.court?.name }}</span>
                <span class="muted-sep" aria-hidden="true">·</span>
                <span class="time-range-nowrap">
                  {{ item.startTime }} – {{ item.endTime }}
                </span>
              </h3>
              <div class="card-date-sub">
                {{ formatDateLongPtBR(item.date) }}
              </div>
            </div>
          </div>

          <Tag
            :value="getStatusMeta(item.status).label"
            :severity="getStatusMeta(item.status).severity"
            class="tag-fixed"
          />
        </div>

        <div class="class-card-pills">
          <span
            class="level-pill"
            :style="getClassTypeStyle(item.classType || 'Aula')"
          >
            {{ item.classType || 'Aula' }}
          </span>
          <span
            class="level-pill"
            :style="getClassLevelStyle(item.classLevel || 'Iniciante')"
          >
            {{ item.classLevel || 'Iniciante' }}
          </span>
        </div>

        <div v-if="item.status === 'cancelled'" class="cancel-reason-banner">
          <i class="pi pi-ban" aria-hidden="true" />
          <span>
            <strong>Aula cancelada</strong>
            <template v-if="item.cancellationReason">
              — {{ item.cancellationReason }}
            </template>
          </span>
        </div>

        <div class="card-details">
          <div class="card-detail-row">
            <i class="pi pi-users detail-icon-ocean" aria-hidden="true" />
            <span class="tabular-nums">
              <strong>
                {{ getEnrolledCount(item) }} /
                {{ item.maxStudents || MAX_STUDENTS_PER_CLASS }}
              </strong>
              alunos inscritos
            </span>
          </div>
          <div v-if="item.coachName" class="card-detail-row">
            <i class="pi pi-user detail-icon-muted" aria-hidden="true" />
            <span>{{ item.coachName }}</span>
          </div>
          <div v-if="item.notes" class="card-notes">
            {{ item.notes }}
          </div>
        </div>

        <div class="team-card-footer">
          <span class="footer-hint">Toque para ver detalhes</span>
          <Button
            label="Ver detalhes"
            icon="pi pi-eye"
            severity="secondary"
            text
            size="small"
            @click.stop="emit('selectBooking', item)"
          />
        </div>
      </article>

      <!-- Waitlisted Classes -->
      <article
        v-for="item in waitlistedClasses"
        :key="`my-day-wl-${item._id}`"
        class="team-card student-day-card waitlist-card"
        role="button"
        tabindex="0"
        :aria-label="`Ver detalhes da aula na fila de espera ${item.court?.name || ''} das ${item.startTime} às ${item.endTime}`"
        @click="emit('selectBooking', item)"
        @keydown.enter.self="emit('selectBooking', item)"
        @keydown.space.self.prevent="emit('selectBooking', item)"
      >
        <div class="team-card-header">
          <div class="class-card-identity">
            <span
              class="court-badge-num badge-fixed"
              :class="`court-${item.court?.number ?? 1}`"
            >
              Q{{ item.court?.number }}
            </span>
            <div class="identity-text">
              <h3 class="class-card-title-row">
                <span>{{ item.court?.name }}</span>
                <span class="muted-sep" aria-hidden="true">·</span>
                <span class="time-range-nowrap">
                  {{ item.startTime }} – {{ item.endTime }}
                </span>
              </h3>
              <div class="card-date-sub">
                {{ formatDateLongPtBR(item.date) }}
              </div>
            </div>
          </div>

          <span
            v-if="getMyWaitlistEntry(item)"
            class="waitlist-count-pill tag-fixed tabular-nums"
          >
            {{ getMyWaitlistEntry(item)?.position }}º na fila
          </span>
        </div>

        <div class="class-card-pills">
          <span
            class="level-pill"
            :style="getClassTypeStyle(item.classType || 'Aula')"
          >
            {{ item.classType || 'Aula' }}
          </span>
          <span
            class="level-pill"
            :style="getClassLevelStyle(item.classLevel || 'Iniciante')"
          >
            {{ item.classLevel || 'Iniciante' }}
          </span>
        </div>

        <div class="waitlist-info">
          <div>
            <i class="pi pi-clock waitlist-clock-icon" aria-hidden="true" />
            Aplicação registrada em
            <strong class="tabular-nums">
              {{
                getMyWaitlistEntry(item)
                  ? formatDateTimePtBR(getMyWaitlistEntry(item)!.joinedAt)
                  : '—'
              }}
            </strong>
          </div>
          <div class="waitlist-sub-note">
            Se abrir uma vaga, você entra automaticamente e recebe uma
            notificação por WhatsApp e e-mail.
          </div>
        </div>

        <div class="team-card-footer">
          <Button
            label="Ver detalhes"
            icon="pi pi-eye"
            severity="secondary"
            text
            size="small"
            @click.stop="emit('selectBooking', item)"
          />
          <Button
            label="Sair da fila"
            icon="pi pi-times"
            severity="warn"
            outlined
            size="small"
            @click.stop="emit('leaveWaitlist', item)"
          />
        </div>
      </article>
    </div>
  </div>
</template>

<style scoped>
.header-identity {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.section-heading {
  font-size: 1.05rem;
  font-weight: 800;
}

.section-date {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.nav-link-reset {
  text-decoration: none;
}

.badge-fixed,
.tag-fixed {
  flex-shrink: 0;
}

.identity-text {
  min-width: 0;
}

.muted-sep {
  color: var(--ink-400);
}

.card-date-sub {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.card-details {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.84rem;
  color: var(--ink-700);
}

.card-detail-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.detail-icon-ocean {
  color: var(--ocean-500);
}

.detail-icon-muted {
  color: var(--ink-400);
}

.card-notes {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.footer-hint {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.waitlist-card {
  border-color: #f5c68a;
  background: #fffdf9;
}

.waitlist-info {
  font-size: 0.82rem;
  color: var(--ink-700);
}

.waitlist-clock-icon {
  color: #b55200;
  margin-right: 0.35rem;
}

.waitlist-sub-note {
  font-size: 0.78rem;
  color: var(--ink-500);
  margin-top: 0.25rem;
}
</style>
