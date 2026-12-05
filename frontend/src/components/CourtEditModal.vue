<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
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

const props = defineProps<{
  visible: boolean;
  court: Court | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
  (e: 'saved'): void;
}>();

const toast = useToast();
const saving = ref(false);
const errorMessage = ref('');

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

watch(
  () => props.visible,
  (open) => {
    if (!open || !props.court) return;
    errorMessage.value = '';
    form.name = props.court.name;
    form.description = props.court.description;
    form.surface = props.court.surface;
    form.openTime = props.court.openTime;
    form.closeTime = props.court.closeTime;
    form.hasLighting = props.court.hasLighting;
    form.isCovered = props.court.isCovered;
    form.status = props.court.status;
    form.maintenanceNote = props.court.maintenanceNote ?? '';
  },
);

async function handleSubmit() {
  if (!props.court) return;
  errorMessage.value = '';

  const trimmedName = form.name.trim();
  if (!trimmedName) {
    errorMessage.value = 'Informe o nome da quadra.';
    return;
  }

  saving.value = true;
  try {
    await courtsApi.update(props.court._id, {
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
    :header="`Configurar ${court?.name ?? 'Quadra'}`"
    :style="{ width: '34rem', maxWidth: '94vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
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
          <div style="display: flex; align-items: center; gap: 0.5rem">
            <ToggleSwitch v-model="form.hasLighting" />
            <span>{{ form.hasLighting ? 'LED Ativo' : 'Sem iluminação' }}</span>
          </div>
        </div>

        <div class="form-field">
          <label>Cobertura</label>
          <div style="display: flex; align-items: center; gap: 0.5rem">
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
        @click="emit('update:visible', false)"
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
