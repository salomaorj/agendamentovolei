<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import DataTable from 'primevue/datatable';
import Column from 'primevue/column';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import type {
  StudentRegistrationLogItem,
  StudentRegistrationSource,
} from '../../types';
import {
  formatBrasiliaDateTimeFull,
  getClassLevelStyle,
} from '../../utils/date';

const { logs, loading } = defineProps<{
  logs: StudentRegistrationLogItem[];
  loading: boolean;
}>();

const emit = defineEmits<{
  refresh: [];
}>();

const searchTerm = shallowRef('');
const filterSource = shallowRef<StudentRegistrationSource | null>(null);
const tableFirst = shallowRef(0);

const sourceOptions: { label: string; value: StudentRegistrationSource }[] = [
  { label: 'Site (E-mail/Senha)', value: 'site_email' },
  { label: 'Google', value: 'site_google' },
  { label: 'Cadastrado pelo Admin', value: 'admin' },
];

function getSourceMeta(source: StudentRegistrationSource): {
  label: string;
  severity: 'success' | 'info' | 'secondary';
  icon: string;
} {
  switch (source) {
    case 'site_google':
      return { label: 'Google', severity: 'info', icon: 'pi pi-google' };
    case 'site_email':
      return {
        label: 'Site (E-mail)',
        severity: 'success',
        icon: 'pi pi-envelope',
      };
    case 'admin':
      return {
        label: 'Admin',
        severity: 'secondary',
        icon: 'pi pi-user-edit',
      };
  }
}

const siteCount = computed(
  () =>
    logs.filter(
      (item) => item.source === 'site_email' || item.source === 'site_google',
    ).length,
);

const adminCount = computed(
  () => logs.filter((item) => item.source === 'admin').length,
);

const filteredLogs = computed(() => {
  const q = searchTerm.value.trim().toLowerCase();
  const source = filterSource.value;
  return logs.filter((item) => {
    if (source && item.source !== source) return false;
    if (!q) return true;
    return (
      item.studentName.toLowerCase().includes(q) ||
      item.email.toLowerCase().includes(q) ||
      item.phone.toLowerCase().includes(q) ||
      item.level.toLowerCase().includes(q)
    );
  });
});

watch([searchTerm, filterSource], () => {
  tableFirst.value = 0;
});

function clearFilters() {
  searchTerm.value = '';
  filterSource.value = null;
}
</script>

<template>
  <div class="registration-logs-panel">
    <div class="logs-summary-strip">
      <div class="logs-summary-card">
        <span class="logs-summary-label">Total no histórico</span>
        <strong class="logs-summary-value tabular-nums">
          {{ logs.length }}
        </strong>
      </div>
      <div class="logs-summary-card">
        <span class="logs-summary-label">Cadastros pelo site</span>
        <strong class="logs-summary-value tabular-nums">
          {{ siteCount }}
        </strong>
      </div>
      <div class="logs-summary-card">
        <span class="logs-summary-label">Cadastrados pelo Admin</span>
        <strong class="logs-summary-value tabular-nums">
          {{ adminCount }}
        </strong>
      </div>
    </div>

    <div class="surface-card">
      <div class="filter-bar">
        <InputText
          id="registration-logs-search"
          v-model="searchTerm"
          aria-label="Buscar no log por nome, e-mail, telefone ou nível"
          placeholder="Buscar por nome, e-mail, telefone ou nível…"
          class="logs-search-input"
        />

        <Select
          id="registration-logs-source"
          v-model="filterSource"
          :options="sourceOptions"
          option-label="label"
          option-value="value"
          aria-label="Filtrar por origem do cadastro"
          placeholder="Todas as origens"
          show-clear
          class="logs-source-select"
        />

        <Button
          v-if="searchTerm || filterSource"
          label="Limpar"
          icon="pi pi-filter-slash"
          severity="secondary"
          text
          @click="clearFilters"
        />

        <Button
          id="btn-refresh-registration-logs"
          icon="pi pi-refresh"
          severity="secondary"
          outlined
          aria-label="Atualizar log de cadastros"
          v-tooltip.top="'Atualizar log de cadastros'"
          :loading="loading"
          @click="emit('refresh')"
        />
      </div>

      <DataTable
        v-model:first="tableFirst"
        :value="filteredLogs"
        :loading="loading"
        paginator
        :rows="15"
        :rows-per-page-options="[15, 30, 50]"
        striped-rows
        responsive-layout="scroll"
      >
        <template #empty>
          <div class="empty-state">
            <i class="pi pi-history" aria-hidden="true" />
            <div>Nenhum registro de cadastro encontrado para os filtros.</div>
          </div>
        </template>

        <Column header="Data / Hora" sortable sort-field="registeredAt">
          <template #body="{ data }">
            <span class="tabular-nums log-date">
              {{ formatBrasiliaDateTimeFull(data.registeredAt) }}
            </span>
          </template>
        </Column>

        <Column header="Aluno" sortable sort-field="studentName">
          <template #body="{ data }">
            <div class="log-student-cell">
              <span class="log-student-name">{{ data.studentName }}</span>
              <Tag
                v-if="!data.studentExists"
                value="Cadastro removido"
                severity="secondary"
              />
            </div>
          </template>
        </Column>

        <Column header="Contato">
          <template #body="{ data }">
            <div class="log-contact-cell">
              <span v-if="data.email" class="log-contact-email">
                {{ data.email }}
              </span>
              <span v-if="data.phone" class="log-contact-phone tabular-nums">
                {{ data.phone }}
              </span>
              <span v-if="!data.email && !data.phone" class="muted-dash">—</span>
            </div>
          </template>
        </Column>

        <Column header="Nível &amp; Sexo">
          <template #body="{ data }">
            <div class="log-level-cell">
              <span
                class="level-pill"
                :style="getClassLevelStyle(data.level)"
              >
                {{ data.level }}
              </span>
              <span v-if="data.gender" class="log-gender-text">
                {{ data.gender }}
              </span>
            </div>
          </template>
        </Column>

        <Column header="Origem" sortable sort-field="source">
          <template #body="{ data }">
            <Tag
              :value="getSourceMeta(data.source).label"
              :severity="getSourceMeta(data.source).severity"
              :icon="getSourceMeta(data.source).icon"
            />
          </template>
        </Column>
      </DataTable>
    </div>
  </div>
</template>

<style scoped>
.registration-logs-panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.logs-summary-strip {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(170px, 1fr));
  gap: 0.75rem;
}

.logs-summary-card {
  background: var(--surface, #fff);
  border: 1px solid var(--border);
  border-radius: 12px;
  padding: 0.85rem 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
}

.logs-summary-label {
  font-size: 0.78rem;
  color: var(--ink-500);
  font-weight: 600;
}

.logs-summary-value {
  font-size: 1.35rem;
  color: var(--ink-900);
  line-height: 1.2;
}

.logs-search-input {
  min-width: 240px;
  flex: 1;
}

.logs-source-select {
  min-width: 205px;
}

.log-date {
  font-size: 0.84rem;
  font-weight: 600;
  white-space: nowrap;
}

.log-student-cell {
  display: flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.log-student-name {
  font-weight: 600;
  color: var(--ink-900);
}

.log-contact-cell {
  display: flex;
  flex-direction: column;
  gap: 0.15rem;
  font-size: 0.82rem;
}

.log-contact-email {
  color: var(--ink-700);
}

.log-contact-phone {
  color: var(--ink-500);
}

.log-level-cell {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
}

.log-gender-text {
  font-size: 0.78rem;
  color: var(--ink-500);
}

.muted-dash {
  color: var(--ink-400);
}
</style>
