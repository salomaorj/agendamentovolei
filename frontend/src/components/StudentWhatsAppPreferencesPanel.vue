<script setup lang="ts">
import { computed, reactive, shallowRef, watch } from 'vue';
import Button from 'primevue/button';
import Message from 'primevue/message';
import Tag from 'primevue/tag';
import ToggleSwitch from 'primevue/toggleswitch';
import { useToast } from 'primevue/usetoast';
import { authApi, extractErrorMessage } from '../services/api';
import type { StudentWhatsAppNotificationPreferences } from '../types';

type NotificationKey = keyof StudentWhatsAppNotificationPreferences;

interface NotificationOption {
  key: NotificationKey;
  icon: string;
  title: string;
  description: string;
}

const NOTIFICATION_OPTIONS: readonly NotificationOption[] = [
  {
    key: 'coachChanged',
    icon: 'pi pi-user-edit',
    title: 'Troca de professor',
    description:
      'Avisar quando o professor de uma aula em que estou inscrito(a) mudar.',
  },
  {
    key: 'classCancelled',
    icon: 'pi pi-calendar-times',
    title: 'Aula cancelada',
    description:
      'Avisar se alguma aula em que estou inscrito(a) for cancelada.',
  },
  {
    key: 'checkinOpened',
    icon: 'pi pi-bell',
    title: 'Aula liberada para check-in',
    description:
      'Avisar quando o check-in abrir para aulas do meu nível.',
  },
  {
    key: 'enrollmentChanged',
    icon: 'pi pi-users',
    title: 'Nome inserido ou retirado da aula',
    description:
      'Avisar quando a equipe inserir ou retirar meu nome (não notifica ações feitas por mim).',
  },
  {
    key: 'waitlistPromoted',
    icon: 'pi pi-check-circle',
    title: 'Vaga na fila de espera',
    description:
      'Avisar quando eu sair da fila de espera e entrar na lista dos 16 alunos.',
  },
];

const DEFAULT_PREFERENCES: StudentWhatsAppNotificationPreferences = {
  waitlistPromoted: true,
  coachChanged: true,
  classCancelled: true,
  checkinOpened: true,
  enrollmentChanged: true,
};

const { preferences, phone = '' } = defineProps<{
  preferences?: StudentWhatsAppNotificationPreferences;
  phone?: string;
}>();

const emit = defineEmits<{
  updated: [preferences: StudentWhatsAppNotificationPreferences];
}>();

const toast = useToast();

const form = reactive<StudentWhatsAppNotificationPreferences>({
  ...DEFAULT_PREFERENCES,
});
const saving = shallowRef(false);
const errorMessage = shallowRef('');

watch(
  () => preferences,
  (next) => {
    form.waitlistPromoted = next?.waitlistPromoted ?? true;
    form.coachChanged = next?.coachChanged ?? true;
    form.classCancelled = next?.classCancelled ?? true;
    form.checkinOpened = next?.checkinOpened ?? true;
    form.enrollmentChanged = next?.enrollmentChanged ?? true;
  },
  { immediate: true },
);

const enabledCount = computed(() =>
  NOTIFICATION_OPTIONS.reduce(
    (count, option) => count + (form[option.key] ? 1 : 0),
    0,
  ),
);

const allEnabled = computed(
  () => enabledCount.value === NOTIFICATION_OPTIONS.length,
);

const hasPhone = computed(() => phone.trim().length > 0);

const statusTagLabel = computed(
  () => `${enabledCount.value}/${NOTIFICATION_OPTIONS.length} ativas`,
);

const statusTagSeverity = computed<'success' | 'secondary'>(() =>
  enabledCount.value > 0 ? 'success' : 'secondary',
);

async function persistPreferences(
  next: StudentWhatsAppNotificationPreferences,
  previous: StudentWhatsAppNotificationPreferences,
  toastSummary: string,
) {
  if (saving.value) return;
  saving.value = true;
  errorMessage.value = '';

  Object.assign(form, next);

  try {
    const res = await authApi.updateMyWhatsAppNotifications(next);
    Object.assign(form, res.whatsappNotifications);
    emit('updated', res.whatsappNotifications);
    toast.add({
      severity: 'success',
      summary: toastSummary,
      detail: 'Suas preferências de WhatsApp foram salvas.',
      life: 2400,
    });
  } catch (err) {
    Object.assign(form, previous);
    const msg = extractErrorMessage(
      err,
      'Não foi possível salvar suas preferências de notificação.',
    );
    errorMessage.value = msg;
    toast.add({
      severity: 'error',
      summary: 'Erro ao salvar preferências',
      detail: msg,
      life: 4000,
    });
  } finally {
    saving.value = false;
  }
}

function handleToggle(key: NotificationKey, value: boolean) {
  const previous: StudentWhatsAppNotificationPreferences = { ...form };
  const next: StudentWhatsAppNotificationPreferences = {
    ...form,
    [key]: value,
  };
  void persistPreferences(next, previous, 'Preferência atualizada');
}

function handleToggleAll() {
  const targetValue = !allEnabled.value;
  const previous: StudentWhatsAppNotificationPreferences = { ...form };
  const next: StudentWhatsAppNotificationPreferences = {
    waitlistPromoted: targetValue,
    coachChanged: targetValue,
    classCancelled: targetValue,
    checkinOpened: targetValue,
    enrollmentChanged: targetValue,
  };
  void persistPreferences(
    next,
    previous,
    targetValue ? 'Todas as notificações ativadas' : 'Notificações desativadas',
  );
}
</script>

<template>
  <section class="wa-prefs-panel" aria-label="Notificações por WhatsApp">
    <div class="wa-prefs-header">
      <div class="wa-prefs-title-group">
        <span class="wa-prefs-icon-badge" aria-hidden="true">
          <i class="pi pi-whatsapp" />
        </span>
        <div>
          <h3 class="wa-prefs-title">Notificações por WhatsApp</h3>
          <p class="wa-prefs-subtitle">
            Escolha quais avisos automáticos deseja receber
          </p>
        </div>
      </div>

      <div class="wa-prefs-header-actions">
        <Tag :value="statusTagLabel" :severity="statusTagSeverity" />
        <Button
          type="button"
          :label="allEnabled ? 'Desativar todas' : 'Ativar todas'"
          severity="secondary"
          text
          size="small"
          :disabled="saving"
          @click="handleToggleAll"
        />
      </div>
    </div>

    <Message
      v-if="!hasPhone"
      severity="warn"
      :closable="false"
      class="wa-prefs-message"
    >
      Você ainda não tem um telefone/WhatsApp cadastrado. Solicite à
      administração a atualização do seu número para receber os avisos.
    </Message>

    <Message
      v-if="errorMessage"
      severity="error"
      :closable="false"
      class="wa-prefs-message"
    >
      {{ errorMessage }}
    </Message>

    <ul class="wa-prefs-list">
      <li
        v-for="option in NOTIFICATION_OPTIONS"
        :key="option.key"
        class="wa-prefs-row"
      >
        <div class="wa-prefs-row-main">
          <span class="wa-prefs-row-icon" aria-hidden="true">
            <i :class="option.icon" />
          </span>
          <label :for="`wa-pref-${option.key}`" class="wa-prefs-row-copy">
            <span class="wa-prefs-row-title">{{ option.title }}</span>
            <span class="wa-prefs-row-desc">{{ option.description }}</span>
          </label>
        </div>

        <ToggleSwitch
          :input-id="`wa-pref-${option.key}`"
          :model-value="form[option.key]"
          :disabled="saving"
          @update:model-value="handleToggle(option.key, $event)"
        />
      </li>
    </ul>
  </section>
</template>

<style scoped>
.wa-prefs-panel {
  border: 1px solid var(--border);
  border-radius: var(--radius-md);
  background: var(--sand-50);
  padding: 1rem;
  display: flex;
  flex-direction: column;
  gap: 0.85rem;
}

.wa-prefs-header {
  display: flex;
  align-items: flex-start;
  justify-content: space-between;
  gap: 0.75rem;
  flex-wrap: wrap;
}

.wa-prefs-title-group {
  display: flex;
  align-items: center;
  gap: 0.65rem;
}

.wa-prefs-icon-badge {
  width: 34px;
  height: 34px;
  border-radius: 10px;
  background: #dcfce7;
  color: #15803d;
  display: grid;
  place-items: center;
  font-size: 1rem;
  flex-shrink: 0;
}

.wa-prefs-title {
  font-size: 0.94rem;
  font-weight: 800;
  color: var(--ink-900);
}

.wa-prefs-subtitle {
  margin: 0.1rem 0 0;
  font-size: 0.78rem;
  color: var(--ink-500);
}

.wa-prefs-header-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
}

.wa-prefs-message {
  margin: 0;
}

.wa-prefs-list {
  margin: 0;
  padding: 0;
  list-style: none;
  display: flex;
  flex-direction: column;
  gap: 0.55rem;
}

.wa-prefs-row {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 0.85rem;
  padding: 0.7rem 0.8rem;
  border-radius: 10px;
  background: var(--surface);
  border: 1px solid var(--border);
}

.wa-prefs-row-main {
  display: flex;
  align-items: flex-start;
  gap: 0.65rem;
  min-width: 0;
  flex: 1;
}

.wa-prefs-row-icon {
  width: 28px;
  height: 28px;
  border-radius: 8px;
  background: var(--sand-100);
  color: var(--ocean-600);
  display: grid;
  place-items: center;
  font-size: 0.8rem;
  flex-shrink: 0;
  margin-top: 0.1rem;
}

.wa-prefs-row-copy {
  display: flex;
  flex-direction: column;
  gap: 0.12rem;
  cursor: pointer;
  min-width: 0;
}

.wa-prefs-row-title {
  font-size: 0.84rem;
  font-weight: 700;
  color: var(--ink-900);
}

.wa-prefs-row-desc {
  font-size: 0.76rem;
  color: var(--ink-500);
  line-height: 1.4;
}
</style>
