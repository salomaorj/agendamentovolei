<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { authApi, extractErrorMessage } from '../../services/api';
import {
  STUDENT_GENDERS,
  STUDENT_LEVELS,
  type StudentGender,
  type StudentLevel,
  type UserRole,
} from '../../types';

interface RoleOption {
  label: string;
  value: UserRole;
  severity: 'warn' | 'success' | 'info' | 'contrast';
  description: string;
}

const ROLE_OPTIONS: RoleOption[] = [
  {
    label: 'Aluno',
    value: 'student',
    severity: 'info',
    description: 'Check-in nas aulas, fila de espera e torneios.',
  },
  {
    label: 'Professor',
    value: 'coach',
    severity: 'success',
    description: 'Gerencia presença, fila de espera e placares.',
  },
  {
    label: 'Recepção',
    value: 'coordinator',
    severity: 'contrast',
    description: 'Mesmos poderes de professor (visível apenas para Admin).',
  },
  {
    label: 'Administrador',
    value: 'admin',
    severity: 'warn',
    description: 'Acesso total ao sistema, aluguéis, histórico e usuários.',
  },
];

const {
  userId,
  userName,
  currentRole,
  hasStudentRecord,
  isSelf = false,
} = defineProps<{
  userId: string | null;
  userName: string;
  currentRole: UserRole;
  hasStudentRecord: boolean;
  isSelf?: boolean;
}>();

const emit = defineEmits<{
  roleChanged: [payload: { previousRole: UserRole; nextRole: UserRole }];
}>();

const toast = useToast();

const selectedRole = shallowRef<UserRole>(currentRole);
const confirming = shallowRef(false);
const saving = shallowRef(false);
const errorMessage = shallowRef('');

const studentForm = reactive<{
  phone: string;
  level: StudentLevel;
  gender: StudentGender | null;
}>({
  phone: '',
  level: 'Iniciante',
  gender: null,
});

watch(
  () => currentRole,
  (nextRole) => {
    selectedRole.value = nextRole;
    confirming.value = false;
    errorMessage.value = '';
  },
);

watch(selectedRole, () => {
  confirming.value = false;
  errorMessage.value = '';
});

const selectedOption = computed(
  () =>
    ROLE_OPTIONS.find((opt) => opt.value === selectedRole.value) ??
    ROLE_OPTIONS[0],
);

const currentOption = computed(
  () => ROLE_OPTIONS.find((opt) => opt.value === currentRole) ?? ROLE_OPTIONS[0],
);

const isChanged = computed(() => selectedRole.value !== currentRole);

const needsStudentDetails = computed(
  () => selectedRole.value === 'student' && !hasStudentRecord,
);

const canSubmit = computed(
  () => Boolean(userId) && !isSelf && isChanged.value,
);

function startConfirmation() {
  errorMessage.value = '';
  if (needsStudentDetails.value) {
    if (!studentForm.phone.trim()) {
      errorMessage.value =
        'Informe o celular/WhatsApp para criar o cadastro de aluno.';
      return;
    }
    if (!studentForm.gender) {
      errorMessage.value = 'Selecione o sexo para criar o cadastro de aluno.';
      return;
    }
  }
  confirming.value = true;
}

async function handleConfirmRoleChange() {
  if (!userId || !canSubmit.value) return;
  errorMessage.value = '';
  saving.value = true;
  try {
    const payload = needsStudentDetails.value
      ? {
          role: selectedRole.value,
          phone: studentForm.phone.trim(),
          level: studentForm.level,
          gender: studentForm.gender ?? undefined,
        }
      : { role: selectedRole.value };

    const res = await authApi.adminUpdateUserRole(userId, payload);
    toast.add({
      severity: 'success',
      summary: 'Tipo de perfil atualizado',
      detail: `"${userName}" agora tem perfil de ${selectedOption.value.label}. Peça para que entre novamente no sistema.`,
      life: 5000,
    });
    confirming.value = false;
    studentForm.phone = '';
    studentForm.gender = null;
    studentForm.level = 'Iniciante';
    emit('roleChanged', {
      previousRole: res.previousRole,
      nextRole: res.role,
    });
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <div class="admin-action-card">
    <div class="admin-action-header">
      <i class="pi pi-id-card admin-action-icon" aria-hidden="true" />
      <div class="role-header-text">
        <h3 class="admin-action-title">Tipo de Perfil</h3>
        <p class="admin-action-subtitle">
          Altere o nível de acesso entre Aluno, Professor, Recepção e
          Administrador.
        </p>
      </div>
    </div>

    <Message v-if="isSelf" severity="secondary" :closable="false">
      Por segurança, você não pode alterar o seu próprio tipo de perfil. Peça a
      outro administrador caso precise.
    </Message>

    <Message v-else-if="!userId" severity="secondary" :closable="false">
      Este aluno ainda não possui uma conta de acesso ativa. Defina um e-mail e
      uma senha abaixo para liberar a troca de tipo de perfil.
    </Message>

    <template v-else>
      <div class="form-field">
        <label :for="`role-select-${userId}`">Perfil de acesso</label>
        <Select
          v-model="selectedRole"
          :label-id="`role-select-${userId}`"
          :options="ROLE_OPTIONS"
          option-label="label"
          option-value="value"
          :disabled="saving"
          fluid
        >
          <template #value="{ value }">
            <div v-if="value" class="role-option-value">
              <Tag
                :value="selectedOption.label"
                :severity="selectedOption.severity"
              />
            </div>
          </template>
          <template #option="{ option }">
            <div class="role-option-item">
              <Tag :value="option.label" :severity="option.severity" />
              <span class="role-option-desc">{{ option.description }}</span>
            </div>
          </template>
        </Select>
      </div>

      <div v-if="needsStudentDetails" class="form-grid student-convert-box">
        <p class="student-convert-hint">
          Este usuário ainda não possui cadastro de aluno. Preencha os dados
          obrigatórios para concluir a conversão:
        </p>
        <div class="form-field">
          <label :for="`role-phone-${userId}`">Celular / WhatsApp *</label>
          <InputText
            :id="`role-phone-${userId}`"
            v-model="studentForm.phone"
            type="tel"
            inputmode="tel"
            autocomplete="off"
            placeholder="(21) 99999-9999"
            fluid
          />
        </div>
        <div class="form-row">
          <div class="form-field">
            <label :for="`role-level-${userId}`">Nível</label>
            <Select
              v-model="studentForm.level"
              :label-id="`role-level-${userId}`"
              :options="STUDENT_LEVELS"
              fluid
            />
          </div>
          <div class="form-field">
            <label :for="`role-gender-${userId}`">Sexo *</label>
            <Select
              v-model="studentForm.gender"
              :label-id="`role-gender-${userId}`"
              :options="STUDENT_GENDERS"
              placeholder="Selecione…"
              fluid
            />
          </div>
        </div>
      </div>

      <Message v-if="errorMessage" severity="error" :closable="false">
        {{ errorMessage }}
      </Message>

      <Button
        v-if="!confirming"
        :id="`btn-role-change-${userId}`"
        type="button"
        label="Alterar Tipo de Perfil"
        icon="pi pi-sync"
        severity="warn"
        outlined
        :disabled="!canSubmit"
        fluid
        @click="startConfirmation"
      />

      <div v-else class="form-grid role-confirm-box" role="alert">
        <Message severity="warn" :closable="false">
          Confirma alterar o perfil de <strong>{{ userName }}</strong> de
          <strong>{{ currentOption.label }}</strong> para
          <strong>{{ selectedOption.label }}</strong>? A sessão atual dele será
          encerrada e ele precisará entrar novamente.
        </Message>
        <div class="role-confirm-actions">
          <Button
            type="button"
            label="Cancelar"
            severity="secondary"
            text
            :disabled="saving"
            @click="confirming = false"
          />
          <Button
            :id="`btn-role-confirm-${userId}`"
            type="button"
            label="Confirmar Alteração"
            icon="pi pi-check"
            severity="warn"
            :loading="saving"
            @click="handleConfirmRoleChange"
          />
        </div>
      </div>
    </template>
  </div>
</template>

<style scoped>
.admin-action-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.95rem 1rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--sand-50, #faf7f2);
}

.admin-action-header {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.admin-action-icon {
  margin-top: 0.15rem;
  font-size: 1rem;
  color: var(--sun-600);
}

.role-header-text {
  min-width: 0;
}

.admin-action-title {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 700;
  color: var(--ink-900);
}

.admin-action-subtitle {
  margin: 0.12rem 0 0;
  font-size: 0.78rem;
  color: var(--ink-500);
}

.role-option-value {
  display: flex;
  align-items: center;
}

.role-option-item {
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 0.25rem;
}

.role-option-desc {
  font-size: 0.76rem;
  color: var(--ink-500);
}

.student-convert-box {
  gap: 0.65rem;
  padding: 0.75rem 0.85rem;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
}

.student-convert-hint {
  margin: 0;
  font-size: 0.78rem;
  color: var(--ink-700);
  line-height: 1.4;
}

.role-confirm-box {
  gap: 0.6rem;
}

.role-confirm-actions {
  display: flex;
  align-items: center;
  justify-content: flex-end;
  gap: 0.45rem;
  flex-wrap: wrap;
}
</style>
