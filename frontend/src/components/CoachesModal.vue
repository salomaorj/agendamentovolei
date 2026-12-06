<script setup lang="ts">
import { reactive, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Password from 'primevue/password';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { authApi, extractErrorMessage } from '../services/api';

const visible = defineModel<boolean>('visible', { required: true });

const emit = defineEmits<{
  saved: [];
}>();

const toast = useToast();
const saving = shallowRef(false);
const errorMessage = shallowRef('');

const form = reactive({
  name: '',
  email: '',
  password: '',
});

watch(visible, (open) => {
  if (!open) return;
  errorMessage.value = '';
  form.name = '';
  form.email = '';
  form.password = '';
});

async function handleSubmit() {
  errorMessage.value = '';
  if (!form.name.trim() || !form.email.trim() || form.password.length < 6) {
    errorMessage.value =
      'Preencha nome, e-mail válido e senha com no mínimo 6 caracteres.';
    return;
  }

  saving.value = true;
  try {
    await authApi.createCoach({
      name: form.name.trim(),
      email: form.email.trim(),
      password: form.password,
    });
    toast.add({
      severity: 'success',
      summary: 'Professor cadastrado',
      detail: `${form.name.trim()} já pode fazer login com perfil de Professor.`,
      life: 3200,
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
    header="Cadastrar Professor"
    :style="{ width: '30rem', maxWidth: '94vw' }"
    :draggable="false"
  >
    <form id="coach-form" class="form-grid" @submit.prevent="handleSubmit">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <div class="form-field">
        <label for="coach-name">Nome Completo *</label>
        <InputText
          id="coach-name"
          v-model="form.name"
          autocomplete="off"
          placeholder="Ex: Prof. Ricardo Souza"
          fluid
        />
      </div>

      <div class="form-field">
        <label for="coach-email">E-mail de Acesso *</label>
        <InputText
          id="coach-email"
          v-model="form.email"
          type="email"
          autocomplete="off"
          spellcheck="false"
          placeholder="professor@escolinhabernard.com.br"
          fluid
        />
      </div>

      <div class="form-field">
        <label for="coach-password">Senha Inicial *</label>
        <Password
          id="coach-password"
          v-model="form.password"
          :feedback="false"
          toggleMask
          :inputProps="{ autocomplete: 'new-password' }"
          placeholder="Mínimo 6 caracteres"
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
        form="coach-form"
        label="Cadastrar Professor"
        icon="pi pi-check"
        :loading="saving"
      />
    </template>
  </Dialog>
</template>
