<script setup lang="ts">
import {
  nextTick,
  onMounted,
  reactive,
  shallowRef,
  useTemplateRef,
  watch,
} from 'vue';
import { useRoute, useRouter } from 'vue-router';
import InputText from 'primevue/inputtext';
import Password from 'primevue/password';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { authApi, extractErrorMessage } from '../services/api';
import { useAuth } from '../composables/useAuth';
import {
  STUDENT_GENDERS,
  STUDENT_LEVELS,
  type StudentGender,
  type StudentLevel,
} from '../types';
import { getClassLevelStyle } from '../utils/date';

interface GoogleAccountsId {
  initialize: (config: {
    client_id: string;
    callback: (response: { credential?: string }) => void;
    cancel_on_tap_outside?: boolean;
  }) => void;
  renderButton: (
    parent: HTMLElement,
    options: {
      type?: 'standard' | 'icon';
      theme?: 'outline' | 'filled_blue' | 'filled_black';
      size?: 'large' | 'medium' | 'small';
      text?: 'signin_with' | 'signup_with' | 'continue_with' | 'signin';
      shape?: 'rectangular' | 'pill' | 'circle' | 'square';
      logo_alignment?: 'left' | 'center';
      width?: number;
      locale?: string;
    },
  ) => void;
}

declare global {
  interface Window {
    google?: {
      accounts?: {
        id?: GoogleAccountsId;
      };
    };
  }
}

let googleScriptPromise: Promise<void> | null = null;

function loadGoogleIdentityScript(): Promise<void> {
  if (typeof window === 'undefined') return Promise.resolve();
  if (window.google?.accounts?.id) return Promise.resolve();
  if (googleScriptPromise) return googleScriptPromise;

  googleScriptPromise = new Promise<void>((resolve, reject) => {
    const existing = document.querySelector<HTMLScriptElement>(
      'script[src="https://accounts.google.com/gsi/client"]',
    );
    if (existing) {
      existing.addEventListener('load', () => resolve(), { once: true });
      existing.addEventListener(
        'error',
        () => reject(new Error('Falha ao carregar login do Google.')),
        { once: true },
      );
      return;
    }

    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = () => resolve();
    script.onerror = () =>
      reject(new Error('Falha ao carregar login do Google.'));
    document.head.appendChild(script);
  });

  return googleScriptPromise;
}

const route = useRoute();
const router = useRouter();
const toast = useToast();
const { login, register, loginWithGoogle, completeGoogleRegistration } =
  useAuth();

function getPostAuthRedirect(): string {
  const raw = route.query.redirect;
  if (
    typeof raw === 'string' &&
    raw.startsWith('/') &&
    !raw.startsWith('//') &&
    !raw.startsWith('/entrar')
  ) {
    return raw;
  }
  return '/';
}

const activeTab = shallowRef<'login' | 'register'>('login');
const loading = shallowRef(false);
const googleLoading = shallowRef(false);
const errorMessage = shallowRef('');

const googleEnabled = shallowRef(false);
const googleClientId = shallowRef('');
const googleBtnContainer = useTemplateRef<HTMLElement>('googleBtnContainer');

const googlePending = shallowRef<{
  registrationToken: string;
  email: string;
} | null>(null);

const googleCompleteForm = reactive<{
  name: string;
  phone: string;
  level: StudentLevel | null;
  gender: StudentGender | null;
}>({
  name: '',
  phone: '',
  level: 'Iniciante',
  gender: null,
});

const loginForm = reactive({
  email: '',
  password: '',
});

const registerForm = reactive<{
  name: string;
  email: string;
  phone: string;
  level: StudentLevel;
  gender: StudentGender | null;
  password: string;
  confirmPassword: string;
}>({
  name: '',
  email: '',
  phone: '',
  level: 'Iniciante',
  gender: null,
  password: '',
  confirmPassword: '',
});

function switchTab(tab: 'login' | 'register') {
  activeTab.value = tab;
  errorMessage.value = '';
}

function showWelcomeToast(user: { name: string; role: string }) {
  toast.add({
    severity: 'success',
    summary: 'Bem-vindo(a)!',
    detail:
      user.role === 'admin'
        ? 'Acesso administrativo liberado.'
        : user.role === 'coach'
          ? `Olá, ${user.name}! Acesso de professor liberado.`
          : user.role === 'coordinator'
            ? `Olá, ${user.name}! Acesso de coordenador liberado.`
            : `Olá, ${user.name}! Escolha uma aula para fazer check-in.`,
    life: 3000,
  });
}

async function renderGoogleButton() {
  if (!googleEnabled.value || !googleClientId.value || googlePending.value) {
    return;
  }

  await nextTick();
  const container = googleBtnContainer.value;
  const gis = window.google?.accounts?.id;
  if (!container || !gis) return;

  container.innerHTML = '';
  const width = Math.min(Math.max(container.clientWidth || 340, 220), 400);

  gis.initialize({
    client_id: googleClientId.value,
    callback: (response) => {
      if (response.credential) {
        void handleGoogleCredential(response.credential);
      } else {
        errorMessage.value =
          'Não foi possível obter a credencial do Google. Tente novamente.';
      }
    },
  });

  gis.renderButton(container, {
    type: 'standard',
    theme: 'outline',
    size: 'large',
    text: 'continue_with',
    shape: 'rectangular',
    logo_alignment: 'left',
    locale: 'pt-BR',
    width,
  });
}

async function initGoogleAuth() {
  try {
    const config = await authApi.getGoogleConfig();
    if (!config.enabled || !config.clientId) {
      googleEnabled.value = false;
      return;
    }

    googleClientId.value = config.clientId;
    googleEnabled.value = true;

    await loadGoogleIdentityScript();
    await renderGoogleButton();
  } catch {
    // Keep email/password auth fully functional if Google script fails to load
    googleEnabled.value = false;
  }
}

async function handleGoogleCredential(idToken: string) {
  errorMessage.value = '';
  googleLoading.value = true;
  try {
    const result = await loginWithGoogle(idToken);
    if (result.status === 'authenticated') {
      showWelcomeToast(result.user);
      await router.replace(getPostAuthRedirect());
      return;
    }

    googlePending.value = {
      registrationToken: result.registrationToken,
      email: result.profile.email,
    };
    googleCompleteForm.name = result.profile.name;
    googleCompleteForm.phone = result.profile.phone;
    googleCompleteForm.level = result.profile.level || 'Iniciante';
    googleCompleteForm.gender = result.profile.gender ?? null;
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    googleLoading.value = false;
  }
}

async function handleCompleteGoogleRegistration() {
  if (!googlePending.value) return;
  errorMessage.value = '';

  const name = googleCompleteForm.name.trim();
  const phone = googleCompleteForm.phone.trim();
  const level = googleCompleteForm.level;
  const gender = googleCompleteForm.gender;

  if (!name || !phone || !level || !gender) {
    errorMessage.value =
      'Informe seu nome completo, WhatsApp/telefone, nível e sexo para concluir o cadastro.';
    return;
  }

  loading.value = true;
  try {
    const user = await completeGoogleRegistration({
      registrationToken: googlePending.value.registrationToken,
      name,
      phone,
      level,
      gender,
    });
    toast.add({
      severity: 'success',
      summary: 'Conta criada com sucesso!',
      detail: `Bem-vindo(a), ${user.name}! Você já pode reservar sua vaga nas aulas.`,
      life: 3500,
    });
    await router.replace(getPostAuthRedirect());
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loading.value = false;
  }
}

function cancelGoogleRegistration() {
  googlePending.value = null;
  errorMessage.value = '';
  void renderGoogleButton();
}

async function handleLogin() {
  errorMessage.value = '';
  if (!loginForm.email.trim() || !loginForm.password) {
    errorMessage.value = 'Informe seu e-mail e senha para entrar.';
    return;
  }

  loading.value = true;
  try {
    const user = await login({
      email: loginForm.email.trim(),
      password: loginForm.password,
    });
    showWelcomeToast(user);
    await router.replace(getPostAuthRedirect());
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loading.value = false;
  }
}

async function handleRegister() {
  errorMessage.value = '';
  if (
    !registerForm.name.trim() ||
    !registerForm.email.trim() ||
    !registerForm.phone.trim() ||
    !registerForm.level ||
    !registerForm.gender ||
    !registerForm.password
  ) {
    errorMessage.value = 'Preencha todos os campos obrigatórios.';
    return;
  }
  if (registerForm.password.length < 8) {
    errorMessage.value = 'A senha deve ter pelo menos 8 caracteres.';
    return;
  }
  if (registerForm.password !== registerForm.confirmPassword) {
    errorMessage.value = 'As senhas digitadas não conferem.';
    return;
  }

  loading.value = true;
  try {
    const user = await register({
      name: registerForm.name.trim(),
      email: registerForm.email.trim(),
      phone: registerForm.phone.trim(),
      level: registerForm.level,
      gender: registerForm.gender,
      password: registerForm.password,
    });
    toast.add({
      severity: 'success',
      summary: 'Conta criada com sucesso!',
      detail: `Bem-vindo(a), ${user.name}! Você já pode reservar sua vaga nas aulas.`,
      life: 3500,
    });
    await router.replace(getPostAuthRedirect());
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loading.value = false;
  }
}

watch(googlePending, (pending) => {
  if (!pending && googleEnabled.value) {
    void renderGoogleButton();
  }
});

onMounted(() => {
  void initGoogleAuth();
});
</script>

<template>
  <div class="auth-page">
    <div class="auth-card surface-card">
      <div class="auth-header">
        <div class="brand-mark auth-brand-mark" aria-hidden="true">
          <svg
            width="26"
            height="26"
            viewBox="0 0 24 24"
            fill="none"
            stroke="currentColor"
            stroke-width="2"
            stroke-linecap="round"
            stroke-linejoin="round"
          >
            <circle cx="12" cy="12" r="9.5" />
            <path d="M2.8 10.5c4.5-1.2 9.5-.5 13.7 2.5" />
            <path d="M11 2.6c2.6 3.7 3.8 8.3 3.2 13.2" />
            <path d="M6.8 20c1.4-4 4.8-7 9-8.2" />
          </svg>
        </div>
        <h1 class="auth-title">
          Escolinha Bernard de Vôlei - Arena Shopping Tijuca
        </h1>
        <p class="auth-subtitle">
          Aulas de hora em hora na Quadra 1 e Quadra 2 · Até 16 alunos por aula
        </p>
      </div>

      <!-- Step 2 for First-Time Google Students: Mandatory Phone & Level -->
      <template v-if="googlePending">
        <div class="google-linked-banner">
          <div class="google-banner-header">
            <i class="pi pi-google google-banner-icon" />
            <strong class="google-banner-title">
              Complete seu cadastro de aluno
            </strong>
          </div>
          <div class="google-banner-sub">
            Conta Google vinculada:
            <strong class="google-banner-email">
              {{ googlePending.email }}
            </strong>
          </div>
        </div>

        <Message
          v-if="errorMessage"
          severity="error"
          :closable="false"
          class="auth-error-msg"
        >
          {{ errorMessage }}
        </Message>

        <form class="form-grid" @submit.prevent="handleCompleteGoogleRegistration">
          <div class="form-field">
            <label for="google-reg-name">Nome Completo *</label>
            <InputText
              id="google-reg-name"
              v-model="googleCompleteForm.name"
              autocomplete="name"
              placeholder="Ex: Ana Clara Silva"
              fluid
            />
          </div>

          <div class="form-field">
            <label for="google-reg-phone">WhatsApp / Telefone *</label>
            <InputText
              id="google-reg-phone"
              v-model="googleCompleteForm.phone"
              type="tel"
              inputmode="tel"
              autocomplete="tel"
              placeholder="(21) 99999-9999"
              fluid
            />
          </div>

          <div class="form-row">
            <div class="form-field">
              <label for="google-reg-level">Nível *</label>
              <Select
                id="google-reg-level"
                v-model="googleCompleteForm.level"
                :options="STUDENT_LEVELS"
                placeholder="Selecione seu nível"
                fluid
              >
                <template #value="{ value, placeholder }">
                  <span
                    v-if="value"
                    class="level-pill"
                    :style="getClassLevelStyle(value)"
                  >
                    {{ value }}
                  </span>
                  <span v-else>{{ placeholder }}</span>
                </template>
                <template #option="{ option }">
                  <span class="level-pill" :style="getClassLevelStyle(option)">
                    {{ option }}
                  </span>
                </template>
              </Select>
            </div>

            <div class="form-field">
              <label for="google-reg-gender">Sexo *</label>
              <Select
                label-id="google-reg-gender"
                v-model="googleCompleteForm.gender"
                :options="STUDENT_GENDERS"
                placeholder="Selecione…"
                required
                fluid
              />
            </div>
          </div>

          <div class="google-complete-actions">
            <Button
              id="btn-complete-google-register"
              type="submit"
              label="Concluir Cadastro"
              icon="pi pi-check"
              :loading="loading"
              fluid
            />
            <Button
              type="button"
              label="Voltar e usar outra conta"
              severity="secondary"
              text
              size="small"
              :disabled="loading"
              @click="cancelGoogleRegistration"
            />
          </div>
        </form>
      </template>

      <!-- Standard Login / Register Flow -->
      <template v-else>
        <div class="auth-tabs" role="tablist">
          <button
            type="button"
            role="tab"
            class="auth-tab"
            :class="{ active: activeTab === 'login' }"
            :aria-selected="activeTab === 'login'"
            @click="switchTab('login')"
          >
            <i class="pi pi-sign-in" aria-hidden="true" />
            Entrar
          </button>
          <button
            type="button"
            role="tab"
            class="auth-tab"
            :class="{ active: activeTab === 'register' }"
            :aria-selected="activeTab === 'register'"
            @click="switchTab('register')"
          >
            <i class="pi pi-user-plus" aria-hidden="true" />
            Criar Conta
          </button>
        </div>

        <Message
          v-if="errorMessage"
          severity="error"
          :closable="false"
          class="auth-error-msg"
        >
          {{ errorMessage }}
        </Message>

        <!-- Google Sign-In Section (shown automatically when GOOGLE_CLIENT_ID is configured) -->
        <div v-if="googleEnabled" class="google-auth-section">
          <div
            ref="googleBtnContainer"
            class="google-btn-host"
            :class="{ 'is-loading': googleLoading }"
          />
          <div v-if="googleLoading" class="google-loading-hint">
            <i class="pi pi-spin pi-spinner google-loading-icon" aria-hidden="true" />
            Validando sua conta Google…
          </div>

          <div class="auth-divider" aria-hidden="true">
            <span>ou continue com e-mail e senha</span>
          </div>
        </div>

        <!-- Login Form (Admin or Student) -->
        <form
          v-if="activeTab === 'login'"
          class="form-grid"
          @submit.prevent="handleLogin"
        >
          <div class="form-field">
            <label for="login-email">E-mail</label>
            <InputText
              id="login-email"
              v-model="loginForm.email"
              type="email"
              autocomplete="email"
              spellcheck="false"
              placeholder="seu@email.com.br"
              fluid
            />
          </div>

          <div class="form-field">
            <label for="login-password">Senha</label>
            <Password
              id="login-password"
              v-model="loginForm.password"
              :feedback="false"
              toggleMask
              placeholder="Digite sua senha"
              :inputProps="{ autocomplete: 'current-password' }"
              fluid
            />
          </div>

          <Button
            type="submit"
            label="Entrar"
            icon="pi pi-arrow-right"
            iconPos="right"
            :loading="loading"
            fluid
            class="auth-submit-btn"
          />

          <p class="auth-hint">
            Administradores e alunos cadastrados entram com o mesmo formulário
            usando e-mail e senha.
          </p>
        </form>

        <!-- Student Registration Form -->
        <form v-else class="form-grid" @submit.prevent="handleRegister">
          <div class="form-field">
            <label for="reg-name">Nome Completo *</label>
            <InputText
              id="reg-name"
              v-model="registerForm.name"
              autocomplete="name"
              placeholder="Ex: Ana Clara Silva"
              fluid
            />
          </div>

          <div class="form-row">
            <div class="form-field">
              <label for="reg-email">E-mail *</label>
              <InputText
                id="reg-email"
                v-model="registerForm.email"
                type="email"
                autocomplete="email"
                spellcheck="false"
                placeholder="voce@email.com.br"
                fluid
              />
            </div>

            <div class="form-field">
              <label for="reg-phone">WhatsApp / Telefone *</label>
              <InputText
                id="reg-phone"
                v-model="registerForm.phone"
                type="tel"
                inputmode="tel"
                autocomplete="tel"
                placeholder="(21) 99999-9999"
                fluid
              />
            </div>
          </div>

          <div class="form-row">
            <div class="form-field">
              <label for="reg-level">Nível *</label>
              <Select
                id="reg-level"
                v-model="registerForm.level"
                :options="STUDENT_LEVELS"
                fluid
              />
            </div>

            <div class="form-field">
              <label for="reg-gender">Sexo *</label>
              <Select
                label-id="reg-gender"
                v-model="registerForm.gender"
                :options="STUDENT_GENDERS"
                placeholder="Selecione…"
                required
                fluid
              />
            </div>
          </div>

          <div class="form-row">
            <div class="form-field">
              <label for="reg-password">Senha *</label>
              <Password
                id="reg-password"
                v-model="registerForm.password"
                :feedback="false"
                toggleMask
                placeholder="Mínimo 8 caracteres"
                :inputProps="{ autocomplete: 'new-password' }"
                fluid
              />
            </div>

            <div class="form-field">
              <label for="reg-confirm">Confirmar Senha *</label>
              <Password
                id="reg-confirm"
                v-model="registerForm.confirmPassword"
                :feedback="false"
                toggleMask
                placeholder="Repita a senha"
                :inputProps="{ autocomplete: 'new-password' }"
                fluid
              />
            </div>
          </div>

          <Button
            type="submit"
            label="Criar Conta"
            icon="pi pi-check"
            :loading="loading"
            fluid
            class="auth-submit-btn"
          />
        </form>
      </template>

      <div class="auth-back-row">
        <router-link to="/" class="auth-back-link">
          ← Voltar para a grade de horários
        </router-link>
      </div>
    </div>
  </div>
</template>

<style scoped>
.google-banner-header {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}

.google-banner-icon {
  color: var(--ocean-600);
}

.google-banner-title {
  font-size: 0.88rem;
  color: var(--ink-900);
}

.google-banner-sub {
  font-size: 0.8rem;
  color: var(--ink-500);
}

.google-banner-email {
  color: var(--ink-700);
}

.auth-error-msg {
  margin-bottom: 1rem;
}

.google-complete-actions {
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
  margin-top: 0.35rem;
}

.google-loading-hint {
  font-size: 0.78rem;
  color: var(--ink-500);
  text-align: center;
  margin-top: 0.35rem;
}

.google-loading-icon {
  margin-right: 0.3rem;
}

.auth-submit-btn {
  margin-top: 0.35rem;
}

.auth-back-row {
  text-align: center;
  margin-top: 1.15rem;
}

.auth-back-link {
  font-size: 0.82rem;
  font-weight: 600;
  color: var(--ocean-600);
  text-decoration: none;
}
</style>
