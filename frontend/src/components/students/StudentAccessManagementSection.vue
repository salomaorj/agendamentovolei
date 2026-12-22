<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Password from 'primevue/password';
import Skeleton from 'primevue/skeleton';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import {
  authApi,
  extractErrorMessage,
  isRequestCanceled,
} from '../../services/api';
import { useAuth } from '../../composables/useAuth';
import type { AdminAccountProfile, Student, UserRole } from '../../types';
import UserRoleSelectorCard from './UserRoleSelectorCard.vue';

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

const { student, active } = defineProps<{
  student: Student;
  active: boolean;
}>();

const emit = defineEmits<{
  emailUpdated: [email: string];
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

const savingPassword = shallowRef(false);
const passwordErrorMessage = shallowRef('');
const passwordSuccessMessage = shallowRef('');

const passwordForm = reactive({
  newPassword: '',
  confirmPassword: '',
});

const effectiveEmail = computed(
  () => profile.value?.email ?? student.email ?? '',
);

const isSelf = computed(() =>
  Boolean(profile.value?.userId && profile.value.userId === authState.user?.id),
);

const isGoogleLinked = computed(() => Boolean(profile.value?.googleLinked));
const hasAccount = computed(() => Boolean(profile.value?.hasAccount));

const canSetPassword = computed(
  () => hasAccount.value || effectiveEmail.value.trim().length > 0,
);

const isEmailUnchanged = computed(() => {
  const current = effectiveEmail.value.trim().toLowerCase();
  const next = emailInput.value.trim().toLowerCase();
  return !next || next === current;
});

const accountStatusLabel = computed(() => {
  if (!profile.value) return 'Verificando conta de acesso…';
  if (!profile.value.hasAccount) return 'Sem conta de login ainda';
  if (profile.value.googleLinked && !profile.value.hasPassword) {
    return 'Conta Google (sem senha local)';
  }
  if (profile.value.googleLinked && profile.value.hasPassword) {
    return 'E-mail/Senha + Google';
  }
  return 'Conta ativa com e-mail e senha';
});

const accountStatusSeverity = computed<'success' | 'info' | 'secondary'>(() => {
  if (!profile.value?.hasAccount) return 'secondary';
  return profile.value.googleLinked ? 'info' : 'success';
});

function resetLocalStates(initialEmail: string) {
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
  () => [active, student._id] as const,
  async ([isOpen, studentId], _prev, onCleanup) => {
    if (!isOpen || !studentId) return;

    const controller = new AbortController();
    let isCurrent = true;
    onCleanup(() => {
      isCurrent = false;
      controller.abort();
    });

    resetLocalStates(student.email ?? '');
    profile.value = null;
    loadingProfile.value = true;

    try {
      const loaded = await authApi.getAdminStudentProfile(
        studentId,
        controller.signal,
      );
      if (!isCurrent) return;
      profile.value = loaded;
      emailInput.value = loaded.email ?? '';
    } catch (err) {
      if (!isCurrent || isRequestCanceled(err)) return;
      profileErrorMessage.value = extractErrorMessage(
        err,
        'Não foi possível carregar os dados de acesso deste aluno.',
      );
    } finally {
      if (isCurrent) {
        loadingProfile.value = false;
      }
    }
  },
  { immediate: true },
);

async function handleUpdateEmail() {
  if (isGoogleLinked.value) return;
  emailErrorMessage.value = '';
  emailSuccessMessage.value = '';

  const normalized = emailInput.value.trim().toLowerCase();
  if (!normalized || !EMAIL_PATTERN.test(normalized)) {
    emailErrorMessage.value = 'Informe um endereço de e-mail válido.';
    return;
  }

  const currentEmail = effectiveEmail.value.trim().toLowerCase();
  if (normalized === currentEmail) {
    emailErrorMessage.value = 'O novo e-mail é igual ao e-mail atual.';
    return;
  }

  savingEmail.value = true;
  try {
    const res = await authApi.adminUpdateStudentEmail(student._id, normalized);
    const detail = `E-mail de "${student.name}" atualizado para ${res.email}.`;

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

    emit('emailUpdated', res.email);
  } catch (err) {
    emailErrorMessage.value = extractErrorMessage(err);
  } finally {
    savingEmail.value = false;
  }
}

async function handleResetPassword() {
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
    const res = await authApi.adminResetStudentPassword(student._id, {
      newPassword: passwordForm.newPassword,
      confirmPassword: passwordForm.confirmPassword,
    });

    const detail = res.accountCreated
      ? `Conta de acesso ativada e senha definida para "${student.name}".`
      : `A nova senha de "${student.name}" já está ativa imediatamente.`;

    toast.add({
      severity: 'success',
      summary: 'Senha alterada',
      detail,
      life: 3600,
    });

    passwordSuccessMessage.value = detail;
    passwordForm.newPassword = '';
    passwordForm.confirmPassword = '';

    if (res.accountCreated) {
      const reloaded = await authApi.getAdminStudentProfile(student._id);
      profile.value = reloaded;
      emailInput.value = reloaded.email ?? emailInput.value;
    } else if (profile.value) {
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

function handleRoleChanged(payload: {
  previousRole: UserRole;
  nextRole: UserRole;
}) {
  if (profile.value) {
    profile.value = { ...profile.value, role: payload.nextRole };
  }
  emit('roleChanged', payload);
}
</script>

<template>
  <section class="access-section" aria-label="Acesso e credenciais do aluno">
    <div class="access-section-header">
      <div class="access-section-title-row">
        <i class="pi pi-shield access-section-icon" />
        <span class="access-section-title">Acesso do Aluno</span>
      </div>
      <div class="access-section-tags">
        <Tag
          v-if="!loadingProfile"
          :value="accountStatusLabel"
          :severity="accountStatusSeverity"
        />
        <Tag
          v-if="!loadingProfile && isGoogleLinked"
          value="Google"
          icon="pi pi-google"
          severity="secondary"
        />
      </div>
    </div>

    <Message v-if="profileErrorMessage" severity="error" :closable="false">
      {{ profileErrorMessage }}
    </Message>

    <div v-if="loadingProfile" class="access-skeleton-stack">
      <Skeleton height="3rem" borderRadius="10px" />
      <Skeleton height="3rem" borderRadius="10px" />
    </div>

    <template v-else>
      <UserRoleSelectorCard
        :user-id="profile?.userId ?? null"
        :user-name="student.name"
        :current-role="profile?.role ?? 'student'"
        :has-student-record="true"
        :is-self="isSelf"
        @role-changed="handleRoleChanged"
      />

      <!-- Email Update Card -->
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

        <Message v-if="isGoogleLinked" severity="secondary" :closable="false">
          Esta conta foi vinculada com o Google — o e-mail é gerenciado pela
          conta Google e não pode ser alterado manualmente.
        </Message>

        <template v-else>
          <Message v-if="emailErrorMessage" severity="error" :closable="false">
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
            id="student-edit-email-form"
            class="email-update-form"
            @submit.prevent="handleUpdateEmail"
          >
            <div class="form-field email-field">
              <label for="student-edit-access-email">E-mail de acesso *</label>
              <InputText
                id="student-edit-access-email"
                v-model="emailInput"
                type="email"
                autocomplete="off"
                spellcheck="false"
                placeholder="aluno@email.com.br"
                fluid
              />
            </div>

            <Button
              id="btn-student-save-email"
              type="submit"
              label="Salvar E-mail"
              icon="pi pi-check"
              severity="secondary"
              outlined
              :loading="savingEmail"
              :disabled="isEmailUnchanged"
              class="email-save-btn"
            />
          </form>
        </template>
      </div>

      <!-- Direct Password Reset Card -->
      <div class="admin-action-card">
        <div class="admin-action-header">
          <i class="pi pi-key admin-action-icon" />
          <div>
            <h3 class="admin-action-title">
              {{
                hasAccount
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

        <Message v-if="!canSetPassword" severity="warn" :closable="false">
          Este aluno ainda não possui e-mail cadastrado. Informe e salve um
          e-mail acima para liberar a definição de senha de acesso.
        </Message>

        <form
          v-else
          id="student-edit-password-form"
          class="form-grid password-reset-form"
          @submit.prevent="handleResetPassword"
        >
          <Message v-if="!hasAccount" severity="info" :closable="false">
            Este aluno ainda não criou login. Ao definir uma senha abaixo, o
            acesso será ativado automaticamente com o e-mail
            <strong>{{ effectiveEmail }}</strong
            >.
          </Message>

          <div class="form-row">
            <div class="form-field">
              <label for="student-edit-new-password">Nova Senha *</label>
              <Password
                id="student-edit-new-password"
                v-model="passwordForm.newPassword"
                :feedback="false"
                toggleMask
                placeholder="Mínimo 8 caracteres"
                :inputProps="{ autocomplete: 'new-password' }"
                fluid
              />
            </div>

            <div class="form-field">
              <label for="student-edit-confirm-password">
                Confirmar Senha *
              </label>
              <Password
                id="student-edit-confirm-password"
                v-model="passwordForm.confirmPassword"
                :feedback="false"
                toggleMask
                placeholder="Repita a nova senha"
                :inputProps="{ autocomplete: 'new-password' }"
                fluid
              />
            </div>
          </div>

          <Button
            id="btn-student-save-password"
            type="submit"
            :label="
              hasAccount
                ? 'Salvar Nova Senha'
                : 'Ativar Acesso e Salvar Senha'
            "
            icon="pi pi-check"
            severity="secondary"
            outlined
            :loading="savingPassword"
            fluid
          />
        </form>
      </div>
    </template>
  </section>
</template>

<style scoped>
.access-section {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  margin-top: 0.35rem;
  padding-top: 1rem;
  border-top: 1px solid var(--border);
}

.access-section-header {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.access-section-title-row {
  display: flex;
  align-items: center;
  gap: 0.45rem;
}

.access-section-icon {
  color: var(--ocean-600);
  font-size: 0.92rem;
}

.access-section-title {
  font-size: 0.9rem;
  font-weight: 800;
  color: var(--ink-900);
}

.access-section-tags {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}

.access-skeleton-stack {
  display: flex;
  flex-direction: column;
  gap: 0.6rem;
}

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

.admin-action-icon.is-ocean {
  color: var(--ocean-600);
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

.email-update-form {
  display: flex;
  align-items: flex-end;
  gap: 0.55rem;
  flex-wrap: wrap;
}

.email-field {
  flex: 1;
  min-width: 12rem;
}

.email-save-btn {
  flex-shrink: 0;
}

.password-reset-form {
  gap: 0.7rem;
}
</style>
