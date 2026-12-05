<script setup lang="ts">
import { reactive, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import Select from 'primevue/select';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { courtsApi, extractErrorMessage } from '../services/api';
import type { Court, CourtStatus } from '../types';
import { generateTimeOptions } from '../utils/date';

const visible = defineModel<boolean>('visible', { required: true });

const { court } = defineProps<{
  court: Court | null;
}>();

const emit = defineEmits<{
  saved: [];
}>();

const toast = useToast();
const saving = shallowRef(false);
const errorMessage = shallowRef('');

const timeOptions = generateTimeOptions(5, 23, 60);

const statusOptions: { label: string; value: CourtStatus }[] = [
  { label: 'Disponível para aulas', value: 'available' },
  { label: 'Em manutenção (bloqueada)', value: 'maintenance' },
];

const form = reactive<{
  name: string;
  description: string;
  surface: string;
  openTime: string;
  closeTime: string;
  hasLighting: boolean;
  isCovered: boolean;
  status: CourtStatus;
  maintenanceNote: string;
}>({
  name: '',
  description: '',
  surface: '',
  openTime: '06:00',
  closeTime: '22:00',
  hasLighting: true,
  isCovered: false,
  status: 'available',
  maintenanceNote: '',
});

watch(visible, (open) => {
  if (!open || !court) return;
  errorMessage.value = '';
  form.name = court.name;
  form.description = court.description;
  form.surface = court.surface;
  form.openTime = court.openTime;
  form.closeTime = court.closeTime;
  form.hasLighting = court.hasLighting;
  form.isCovered = court.isCovered;
  form.status = court.status;
  form.maintenanceNote = court.maintenanceNote ?? '';
});

async function handleSubmit() {
  if (!court) return;
  errorMessage.value = '';

  const trimmedName = form.name.trim();
  if (!trimmedName) {
    errorMessage.value = 'Informe o nome da quadra.';
    return;
  }

  saving.value = true;
  try {
    await courtsApi.update(court._id, {
      name: trimmedName,
      description: form.description.trim(),
      surface: form.surface.trim(),
      openTime: form.openTime,
      closeTime: form.closeTime,
      hasLighting: form.hasLighting,
      isCovered: form.isCovered,
      status: form.status,
      maintenanceNote:
        form.status === 'maintenance' ? form.maintenanceNote.trim() : '',
    });
    toast.add({
      severity: 'success',
      summary: 'Quadra atualizada',
      detail: `Configurações de "${trimmedName}" salvas.`,
      life: 3000,
    });
    emit('saved');
    visible.value = false;
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="`Configurar ${court?.name ?? 'Quadra'}`"
    :style="{ width: '34rem', maxWidth: '94vw' }"
    :draggable="false"
  >
    <form id="court-form" class="form-grid" @submit.prevent="handleSubmit">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <div class="form-field">
        <label for="court-name">Nome da Quadra *</label>
        <InputText
          id="court-name"
          v-model="form.name"
          maxlength="60"
          placeholder="Ex: Quadra Principal, Quadra Coberta..."
          fluid
        />
      </div>

      <div class="form-field">
        <label for="court-desc">Descrição</label>
        <Textarea
          id="court-desc"
          v-model="form.description"
          rows="2"
          autoResize
          fluid
        />
      </div>

      <div class="form-field">
        <label for="court-surface">Tipo de Areia / Piso</label>
        <InputText id="court-surface" v-model="form.surface" fluid />
      </div>

      <div class="form-row-inline">
        <div class="form-field">
          <label for="court-open">Abertura</label>
          <Select
            id="court-open"
            v-model="form.openTime"
            :options="timeOptions"
            fluid
          />
        </div>
        <div class="form-field">
          <label for="court-close">Fechamento</label>
          <Select
            id="court-close"
            v-model="form.closeTime"
            :options="timeOptions"
            fluid
          />
        </div>
      </div>

      <div class="form-row">
        <div class="form-field">
          <label>Iluminação Noturna</label>
          <div class="toggle-row">
            <ToggleSwitch v-model="form.hasLighting" />
            <span>{{ form.hasLighting ? 'LED Ativo' : 'Sem iluminação' }}</span>
          </div>
        </div>

        <div class="form-field">
          <label>Cobertura</label>
          <div class="toggle-row">
            <ToggleSwitch v-model="form.isCovered" />
            <span>{{ form.isCovered ? 'Coberta' : 'Ao ar livre' }}</span>
          </div>
        </div>
      </div>

      <div class="form-field">
        <label for="court-status">Status Operacional</label>
        <Select
          id="court-status"
          v-model="form.status"
          :options="statusOptions"
          optionLabel="label"
          optionValue="value"
          fluid
        />
      </div>

      <div v-if="form.status === 'maintenance'" class="form-field">
        <label for="court-maint-note">Motivo da Manutenção</label>
        <InputText
          id="court-maint-note"
          v-model="form.maintenanceNote"
          placeholder="Ex: Peneiramento de areia e troca da rede"
          fluid
        />
      </div>
    </form>

    <template #footer>
      <Button
        type="button"
        label="Cancelar"
        severity="secondary"
        outlined
        @click="visible = false"
      />
      <Button
        type="submit"
        form="court-form"
        label="Salvar Quadra"
        icon="pi pi-check"
        :loading="saving"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.toggle-row {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
</style>
