<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, teamsApi } from '../services/api';
import {
  TEAM_CATEGORIES,
  TEAM_COLOR_SWATCHES,
  TEAM_LEVELS,
  type Team,
  type TeamCategory,
  type TeamLevel,
} from '../types';

const props = defineProps<{
  visible: boolean;
  team: Team | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
  (e: 'saved'): void;
}>();

const toast = useToast();
const saving = ref(false);
const errorMessage = ref('');
const newPlayerInput = ref('');

const isEditing = computed(() => Boolean(props.team));

const form = reactive<{
  name: string;
  category: TeamCategory;
  level: TeamLevel;
  captainName: string;
  phone: string;
  email: string;
  players: string[];
  color: string;
  active: boolean;
}>({
  name: '',
  category: 'Dupla Mista',
  level: 'Intermediário',
  captainName: '',
  phone: '',
  email: '',
  players: [],
  color: TEAM_COLOR_SWATCHES[0] ?? '#E06D3B',
  active: true,
});

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    errorMessage.value = '';
    newPlayerInput.value = '';

    if (props.team) {
      form.name = props.team.name;
      form.category = props.team.category;
      form.level = props.team.level;
      form.captainName = props.team.captainName;
      form.phone = props.team.phone;
      form.email = props.team.email ?? '';
      form.players = [...(props.team.players ?? [])];
      form.color = props.team.color || '#E06D3B';
      form.active = props.team.active;
    } else {
      form.name = '';
      form.category = 'Dupla Mista';
      form.level = 'Intermediário';
      form.captainName = '';
      form.phone = '';
      form.email = '';
      form.players = [];
      form.color =
        TEAM_COLOR_SWATCHES[
          Math.floor(Math.random() * TEAM_COLOR_SWATCHES.length)
        ] ?? '#E06D3B';
      form.active = true;
    }
  },
);

function addPlayer() {
  const value = newPlayerInput.value.trim();
  if (!value) return;
  if (!form.players.includes(value)) {
    form.players.push(value);
  }
  newPlayerInput.value = '';
}

function removePlayer(index: number) {
  form.players.splice(index, 1);
}

async function handleSubmit() {
  errorMessage.value = '';
  if (!form.name.trim() || !form.captainName.trim() || !form.phone.trim()) {
    errorMessage.value =
      'Preencha nome do time, responsável/capitão e telefone.';
    return;
  }

  if (newPlayerInput.value.trim()) {
    addPlayer();
  }

  saving.value = true;
  try {
    const payload = {
      name: form.name.trim(),
      category: form.category,
      level: form.level,
      captainName: form.captainName.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      players: form.players,
      color: form.color,
      active: form.active,
    };

    if (props.team) {
      await teamsApi.update(props.team._id, payload);
      toast.add({
        severity: 'success',
        summary: 'Time atualizado',
        detail: `"${payload.name}" atualizado com sucesso.`,
        life: 3000,
      });
    } else {
      await teamsApi.create(payload);
      toast.add({
        severity: 'success',
        summary: 'Time cadastrado',
        detail: `"${payload.name}" já está disponível para agendamento.`,
        life: 3000,
      });
    }
    emit('saved');
    emit('update:visible', false);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    :visible="visible"
    modal
    :header="isEditing ? 'Editar Time' : 'Cadastrar Novo Time'"
    :style="{ width: '36rem', maxWidth: '94vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
  >
    <form id="team-form" class="form-grid" @submit.prevent="handleSubmit">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <div class="form-field">
        <label for="team-name">Nome do Time *</label>
        <InputText
          id="team-name"
          v-model="form.name"
          placeholder="Ex: Dupla Areia Quente"
          fluid
        />
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="team-category">Categoria</label>
          <Select
            id="team-category"
            v-model="form.category"
            :options="TEAM_CATEGORIES"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="team-level">Nível</label>
          <Select
            id="team-level"
            v-model="form.level"
            :options="TEAM_LEVELS"
            fluid
          />
        </div>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="team-captain">Capitão / Responsável *</label>
          <InputText
            id="team-captain"
            v-model="form.captainName"
            placeholder="Nome completo"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="team-phone">WhatsApp / Telefone *</label>
          <InputText
            id="team-phone"
            v-model="form.phone"
            placeholder="(11) 99999-9999"
            fluid
          />
        </div>
      </div>

      <div class="form-field">
        <label for="team-email">E-mail (opcional)</label>
        <InputText
          id="team-email"
          v-model="form.email"
          type="email"
          placeholder="contato@time.com.br"
          fluid
        />
      </div>

      <div class="form-field">
        <label for="team-player-input">Atletas do Time</label>
        <div style="display: flex; gap: 0.5rem">
          <InputText
            id="team-player-input"
            v-model="newPlayerInput"
            placeholder="Digite o nome do atleta e clique em Adicionar"
            fluid
            @keydown.enter.prevent="addPlayer"
          />
          <Button
            type="button"
            label="Adicionar"
            icon="pi pi-plus"
            severity="secondary"
            outlined
            @click="addPlayer"
          />
        </div>
        <div
          v-if="form.players.length > 0"
          class="team-players-list"
          style="margin-top: 0.35rem"
        >
          <span
            v-for="(player, idx) in form.players"
            :key="`${player}-${idx}`"
            class="player-chip"
            style="display: inline-flex; align-items: center; gap: 0.35rem"
          >
            {{ player }}
            <button
              type="button"
              aria-label="Remover atleta"
              style="
                border: none;
                background: none;
                color: var(--ink-500);
                cursor: pointer;
                padding: 0;
                line-height: 1;
              "
              @click="removePlayer(idx)"
            >
              <i class="pi pi-times" style="font-size: 0.7rem" />
            </button>
          </span>
        </div>
      </div>

      <div class="form-row" style="align-items: center">
        <div class="form-field">
          <label>Cor na Grade de Horários</label>
          <div class="color-swatch-row">
            <button
              v-for="hex in TEAM_COLOR_SWATCHES"
              :key="hex"
              type="button"
              class="color-swatch-btn"
              :class="{ selected: form.color === hex }"
              :style="{ background: hex }"
              :aria-label="`Selecionar cor ${hex}`"
              @click="form.color = hex"
            />
          </div>
        </div>

        <div class="form-field">
          <label for="team-active">Status do Time</label>
          <div style="display: flex; align-items: center; gap: 0.6rem">
            <ToggleSwitch id="team-active" v-model="form.active" />
            <span style="font-size: 0.85rem; color: var(--ink-700)">
              {{ form.active ? 'Ativo para agendamentos' : 'Inativo' }}
            </span>
          </div>
        </div>
      </div>
    </form>

    <template #footer>
      <Button
        type="button"
        label="Cancelar"
        severity="secondary"
        outlined
        @click="emit('update:visible', false)"
      />
      <Button
        type="submit"
        form="team-form"
        :label="isEditing ? 'Salvar Alterações' : 'Cadastrar Time'"
        icon="pi pi-check"
        :loading="saving"
      />
    </template>
  </Dialog>
</template>
