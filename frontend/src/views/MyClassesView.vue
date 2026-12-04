<script setup lang="ts">
import { computed, onMounted, ref } from 'vue';
import { RouterLink } from 'vue-router';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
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

const toast = useToast();
const confirm = useConfirm();
const { studentId } = useAuth();

const classes = ref<Booking[]>([]);
const loading = ref(true);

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

function confirmCheckOut(booking: Booking) {
  confirm.require({
    message: `Deseja cancelar sua vaga na aula da ${booking.court?.name} (${booking.startTime}–${booking.endTime})? Se houver alguém na fila de espera, a vaga será repassada automaticamente.`,
    header: 'Cancelar Vaga',
    icon: 'pi pi-exclamation-triangle',
    rejectProps: {
      label: 'Manter vaga',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Cancelar vaga',
      severity: 'danger',
    },
    accept: async () => {
      try {
        await bookingsApi.checkOut(booking._id);
        toast.add({
          severity: 'info',
          summary: 'Vaga liberada',
          detail: 'Você saiu desta aula.',
          life: 3000,
        });
        fetchMyClasses();
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao cancelar vaga',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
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
      <RouterLink to="/" style="text-decoration: none">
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
        <RouterLink to="/" style="text-decoration: none">
          <Button
            label="Escolher um horário"
            icon="pi pi-calendar"
            size="small"
          />
        </RouterLink>
      </div>
    </div>

    <div v-else style="display: flex; flex-direction: column; gap: 1.75rem">
      <!-- Enrolled Classes -->
      <div v-if="enrolledClasses.length > 0">
        <h2 style="font-size: 1.1rem; margin-bottom: 0.85rem">
          Vagas Reservadas ({{ enrolledClasses.length }})
        </h2>
        <div class="teams-grid">
          <article
            v-for="item in enrolledClasses"
            :key="item._id"
            class="team-card"
            :class="{ 'is-cancelled-card': item.status === 'cancelled' }"
          >
            <div class="team-card-header">
              <div style="display: flex; align-items: center; gap: 0.65rem">
                <span
                  class="court-badge-num"
                  :class="`court-${item.court?.number ?? 1}`"
                >
                  Q{{ item.court?.number }}
                </span>
                <div>
                  <div
                    style="
                      display: flex;
                      align-items: center;
                      gap: 0.45rem;
                      flex-wrap: wrap;
                    "
                  >
                    <h3 style="font-size: 1rem; font-weight: 800">
                      {{ item.court?.name }} ·
                      <span class="tabular-nums">
                        {{ item.startTime }} – {{ item.endTime }}
                      </span>
                    </h3>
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
                  <div style="font-size: 0.78rem; color: var(--ink-500)">
                    {{ formatDateLongPtBR(item.date) }}
                  </div>
                </div>
              </div>

              <Tag
                :value="getStatusMeta(item.status).label"
                :severity="getStatusMeta(item.status).severity"
              />
            </div>

            <div
              v-if="item.status === 'cancelled'"
              class="cancel-reason-banner"
            >
              <i class="pi pi-ban" />
              <span>
                <strong>Aula cancelada</strong>
                <template v-if="item.cancellationReason">
                  — {{ item.cancellationReason }}
                </template>
              </span>
            </div>

            <div
              style="
                display: flex;
                flex-direction: column;
                gap: 0.35rem;
                font-size: 0.84rem;
                color: var(--ink-700);
              "
            >
              <div style="display: flex; align-items: center; gap: 0.5rem">
                <i class="pi pi-users" style="color: var(--ocean-500)" />
                <span class="tabular-nums">
                  <strong>
                    {{ item.students?.length ?? 0 }} /
                    {{ item.maxStudents || MAX_STUDENTS_PER_CLASS }}
                  </strong>
                  alunos inscritos
                </span>
              </div>
              <div
                v-if="item.coachName"
                style="display: flex; align-items: center; gap: 0.5rem"
              >
                <i class="pi pi-user" style="color: var(--ink-400)" />
                <span>{{ item.coachName }}</span>
              </div>
              <div
                v-if="item.notes"
                style="font-size: 0.8rem; color: var(--ink-500)"
              >
                {{ item.notes }}
              </div>
            </div>

            <div class="team-card-footer">
              <span style="font-size: 0.78rem; color: var(--ink-500)">
                Duração: 1h
              </span>
              <Button
                v-if="item.status === 'confirmed' || item.status === 'pending'"
                label="Cancelar vaga"
                icon="pi pi-times"
                severity="danger"
                outlined
                size="small"
                @click="confirmCheckOut(item)"
              />
            </div>
          </article>
        </div>
      </div>

      <!-- Waitlisted Classes -->
      <div v-if="waitlistedClasses.length > 0">
        <h2 style="font-size: 1.1rem; margin-bottom: 0.85rem">
          Na Fila de Espera ({{ waitlistedClasses.length }})
        </h2>
        <div class="teams-grid">
          <article
            v-for="item in waitlistedClasses"
            :key="`wl-${item._id}`"
            class="team-card"
            style="border-color: #f5c68a; background: #fffdf9"
          >
            <div class="team-card-header">
              <div style="display: flex; align-items: center; gap: 0.65rem">
                <span
                  class="court-badge-num"
                  :class="`court-${item.court?.number ?? 1}`"
                >
                  Q{{ item.court?.number }}
                </span>
                <div>
                  <div
                    style="
                      display: flex;
                      align-items: center;
                      gap: 0.45rem;
                      flex-wrap: wrap;
                    "
                  >
                    <h3 style="font-size: 1rem; font-weight: 800">
                      {{ item.court?.name }} ·
                      <span class="tabular-nums">
                        {{ item.startTime }} – {{ item.endTime }}
                      </span>
                    </h3>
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
                  <div style="font-size: 0.78rem; color: var(--ink-500)">
                    {{ formatDateLongPtBR(item.date) }}
                  </div>
                </div>
              </div>

              <span
                v-if="getMyWaitlistEntry(item)"
                class="waitlist-count-pill tabular-nums"
              >
                {{ getMyWaitlistEntry(item)?.position }}º na fila
              </span>
            </div>

            <div style="font-size: 0.82rem; color: var(--ink-700)">
              <div>
                <i class="pi pi-clock" style="color: #b55200; margin-right: 0.35rem" />
                Aplicação registrada em
                <strong class="tabular-nums">
                  {{
                    getMyWaitlistEntry(item)
                      ? formatDateTimePtBR(getMyWaitlistEntry(item)!.joinedAt)
                      : '—'
                  }}
                </strong>
              </div>
              <div style="font-size: 0.78rem; color: var(--ink-500); margin-top: 0.25rem">
                Se abrir uma vaga, você entra automaticamente e recebe um e-mail
                de confirmação.
              </div>
            </div>

            <div class="team-card-footer">
              <span class="tabular-nums" style="font-size: 0.78rem; color: var(--ink-500)">
                {{ item.students?.length ?? 0 }} /
                {{ item.maxStudents || MAX_STUDENTS_PER_CLASS }} inscritos
              </span>
              <Button
                label="Sair da fila"
                icon="pi pi-times"
                severity="warn"
                outlined
                size="small"
                @click="handleLeaveWaitlist(item)"
              />
            </div>
          </article>
        </div>
      </div>
    </div>
  </section>
</template>
