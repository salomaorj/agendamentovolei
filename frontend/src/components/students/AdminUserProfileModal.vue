<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Dialog from 'primevue/dialog';
import InputText from 'primevue/inputtext';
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
import { useAuth } from '../../composables/useAuth';
import { getClassLevelStyle } from '../../utils/date';
import { getParqAnnualStatus } from '../../utils/parq';
import { getInitials } from '../../utils/user';
import UserRoleSelectorCard from './UserRoleSelectorCard.vue';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export type AdminProfileTarget =
  | { kind: 'student'; student: Student }
  | { kind: 'coach'; account: CoachAccount }
  | { kind: 'coordinator'; account: CoordinatorAccount }
  | { kind: 'admin'; account: CoachAccount };

const visible = defineModel<boolean>('visible', { required: true });

const { target } = defineProps<{
  target: AdminProfileTarget | null;
}>();

const emit = defineEmits<{
  editStudent: [student: Student];
  viewParq: [student: Student];
  emailUpdated: [role: UserRole];
  roleChanged: [payload: { previousRole: UserRole; nextRole: UserRole }];
}>();

const toast = useToast();
const { state: authState } = useAuth();

const loadingProfile = shallowRef(false);
const profile = shallowRef<AdminAccountProfile | null>(null);
const profileErrorMessage = shallowRef('');

const emailInput = shallowRef('');
const savingEmail = shallowRef(false);
const emailErrorMessage = shallowRef('');
const emailSuccessMessage = shallowRef('');

function handleRoleChanged(payload: {
  previousRole: UserRole;
  nextRole: UserRole;
}) {
  visible.value = false;
  emit('roleChanged', payload);
}

const savingPassword = shallowRef(false);
const passwordErrorMessage = shallowRef('');
const passwordSuccessMessage = shallowRef('');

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
      hasStudentRecord: true,
      student: {
        _id: s._id,
        name: s.name,
        phone: s.phone ?? '',
        email: s.email ?? '',
        level: s.level,
        gender: s.gender ?? null,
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
    role:
      target.kind === 'admin'
        ? 'admin'
        : target.kind === 'coach'
          ? 'coach'
          : 'coordinator',
    active: acc.active,
    hasAccount: true,
    hasPassword: true,
    googleLinked: false,
    hasStudentRecord: false,
    student: null,
  };
});

const displayProfile = computed<AdminAccountProfile | null>(
  () => profile.value ?? fallbackProfile.value,
);

const isSelf = computed(() =>
  Boolean(
    displayProfile.value?.userId &&
      displayProfile.value.userId === authState.user?.id,
  ),
);

const roleLabel = computed(() => {
  const role: UserRole | undefined = displayProfile.value?.role;
  switch (role) {
    case 'admin':
      return 'Administrador';
    case 'coach':
      return 'Professor';
    case 'coordinator':
      return 'Recepção';
    default:
      return 'Aluno';
  }
});

const roleSeverity = computed<'warn' | 'success' | 'info' | 'contrast'>(() => {
  switch (displayProfile.value?.role) {
    case 'admin':
      return 'warn';
    case 'coach':
      return 'success';
    case 'coordinator':
      return 'contrast';
    default:
      return 'info';
  }
});

const avatarStyle = computed(() => {
  switch (displayProfile.value?.role) {
    case 'admin':
      return { background: 'linear-gradient(135deg, #d9622b, #b54517)' };
    case 'coach':
      return { background: 'linear-gradient(135deg, #197b7d, #115759)' };
    case 'coordinator':
      return { background: 'linear-gradient(135deg, #4b3f72, #2b2447)' };
    default:
      return { background: '#D9622B' };
  }
});

const studentLevelStyle = computed(() => {
  const level = displayProfile.value?.student?.level;
  return level ? getClassLevelStyle(level) : undefined;
});

const initials = computed(() => getInitials(displayProfile.value?.name ?? ''));

const canSetPassword = computed(() => {
  const p = displayProfile.value;
  if (!p) return false;
  if (p.role === 'student') {
    return p.hasAccount || p.email.trim().length > 0;
  }
  return Boolean(p.userId);
});

const isEmailUnchanged = computed(() => {
  const current = (displayProfile.value?.email ?? '').trim().toLowerCase();
  const next = emailInput.value.trim().toLowerCase();
  return !next || next === current;
});

const accountStatusLabel = computed(() => {
  const p = displayProfile.value;
  if (!p) return '';
  if (!p.hasAccount) return 'Sem conta de login ainda';
  if (p.googleLinked && !p.hasPassword) return 'Conta Google (sem senha local)';
  if (p.googleLinked && p.hasPassword) return 'E-mail/Senha + Google';
  return 'Conta ativa com e-mail e senha';
});

function resetFormStates(initialEmail: string) {
  profileErrorMessage.value = '';
  emailInput.value = initialEmail;
  emailErrorMessage.value = '';
  emailSuccessMessage.value = '';
  passwordErrorMessage.value = '';
  passwordSuccessMessage.value = '';
  passwordForm.newPassword = '';
  passwordForm.confirmPassword = '';
}

watch(
  () => [visible.value, target] as const,
  async ([isOpen, currentTarget], _prev, onCleanup) => {
    if (!isOpen || !currentTarget) return;

    const controller = new AbortController();
    let active = true;
    onCleanup(() => {
      active = false;
      controller.abort();
    });

    const fallbackEmail =
      currentTarget.kind === 'student'
        ? (currentTarget.student.email ?? '')
        : currentTarget.account.email;
    resetFormStates(fallbackEmail);
    profile.value = null;
    loadingProfile.value = true;

    try {
      const loaded =
        currentTarget.kind === 'student'
          ? await authApi.getAdminStudentProfile(
              currentTarget.student._id,
              controller.signal,
            )
          : await authApi.getAdminUserProfile(
              currentTarget.account.id,
              controller.signal,
            );
      if (!active) return;
      profile.value = loaded;
      emailInput.value = loaded.email ?? '';
    } catch (err) {
      if (!active || isRequestCanceled(err)) return;
      profileErrorMessage.value = extractErrorMessage(
        err,
        'Não foi possível carregar os dados de acesso deste perfil.',
      );
    } finally {
      if (active) {
        loadingProfile.value = false;
      }
    }
  },
  { immediate: true },
);

async function handleUpdateEmail() {
  if (!target || displayProfile.value?.googleLinked) return;
  emailErrorMessage.value = '';
  emailSuccessMessage.value = '';

  const normalized = emailInput.value.trim().toLowerCase();
  if (!normalized || !EMAIL_PATTERN.test(normalized)) {
    emailErrorMessage.value = 'Informe um endereço de e-mail válido.';
    return;
  }

  const currentEmail = (displayProfile.value?.email ?? '').trim().toLowerCase();
  if (normalized === currentEmail) {
    emailErrorMessage.value = 'O novo e-mail é igual ao e-mail atual.';
    return;
  }

  savingEmail.value = true;
  try {
    const res =
      target.kind === 'student'
        ? await authApi.adminUpdateStudentEmail(target.student._id, normalized)
        : await authApi.adminUpdateUserEmail(target.account.id, normalized);

    const targetName = displayProfile.value?.name ?? 'usuário';
    const detail = `E-mail de "${targetName}" atualizado para ${res.email}.`;

    toast.add({
      severity: 'success',
      summary: 'E-mail alterado',
      detail,
      life: 3600,
    });

    emailSuccessMessage.value = detail;
    emailInput.value = res.email;

    if (profile.value) {
      profile.value = {
        ...profile.value,
        email: res.email,
        student: profile.value.student
          ? { ...profile.value.student, email: res.email }
          : null,
      };
    }

    emit('emailUpdated', displayProfile.value?.role ?? 'student');
  } catch (err) {
    emailErrorMessage.value = extractErrorMessage(err);
  } finally {
    savingEmail.value = false;
  }
}

async function handleResetPassword() {
  if (!target) return;
  passwordErrorMessage.value = '';
  passwordSuccessMessage.value = '';

  if (!passwordForm.newPassword || !passwordForm.confirmPassword) {
    passwordErrorMessage.value =
      'Preencha a nova senha e a confirmação de senha.';
    return;
  }
  if (passwordForm.newPassword.length < 8) {
    passwordErrorMessage.value =
      'A nova senha deve ter pelo menos 8 caracteres.';
    return;
  }
  if (passwordForm.newPassword !== passwordForm.confirmPassword) {
    passwordErrorMessage.value = 'A confirmação da nova senha não confere.';
    return;
  }

  savingPassword.value = true;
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

    passwordSuccessMessage.value = detail;
    passwordForm.newPassword = '';
    passwordForm.confirmPassword = '';

    if (profile.value) {
      profile.value = {
        ...profile.value,
        hasAccount: true,
        hasPassword: true,
      };
    }
  } catch (err) {
    passwordErrorMessage.value = extractErrorMessage(err);
  } finally {
    savingPassword.value = false;
  }
}

function handleOpenEditStudent() {
  if (target?.kind !== 'student') return;
  visible.value = false;
  emit('editStudent', target.student);
}

function handleOpenViewParq() {
  if (target?.kind !== 'student') return;
  visible.value = false;
  emit('viewParq', target.student);
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    :header="`Perfil — ${roleLabel}`"
    :style="{ width: '33rem', maxWidth: '94vw' }"
    :draggable="false"
  >
    <div v-if="displayProfile" class="form-grid">
      <Message v-if="profileErrorMessage" severity="error" :closable="false">
        {{ profileErrorMessage }}
      </Message>

      <div class="profile-hero">
        <div class="team-avatar profile-avatar" :style="avatarStyle">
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
            <Tag
              v-if="displayProfile.googleLinked"
              value="Google"
              icon="pi pi-google"
              severity="secondary"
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
              <i class="pi pi-star" aria-hidden="true" />
              Nível
            </span>
            <span class="profile-info-value">
              <span class="level-pill" :style="studentLevelStyle">
                {{ displayProfile.student.level }}
              </span>
            </span>
          </div>

          <div class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-users" aria-hidden="true" />
              Sexo
            </span>
            <span class="profile-info-value">
              {{ displayProfile.student.gender || 'Não informado' }}
            </span>
          </div>

          <div v-if="displayProfile.student.notes" class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-comment" aria-hidden="true" />
              Observações
            </span>
            <span class="profile-info-value">
              {{ displayProfile.student.notes }}
            </span>
          </div>

          <div v-if="target?.kind === 'student'" class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-heart" aria-hidden="true" />
              PAR-Q
            </span>
            <span class="profile-info-value profile-parq-value">
              <Tag
                :value="getParqAnnualStatus(target.student.parq).label"
                :severity="getParqAnnualStatus(target.student.parq).severity"
                :icon="
                  getParqAnnualStatus(target.student.parq).state === 'attention'
                    ? 'pi pi-exclamation-triangle'
                    : getParqAnnualStatus(target.student.parq).state === 'expired'
                      ? 'pi pi-refresh'
                      : undefined
                "
              />
              <Button
                type="button"
                label="Ver PAR-Q"
                icon="pi pi-external-link"
                severity="secondary"
                text
                size="small"
                @click="handleOpenViewParq"
              />
            </span>
          </div>
        </template>
      </div>

      <UserRoleSelectorCard
        v-if="!loadingProfile && displayProfile"
        :user-id="displayProfile.userId"
        :user-name="displayProfile.name"
        :current-role="displayProfile.role"
        :has-student-record="Boolean(displayProfile.hasStudentRecord)"
        :is-self="isSelf"
        @role-changed="handleRoleChanged"
      />

      <Message
        v-if="!loadingProfile && displayProfile.role === 'admin'"
        severity="secondary"
        :closable="false"
      >
        Para alterar e-mail ou senha de administrador, use o menu "Meu Perfil"
        da própria conta.
      </Message>

      <!-- Direct Email & Password Management (Coaches & Coordinators — for Students, consolidated inside "Editar Aluno") -->
      <template v-if="target?.kind !== 'student' && displayProfile.role !== 'admin'">
        <!-- Direct Email Update Section (Admin Only, Non-Google Accounts Only) -->
        <div class="admin-action-card">
          <div class="admin-action-header">
            <i class="pi pi-envelope admin-action-icon is-ocean" />
            <div>
              <h3 class="admin-action-title">Alterar E-mail de Acesso</h3>
              <p class="admin-action-subtitle">
                Atualiza o e-mail de login imediatamente, sem confirmação.
              </p>
            </div>
          </div>

          <Message
            v-if="!loadingProfile && displayProfile.googleLinked"
            severity="secondary"
            :closable="false"
          >
            Esta conta foi vinculada com o Google — o e-mail é gerenciado pela
            conta Google e não pode ser alterado manualmente.
          </Message>

          <template v-else>
            <Message
              v-if="emailErrorMessage"
              severity="error"
              :closable="false"
            >
              {{ emailErrorMessage }}
            </Message>

            <Message
              v-if="emailSuccessMessage"
              severity="success"
              :closable="false"
            >
              {{ emailSuccessMessage }}
            </Message>

            <form
              id="admin-update-email-form"
              class="email-update-form"
              @submit.prevent="handleUpdateEmail"
            >
              <div class="form-field email-field">
                <label for="admin-profile-email">E-mail *</label>
                <InputText
                  id="admin-profile-email"
                  v-model="emailInput"
                  type="email"
                  autocomplete="off"
                  spellcheck="false"
                  placeholder="nome@email.com.br"
                  :disabled="loadingProfile"
                  fluid
                />
              </div>

              <Button
                id="btn-admin-save-email"
                type="submit"
                label="Salvar E-mail"
                icon="pi pi-check"
                severity="secondary"
                outlined
                :loading="savingEmail"
                :disabled="loadingProfile || isEmailUnchanged"
                class="email-save-btn"
              />
            </form>
          </template>
        </div>

        <!-- Direct Password Reset Section (Admin Only) -->
        <div class="admin-action-card">
          <div class="admin-action-header">
            <i class="pi pi-key admin-action-icon" />
            <div>
              <h3 class="admin-action-title">
                {{
                  displayProfile.hasAccount
                    ? 'Alterar Senha de Acesso'
                    : 'Definir Senha de Acesso'
                }}
              </h3>
              <p class="admin-action-subtitle">
                A alteração é aplicada imediatamente, sem e-mail de confirmação.
              </p>
            </div>
          </div>

          <Message
            v-if="passwordErrorMessage"
            severity="error"
            :closable="false"
          >
            {{ passwordErrorMessage }}
          </Message>

          <Message
            v-if="passwordSuccessMessage"
            severity="success"
            :closable="false"
          >
            {{ passwordSuccessMessage }}
          </Message>

          <template v-if="!loadingProfile && !canSetPassword">
            <Message severity="warn" :closable="false">
              Este usuário ainda não possui e-mail cadastrado. Informe um e-mail
              na seção acima para liberar a definição de senha de acesso.
            </Message>
          </template>

          <form
            v-else
            id="admin-reset-password-form"
            class="form-grid password-reset-form"
            @submit.prevent="handleResetPassword"
          >
            <div class="form-field">
              <label for="admin-reset-new-password">Nova Senha *</label>
              <Password
                id="admin-reset-new-password"
                v-model="passwordForm.newPassword"
                :feedback="false"
                toggleMask
                placeholder="Mínimo 8 caracteres"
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
              :loading="savingPassword"
              :disabled="loadingProfile"
              fluid
            />
          </form>
        </div>
      </template>
    </div>

    <template #footer>
      <div class="modal-footer-bar">
        <Button
          v-if="target?.kind === 'student'"
          type="button"
          label="Editar Aluno"
          icon="pi pi-pencil"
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

.admin-action-card {
  display: flex;
  flex-direction: column;
  gap: 0.75rem;
  padding: 0.95rem 1rem;
  border-radius: 12px;
  background: var(--sand-50);
  border: 1px solid var(--border);
}

.admin-action-header {
  display: flex;
  align-items: flex-start;
  gap: 0.6rem;
}

.admin-action-icon {
  color: var(--sun-600);
  font-size: 1rem;
  margin-top: 0.15rem;
}

.admin-action-icon.is-ocean {
  color: var(--ocean-600);
}

.admin-action-title {
  margin: 0;
  font-size: 0.94rem;
  font-weight: 800;
  color: var(--ink-900);
}

.admin-action-subtitle {
  margin: 0.15rem 0 0;
  font-size: 0.78rem;
  color: var(--ink-500);
}

.email-update-form {
  display: flex;
  align-items: flex-end;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.email-field {
  flex: 1;
  min-width: 190px;
}

.email-save-btn {
  flex-shrink: 0;
}

.password-reset-form {
  gap: 0.75rem;
}

.profile-parq-value {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  flex-wrap: wrap;
}

.modal-footer-bar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
}
</style>
