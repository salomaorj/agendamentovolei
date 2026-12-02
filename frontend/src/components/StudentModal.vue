<script setup lang="ts">
import { computed, reactive, ref, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import Select from 'primevue/select';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, studentsApi } from '../services/api';
import { STUDENT_LEVELS, type Student, type StudentLevel } from '../types';

const props = defineProps<{
  visible: boolean;
  student: Student | null;
}>();

const emit = defineEmits<{
  (e: 'update:visible', value: boolean): void;
  (e: 'saved', student: Student): void;
}>();

const toast = useToast();
const saving = ref(false);
const errorMessage = ref('');

const isEditing = computed(() => Boolean(props.student));

const form = reactive<{
  name: string;
  phone: string;
  email: string;
  level: StudentLevel;
  notes: string;
  active: boolean;
}>({
  name: '',
  phone: '',
  email: '',
  level: 'Iniciante',
  notes: '',
  active: true,
});

watch(
  () => props.visible,
  (open) => {
    if (!open) return;
    errorMessage.value = '';

    if (props.student) {
      form.name = props.student.name;
      form.phone = props.student.phone ?? '';
      form.email = props.student.email ?? '';
      form.level = props.student.level;
      form.notes = props.student.notes ?? '';
      form.active = props.student.active;
    } else {
      form.name = '';
      form.phone = '';
      form.email = '';
      form.level = 'Iniciante';
      form.notes = '';
      form.active = true;
    }
  },
);

async function handleSubmit() {
  errorMessage.value = '';
  if (!form.name.trim() || !form.phone.trim()) {
    errorMessage.value = 'Preencha o nome completo e o telefone/WhatsApp do aluno.';
    return;
  }

  saving.value = true;
  try {
    const payload = {
      name: form.name.trim(),
      phone: form.phone.trim(),
      email: form.email.trim(),
      level: form.level,
      notes: form.notes.trim(),
      active: form.active,
    };

    let saved: Student;
    if (props.student) {
      saved = await studentsApi.update(props.student._id, payload);
      toast.add({
        severity: 'success',
        summary: 'Aluno atualizado',
        detail: `"${payload.name}" atualizado com sucesso.`,
        life: 3000,
      });
    } else {
      saved = await studentsApi.create(payload);
      toast.add({
        severity: 'success',
        summary: 'Aluno cadastrado',
        detail: `"${payload.name}" já pode ser selecionado nas aulas.`,
        life: 3000,
      });
    }
    emit('saved', saved);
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
    :header="isEditing ? 'Editar Aluno' : 'Cadastrar Novo Aluno'"
    :style="{ width: '34rem', maxWidth: '94vw' }"
    :draggable="false"
    @update:visible="emit('update:visible', $event)"
  >
    <form id="student-form" class="form-grid" @submit.prevent="handleSubmit">
      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <div class="form-field">
        <label for="student-name">Nome Completo *</label>
        <InputText
          id="student-name"
          v-model="form.name"
          placeholder="Ex: Ana Clara Silva"
          fluid
        />
      </div>

      <div class="form-row">
        <div class="form-field">
          <label for="student-phone">WhatsApp / Telefone *</label>
          <InputText
            id="student-phone"
            v-model="form.phone"
            placeholder="(21) 99999-9999"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="student-level">Nível</label>
          <Select
            id="student-level"
            v-model="form.level"
            :options="STUDENT_LEVELS"
            fluid
          />
        </div>
      </div>

      <div class="form-field">
        <label for="student-email">E-mail (opcional)</label>
        <InputText
          id="student-email"
          v-model="form.email"
          type="email"
          placeholder="aluno@email.com.br"
          fluid
        />
      </div>

      <div class="form-field">
        <label for="student-notes">Observações (opcional)</label>
        <Textarea
          id="student-notes"
          v-model="form.notes"
          rows="2"
          placeholder="Preferência de horário, objetivo do treino, restrições..."
          autoResize
          fluid
        />
      </div>

      <div class="form-field">
        <label for="student-active">Situação na Escolinha</label>
        <div style="display: flex; align-items: center; gap: 0.6rem">
          <ToggleSwitch id="student-active" v-model="form.active" />
          <span style="font-size: 0.85rem; color: var(--ink-700)">
            {{ form.active ? 'Ativo para matrícula em aulas' : 'Inativo' }}
          </span>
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
        form="student-form"
        :label="isEditing ? 'Salvar Alterações' : 'Cadastrar Aluno'"
        icon="pi pi-check"
        :loading="saving"
      />
    </template>
  </Dialog>
</template>
