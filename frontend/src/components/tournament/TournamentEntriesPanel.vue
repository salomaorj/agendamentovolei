<script setup lang="ts">
import { computed, shallowRef, watch } from 'vue';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import {
  extractErrorMessage,
  isRequestCanceled,
  tournamentsApi,
} from '../../services/api';
import type {
  AdminEnrollPlayerPayload,
  AuthUser,
  EligiblePartnerOption,
  StudentGender,
  StudentLevel,
  TournamentCategory,
  TournamentEntry,
  TournamentGuest,
  TournamentPlayerSource,
} from '../../types';
import { getClassLevelStyle } from '../../utils/date';

const {
  category,
  isAdmin,
  isStudent,
  currentStudent,
  guestsRefreshKey,
  busy,
} = defineProps<{
  category: TournamentCategory;
  isAdmin: boolean;
  isStudent: boolean;
  currentStudent: AuthUser['student'] | null;
  guestsRefreshKey: number;
  busy: boolean;
}>();

const emit = defineEmits<{
  updated: [category: TournamentCategory];
  drawGroups: [];
  openGuests: [];
}>();

interface PoolOption {
  key: string;
  source: TournamentPlayerSource;
  refId: string;
  name: string;
  gender: StudentGender | null;
  level: StudentLevel;
  label: string;
}

const toast = useToast();
const confirm = useConfirm();

const loadingPool = shallowRef(false);
const submitting = shallowRef(false);
const partners = shallowRef<EligiblePartnerOption[]>([]);
const guests = shallowRef<TournamentGuest[]>([]);

const selectedPartnerId = shallowRef<string | null>(null);
const adminPlayerAKey = shallowRef<string | null>(null);
const adminPlayerBKey = shallowRef<string | null>(null);

const isRegistrationStage = computed(() => category.status === 'registration');
const isFull = computed(() => category.entries.length >= category.maxEntries);
const isKob = computed(() => category.format === 'king_of_the_beach');
const isMixed = computed(() => category.format === 'doubles_mixed');

const myEntry = computed<TournamentEntry | null>(
  () => category.entries.find((e) => e.isMine) ?? null,
);

const studentEligibilityIssue = computed<string | null>(() => {
  if (!isStudent || !currentStudent) return null;
  if (!currentStudent.gender) {
    return 'Informe seu sexo no menu "Meu Perfil" (canto superior direito) antes de se inscrever no torneio.';
  }
  if (
    (category.format === 'doubles_male' || isKob.value) &&
    currentStudent.gender !== 'Masculino'
  ) {
    return 'Esta categoria é exclusiva para participantes do sexo Masculino.';
  }
  return null;
});

const enrolledKeys = computed(
  () =>
    new Set(
      category.entries.flatMap((e) =>
        e.players.map((p) => `${p.source}:${p.refId}`),
      ),
    ),
);

const adminPool = computed<PoolOption[]>(() => {
  const fromStudents: PoolOption[] = partners.value
    .filter((s) => Boolean(s.gender))
    .map((s) => ({
      key: `student:${s._id}`,
      source: 'student',
      refId: s._id,
      name: s.name,
      gender: s.gender,
      level: s.level,
      label: `[Aluno] ${s.name} · ${s.level}`,
    }));

  const fromGuests: PoolOption[] = guests.value.map((g) => ({
    key: `guest:${g._id}`,
    source: 'guest',
    refId: g._id,
    name: g.name,
    gender: g.gender,
    level: g.level,
    label: `[Convidado] ${g.name} · ${g.level}`,
  }));

  return [...fromStudents, ...fromGuests]
    .filter((opt) => !enrolledKeys.value.has(opt.key))
    .sort((a, b) => a.name.localeCompare(b.name, 'pt-BR'));
});

const adminMaleOptions = computed(() =>
  adminPool.value.filter(
    (opt) => opt.gender === 'Masculino' && opt.key !== adminPlayerBKey.value,
  ),
);

const adminMaleSecondOptions = computed(() =>
  adminPool.value.filter(
    (opt) => opt.gender === 'Masculino' && opt.key !== adminPlayerAKey.value,
  ),
);

const adminFemaleOptions = computed(() =>
  adminPool.value.filter((opt) => opt.gender === 'Feminino'),
);

const partnerSelectOptions = computed(() =>
  partners.value.map((p) => ({
    ...p,
    label: `${p.name} · ${p.level}`,
  })),
);

watch(
  () =>
    [
      category._id,
      category.entries.length,
      category.status,
      isAdmin,
      isStudent,
      guestsRefreshKey,
    ] as const,
  async (
    [catId, _len, status, adminFlag, studentFlag],
    _prev,
    onCleanup,
  ) => {
    selectedPartnerId.value = null;
    adminPlayerAKey.value = null;
    adminPlayerBKey.value = null;

    if (status !== 'registration' || (!adminFlag && !studentFlag)) {
      partners.value = [];
      guests.value = [];
      return;
    }

    const controller = new AbortController();
    let active = true;
    onCleanup(() => {
      active = false;
      controller.abort();
    });

    loadingPool.value = true;
    try {
      const [partnerList, guestList] = await Promise.all([
        tournamentsApi.listEligiblePartners(catId, controller.signal),
        adminFlag
          ? tournamentsApi.listGuests(controller.signal)
          : Promise.resolve([]),
      ]);
      if (!active) return;
      partners.value = partnerList;
      guests.value = guestList;
    } catch (err) {
      if (!active || isRequestCanceled(err)) return;
      toast.add({
        severity: 'error',
        summary: 'Erro ao carregar participantes',
        detail: extractErrorMessage(err),
        life: 3500,
      });
    } finally {
      if (active) loadingPool.value = false;
    }
  },
  { immediate: true },
);

async function handleSelfEnroll() {
  if (submitting.value) return;
  if (!isKob.value && !selectedPartnerId.value) {
    toast.add({
      severity: 'warn',
      summary: 'Selecione sua dupla',
      detail: 'Escolha o(a) parceiro(a) para concluir a inscrição.',
      life: 3000,
    });
    return;
  }

  submitting.value = true;
  try {
    const updated = await tournamentsApi.selfEnroll(
      category._id,
      isKob.value ? undefined : (selectedPartnerId.value ?? undefined),
    );
    emit('updated', updated);
    selectedPartnerId.value = null;
    toast.add({
      severity: 'success',
      summary: 'Inscrição confirmada!',
      detail: `Você foi inscrito(a) em "${category.name}".`,
      life: 3200,
    });
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Não foi possível inscrever',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    submitting.value = false;
  }
}

function confirmSelfWithdraw() {
  confirm.require({
    message: `Deseja cancelar sua inscrição em "${category.name}"?`,
    header: 'Cancelar Inscrição',
    icon: 'pi pi-exclamation-triangle',
    rejectProps: {
      label: 'Voltar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Cancelar inscrição',
      severity: 'danger',
    },
    accept: async () => {
      submitting.value = true;
      try {
        const updated = await tournamentsApi.selfWithdraw(category._id);
        emit('updated', updated);
        toast.add({
          severity: 'info',
          summary: 'Inscrição cancelada',
          detail: 'Sua vaga foi liberada.',
          life: 2800,
        });
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao cancelar',
          detail: extractErrorMessage(err),
          life: 3800,
        });
      } finally {
        submitting.value = false;
      }
    },
  });
}

function parsePoolKey(key: string): AdminEnrollPlayerPayload {
  const [source, refId] = key.split(':');
  return {
    source: source as TournamentPlayerSource,
    refId,
  };
}

async function handleAdminAddEntry() {
  if (submitting.value) return;
  if (!adminPlayerAKey.value || (!isKob.value && !adminPlayerBKey.value)) {
    toast.add({
      severity: 'warn',
      summary: 'Dados incompletos',
      detail: isKob.value
        ? 'Selecione o jogador para inscrever.'
        : 'Selecione os dois participantes da dupla.',
      life: 3000,
    });
    return;
  }

  const players: AdminEnrollPlayerPayload[] = [
    parsePoolKey(adminPlayerAKey.value),
  ];
  if (!isKob.value && adminPlayerBKey.value) {
    players.push(parsePoolKey(adminPlayerBKey.value));
  }

  submitting.value = true;
  try {
    const updated = await tournamentsApi.adminAddEntry(category._id, players);
    emit('updated', updated);
    adminPlayerAKey.value = null;
    adminPlayerBKey.value = null;
    toast.add({
      severity: 'success',
      summary: 'Inscrição adicionada',
      detail: 'Participante(s) incluído(s) na categoria.',
      life: 2800,
    });
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro na inscrição',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    submitting.value = false;
  }
}

function confirmAdminRemove(entry: TournamentEntry) {
  confirm.require({
    message: `Remover "${entry.displayName}" desta categoria?`,
    header: 'Remover Inscrição',
    icon: 'pi pi-trash',
    rejectProps: {
      label: 'Cancelar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Remover',
      severity: 'danger',
    },
    accept: async () => {
      submitting.value = true;
      try {
        const updated = await tournamentsApi.adminRemoveEntry(
          category._id,
          entry.id,
        );
        emit('updated', updated);
        toast.add({
          severity: 'info',
          summary: 'Inscrição removida',
          detail: `"${entry.displayName}" removido(a).`,
          life: 2600,
        });
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao remover',
          detail: extractErrorMessage(err),
          life: 3800,
        });
      } finally {
        submitting.value = false;
      }
    },
  });
}
</script>

<template>
  <div class="entries-panel">
    <!-- Student Self-Enrollment Box -->
    <div v-if="isStudent && isRegistrationStage" class="surface-card enroll-card">
      <div class="enroll-card-header">
        <i class="pi pi-user-plus enroll-card-icon" aria-hidden="true" />
        <div>
          <h3 class="enroll-card-title">Minha Inscrição</h3>
          <p class="enroll-card-sub">
            {{
              isKob
                ? 'Inscrição individual no Rei da Praia Masculino.'
                : isMixed
                  ? 'Duplas Mistas exigem obrigatoriamente 1 participante Masculino e 1 Feminino.'
                  : 'Duplas Masculinas exigem 2 participantes do sexo Masculino.'
            }}
          </p>
        </div>
      </div>

      <template v-if="myEntry">
        <Message severity="success" :closable="false">
          Você está inscrito(a) como <strong>{{ myEntry.displayName }}</strong>.
        </Message>
        <div class="enroll-actions-end">
          <Button
            type="button"
            label="Cancelar minha inscrição"
            icon="pi pi-times"
            severity="danger"
            outlined
            size="small"
            :loading="submitting"
            @click="confirmSelfWithdraw"
          />
        </div>
      </template>

      <Message
        v-else-if="!category.registrationOpen"
        severity="warn"
        :closable="false"
      >
        As inscrições pelo site estão fechadas para esta categoria.
      </Message>

      <Message v-else-if="isFull" severity="warn" :closable="false">
        Esta categoria atingiu o limite máximo de {{ category.maxEntries }}
        inscrições.
      </Message>

      <Message
        v-else-if="studentEligibilityIssue"
        severity="warn"
        :closable="false"
      >
        {{ studentEligibilityIssue }}
      </Message>

      <div v-else class="self-enroll-form">
        <template v-if="!isKob">
          <div class="form-field partner-select-field">
            <label for="self-enroll-partner">
              Escolha seu(sua) parceiro(a) *
            </label>
            <Select
              label-id="self-enroll-partner"
              v-model="selectedPartnerId"
              :options="partnerSelectOptions"
              option-label="label"
              option-value="_id"
              filter
              filter-placeholder="Buscar aluno pelo nome…"
              placeholder="Selecione um aluno cadastrado…"
              :loading="loadingPool"
              empty-message="Nenhum aluno elegível disponível."
              fluid
            />
          </div>
        </template>

        <Button
          type="button"
          :label="isKob ? 'Inscrever-me agora' : 'Inscrever dupla'"
          icon="pi pi-check"
          :loading="submitting"
          :disabled="!isKob && !selectedPartnerId"
          @click="handleSelfEnroll"
        />
      </div>
    </div>

    <!-- Admin Enrollment & Draw Box -->
    <div v-if="isAdmin && isRegistrationStage" class="surface-card enroll-card">
      <div class="admin-enroll-top">
        <div class="enroll-card-header">
          <i class="pi pi-shield enroll-card-icon is-ocean" aria-hidden="true" />
          <div>
            <h3 class="enroll-card-title">Gestão de Inscrições (Admin)</h3>
            <p class="enroll-card-sub">
              Inscreva alunos da escolinha ou convidados externos do torneio.
            </p>
          </div>
        </div>

        <Button
          type="button"
          label="Cadastrar Convidado"
          icon="pi pi-id-card"
          severity="secondary"
          outlined
          size="small"
          @click="emit('openGuests')"
        />
      </div>

      <Message v-if="isFull" severity="warn" :closable="false">
        Limite de {{ category.maxEntries }} inscrições atingido.
      </Message>

      <div v-else class="admin-enroll-grid">
        <template v-if="isMixed">
          <div class="form-field">
            <label for="admin-enroll-male">Jogador Masculino *</label>
            <Select
              label-id="admin-enroll-male"
              v-model="adminPlayerAKey"
              :options="adminMaleOptions"
              option-label="label"
              option-value="key"
              filter
              filter-placeholder="Buscar participante masculino…"
              placeholder="Selecione…"
              :loading="loadingPool"
              empty-message="Nenhum participante masculino disponível."
              fluid
            />
          </div>

          <div class="form-field">
            <label for="admin-enroll-female">Jogadora Feminina *</label>
            <Select
              label-id="admin-enroll-female"
              v-model="adminPlayerBKey"
              :options="adminFemaleOptions"
              option-label="label"
              option-value="key"
              filter
              filter-placeholder="Buscar participante feminina…"
              placeholder="Selecione…"
              :loading="loadingPool"
              empty-message="Nenhuma participante feminina disponível."
              fluid
            />
          </div>
        </template>

        <template v-else-if="isKob">
          <div class="form-field">
            <label for="admin-enroll-kob">Participante Masculino *</label>
            <Select
              label-id="admin-enroll-kob"
              v-model="adminPlayerAKey"
              :options="adminMaleOptions"
              option-label="label"
              option-value="key"
              filter
              filter-placeholder="Buscar participante…"
              placeholder="Selecione…"
              :loading="loadingPool"
              empty-message="Nenhum participante masculino disponível."
              fluid
            />
          </div>
        </template>

        <template v-else>
          <div class="form-field">
            <label for="admin-enroll-m1">Jogador 1 (Masculino) *</label>
            <Select
              label-id="admin-enroll-m1"
              v-model="adminPlayerAKey"
              :options="adminMaleOptions"
              option-label="label"
              option-value="key"
              filter
              filter-placeholder="Buscar jogador 1…"
              placeholder="Selecione…"
              :loading="loadingPool"
              empty-message="Nenhum participante masculino disponível."
              fluid
            />
          </div>

          <div class="form-field">
            <label for="admin-enroll-m2">Jogador 2 (Masculino) *</label>
            <Select
              label-id="admin-enroll-m2"
              v-model="adminPlayerBKey"
              :options="adminMaleSecondOptions"
              option-label="label"
              option-value="key"
              filter
              filter-placeholder="Buscar jogador 2…"
              placeholder="Selecione…"
              :loading="loadingPool"
              empty-message="Nenhum participante masculino disponível."
              fluid
            />
          </div>
        </template>

        <div class="admin-enroll-btn-wrap">
          <Button
            type="button"
            :label="isKob ? 'Adicionar Jogador' : 'Adicionar Dupla'"
            icon="pi pi-plus"
            size="small"
            :loading="submitting"
            :disabled="!adminPlayerAKey || (!isKob && !adminPlayerBKey)"
            @click="handleAdminAddEntry"
          />
        </div>
      </div>

      <div class="draw-groups-bar">
        <span class="draw-groups-hint">
          <template v-if="category.entries.length < 4">
            Mínimo de 4 inscrições para liberar o sorteio dos grupos.
          </template>
          <template v-else>
            Tudo pronto! Os grupos serão sorteados aleatoriamente com os
            <strong class="tabular-nums">{{ category.entries.length }}</strong>
            inscritos atuais.
          </template>
        </span>
        <Button
          type="button"
          label="Sortear Grupos"
          icon="pi pi-sitemap"
          :disabled="!category.canDrawGroups || busy"
          :loading="busy"
          @click="emit('drawGroups')"
        />
      </div>
    </div>

    <!-- Public Entries List -->
    <div class="surface-card entries-list-card">
      <div class="entries-list-header">
        <div>
          <h3 class="entries-list-title">
            {{ isKob ? 'Participantes Inscritos' : 'Duplas Inscritas' }}
          </h3>
          <p class="entries-list-sub">
            <strong class="tabular-nums">{{ category.entries.length }}</strong>
            de
            <strong class="tabular-nums">{{ category.maxEntries }}</strong>
            vagas preenchidas
          </p>
        </div>

        <Tag
          :value="
            category.status === 'registration'
              ? category.registrationOpen
                ? 'Inscrições abertas'
                : 'Inscrições fechadas'
              : 'Grupos sorteados'
          "
          :severity="
            category.status === 'registration'
              ? category.registrationOpen
                ? 'success'
                : 'warn'
              : 'info'
          "
        />
      </div>

      <div v-if="category.entries.length === 0" class="empty-state">
        <i class="pi pi-users" aria-hidden="true" />
        <div>Nenhum inscrito nesta categoria ainda.</div>
      </div>

      <ul v-else class="entries-grid">
        <li
          v-for="(entry, idx) in category.entries"
          :key="entry.id"
          class="entry-card"
          :class="{ 'is-mine': entry.isMine }"
        >
          <div class="entry-top">
            <div class="entry-title-group">
              <span class="entry-index tabular-nums">{{ idx + 1 }}.</span>
              <span class="entry-name">{{ entry.displayName }}</span>
            </div>

            <div class="entry-top-actions">
              <Tag v-if="entry.isMine" value="Você" severity="success" />
              <Button
                v-if="isAdmin && isRegistrationStage"
                type="button"
                icon="pi pi-trash"
                severity="danger"
                text
                rounded
                size="small"
                :aria-label="`Remover ${entry.displayName}`"
                @click="confirmAdminRemove(entry)"
              />
            </div>
          </div>

          <div class="entry-players">
            <div
              v-for="player in entry.players"
              :key="`${player.source}-${player.refId}`"
              class="entry-player-pill"
            >
              <span class="entry-player-name">{{ player.name }}</span>
              <Tag
                :value="player.gender"
                severity="secondary"
              />
              <span
                class="level-pill"
                :style="getClassLevelStyle(player.level)"
              >
                {{ player.level }}
              </span>
              <Tag
                v-if="player.source === 'guest'"
                value="Convidado"
                severity="warn"
              />
            </div>
          </div>
        </li>
      </ul>
    </div>
  </div>
</template>

<style scoped>
.entries-panel {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.enroll-card {
  padding: 1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.admin-enroll-top {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.enroll-card-header {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
}

.enroll-card-icon {
  color: var(--sun-600);
  font-size: 1.05rem;
  margin-top: 0.15rem;
}

.enroll-card-icon.is-ocean {
  color: var(--ocean-600);
}

.enroll-card-title {
  font-size: 0.96rem;
  font-weight: 800;
  color: var(--ink-900);
}

.enroll-card-sub {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  color: var(--ink-500);
}

.enroll-actions-end {
  display: flex;
  justify-content: flex-end;
}

.self-enroll-form {
  display: flex;
  align-items: flex-end;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.partner-select-field {
  flex: 1;
  min-width: 240px;
}

.admin-enroll-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(220px, 1fr));
  gap: 0.75rem;
  align-items: end;
}

.admin-enroll-btn-wrap {
  display: flex;
  justify-content: flex-start;
}

.draw-groups-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
  padding-top: 0.75rem;
  border-top: 1px solid var(--border);
}

.draw-groups-hint {
  font-size: 0.82rem;
  color: var(--ink-500);
}

.entries-list-card {
  padding: 1rem 1.15rem;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.entries-list-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.entries-list-title {
  font-size: 1rem;
  font-weight: 800;
  color: var(--ink-900);
}

.entries-list-sub {
  margin: 0.15rem 0 0;
  font-size: 0.82rem;
  color: var(--ink-500);
}

.entries-grid {
  margin: 0;
  padding: 0;
  list-style: none;
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(280px, 1fr));
  gap: 0.7rem;
}

.entry-card {
  padding: 0.75rem 0.85rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--sand-50);
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  min-width: 0;
}

.entry-card.is-mine {
  border-color: #16a34a;
  background: #f0fdf4;
}

.entry-top {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
}

.entry-title-group {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  min-width: 0;
}

.entry-index {
  font-weight: 800;
  color: var(--sun-600);
  font-size: 0.86rem;
}

.entry-name {
  font-weight: 800;
  font-size: 0.9rem;
  color: var(--ink-900);
  word-break: break-word;
}

.entry-top-actions {
  display: flex;
  align-items: center;
  gap: 0.25rem;
  flex-shrink: 0;
}

.entry-players {
  display: flex;
  flex-direction: column;
  gap: 0.3rem;
}

.entry-player-pill {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
  font-size: 0.78rem;
  color: var(--ink-700);
}

.entry-player-name {
  font-weight: 600;
}
</style>
