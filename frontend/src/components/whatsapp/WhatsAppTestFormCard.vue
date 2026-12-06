<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import Button from 'primevue/button';
import InputText from 'primevue/inputtext';
import Message from 'primevue/message';
import Textarea from 'primevue/textarea';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, whatsappApi } from '../../services/api';
import type { SendTestWhatsAppResponse } from '../../types';

const MAX_MESSAGE_LENGTH = 1000;
const NON_DIGIT_PATTERN = /\D/g;

const SAMPLE_WAITLIST_MESSAGE = [
  '🏐 *Vaga confirmada na aula!*',
  '',
  'Olá! Este é um teste de notificação da fila de espera da Escolinha Bernard de Vôlei - Arena Shopping Tijuca.',
  'Quando um aluno sair da fila de espera e entrar na lista dos 16 alunos, ele receberá um aviso automático como este.',
].join('\n');

const { configured, connected } = defineProps<{
  configured: boolean;
  connected: boolean;
}>();

const toast = useToast();

const phone = shallowRef('');
const customMessage = shallowRef('');
const sending = shallowRef(false);
const errorMessage = shallowRef('');
const lastResult = shallowRef<SendTestWhatsAppResponse | null>(null);

const phoneDigitsCount = computed(
  () => phone.value.replace(NON_DIGIT_PATTERN, '').length,
);

const remainingChars = computed(
  () => MAX_MESSAGE_LENGTH - customMessage.value.length,
);

const canSubmit = computed(
  () =>
    configured &&
    !sending.value &&
    phoneDigitsCount.value >= 10 &&
    customMessage.value.length <= MAX_MESSAGE_LENGTH,
);

function fillWaitlistSample() {
  customMessage.value = SAMPLE_WAITLIST_MESSAGE;
}

function clearCustomMessage() {
  customMessage.value = '';
}

async function handleSubmit() {
  errorMessage.value = '';
  lastResult.value = null;

  const trimmedPhone = phone.value.trim();
  const digits = trimmedPhone.replace(NON_DIGIT_PATTERN, '');

  if (digits.length < 10 || digits.length > 15) {
    errorMessage.value =
      'Informe um número de WhatsApp válido com DDD (ex: (21) 99999-9999).';
    return;
  }

  const trimmedMessage = customMessage.value.trim();
  if (trimmedMessage.length > MAX_MESSAGE_LENGTH) {
    errorMessage.value = `A mensagem pode ter no máximo ${MAX_MESSAGE_LENGTH} caracteres.`;
    return;
  }

  if (!configured) {
    errorMessage.value =
      'Configure as variáveis da Evolution API no Coolify antes de enviar um teste.';
    return;
  }

  sending.value = true;
  try {
    const response = await whatsappApi.sendTest({
      phone: trimmedPhone,
      ...(trimmedMessage ? { message: trimmedMessage } : {}),
    });
    lastResult.value = response;

    if (response.sent) {
      toast.add({
        severity: 'success',
        summary: 'Mensagem enviada',
        detail: `Teste enviado para ${response.number}.`,
        life: 3600,
      });
    } else {
      errorMessage.value =
        'A Evolution API não confirmou o envio. Verifique os logs do backend e o status da instância.';
      toast.add({
        severity: 'warn',
        summary: 'Envio não confirmado',
        detail:
          'O backend tentou enviar, mas a Evolution API retornou falha. Verifique a conexão.',
        life: 4500,
      });
    }
  } catch (err) {
    const msg = extractErrorMessage(
      err,
      'Não foi possível enviar a mensagem de teste.',
    );
    errorMessage.value = msg;
    toast.add({
      severity: 'error',
      summary: 'Erro no envio de teste',
      detail: msg,
      life: 4500,
    });
  } finally {
    sending.value = false;
  }
}
</script>

<template>
  <article class="surface-card wa-card">
    <div class="wa-card-header">
      <div class="wa-card-title-group">
        <div class="wa-card-icon wa-card-icon-test" aria-hidden="true">
          <i class="pi pi-send" />
        </div>
        <div>
          <h2 class="wa-card-title">Enviar Mensagem de Teste</h2>
          <p class="wa-card-subtitle">
            Valide o disparo pelo WhatsApp antes de liberar aos alunos
          </p>
        </div>
      </div>
    </div>

    <Message
      v-if="!configured"
      severity="warn"
      :closable="false"
      class="wa-inline-message"
    >
      O envio de teste fica disponível assim que as variáveis da Evolution API
      estiverem configuradas no ambiente.
    </Message>

    <Message
      v-else-if="!connected"
      severity="warn"
      :closable="false"
      class="wa-inline-message"
    >
      A instância não aparece como conectada no momento. Você ainda pode tentar
      disparar um teste para diagnosticar o erro.
    </Message>

    <form class="wa-test-form" @submit.prevent="handleSubmit">
      <div class="form-field">
        <label for="whatsapp-test-phone" class="form-label">
          Número do WhatsApp (com DDD)
        </label>
        <InputText
          id="whatsapp-test-phone"
          v-model="phone"
          type="tel"
          inputmode="tel"
          autocomplete="tel"
          placeholder="(21) 99999-9999"
          :disabled="!configured || sending"
          fluid
        />
        <small class="form-hint">
          Aceita formato local (ex: <code>(21) 99999-9999</code> — DDI 55
          adicionado automaticamente) ou internacional com <code>+</code>.
        </small>
      </div>

      <div class="form-field">
        <div class="form-label-row">
          <label for="whatsapp-test-message" class="form-label">
            Mensagem personalizada (opcional)
          </label>
          <div class="form-label-actions">
            <button
              type="button"
              class="inline-link-btn"
              :disabled="!configured || sending"
              @click="fillWaitlistSample"
            >
              Usar modelo da fila
            </button>
            <button
              v-if="customMessage.length > 0"
              type="button"
              class="inline-link-btn inline-link-muted"
              :disabled="sending"
              @click="clearCustomMessage"
            >
              Limpar
            </button>
          </div>
        </div>
        <Textarea
          id="whatsapp-test-message"
          v-model="customMessage"
          rows="4"
          auto-resize
          :maxlength="MAX_MESSAGE_LENGTH"
          placeholder="Se deixar em branco, será enviada a mensagem padrão de teste da Arena Shopping Tijuca."
          :disabled="!configured || sending"
          fluid
        />
        <div class="form-footer-meta">
          <small class="form-hint">
            Deixe vazio para enviar o texto padrão de verificação.
          </small>
          <small class="char-counter tabular-nums">
            {{ remainingChars }} restantes
          </small>
        </div>
      </div>

      <Message
        v-if="errorMessage"
        severity="error"
        :closable="false"
        class="wa-inline-message"
      >
        {{ errorMessage }}
      </Message>

      <Message
        v-if="lastResult?.sent"
        severity="success"
        :closable="false"
        class="wa-inline-message"
      >
        Mensagem de teste entregue à Evolution API para o número
        <strong>{{ lastResult.number }}</strong>.
      </Message>

      <div class="form-actions">
        <Button
          id="btn-send-whatsapp-test"
          type="submit"
          label="Enviar teste via WhatsApp"
          icon="pi pi-whatsapp"
          :loading="sending"
          :disabled="!canSubmit"
        />
      </div>
    </form>
  </article>
</template>

<style scoped>
.wa-card {
  padding: 1.35rem;
  display: flex;
  flex-direction: column;
  gap: 1.1rem;
}

.wa-card-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 1rem;
}

.wa-card-title-group {
  display: flex;
  align-items: center;
  gap: 0.8rem;
}

.wa-card-icon {
  width: 42px;
  height: 42px;
  border-radius: 12px;
  display: grid;
  place-items: center;
  font-size: 1.15rem;
  flex-shrink: 0;
}

.wa-card-icon-test {
  background: var(--ocean-100);
  color: var(--ocean-600);
}

.wa-card-title {
  font-size: 1.08rem;
  font-weight: 800;
  color: var(--ink-900);
}

.wa-card-subtitle {
  margin: 0.15rem 0 0;
  font-size: 0.82rem;
  color: var(--ink-500);
}

.wa-inline-message {
  margin: 0;
}

.wa-test-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.form-field {
  display: flex;
  flex-direction: column;
  gap: 0.4rem;
}

.form-label-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.form-label {
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink-900);
}

.form-label-actions {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.inline-link-btn {
  border: none;
  background: transparent;
  padding: 0;
  font-size: 0.78rem;
  font-weight: 600;
  color: var(--ocean-600);
  cursor: pointer;
}

.inline-link-btn:hover:not(:disabled) {
  text-decoration: underline;
}

.inline-link-btn:disabled {
  opacity: 0.5;
  cursor: not-allowed;
}

.inline-link-muted {
  color: var(--ink-500);
}

.form-hint {
  font-size: 0.78rem;
  color: var(--ink-500);
  line-height: 1.45;
}

.form-footer-meta {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.char-counter {
  font-size: 0.75rem;
  color: var(--ink-400);
}

.form-actions {
  display: flex;
  justify-content: flex-end;
  padding-top: 0.25rem;
}
</style>
