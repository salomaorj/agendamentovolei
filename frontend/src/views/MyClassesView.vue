<script setup lang="ts">
import { computed, onMounted, shallowRef } from 'vue';
import { RouterLink } from 'vue-router';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { bookingsApi, extractErrorMessage } from '../services/api';
import { useAuth } from '../composables/useAuth';
import { MAX_STUDENTS_PER_CLASS, type Booking } from '../types';
import {
  formatDateLongPtBR,
  formatDateTimePtBR,
  getClassLevelStyle,
  getClassTypeStyle,
  getStatusMeta,
} from '../utils/date';
import StudentClassModal from '../components/StudentClassModal.vue';

const toast = useToast();
const { studentId } = useAuth();

const classes = shallowRef<Booking[]>([]);
const loading = shallowRef(true);

const studentModalVisible = shallowRef(false);
const selectedBooking = shallowRef<Booking | null>(null);

function openClassModal(booking: Booking) {
  selectedBooking.value = booking;
  studentModalVisible.value = true;
}

const enrolledClasses = computed(() =>
  classes.value.filter((b) =>
    (b.students ?? []).some((s) => s._id === studentId.value),
  ),
);

const waitlistedClasses = computed(() =>
  classes.value.filter(
    (b) =>
      !(b.students ?? []).some((s) => s._id === studentId.value) &&
      (b.waitlist ?? []).some((w) => w.student?._id === studentId.value),
  ),
);

function getMyWaitlistEntry(booking: Booking) {
  const list = booking.waitlist ?? [];
  const index = list.findIndex((w) => w.student?._id === studentId.value);
  if (index < 0) return null;
  return {
    position: index + 1,
    joinedAt: list[index].joinedAt,
  };
}

async function fetchMyClasses() {
  loading.value = true;
  try {
    classes.value = await bookingsApi.listMine();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar suas aulas',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loading.value = false;
  }
}

async function handleLeaveWaitlist(booking: Booking) {
  try {
    await bookingsApi.leaveWaitlist(booking._id);
    toast.add({
      severity: 'info',
      summary: 'Removido da fila',
      detail: 'Você saiu da fila de espera desta aula.',
      life: 3000,
    });
    fetchMyClasses();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao sair da fila',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  }
}

onMounted(() => {
  fetchMyClasses();
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Minhas Aulas</h1>
        <p class="page-subtitle">
          Acompanhe suas vagas confirmadas, posições na fila de espera e avisos
          de cancelamento.
        </p>
      </div>
      <RouterLink to="/" class="schedule-link">
        <Button label="Ver Grade de Horários" icon="pi pi-calendar" />
      </RouterLink>
    </div>

    <div v-if="loading" class="teams-grid">
      <Skeleton v-for="n in 3" :key="n" height="10rem" borderRadius="16px" />
    </div>

    <div
      v-else-if="enrolledClasses.length === 0 && waitlistedClasses.length === 0"
      class="surface-card"
    >
      <div class="empty-state">
        <i class="pi pi-calendar-plus" />
        <div>
          Você ainda não reservou vaga nem entrou na fila de espera de nenhuma
          aula.
        </div>
        <RouterLink to="/" class="schedule-link">
          <Button
            label="Escolher um horário"
            icon="pi pi-calendar"
            size="small"
          />
        </RouterLink>
      </div>
    </div>

    <div v-else class="classes-sections">
      <!-- Enrolled Classes -->
      <div v-if="enrolledClasses.length > 0">
        <h2 class="section-heading">
          Vagas Reservadas ({{ enrolledClasses.length }})
        </h2>
        <div class="teams-grid">
          <article
            v-for="item in enrolledClasses"
            :key="item._id"
            class="team-card student-day-card"
            :class="{ 'is-cancelled-card': item.status === 'cancelled' }"
            role="button"
            tabindex="0"
            :aria-label="`Ver detalhes da aula ${item.court?.name || ''} das ${item.startTime} às ${item.endTime}`"
            @click="openClassModal(item)"
            @keydown.enter.self="openClassModal(item)"
            @keydown.space.self.prevent="openClassModal(item)"
          >
            <div class="team-card-header">
              <div class="class-card-identity">
                <span
                  class="court-badge-num badge-no-shrink"
                  :class="`court-${item.court?.number ?? 1}`"
                >
                  Q{{ item.court?.number }}
                </span>
                <div class="class-identity-text">
                  <h3 class="class-card-title-row">
                    <span>{{ item.court?.name }}</span>
                    <span class="title-dot" aria-hidden="true">·</span>
                    <span class="time-range-nowrap">
                      {{ item.startTime }} – {{ item.endTime }}
                    </span>
                  </h3>
                  <div class="class-date-sub">
                    {{ formatDateLongPtBR(item.date) }}
                  </div>
                </div>
              </div>

              <Tag
                :value="getStatusMeta(item.status).label"
                :severity="getStatusMeta(item.status).severity"
                class="badge-no-shrink"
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

            <div
              v-if="item.status === 'cancelled'"
              class="cancel-reason-banner"
            >
              <i class="pi pi-ban" aria-hidden="true" />
              <span>
                <strong>Aula cancelada</strong>
                <template v-if="item.cancellationReason">
                  — {{ item.cancellationReason }}
                </template>
              </span>
            </div>

            <div class="class-details-list">
              <div class="class-detail-row">
                <i class="pi pi-users icon-ocean" aria-hidden="true" />
                <span class="tabular-nums">
                  <strong>
                    {{ item.students?.length ?? 0 }} /
                    {{ item.maxStudents || MAX_STUDENTS_PER_CLASS }}
                  </strong>
                  alunos inscritos
                </span>
              </div>
              <div v-if="item.coachName" class="class-detail-row">
                <i class="pi pi-user icon-muted" aria-hidden="true" />
                <span>{{ item.coachName }}</span>
              </div>
              <div v-if="item.notes" class="class-notes">
                {{ item.notes }}
              </div>
            </div>

            <div class="team-card-footer">
              <span class="duration-label">Duração: 1h</span>
              <Button
                label="Ver detalhes"
                icon="pi pi-eye"
                severity="secondary"
                text
                size="small"
                @click.stop="openClassModal(item)"
              />
            </div>
          </article>
        </div>
      </div>

      <!-- Waitlisted Classes -->
      <div v-if="waitlistedClasses.length > 0">
        <h2 class="section-heading">
          Na Fila de Espera ({{ waitlistedClasses.length }})
        </h2>
        <div class="teams-grid">
          <article
            v-for="item in waitlistedClasses"
            :key="`wl-${item._id}`"
            class="team-card student-day-card waitlist-card"
            role="button"
            tabindex="0"
            :aria-label="`Ver detalhes da aula na fila de espera ${item.court?.name || ''} das ${item.startTime} às ${item.endTime}`"
            @click="openClassModal(item)"
            @keydown.enter.self="openClassModal(item)"
            @keydown.space.self.prevent="openClassModal(item)"
          >
            <div class="team-card-header">
              <div class="class-card-identity">
                <span
                  class="court-badge-num badge-no-shrink"
                  :class="`court-${item.court?.number ?? 1}`"
                >
                  Q{{ item.court?.number }}
                </span>
                <div class="class-identity-text">
                  <h3 class="class-card-title-row">
                    <span>{{ item.court?.name }}</span>
                    <span class="title-dot" aria-hidden="true">·</span>
                    <span class="time-range-nowrap">
                      {{ item.startTime }} – {{ item.endTime }}
                    </span>
                  </h3>
                  <div class="class-date-sub">
                    {{ formatDateLongPtBR(item.date) }}
                  </div>
                </div>
              </div>

              <span
                v-if="getMyWaitlistEntry(item)"
                class="waitlist-count-pill tabular-nums badge-no-shrink"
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
                <i class="pi pi-clock icon-amber" aria-hidden="true" />
                Aplicação registrada em
                <strong class="tabular-nums">
                  {{
                    getMyWaitlistEntry(item)
                      ? formatDateTimePtBR(getMyWaitlistEntry(item)!.joinedAt)
                      : '—'
                  }}
                </strong>
              </div>
              <div class="waitlist-hint">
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
                @click.stop="openClassModal(item)"
              />
              <Button
                label="Sair da fila"
                icon="pi pi-times"
                severity="warn"
                outlined
                size="small"
                @click.stop="handleLeaveWaitlist(item)"
              />
            </div>
          </article>
        </div>
      </div>
    </div>

    <StudentClassModal
      v-model:visible="studentModalVisible"
      :booking="selectedBooking"
      @updated="fetchMyClasses"
    />
  </section>
</template>

<style scoped>
.schedule-link {
  text-decoration: none;
}

.classes-sections {
  display: flex;
  flex-direction: column;
  gap: 1.75rem;
}

.section-heading {
  font-size: 1.1rem;
  margin-bottom: 0.85rem;
}

.badge-no-shrink {
  flex-shrink: 0;
}

.class-identity-text {
  min-width: 0;
}

.title-dot {
  color: var(--ink-400);
}

.class-date-sub {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.class-details-list {
  display: flex;
  flex-direction: column;
  gap: 0.35rem;
  font-size: 0.84rem;
  color: var(--ink-700);
}

.class-detail-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.icon-ocean {
  color: var(--ocean-500);
}

.icon-muted {
  color: var(--ink-400);
}

.icon-amber {
  color: #b55200;
  margin-right: 0.35rem;
}

.class-notes {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.duration-label {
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

.waitlist-hint {
  font-size: 0.78rem;
  color: var(--ink-500);
  margin-top: 0.25rem;
}
</style>
