<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import {
  extractErrorMessage,
  isRequestCanceled,
  tournamentsApi,
} from '../../services/api';
import {
  STUDENT_GENDERS,
  STUDENT_LEVELS,
  type StudentGender,
  type StudentLevel,
  type TournamentGuest,
} from '../../types';
import { getClassLevelStyle } from '../../utils/date';

const visible = defineModel<boolean>('visible', { required: true });

const emit = defineEmits<{
  changed: [];
}>();

const toast = useToast();
const confirm = useConfirm();

const loading = shallowRef(false);
const saving = shallowRef(false);
const guests = shallowRef<TournamentGuest[]>([]);
const editingId = shallowRef<string | null>(null);
const errorMessage = shallowRef('');

const form = reactive<{
  name: string;
  phone: string;
  level: StudentLevel;
  gender: StudentGender | null;
}>({
  name: '',
  phone: '',
  level: 'Intermediário',
  gender: null,
});

const isEditing = computed(() => Boolean(editingId.value));

function resetForm() {
  editingId.value = null;
  form.name = '';
  form.phone = '';
  form.level = 'Intermediário';
  form.gender = null;
  errorMessage.value = '';
}

function startEdit(guest: TournamentGuest) {
  editingId.value = guest._id;
  form.name = guest.name;
  form.phone = guest.phone;
  form.level = guest.level;
  form.gender = guest.gender;
  errorMessage.value = '';
}

watch(
  () => visible.value,
  async (isOpen, _prev, onCleanup) => {
    if (!isOpen) return;
    resetForm();

    const controller = new AbortController();
    let active = true;
    onCleanup(() => {
      active = false;
      controller.abort();
    });

    loading.value = true;
    try {
      const list = await tournamentsApi.listGuests(controller.signal);
      if (active) guests.value = list;
    } catch (err) {
      if (!active || isRequestCanceled(err)) return;
      errorMessage.value = extractErrorMessage(err);
    } finally {
      if (active) loading.value = false;
    }
  },
  { immediate: true },
);

async function reloadGuests() {
  guests.value = await tournamentsApi.listGuests();
}

async function handleSubmit() {
  errorMessage.value = '';
  if (!form.name.trim() || !form.phone.trim() || !form.gender) {
    errorMessage.value =
      'Informe o nome completo, celular e sexo do participante convidado.';
    return;
  }

  saving.value = true;
  try {
    const payload = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      level: form.level,
      gender: form.gender,
    };

    if (editingId.value) {
      await tournamentsApi.updateGuest(editingId.value, payload);
      toast.add({
        severity: 'success',
        summary: 'Convidado atualizado',
        detail: `"${payload.name}" atualizado.`,
        life: 2500,
      });
    } else {
      await tournamentsApi.createGuest(payload);
      toast.add({
        severity: 'success',
        summary: 'Convidado cadastrado',
        detail: `"${payload.name}" já pode ser inscrito nas categorias.`,
        life: 2800,
      });
    }
    resetForm();
    await reloadGuests();
    emit('changed');
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}

function confirmDelete(guest: TournamentGuest) {
  confirm.require({
    message: `Deseja excluir o participante "${guest.name}" dos convidados do torneio?`,
    header: 'Excluir Convidado',
    icon: 'pi pi-trash',
    rejectProps: {
      label: 'Cancelar',
      severity: 'secondary',
      outlined: true,
    },
    acceptProps: {
      label: 'Excluir',
      severity: 'danger',
    },
    accept: async () => {
      try {
        await tournamentsApi.removeGuest(guest._id);
        if (editingId.value === guest._id) resetForm();
        await reloadGuests();
        emit('changed');
        toast.add({
          severity: 'info',
          summary: 'Convidado excluído',
          detail: `"${guest.name}" removido.`,
          life: 2500,
        });
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Não foi possível excluir',
          detail: extractErrorMessage(err),
          life: 4000,
        });
      }
    },
  });
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    header="Participantes Externos do Torneio"
    :style="{ width: '38rem', maxWidth: '95vw' }"
    :draggable="false"
  >
    <div class="guests-modal-body">
      <p class="guests-hint">
        Cadastre jogadores que não são alunos regulares da escolinha para
        inscrevê-los nas categorias do torneio.
      </p>

      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <form class="guest-form-card" @submit.prevent="handleSubmit">
        <div class="guest-form-title">
          {{ isEditing ? 'Editar Convidado' : 'Novo Convidado' }}
        </div>

        <div class="form-row">
          <div class="form-field">
            <label for="guest-name">Nome Completo *</label>
            <InputText
              id="guest-name"
              v-model="form.name"
              autocomplete="off"
              placeholder="Ex: Rodrigo Almeida"
              fluid
            />
          </div>

          <div class="form-field">
            <label for="guest-phone">Celular / WhatsApp *</label>
            <InputText
              id="guest-phone"
              v-model="form.phone"
              type="tel"
              inputmode="tel"
              autocomplete="off"
              placeholder="(21) 99999-9999"
              fluid
            />
          </div>
        </div>

        <div class="form-row">
          <div class="form-field">
            <label for="guest-level">Nível *</label>
            <Select
              label-id="guest-level"
              v-model="form.level"
              :options="STUDENT_LEVELS"
              fluid
            />
          </div>

          <div class="form-field">
            <label for="guest-gender">Sexo *</label>
            <Select
              label-id="guest-gender"
              v-model="form.gender"
              :options="STUDENT_GENDERS"
              placeholder="Selecione…"
              required
              fluid
            />
          </div>
        </div>

        <div class="guest-form-actions">
          <Button
            v-if="isEditing"
            type="button"
            label="Cancelar edição"
            severity="secondary"
            text
            size="small"
            @click="resetForm"
          />
          <Button
            type="submit"
            :label="isEditing ? 'Salvar Alterações' : 'Cadastrar Convidado'"
            icon="pi pi-check"
            size="small"
            :loading="saving"
          />
        </div>
      </form>

      <div class="guests-list-section">
        <div class="guests-list-title">
          Cadastrados (<span class="tabular-nums">{{ guests.length }}</span>)
        </div>

        <div v-if="loading" class="guests-skeleton">
          <Skeleton height="3rem" border-radius="10px" />
          <Skeleton height="3rem" border-radius="10px" />
        </div>

        <div v-else-if="guests.length === 0" class="guests-empty">
          Nenhum participante externo cadastrado ainda.
        </div>

        <ul v-else class="guests-list">
          <li v-for="guest in guests" :key="guest._id" class="guest-item">
            <div class="guest-item-info">
              <div class="guest-item-name">{{ guest.name }}</div>
              <div class="guest-item-meta">
                <span class="tabular-nums">{{ guest.phone }}</span>
                <Tag :value="guest.gender" severity="secondary" />
                <span
                  class="level-pill"
                  :style="getClassLevelStyle(guest.level)"
                >
                  {{ guest.level }}
                </span>
              </div>
            </div>
            <div class="guest-item-actions">
              <Button
                type="button"
                icon="pi pi-pencil"
                severity="secondary"
                text
                rounded
                size="small"
                :aria-label="`Editar convidado ${guest.name}`"
                @click="startEdit(guest)"
              />
              <Button
                type="button"
                icon="pi pi-trash"
                severity="danger"
                text
                rounded
                size="small"
                :aria-label="`Excluir convidado ${guest.name}`"
                @click="confirmDelete(guest)"
              />
            </div>
          </li>
        </ul>
      </div>
    </div>

    <template #footer>
      <Button
        type="button"
        label="Fechar"
        severity="secondary"
        outlined
        size="small"
        @click="visible = false"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.guests-modal-body {
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}

.guests-hint {
  margin: 0;
  font-size: 0.84rem;
  color: var(--ink-500);
}

.guest-form-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.9rem;
  border-radius: 12px;
  background: var(--sand-50);
  border: 1px solid var(--border);
}

.guest-form-title {
  font-size: 0.86rem;
  font-weight: 800;
  color: var(--ink-900);
}

.guest-form-actions {
  display: flex;
  justify-content: flex-end;
  gap: 0.5rem;
}

.guests-list-section {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.guests-list-title {
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink-700);
}

.guests-skeleton {
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.guests-empty {
  font-size: 0.84rem;
  color: var(--ink-500);
  padding: 0.75rem;
  text-align: center;
  border: 1px dashed var(--border-strong);
  border-radius: 10px;
}

.guests-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
  max-height: 16rem;
  overflow-y: auto;
}

.guest-item {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  padding: 0.55rem 0.75rem;
  border-radius: 10px;
  border: 1px solid var(--border);
  background: var(--surface);
}

.guest-item-info {
  min-width: 0;
  flex: 1;
}

.guest-item-name {
  font-weight: 700;
  font-size: 0.88rem;
  color: var(--ink-900);
}

.guest-item-meta {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.2rem;
  font-size: 0.78rem;
  color: var(--ink-500);
}

.guest-item-actions {
  display: flex;
  gap: 0.2rem;
}
</style>
