<script setup lang="ts">
import { onMounted, ref, watch } from 'vue';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import {
  bookingsApi,
  courtsApi,
  extractErrorMessage,
} from '../services/api';
import type { Court, CourtOccupancyStat } from '../types';
import { formatDateISO } from '../utils/date';
import CourtEditModal from '../components/CourtEditModal.vue';
import { useBookingModal } from '../composables/useBookingModal';

const toast = useToast();
const { state: modalState, openCreate: openBookingModal } = useBookingModal();

const courts = ref<Court[]>([]);
const occupancyMap = ref<Record<string, CourtOccupancyStat>>({});
const loading = ref(true);

const editModalVisible = ref(false);
const selectedCourt = ref<Court | null>(null);

async function fetchCourts() {
  loading.value = true;
  try {
    const today = formatDateISO(new Date());
    const [courtList, stats] = await Promise.all([
      courtsApi.list(),
      bookingsApi.getStats(today),
    ]);
    courts.value = courtList;
    const map: Record<string, CourtOccupancyStat> = {};
    for (const item of stats.courtsOccupancy) {
      map[item.courtId] = item;
    }
    occupancyMap.value = map;
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao carregar quadras',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    loading.value = false;
  }
}

function openEditCourt(court: Court) {
  selectedCourt.value = court;
  editModalVisible.value = true;
}

async function toggleMaintenance(court: Court) {
  const nextStatus =
    court.status === 'available' ? 'maintenance' : 'available';
  try {
    await courtsApi.update(court._id, {
      status: nextStatus,
      maintenanceNote:
        nextStatus === 'maintenance'
          ? 'Manutenção preventiva da areia e rede'
          : '',
    });
    toast.add({
      severity: nextStatus === 'available' ? 'success' : 'warn',
      summary:
        nextStatus === 'available'
          ? 'Quadra liberada'
          : 'Quadra em manutenção',
      detail: `${court.name} agora está ${nextStatus === 'available' ? 'disponível' : 'bloqueada para manutenção'}.`,
      life: 3200,
    });
    fetchCourts();
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao atualizar status',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  }
}

watch(
  () => modalState.refreshCounter,
  () => {
    fetchCourts();
  },
);

onMounted(() => {
  fetchCourts();
});
</script>

<template>
  <section>
    <div class="page-header">
      <div>
        <h1 class="page-title">Nossas 2 Quadras</h1>
        <p class="page-subtitle">
          Gerencie horários de funcionamento, especificações e bloqueios de
          manutenção das quadras de areia.
        </p>
      </div>
    </div>

    <div v-if="loading" class="courts-grid">
      <Skeleton height="24rem" borderRadius="16px" />
      <Skeleton height="24rem" borderRadius="16px" />
    </div>

    <div v-else class="courts-grid">
      <article v-for="court in courts" :key="court._id" class="court-card">
        <div class="court-card-banner" :class="`court-${court.number}`">
          <div>
            <div
              style="
                font-size: 0.76rem;
                text-transform: uppercase;
                letter-spacing: 0.08em;
                opacity: 0.88;
                font-weight: 700;
              "
            >
              Quadra Oficial 0{{ court.number }}
            </div>
            <h2 style="color: #fff; font-size: 1.35rem; margin-top: 0.25rem">
              {{ court.name }}
            </h2>
          </div>

          <Tag
            :value="
              court.status === 'available' ? 'Disponível' : 'Em Manutenção'
            "
            :severity="court.status === 'available' ? 'success' : 'warn'"
          />
        </div>

        <div class="court-card-body">
          <p style="margin: 0; color: var(--ink-700); line-height: 1.55">
            {{ court.description }}
          </p>

          <div
            v-if="court.status === 'maintenance'"
            style="
              padding: 0.75rem 1rem;
              border-radius: 10px;
              background: #fff7eb;
              border: 1px solid #f0cfa0;
              color: #8a5210;
              font-size: 0.85rem;
              display: flex;
              align-items: center;
              gap: 0.55rem;
            "
          >
            <i class="pi pi-wrench" />
            <span>
              <strong>Manutenção:</strong>
              {{ court.maintenanceNote || 'Sem observação registrada.' }}
            </span>
          </div>

          <div class="court-specs-grid">
            <div class="court-spec-item">
              <i class="pi pi-clock" style="color: var(--ocean-500)" />
              <div>
                <span class="court-spec-label">Funcionamento</span>
                <span class="court-spec-value tabular-nums">
                  {{ court.openTime }} às {{ court.closeTime }}
                </span>
              </div>
            </div>

            <div class="court-spec-item">
              <i class="pi pi-sun" style="color: var(--sun-500)" />
              <div>
                <span class="court-spec-label">Piso / Superfície</span>
                <span class="court-spec-value">{{ court.surface }}</span>
              </div>
            </div>

            <div class="court-spec-item">
              <i class="pi pi-bolt" style="color: var(--sun-500)" />
              <div>
                <span class="court-spec-label">Iluminação</span>
                <span class="court-spec-value">
                  {{ court.hasLighting ? 'LED Noturno' : 'Apenas diurna' }}
                </span>
              </div>
            </div>

            <div class="court-spec-item">
              <i class="pi pi-shield" style="color: var(--ocean-500)" />
              <div>
                <span class="court-spec-label">Ambiente</span>
                <span class="court-spec-value">
                  {{ court.isCovered ? 'Quadra Coberta' : 'Ao ar livre' }}
                </span>
              </div>
            </div>
          </div>

          <div
            v-if="occupancyMap[court._id]"
            style="
              background: var(--sand-50);
              border: 1px solid var(--border);
              border-radius: 12px;
              padding: 0.85rem 1rem;
            "
          >
            <div
              style="
                display: flex;
                justify-content: space-between;
                margin-bottom: 0.45rem;
                font-size: 0.84rem;
              "
            >
              <span style="font-weight: 600; color: var(--ink-700)">
                Ocupação de hoje
              </span>
              <span class="tabular-nums" style="font-weight: 700">
                {{ occupancyMap[court._id].occupancyRate }}% ·
                {{ occupancyMap[court._id].bookingsCount }}
                {{ occupancyMap[court._id].bookingsCount === 1 ? 'aula' : 'aulas' }}
                ({{ occupancyMap[court._id].enrolledStudentsCount }} alunos)
              </span>
            </div>
            <div class="occupancy-track">
              <div
                class="occupancy-fill"
                :style="{
                  width: `${occupancyMap[court._id].occupancyRate}%`,
                }"
              />
            </div>
          </div>

          <div
            style="
              margin-top: auto;
              padding-top: 0.85rem;
              border-top: 1px solid var(--border);
              display: flex;
              align-items: center;
              justify-content: space-between;
              gap: 0.5rem;
              flex-wrap: wrap;
            "
          >
            <Button
              label="Agendar Aula"
              icon="pi pi-calendar-plus"
              size="small"
              :disabled="court.status === 'maintenance'"
              @click="openBookingModal({ courtId: court._id })"
            />

            <div style="display: flex; gap: 0.4rem">
              <Button
                :label="
                  court.status === 'available' ? 'Manutenção' : 'Liberar Quadra'
                "
                :icon="
                  court.status === 'available' ? 'pi pi-wrench' : 'pi pi-check'
                "
                :severity="
                  court.status === 'available' ? 'warn' : 'success'
                "
                outlined
                size="small"
                @click="toggleMaintenance(court)"
              />
              <Button
                label="Configurar"
                icon="pi pi-cog"
                severity="secondary"
                outlined
                size="small"
                @click="openEditCourt(court)"
              />
            </div>
          </div>
        </div>
      </article>
    </div>

    <CourtEditModal
      v-model:visible="editModalVisible"
      :court="selectedCourt"
      @saved="fetchCourts"
    />
  </section>
</template>
