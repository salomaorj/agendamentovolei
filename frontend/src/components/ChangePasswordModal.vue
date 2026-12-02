<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Password from 'primevue/password';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { authApi, extractErrorMessage } from '../services/api';

const props = defineProps<{
  visible: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
}>();

const toast = useToast();
const saving = ref(false);
const errorMessage = ref('');

const form = reactive({
  currentPassword: '',
  newPassword: '',
  confirmPassword: '',
});

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    errorMessage.value = '';
    form.currentPassword = '';
    form.newPassword = '';
    form.confirmPassword = '';
  },
);

async function handleSubmit() {
  errorMessage.value = '';
  if (!form.currentPassword || !form.newPassword) {
    errorMessage.value = 'Preencha a senha atual e a nova senha.';
    return;
  }
  if (form.newPassword.length < 6) {
    errorMessage.value = 'A nova senha deve ter pelo menos 6 caracteres.';
    return;
  }
  if (form.newPassword !== form.confirmPassword) {
    errorMessage.value = 'A confirmação da nova senha não confere.';
    return;
  }

  saving.value = true;
  try {
    await authApi.changePassword({
      currentPassword: form.currentPassword,
      newPassword: form.newPassword,
    });
    toast.add({
      severity: 'success',
      summary: 'Senha alterada',
      detail: 'Sua nova senha foi salva com sucesso.',
      life: 3200,
    });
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
    header="Alterar Senha"
    :style="{ width: '28rem', maxWidth: '94vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
  >
    <form
      id="change-password-form"
      class="form-grid"
      @submit.prevent="handleSubmit"
    >
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <div class="form-field">
        <label for="cp-current">Senha Atual *</label>
        <Password
          id="cp-current"
          v-model="form.currentPassword"
          :feedback="false"
          toggleMask
          fluid
        />
      </div>

      <div class="form-field">
        <label for="cp-new">Nova Senha *</label>
        <Password
          id="cp-new"
          v-model="form.newPassword"
          :feedback="false"
          toggleMask
          placeholder="Mínimo 6 caracteres"
          fluid
        />
      </div>

      <div class="form-field">
        <label for="cp-confirm">Confirmar Nova Senha *</label>
        <Password
          id="cp-confirm"
          v-model="form.confirmPassword"
          :feedback="false"
          toggleMask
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
        form="change-password-form"
        label="Salvar Senha"
        icon="pi pi-check"
        :loading="saving"
      />
    </template>
  </Dialog>
</template>
