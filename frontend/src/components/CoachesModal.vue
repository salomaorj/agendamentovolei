<script setup lang="ts">
import { reactive, ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Password from 'primevue/password';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { useConfirm } from 'primevue/useconfirm';
import { authApi, extractErrorMessage } from '../services/api';
import type { CoachAccount } from '../types';

const props = defineProps<{
  visible: boolean;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
}>();

const toast = useToast();
const confirm = useConfirm();

const coaches = ref<CoachAccount[]>([]);
const loading = ref(false);
const saving = ref(false);
const errorMessage = ref('');

const form = reactive({
  name: '',
  email: '',
  password: '',
});

async function fetchCoaches() {
  loading.value = true;
  try {
    coaches.value = await authApi.listCoaches();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loading.value = false;
  }
}

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    errorMessage.value = '';
    form.name = '';
    form.email = '';
    form.password = '';
    fetchCoaches();
  },
);

async function handleCreateCoach() {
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
    form.name = '';
    form.email = '';
    form.password = '';
    fetchCoaches();
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}

function confirmRemoveCoach(coach: CoachAccount) {
  confirm.require({
    message: `Remover o acesso de professor de "${coach.name}" (${coach.email})?`,
    header: 'Remover Professor',
    icon: 'pi pi-trash',
    rejectProps: { label: 'Voltar', severity: 'secondary', outlined: true },
    acceptProps: { label: 'Remover', severity: 'danger' },
    accept: async () => {
      try {
        await authApi.removeCoach(coach.id);
        toast.add({
          severity: 'info',
          summary: 'Acesso removido',
          life: 2800,
        });
        fetchCoaches();
      } catch (err) {
        toast.add({
          severity: 'error',
          summary: 'Erro ao remover',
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
    :visible="visible"
    modal
    header="Contas de Professores"
    :style="{ width: '36rem', maxWidth: '94vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
  >
    <div class="form-grid">
      <p style="margin: 0; font-size: 0.84rem; color: var(--ink-500)">
        Professores têm acesso à grade, lista de alunos inscritos, fila de
        espera e ao <strong>histórico de saídas/remoções</strong> das aulas.
      </p>

      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <form class="quick-add-box" @submit.prevent="handleCreateCoach">
        <div
          style="
            font-size: 0.82rem;
            font-weight: 700;
            color: var(--ink-900);
            margin-bottom: 0.55rem;
          "
        >
          Criar acesso de Professor
        </div>
        <div class="form-grid" style="gap: 0.65rem">
          <div class="form-row">
            <InputText
              v-model="form.name"
              placeholder="Nome (ex: Prof. Ricardo)"
              size="small"
              fluid
            />
            <InputText
              v-model="form.email"
              type="email"
              placeholder="E-mail de acesso *"
              size="small"
              fluid
            />
          </div>
          <div style="display: flex; gap: 0.5rem; align-items: center">
            <Password
              v-model="form.password"
              :feedback="false"
              toggleMask
              placeholder="Senha (mín. 6 caracteres) *"
              size="small"
              fluid
            />
            <Button
              type="submit"
              label="Cadastrar"
              icon="pi pi-plus"
              size="small"
              :loading="saving"
              style="flex-shrink: 0"
            />
          </div>
        </div>
      </form>

      <div class="staff-section-box">
        <div class="staff-section-header">
          <span>Professores com acesso ({{ coaches.length }})</span>
        </div>

        <div v-if="loading" style="font-size: 0.82rem; color: var(--ink-500)">
          Carregando...
        </div>
        <div v-else-if="coaches.length === 0" style="font-size: 0.82rem; color: var(--ink-500)">
          Nenhum professor cadastrado ainda.
        </div>
        <div v-else class="waitlist-list">
          <div
            v-for="coach in coaches"
            :key="coach.id"
            class="waitlist-row"
          >
            <div>
              <div style="font-weight: 700; font-size: 0.86rem">
                {{ coach.name }}
              </div>
              <div style="font-size: 0.76rem; color: var(--ink-500)">
                {{ coach.email }}
              </div>
            </div>
            <Button
              icon="pi pi-trash"
              severity="danger"
              text
              rounded
              size="small"
              aria-label="Remover professor"
              @click="confirmRemoveCoach(coach)"
            />
          </div>
        </div>
      </div>
    </div>

    <template #footer>
      <Button
        type="button"
        label="Fechar"
        severity="secondary"
        outlined
        @click="emit('update:visible', false)"
      />
    </template>
  </Dialog>
</template>
