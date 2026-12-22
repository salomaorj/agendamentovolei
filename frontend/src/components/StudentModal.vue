<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
import Textarea from 'primevue/textarea';
import Select from 'primevue/select';
import ToggleSwitch from 'primevue/toggleswitch';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, studentsApi } from '../services/api';
import {
  STUDENT_GENDERS,
  STUDENT_LEVELS,
  type Student,
  type StudentGender,
  type StudentLevel,
  type UserRole,
} from '../types';
import StudentAccessManagementSection from './students/StudentAccessManagementSection.vue';

const visible = defineModel<boolean>('visible', { required: true });

const { student } = defineProps<{
  student: Student | null;
}>();

const emit = defineEmits<{
  saved: [student: Student];
  emailUpdated: [email: string];
  roleChanged: [payload: { previousRole: UserRole; nextRole: UserRole }];
}>();

const toast = useToast();
const saving = shallowRef(false);
const errorMessage = shallowRef('');

const isEditing = computed(() => Boolean(student));

const dialogStyle = computed(() => ({
  width: isEditing.value ? '36rem' : '34rem',
  maxWidth: '94vw',
}));

const form = reactive<{
  name: string;
  phone: string;
  email: string;
  level: StudentLevel;
  gender: StudentGender | null;
  notes: string;
  active: boolean;
}>({
  name: '',
  phone: '',
  email: '',
  level: 'Iniciante',
  gender: null,
  notes: '',
  active: true,
});

watch(visible, (open) => {
  if (!open) return;
  errorMessage.value = '';

  if (student) {
    form.name = student.name;
    form.phone = student.phone ?? '';
    form.email = student.email ?? '';
    form.level = student.level;
    form.gender = student.gender ?? null;
    form.notes = student.notes ?? '';
    form.active = student.active;
  } else {
    form.name = '';
    form.phone = '';
    form.email = '';
    form.level = 'Iniciante';
    form.gender = null;
    form.notes = '';
    form.active = true;
  }
});

async function handleSubmit() {
  errorMessage.value = '';
  if (
    !form.name.trim() ||
    !form.phone.trim() ||
    (!isEditing.value && !form.gender)
  ) {
    errorMessage.value = isEditing.value
      ? 'Preencha o nome completo e o celular/WhatsApp do aluno.'
      : 'Preencha o nome completo, o celular/WhatsApp e o sexo do aluno.';
    return;
  }

  saving.value = true;
  try {
    let saved: Student;
    if (student) {
      // Email is updated through StudentAccessManagementSection to preserve Google-account protection and User/Student sync
      const updatePayload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        level: form.level,
        ...(form.gender ? { gender: form.gender } : {}),
        notes: form.notes.trim(),
        active: form.active,
      };
      saved = await studentsApi.update(student._id, updatePayload);
      toast.add({
        severity: 'success',
        summary: 'Aluno atualizado',
        detail: `"${updatePayload.name}" atualizado com sucesso.`,
        life: 3000,
      });
    } else {
      if (!form.gender) return;
      const createPayload = {
        name: form.name.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        level: form.level,
        gender: form.gender,
        notes: form.notes.trim(),
        active: form.active,
      };
      saved = await studentsApi.create(createPayload);
      toast.add({
        severity: 'success',
        summary: 'Aluno cadastrado',
        detail: `"${createPayload.name}" já pode ser selecionado nas aulas.`,
        life: 3000,
      });
    }
    emit('saved', saved);
    visible.value = false;
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
function handleRoleChanged(payload: {
  previousRole: UserRole;
  nextRole: UserRole;
}) {
  emit('roleChanged', payload);
  if (payload.nextRole !== 'student') {
    visible.value = false;
  }
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="isEditing ? 'Editar Aluno' : 'Cadastrar Novo Aluno'"
    :style="dialogStyle"
    :draggable="false"
  >
    <div class="student-modal-body">
      <form id="student-form" class="form-grid" @submit.prevent="handleSubmit">
        <Message v-if="errorMessage" severity="error" :closable="false">
          {{ errorMessage }}
        </Message>

        <div class="form-field">
          <label for="student-name">Nome Completo *</label>
          <InputText
            id="student-name"
            v-model="form.name"
            autocomplete="off"
            placeholder="Ex: Ana Clara Silva"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="student-phone">Celular / WhatsApp *</label>
          <InputText
            id="student-phone"
            v-model="form.phone"
            type="tel"
            inputmode="tel"
            autocomplete="off"
            placeholder="(21) 99999-9999"
            fluid
          />
        </div>

        <div class="form-row">
          <div class="form-field">
            <label for="student-level">Nível</label>
            <Select
              id="student-level"
              v-model="form.level"
              :options="STUDENT_LEVELS"
              fluid
            />
          </div>

          <div class="form-field">
            <label for="student-gender">{{ isEditing ? 'Sexo' : 'Sexo *' }}</label>
            <Select
              label-id="student-gender"
              v-model="form.gender"
              :options="STUDENT_GENDERS"
              placeholder="Selecione…"
              :required="!isEditing"
              fluid
            />
          </div>
        </div>

        <div v-if="!isEditing" class="form-field">
          <label for="student-email">E-mail (opcional)</label>
          <InputText
            id="student-email"
            v-model="form.email"
            type="email"
            autocomplete="off"
            spellcheck="false"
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
            placeholder="Preferência de horário, objetivo do treino, restrições…"
            autoResize
            fluid
          />
        </div>

        <div class="form-field">
          <label for="student-active">Situação na Escolinha</label>
          <div class="active-toggle-row">
            <ToggleSwitch id="student-active" v-model="form.active" />
            <span class="active-toggle-label">
              {{ form.active ? 'Ativo para matrícula em aulas' : 'Inativo' }}
            </span>
          </div>
        </div>
      </form>

      <StudentAccessManagementSection
        v-if="isEditing && student"
        :student="student"
        :active="visible"
        @email-updated="emit('emailUpdated', $event)"
        @role-changed="handleRoleChanged"
      />
    </div>

    <template #footer>
      <Button
        type="button"
        :label="isEditing ? 'Fechar' : 'Cancelar'"
        severity="secondary"
        outlined
        @click="visible = false"
      />
      <Button
        type="submit"
        form="student-form"
        :label="isEditing ? 'Salvar Dados do Aluno' : 'Cadastrar Aluno'"
        icon="pi pi-check"
        :loading="saving"
      />
    </template>
  </Dialog>
</template>

<style scoped>
.student-modal-body {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.active-toggle-row {
  display: flex;
  align-items: center;
  gap: 0.6rem;
}

.active-toggle-label {
  font-size: 0.85rem;
  color: var(--ink-700);
}
</style>
