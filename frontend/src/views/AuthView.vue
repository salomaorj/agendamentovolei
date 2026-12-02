<script setup lang="ts">
import { reactive, ref } from 'vue';
import { useRouter } from 'vue-router';
import InputText from 'primevue/inputtext';
import Password from 'primevue/password';
import Select from 'primevue/select';
import Button from 'primevue/button';
import Message from 'primevue/message';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage } from '../services/api';
import { useAuth } from '../composables/useAuth';
import { STUDENT_LEVELS, type StudentLevel } from '../types';

const router = useRouter();
const toast = useToast();
const { login, register } = useAuth();

const activeTab = ref<'login' | 'register'>('login');
const loading = ref(false);
const errorMessage = ref('');

const loginForm = reactive({
  email: '',
  password: '',
});

const registerForm = reactive<{
  name: string;
  email: string;
  phone: string;
  level: StudentLevel;
  password: string;
  confirmPassword: string;
}>({
  name: '',
  email: '',
  phone: '',
  level: 'Iniciante',
  password: '',
  confirmPassword: '',
});

function switchTab(tab: 'login' | 'register') {
  activeTab.value = tab;
  errorMessage.value = '';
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
    toast.add({
      severity: 'success',
      summary: 'Bem-vindo(a)!',
      detail:
        user.role === 'admin'
          ? 'Acesso administrativo liberado.'
          : user.role === 'coach'
            ? `Olá, ${user.name}! Acesso de professor liberado.`
            : `Olá, ${user.name}! Escolha uma aula para fazer check-in.`,
      life: 3000,
    });
    await router.replace('/');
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
    !registerForm.password
  ) {
    errorMessage.value = 'Preencha todos os campos obrigatórios.';
    return;
  }
  if (registerForm.password.length < 6) {
    errorMessage.value = 'A senha deve ter pelo menos 6 caracteres.';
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
      password: registerForm.password,
    });
    toast.add({
      severity: 'success',
      summary: 'Conta criada com sucesso!',
      detail: `Bem-vindo(a), ${user.name}! Você já pode reservar sua vaga nas aulas.`,
      life: 3500,
    });
    await router.replace('/');
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    loading.value = false;
  }
}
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

      <div class="auth-tabs" role="tablist">
        <button
          type="button"
          role="tab"
          class="auth-tab"
          :class="{ active: activeTab === 'login' }"
          :aria-selected="activeTab === 'login'"
          @click="switchTab('login')"
        >
          <i class="pi pi-sign-in" />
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
          <i class="pi pi-user-plus" />
          Sou Aluno (Criar Conta)
        </button>
      </div>

      <Message
        v-if="errorMessage"
        severity="error"
        :closable="false"
        style="margin-bottom: 1rem"
      >
        {{ errorMessage }}
      </Message>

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
          style="margin-top: 0.35rem"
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
              placeholder="voce@email.com.br"
              fluid
            />
          </div>

          <div class="form-field">
            <label for="reg-phone">WhatsApp / Telefone *</label>
            <InputText
              id="reg-phone"
              v-model="registerForm.phone"
              autocomplete="tel"
              placeholder="(21) 99999-9999"
              fluid
            />
          </div>
        </div>

        <div class="form-field">
          <label for="reg-level">Nível</label>
          <Select
            id="reg-level"
            v-model="registerForm.level"
            :options="STUDENT_LEVELS"
            fluid
          />
        </div>

        <div class="form-row">
          <div class="form-field">
            <label for="reg-password">Senha *</label>
            <Password
              id="reg-password"
              v-model="registerForm.password"
              :feedback="false"
              toggleMask
              placeholder="Mínimo 6 caracteres"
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
          label="Criar Conta de Aluno"
          icon="pi pi-check"
          :loading="loading"
          fluid
          style="margin-top: 0.35rem"
        />
      </form>

      <div style="text-align: center; margin-top: 1.15rem">
        <router-link
          to="/"
          style="
            font-size: 0.82rem;
            font-weight: 600;
            color: var(--ocean-600);
            text-decoration: none;
          "
        >
          ← Voltar para a grade de horários
        </router-link>
      </div>
    </div>
  </div>
</template>
