<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import Password from 'primevue/password';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Message from 'primevue/message';
import Skeleton from 'primevue/skeleton';
import { useToast } from 'primevue/usetoast';
import {
  authApi,
  extractErrorMessage,
  isRequestCanceled,
} from '../../services/api';
import type {
  AdminAccountProfile,
  CoachAccount,
  CoordinatorAccount,
  Student,
  UserRole,
} from '../../types';
import { getClassLevelStyle } from '../../utils/date';

export type AdminProfileTarget =
  | { kind: 'student'; student: Student }
  | { kind: 'coach'; account: CoachAccount }
  | { kind: 'coordinator'; account: CoordinatorAccount };

const visible = defineModel<boolean>('visible', { required: true });

const { target } = defineProps<{
  target: AdminProfileTarget | null;
}>();

const emit = defineEmits<{
  'edit-student': [student: Student];
  'password-updated': [];
}>();

const toast = useToast();

const loadingProfile = shallowRef(false);
const profile = shallowRef<AdminAccountProfile | null>(null);
const saving = shallowRef(false);
const errorMessage = shallowRef('');
const successMessage = shallowRef('');

const passwordForm = reactive({
  newPassword: '',
  confirmPassword: '',
});

const fallbackProfile = computed<AdminAccountProfile | null>(() => {
  if (!target) return null;
  if (target.kind === 'student') {
    const s = target.student;
    return {
      userId: null,
      studentId: s._id,
      name: s.name,
      email: s.email ?? '',
      role: 'student',
      active: s.active,
      hasAccount: false,
      hasPassword: false,
      googleLinked: false,
      student: {
        _id: s._id,
        name: s.name,
        phone: s.phone ?? '',
        email: s.email ?? '',
        level: s.level,
        notes: s.notes ?? '',
        active: s.active,
      },
    };
  }
  const acc = target.account;
  return {
    userId: acc.id,
    studentId: null,
    name: acc.name,
    email: acc.email,
    role: target.kind === 'coach' ? 'coach' : 'coordinator',
    active: acc.active,
    hasAccount: true,
    hasPassword: true,
    googleLinked: false,
    student: null,
  };
});

const displayProfile = computed<AdminAccountProfile | null>(
  () => profile.value ?? fallbackProfile.value,
);

const roleLabel = computed(() => {
  const role: UserRole | undefined = displayProfile.value?.role;
  switch (role) {
    case 'coach':
      return 'Professor';
    case 'coordinator':
      return 'Coordenador';
    default:
      return 'Aluno';
  }
});

const roleSeverity = computed<'success' | 'info' | 'contrast'>(() => {
  switch (displayProfile.value?.role) {
    case 'coach':
      return 'success';
    case 'coordinator':
      return 'contrast';
    default:
      return 'info';
  }
});

const avatarColor = computed(() => {
  switch (displayProfile.value?.role) {
    case 'coach':
      return 'linear-gradient(135deg, #197b7d, #115759)';
    case 'coordinator':
      return 'linear-gradient(135deg, #4b3f72, #2b2447)';
    default:
      return '#D9622B';
  }
});

const initials = computed(() => {
  const name = displayProfile.value?.name?.trim() ?? '';
  if (!name) return '?';
  const parts = name.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
});

const canSetPassword = computed(() => {
  const p = displayProfile.value;
  if (!p) return false;
  if (p.role === 'student') {
    return p.hasAccount || p.email.trim().length > 0;
  }
  return Boolean(p.userId);
});

const accountStatusLabel = computed(() => {
  const p = displayProfile.value;
  if (!p) return '';
  if (!p.hasAccount) return 'Sem conta de login ainda';
  if (p.googleLinked && !p.hasPassword) return 'Conta Google (sem senha local)';
  if (p.googleLinked && p.hasPassword) return 'E-mail/Senha + Google';
  return 'Conta ativa com e-mail e senha';
});

function resetPasswordFields() {
  errorMessage.value = '';
  successMessage.value = '';
  passwordForm.newPassword = '';
  passwordForm.confirmPassword = '';
}

watch(
  () => [visible.value, target] as const,
  async ([isOpen, currentTarget], _prev, onCleanup) => {
    if (!isOpen || !currentTarget) return;

    const controller = new AbortController();
    onCleanup(() => controller.abort());

    resetPasswordFields();
    profile.value = null;
    loadingProfile.value = true;

    try {
      if (currentTarget.kind === 'student') {
        profile.value = await authApi.getAdminStudentProfile(
          currentTarget.student._id,
          controller.signal,
        );
      } else {
        profile.value = await authApi.getAdminUserProfile(
          currentTarget.account.id,
          controller.signal,
        );
      }
    } catch (err) {
      if (isRequestCanceled(err)) return;
      errorMessage.value = extractErrorMessage(
        err,
        'Não foi possível carregar os dados de acesso deste perfil.',
      );
    } finally {
      if (!controller.signal.aborted) {
        loadingProfile.value = false;
      }
    }
  },
  { immediate: true },
);

async function handleResetPassword() {
  if (!target) return;
  errorMessage.value = '';
  successMessage.value = '';

  if (!passwordForm.newPassword || !passwordForm.confirmPassword) {
    errorMessage.value = 'Preencha a nova senha e a confirmação de senha.';
    return;
  }
  if (passwordForm.newPassword.length < 6) {
    errorMessage.value = 'A nova senha deve ter pelo menos 6 caracteres.';
    return;
  }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    errorMessage.value = 'A confirmação da nova senha não confere.';
    return;
  }

  saving.value = true;
  try {
    const payload = {
      newPassword: passwordForm.newPassword,
      confirmPassword: passwordForm.confirmPassword,
    };

    const res =
      target.kind === 'student'
        ? await authApi.adminResetStudentPassword(target.student._id, payload)
        : await authApi.adminResetUserPassword(target.account.id, payload);

    const targetName = displayProfile.value?.name ?? 'usuário';
    const detail = res.accountCreated
      ? `Conta de acesso ativada e senha definida para "${targetName}".`
      : `A nova senha de "${targetName}" já está ativa imediatamente.`;

    toast.add({
      severity: 'success',
      summary: 'Senha alterada',
      detail,
      life: 3600,
    });

    successMessage.value = detail;
    passwordForm.newPassword = '';
    passwordForm.confirmPassword = '';

    if (profile.value) {
      profile.value = {
        ...profile.value,
        hasAccount: true,
        hasPassword: true,
      };
    }

    emit('password-updated');
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}

function handleOpenEditStudent() {
  if (target?.kind !== 'student') return;
  visible.value = false;
  emit('edit-student', target.student);
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="`Perfil — ${roleLabel}`"
    :style="{ width: '32rem', maxWidth: '94vw' }"
    :draggable="false"
  >
    <div v-if="displayProfile" class="form-grid">
      <div class="profile-hero">
        <div
          class="team-avatar profile-avatar"
          :style="{ background: avatarColor }"
        >
          {{ initials }}
        </div>
        <div class="profile-hero-text">
          <div class="profile-hero-name">{{ displayProfile.name }}</div>
          <div class="profile-hero-badges">
            <Tag :value="roleLabel" :severity="roleSeverity" />
            <Tag
              :value="displayProfile.active ? 'Ativo' : 'Inativo'"
              :severity="displayProfile.active ? 'success' : 'danger'"
            />
          </div>
        </div>
      </div>

      <div v-if="loadingProfile" class="profile-skeleton-stack">
        <Skeleton height="2.2rem" borderRadius="10px" />
        <Skeleton height="2.2rem" borderRadius="10px" />
      </div>

      <div v-else class="profile-info-list">
        <div class="profile-info-row">
          <span class="profile-info-label">
            <i class="pi pi-id-card" />
            Tipo de perfil
          </span>
          <span class="profile-info-value">
            <Tag :value="roleLabel" :severity="roleSeverity" />
          </span>
        </div>

        <div class="profile-info-row">
          <span class="profile-info-label">
            <i class="pi pi-user" />
            Nome
          </span>
          <span class="profile-info-value">{{ displayProfile.name }}</span>
        </div>

        <div class="profile-info-row">
          <span class="profile-info-label">
            <i class="pi pi-envelope" />
            E-mail
          </span>
          <span class="profile-info-value email-value">
            {{ displayProfile.email || 'Não cadastrado' }}
          </span>
        </div>

        <div class="profile-info-row">
          <span class="profile-info-label">
            <i class="pi pi-lock" />
            Acesso
          </span>
          <span class="profile-info-value">{{ accountStatusLabel }}</span>
        </div>

        <template v-if="displayProfile.student">
          <div class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-phone" />
              Telefone
            </span>
            <span class="profile-info-value tabular-nums">
              {{ displayProfile.student.phone || 'Não informado' }}
            </span>
          </div>

          <div class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-star" />
              Nível
            </span>
            <span class="profile-info-value">
              <span
                class="level-pill"
                :style="getClassLevelStyle(displayProfile.student.level)"
              >
                {{ displayProfile.student.level }}
              </span>
            </span>
          </div>

          <div v-if="displayProfile.student.notes" class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-comment" />
              Observações
            </span>
            <span class="profile-info-value">
              {{ displayProfile.student.notes }}
            </span>
          </div>
        </template>
      </div>

      <!-- Direct Password Reset Section (Admin Only) -->
      <div class="password-reset-card">
        <div class="password-reset-header">
          <i class="pi pi-key password-reset-icon" />
          <div>
            <h3 class="password-reset-title">
              {{
                displayProfile.hasAccount
                  ? 'Alterar Senha de Acesso'
                  : 'Definir Senha de Acesso'
              }}
            </h3>
            <p class="password-reset-subtitle">
              A alteração é aplicada imediatamente, sem e-mail de confirmação.
            </p>
          </div>
        </div>

        <Message v-if="errorMessage" severity="error" :closable="false">
          {{ errorMessage }}
        </Message>

        <Message v-if="successMessage" severity="success" :closable="false">
          {{ successMessage }}
        </Message>

        <template v-if="!loadingProfile && !canSetPassword">
          <Message severity="warn" :closable="false">
            Este aluno ainda não possui e-mail cadastrado. Adicione um e-mail no
            cadastro do aluno para definir uma senha de acesso.
          </Message>
          <Button
            v-if="target?.kind === 'student'"
            type="button"
            label="Editar cadastro do aluno"
            icon="pi pi-pencil"
            severity="secondary"
            outlined
            size="small"
            @click="handleOpenEditStudent"
          />
        </template>

        <form
          v-else
          id="admin-reset-password-form"
          class="form-grid password-reset-form"
          @submit.prevent="handleResetPassword"
        >
          <Message
            v-if="
              !loadingProfile &&
              displayProfile.role === 'student' &&
              !displayProfile.hasAccount
            "
            severity="info"
            :closable="false"
          >
            Este aluno ainda não criou login. Ao definir uma senha abaixo, o
            acesso será ativado automaticamente com o e-mail
            <strong>{{ displayProfile.email }}</strong
            >.
          </Message>

          <div class="form-field">
            <label for="admin-reset-new-password">Nova Senha *</label>
            <Password
              id="admin-reset-new-password"
              v-model="passwordForm.newPassword"
              :feedback="false"
              toggleMask
              placeholder="Mínimo 6 caracteres"
              :inputProps="{ autocomplete: 'new-password' }"
              fluid
            />
          </div>

          <div class="form-field">
            <label for="admin-reset-confirm-password">
              Confirmar Nova Senha *
            </label>
            <Password
              id="admin-reset-confirm-password"
              v-model="passwordForm.confirmPassword"
              :feedback="false"
              toggleMask
              placeholder="Repita a nova senha"
              :inputProps="{ autocomplete: 'new-password' }"
              fluid
            />
          </div>

          <Button
            id="btn-admin-save-password"
            type="submit"
            :label="
              displayProfile.hasAccount
                ? 'Salvar Nova Senha'
                : 'Ativar Acesso e Salvar Senha'
            "
            icon="pi pi-check"
            :loading="saving"
            :disabled="loadingProfile"
            fluid
          />
        </form>
      </div>
    </div>

    <template #footer>
      <div class="modal-footer-bar">
        <Button
          v-if="target?.kind === 'student'"
          type="button"
          label="Editar dados"
          icon="pi pi-pencil"
          severity="secondary"
          outlined
          size="small"
          @click="handleOpenEditStudent"
        />
        <span v-else />
        <Button
          type="button"
          label="Fechar"
          severity="secondary"
          outlined
          size="small"
          @click="visible = false"
        />
      </div>
    </template>
  </Dialog>
</template>

<style scoped>
.profile-avatar {
  width: 48px;
  height: 48px;
}

.profile-hero-text {
  min-width: 0;
  flex: 1;
}

.profile-hero-badges {
  display: flex;
  align-items: center;
  gap: 0.4rem;
  flex-wrap: wrap;
  margin-top: 0.35rem;
}

.profile-skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.email-value {
  word-break: break-all;
}

.password-reset-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.95rem 1rem;
  border-radius: 12px;
  background: var(--sand-50);
  border: 1px solid var(--border);
}

.password-reset-header {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.password-reset-icon {
  color: var(--sun-600);
  font-size: 1rem;
  margin-top: 0.15rem;
}

.password-reset-title {
  margin: 0;
  font-size: 0.94rem;
  font-weight: 800;
  color: var(--ink-900);
}

.password-reset-subtitle {
  margin: 0.15rem 0 0;
  font-size: 0.78rem;
  color: var(--ink-500);
}

.password-reset-form {
  gap: 0.75rem;
}

.modal-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
}
</style>
