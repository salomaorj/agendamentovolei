<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import InputText from 'primevue/inputtext';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { extractErrorMessage, studentsApi } from '../../services/api';
import type { StudentParq, SubmitParqPayload } from '../../types';
import { formatBrasiliaDateTimeFull } from '../../utils/date';
import {
  computeParqHasMedicalRisk,
  formatCpfInput,
  isValidCpfFormat,
  PARQ_DECLARATION_TEXT,
  PARQ_FORM_TITLE,
  PARQ_HEALTH_QUESTIONS,
  PARQ_IMAGE_AUTHORIZATION_TEXT,
  PARQ_SECTION_INTRO,
  type ParqHealthQuestionKey,
} from '../../utils/parq';

const { initialFullName, initialPhone, parq } = defineProps<{
  initialFullName: string;
  initialPhone: string;
  parq: StudentParq | null;
}>();

const emit = defineEmits<{
  saved: [parq: StudentParq];
}>();

const toast = useToast();
const saving = shallowRef(false);
const errorMessage = shallowRef('');

const form = reactive({
  fullName: '',
  phone: '',
  cpf: '',
  birthDate: '',
  isMinor: null as boolean | null,
  emergencyContactName: '',
  emergencyContactPhone: '',
  imageUseAuthorized: null as boolean | null,
  declarationAccepted: null as boolean | null,
});

const healthAnswers = reactive<Record<ParqHealthQuestionKey, boolean | null>>({
  heartOrBloodPressureIssue: null,
  chestPainDuringActivity: null,
  chestPainLastMonth: null,
  boneOrJointIssue: null,
  dizzinessOrLossOfConsciousness: null,
  continuousMedication: null,
  continuousMedicalTreatment: null,
  heartOrPressureTreatment: null,
  surgeryAffectingActivity: null,
  otherMedicalReason: null,
});

function hydrateForm() {
  form.fullName = parq?.fullName ?? initialFullName ?? '';
  form.phone = parq?.phone ?? initialPhone ?? '';
  form.cpf = parq?.cpf ? formatCpfInput(parq.cpf) : '';
  form.birthDate = parq?.birthDate ?? '';
  form.isMinor = parq ? parq.isMinor : null;
  form.emergencyContactName = parq?.emergencyContactName ?? '';
  form.emergencyContactPhone = parq?.emergencyContactPhone ?? '';
  form.imageUseAuthorized = parq ? parq.imageUseAuthorized : null;
  form.declarationAccepted = parq ? parq.declarationAccepted : null;

  for (const question of PARQ_HEALTH_QUESTIONS) {
    healthAnswers[question.key] = parq ? parq[question.key] : null;
  }
  errorMessage.value = '';
}

watch(() => [parq, initialFullName, initialPhone] as const, hydrateForm, {
  immediate: true,
});

const hasMedicalRisk = computed(() => computeParqHasMedicalRisk(healthAnswers));

const answeredCount = computed(() => {
  let count = 0;
  for (const q of PARQ_HEALTH_QUESTIONS) {
    if (healthAnswers[q.key] !== null) count += 1;
  }
  return count;
});

function handleCpfInput(value: string | undefined) {
  form.cpf = formatCpfInput(value ?? '');
}

async function handleSubmit() {
  errorMessage.value = '';

  const trimmedName = form.fullName.trim();
  const trimmedPhone = form.phone.trim();
  const trimmedEmergencyName = form.emergencyContactName.trim();
  const trimmedEmergencyPhone = form.emergencyContactPhone.trim();

  if (!trimmedName) {
    errorMessage.value = 'Informe o nome completo do(a) aluno/atleta.';
    return;
  }
  if (!trimmedPhone) {
    errorMessage.value = 'Informe o telefone do aluno/atleta.';
    return;
  }
  if (!isValidCpfFormat(form.cpf)) {
    errorMessage.value = 'Informe um CPF válido (11 dígitos).';
    return;
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(form.birthDate)) {
    errorMessage.value = 'Informe a data de nascimento.';
    return;
  }
  if (form.isMinor === null) {
    errorMessage.value = 'Informe se o aluno/atleta é menor de idade.';
    return;
  }
  if (!trimmedEmergencyName || !trimmedEmergencyPhone) {
    errorMessage.value =
      'Informe o nome e o telefone do responsável ou contato de emergência.';
    return;
  }
  if (form.imageUseAuthorized === null) {
    errorMessage.value = 'Selecione uma opção para a autorização de imagem.';
    return;
  }
  if (answeredCount.value < PARQ_HEALTH_QUESTIONS.length) {
    errorMessage.value =
      'Responda todas as 10 perguntas de saúde do questionário PAR-Q.';
    return;
  }
  if (form.declarationAccepted === null) {
    errorMessage.value = 'Selecione uma opção na declaração final.';
    return;
  }

  const payload: SubmitParqPayload = {
    fullName: trimmedName,
    phone: trimmedPhone,
    cpf: form.cpf.trim(),
    birthDate: form.birthDate,
    isMinor: form.isMinor,
    emergencyContactName: trimmedEmergencyName,
    emergencyContactPhone: trimmedEmergencyPhone,
    imageUseAuthorized: form.imageUseAuthorized,
    heartOrBloodPressureIssue: Boolean(healthAnswers.heartOrBloodPressureIssue),
    chestPainDuringActivity: Boolean(healthAnswers.chestPainDuringActivity),
    chestPainLastMonth: Boolean(healthAnswers.chestPainLastMonth),
    boneOrJointIssue: Boolean(healthAnswers.boneOrJointIssue),
    dizzinessOrLossOfConsciousness: Boolean(
      healthAnswers.dizzinessOrLossOfConsciousness,
    ),
    continuousMedication: Boolean(healthAnswers.continuousMedication),
    continuousMedicalTreatment: Boolean(
      healthAnswers.continuousMedicalTreatment,
    ),
    heartOrPressureTreatment: Boolean(healthAnswers.heartOrPressureTreatment),
    surgeryAffectingActivity: Boolean(healthAnswers.surgeryAffectingActivity),
    otherMedicalReason: Boolean(healthAnswers.otherMedicalReason),
    declarationAccepted: form.declarationAccepted,
  };

  saving.value = true;
  try {
    const saved = await studentsApi.submitMyParq(payload);
    toast.add({
      severity: saved.hasMedicalRisk ? 'warn' : 'success',
      summary: 'PAR-Q salvo',
      detail: saved.hasMedicalRisk
        ? 'Formulário salvo. Como houve resposta "Sim", recomendamos avaliação médica antes de iniciar ou intensificar atividades.'
        : 'Questionário PAR-Q salvo com sucesso no seu perfil.',
      life: saved.hasMedicalRisk ? 6000 : 3500,
    });
    emit('saved', saved);
  } catch (err) {
    errorMessage.value = extractErrorMessage(err);
  } finally {
    saving.value = false;
  }
}
</script>

<template>
  <form class="parq-form" novalidate @submit.prevent="handleSubmit">
    <div class="parq-header">
      <div>
        <h3 class="parq-title">{{ PARQ_FORM_TITLE }}</h3>
        <p class="parq-subtitle">
          Preenchimento opcional — fica salvo no seu perfil para consulta da
          equipe.
        </p>
      </div>
      <div class="parq-status-wrap">
        <Tag
          v-if="parq?.hasMedicalRisk"
          value="Atenção médica"
          severity="warn"
          icon="pi pi-exclamation-triangle"
        />
        <Tag
          v-else-if="parq"
          value="Preenchido"
          severity="success"
          icon="pi pi-check-circle"
        />
        <Tag v-else value="Pendente" severity="secondary" />
        <span v-if="parq?.submittedAt" class="parq-updated-at tabular-nums">
          Atualizado em {{ formatBrasiliaDateTimeFull(parq.submittedAt) }}
        </span>
      </div>
    </div>

    <div class="parq-section">
      <h4 class="parq-section-title">Dados pessoais e emergência</h4>

      <div class="parq-grid">
        <div class="form-field">
          <label for="parq-full-name">
            Nome Completo do(a) Aluno/Atleta *
          </label>
          <InputText
            id="parq-full-name"
            v-model="form.fullName"
            autocomplete="name"
            placeholder="Digite o nome completo"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="parq-phone">Telefone do Aluno/Atleta *</label>
          <InputText
            id="parq-phone"
            v-model="form.phone"
            type="tel"
            inputmode="tel"
            autocomplete="tel"
            placeholder="(21) 99999-9999"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="parq-cpf">CPF do Aluno/Atleta *</label>
          <InputText
            id="parq-cpf"
            :model-value="form.cpf"
            inputmode="numeric"
            autocomplete="off"
            spellcheck="false"
            maxlength="14"
            placeholder="000.000.000-00"
            class="tabular-nums"
            fluid
            @update:model-value="handleCpfInput"
          />
        </div>

        <div class="form-field">
          <label for="parq-birth-date">Data de Nascimento *</label>
          <InputText
            id="parq-birth-date"
            v-model="form.birthDate"
            type="date"
            fluid
          />
        </div>
      </div>

      <fieldset class="parq-fieldset">
        <legend class="parq-legend">O aluno/atleta é menor de idade? *</legend>
        <div class="parq-choice-row" role="radiogroup" aria-label="Menor de idade">
          <button
            type="button"
            role="radio"
            class="parq-choice-btn"
            :class="{ 'is-selected': form.isMinor === true }"
            :aria-checked="form.isMinor === true"
            @click="form.isMinor = true"
          >
            Sim
          </button>
          <button
            type="button"
            role="radio"
            class="parq-choice-btn"
            :class="{ 'is-selected': form.isMinor === false }"
            :aria-checked="form.isMinor === false"
            @click="form.isMinor = false"
          >
            Não
          </button>
        </div>
      </fieldset>

      <div class="parq-grid">
        <div class="form-field">
          <label for="parq-emergency-name">
            Nome do Responsável ou Contato de Emergência *
          </label>
          <InputText
            id="parq-emergency-name"
            v-model="form.emergencyContactName"
            placeholder="Nome do contato"
            fluid
          />
        </div>

        <div class="form-field">
          <label for="parq-emergency-phone">
            Telefone do Responsável do Contato de Emergência *
          </label>
          <InputText
            id="parq-emergency-phone"
            v-model="form.emergencyContactPhone"
            type="tel"
            inputmode="tel"
            placeholder="(21) 99999-9999"
            fluid
          />
        </div>
      </div>

      <fieldset class="parq-fieldset">
        <legend class="parq-legend">Autorização de uso de imagem *</legend>
        <p class="parq-legal-text">{{ PARQ_IMAGE_AUTHORIZATION_TEXT }}</p>
        <div
          class="parq-choice-row"
          role="radiogroup"
          aria-label="Autorização de uso de imagem"
        >
          <button
            type="button"
            role="radio"
            class="parq-choice-btn"
            :class="{ 'is-selected': form.imageUseAuthorized === true }"
            :aria-checked="form.imageUseAuthorized === true"
            @click="form.imageUseAuthorized = true"
          >
            Autorizo
          </button>
          <button
            type="button"
            role="radio"
            class="parq-choice-btn"
            :class="{
              'is-selected is-negative': form.imageUseAuthorized === false,
            }"
            :aria-checked="form.imageUseAuthorized === false"
            @click="form.imageUseAuthorized = false"
          >
            Não autorizo
          </button>
        </div>
      </fieldset>
    </div>

    <div class="parq-section">
      <div class="parq-section-head">
        <div>
          <h4 class="parq-section-title">Questionário de saúde (PAR-Q)</h4>
          <p class="parq-section-intro">{{ PARQ_SECTION_INTRO }}</p>
        </div>
        <span class="parq-progress tabular-nums">
          {{ answeredCount }}/{{ PARQ_HEALTH_QUESTIONS.length }}
        </span>
      </div>

      <div class="parq-questions">
        <fieldset
          v-for="(question, index) in PARQ_HEALTH_QUESTIONS"
          :key="question.key"
          class="parq-question-item"
        >
          <legend class="parq-question-label">
            <span class="parq-question-num tabular-nums">{{ index + 1 }}.</span>
            {{ question.label }} *
          </legend>
          <div class="parq-choice-row">
            <button
              type="button"
              role="radio"
              class="parq-choice-btn"
              :class="{ 'is-selected is-warn': healthAnswers[question.key] === true }"
              :aria-checked="healthAnswers[question.key] === true"
              :aria-label="`Sim — pergunta ${index + 1}`"
              @click="healthAnswers[question.key] = true"
            >
              Sim
            </button>
            <button
              type="button"
              role="radio"
              class="parq-choice-btn"
              :class="{ 'is-selected': healthAnswers[question.key] === false }"
              :aria-checked="healthAnswers[question.key] === false"
              :aria-label="`Não — pergunta ${index + 1}`"
              @click="healthAnswers[question.key] = false"
            >
              Não
            </button>
          </div>
        </fieldset>
      </div>

      <Message v-if="hasMedicalRisk" severity="warn" :closable="false">
        Você respondeu "Sim" para uma ou mais perguntas. Recomendamos procurar
        avaliação médica antes de iniciar ou aumentar o nível de atividade
        física. Seu formulário pode ser salvo normalmente e ficará sinalizado
        como "Atenção médica" para a equipe.
      </Message>
    </div>

    <div class="parq-section">
      <fieldset class="parq-fieldset">
        <legend class="parq-legend">Declaração final *</legend>
        <p class="parq-legal-text is-uppercase">{{ PARQ_DECLARATION_TEXT }}</p>
        <div
          class="parq-choice-row"
          role="radiogroup"
          aria-label="Declaração final de responsabilidade"
        >
          <button
            type="button"
            role="radio"
            class="parq-choice-btn"
            :class="{ 'is-selected': form.declarationAccepted === true }"
            :aria-checked="form.declarationAccepted === true"
            @click="form.declarationAccepted = true"
          >
            CONCORDO
          </button>
          <button
            type="button"
            role="radio"
            class="parq-choice-btn"
            :class="{
              'is-selected is-negative': form.declarationAccepted === false,
            }"
            :aria-checked="form.declarationAccepted === false"
            @click="form.declarationAccepted = false"
          >
            NÃO CONCORDO
          </button>
        </div>
      </fieldset>
    </div>

    <Message v-if="errorMessage" severity="error" :closable="false">
      {{ errorMessage }}
    </Message>

    <div class="parq-submit-bar">
      <Button
        id="btn-save-parq"
        type="submit"
        :label="parq ? 'Atualizar PAR-Q' : 'Salvar PAR-Q'"
        icon="pi pi-check"
        :loading="saving"
        :disabled="saving"
      />
    </div>
  </form>
</template>

<style scoped>
.parq-form {
  display: flex;
  flex-direction: column;
  gap: 1rem;
}

.parq-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.parq-title {
  margin: 0;
  font-size: 1rem;
  font-weight: 800;
  color: var(--ink-900);
}

.parq-subtitle {
  margin: 0.15rem 0 0;
  font-size: 0.8rem;
  color: var(--ink-500);
}

.parq-status-wrap {
  display: flex;
  flex-direction: column;
  align-items: flex-end;
  gap: 0.25rem;
}

.parq-updated-at {
  font-size: 0.72rem;
  color: var(--ink-500);
}

.parq-section {
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
  padding: 0.9rem;
  border-radius: 12px;
  border: 1px solid var(--border);
  background: var(--sand-50, #faf9f6);
}

.parq-section-head {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
}

.parq-section-title {
  margin: 0;
  font-size: 0.9rem;
  font-weight: 800;
  color: var(--ink-900);
}

.parq-section-intro {
  margin: 0.2rem 0 0;
  font-size: 0.78rem;
  color: var(--ink-600);
  line-height: 1.45;
}

.parq-progress {
  font-size: 0.78rem;
  font-weight: 700;
  color: var(--ocean-700, #0f766e);
  background: rgba(25, 123, 125, 0.1);
  padding: 0.2rem 0.55rem;
  border-radius: 999px;
  white-space: nowrap;
}

.parq-grid {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(210px, 1fr));
  gap: 0.75rem;
}

.parq-fieldset {
  border: none;
  margin: 0;
  padding: 0;
  display: flex;
  flex-direction: column;
  gap: 0.45rem;
}

.parq-legend {
  font-size: 0.82rem;
  font-weight: 700;
  color: var(--ink-800);
  padding: 0;
}

.parq-legal-text {
  margin: 0;
  font-size: 0.76rem;
  line-height: 1.5;
  color: var(--ink-600);
  padding: 0.65rem 0.75rem;
  border-radius: 8px;
  background: #ffffff;
  border: 1px solid var(--border);
}

.parq-legal-text.is-uppercase {
  font-weight: 600;
  color: var(--ink-700);
}

.parq-questions {
  display: flex;
  flex-direction: column;
  gap: 0.65rem;
}

.parq-question-item {
  border: 1px solid var(--border);
  border-radius: 10px;
  padding: 0.7rem 0.8rem;
  margin: 0;
  background: #ffffff;
  display: flex;
  flex-direction: column;
  gap: 0.5rem;
}

.parq-question-label {
  font-size: 0.82rem;
  line-height: 1.45;
  font-weight: 600;
  color: var(--ink-800);
  padding: 0;
}

.parq-question-num {
  color: var(--ink-500);
  margin-right: 0.25rem;
}

.parq-choice-row {
  display: flex;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.parq-choice-btn {
  appearance: none;
  border: 1px solid var(--border);
  background: #ffffff;
  color: var(--ink-700);
  font-size: 0.8rem;
  font-weight: 700;
  padding: 0.38rem 0.9rem;
  border-radius: 8px;
  cursor: pointer;
  transition:
    background-color 0.14s ease,
    border-color 0.14s ease,
    color 0.14s ease;
}

.parq-choice-btn:hover {
  border-color: var(--ocean-500, #197b7d);
  color: var(--ocean-700, #0f766e);
}

.parq-choice-btn:focus-visible {
  outline: 2px solid var(--ocean-500, #197b7d);
  outline-offset: 2px;
}

.parq-choice-btn.is-selected {
  background: var(--ocean-600, #197b7d);
  border-color: var(--ocean-600, #197b7d);
  color: #ffffff;
}

.parq-choice-btn.is-selected.is-warn {
  background: #d97706;
  border-color: #d97706;
  color: #ffffff;
}

.parq-choice-btn.is-selected.is-negative {
  background: #b91c1c;
  border-color: #b91c1c;
  color: #ffffff;
}

.parq-submit-bar {
  display: flex;
  justify-content: flex-end;
}

@media (prefers-reduced-motion: reduce) {
  .parq-choice-btn {
    transition: none;
  }
}
</style>
