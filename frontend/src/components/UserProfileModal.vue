<script setup lang="ts">
import { computed, shallowRef } from 'vue';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import Select from 'primevue/select';
import Tag from 'primevue/tag';
import { useToast } from 'primevue/usetoast';
import { authApi, extractErrorMessage } from '../services/api';
import {
  STUDENT_GENDERS,
  type AuthUser,
  type StudentGender,
  type StudentWhatsAppNotificationPreferences,
} from '../types';
import { getClassLevelStyle } from '../utils/date';
import { getInitials } from '../utils/user';
import { useAuth } from '../composables/useAuth';
import StudentWhatsAppPreferencesPanel from './StudentWhatsAppPreferencesPanel.vue';

const visible = defineModel<boolean>('visible', { required: true });

const { user } = defineProps<{
  user: AuthUser | null;
}>();

const emit = defineEmits<{
  changePassword: [];
  logout: [];
}>();

const toast = useToast();
const { setStudentWhatsAppNotifications, setStudentGender } = useAuth();
const savingGender = shallowRef(false);

const isStudentProfile = computed(() =>
  Boolean(user?.role === 'student' && user.student),
);

const dialogStyle = computed(() => ({
  width: isStudentProfile.value ? '34rem' : '29rem',
  maxWidth: '94vw',
}));

const roleLabel = computed(() => {
  switch (user?.role) {
    case 'admin':
      return 'Administrador';
    case 'coach':
      return 'Professor';
    case 'coordinator':
      return 'Coordenador';
    default:
      return 'Aluno';
  }
});

const roleSeverity = computed<'warn' | 'success' | 'info' | 'contrast'>(() => {
  switch (user?.role) {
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
  let background = '#197B7D';
  switch (user?.role) {
    case 'admin':
      background = '#D9622B';
      break;
    case 'coach':
      background = '#1F7A5C';
      break;
    case 'coordinator':
      background = '#334E68';
      break;
  }
  return { background };
});

const initials = computed(() => getInitials(user?.name ?? ''));

async function handleGenderChange(gender: StudentGender | null) {
  if (!gender || savingGender.value || gender === user?.student?.gender) return;
  savingGender.value = true;
  try {
    const res = await authApi.updateMyProfile({ gender });
    setStudentGender(res.gender);
    toast.add({
      severity: 'success',
      summary: 'Perfil atualizado',
      detail: `Sexo atualizado para ${res.gender}.`,
      life: 2500,
    });
  } catch (err) {
    toast.add({
      severity: 'error',
      summary: 'Erro ao atualizar perfil',
      detail: extractErrorMessage(err),
      life: 4000,
    });
  } finally {
    savingGender.value = false;
  }
}

function handleWhatsAppPreferencesUpdated(
  preferences: StudentWhatsAppNotificationPreferences,
) {
  setStudentWhatsAppNotifications(preferences);
}

function handleOpenChangePassword() {
  visible.value = false;
  emit('changePassword');
}

function handleLogout() {
  visible.value = false;
  emit('logout');
}
</script>

<template>
  <Dialog
    v-model:visible="visible"
    modal
    header="Meu Perfil"
    :style="dialogStyle"
    :draggable="false"
  >
    <div v-if="user" class="form-grid">
      <div class="profile-hero">
        <div class="team-avatar profile-hero-avatar" :style="avatarStyle">
          {{ initials }}
        </div>
        <div class="profile-hero-text">
          <div class="profile-hero-name">{{ user.name }}</div>
          <div class="profile-hero-tag">
            <Tag :value="roleLabel" :severity="roleSeverity" />
          </div>
        </div>
      </div>

      <div class="profile-info-list">
        <div class="profile-info-row">
          <span class="profile-info-label">
            <i class="pi pi-id-card" aria-hidden="true" />
            Tipo de perfil
          </span>
          <span class="profile-info-value">
            <Tag :value="roleLabel" :severity="roleSeverity" />
          </span>
        </div>

        <div class="profile-info-row">
          <span class="profile-info-label">
            <i class="pi pi-user" aria-hidden="true" />
            Nome
          </span>
          <span class="profile-info-value">{{ user.name }}</span>
        </div>

        <div class="profile-info-row">
          <span class="profile-info-label">
            <i class="pi pi-envelope" aria-hidden="true" />
            E-mail
          </span>
          <span class="profile-info-value">{{ user.email }}</span>
        </div>

        <template v-if="user.student">
          <div class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-phone" aria-hidden="true" />
              Telefone
            </span>
            <span class="profile-info-value tabular-nums">
              {{ user.student.phone || 'Não informado' }}
            </span>
          </div>

          <div class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-star" aria-hidden="true" />
              Nível
            </span>
            <span class="profile-info-value">
              <span
                class="level-pill"
                :style="getClassLevelStyle(user.student.level)"
              >
                {{ user.student.level }}
              </span>
            </span>
          </div>

          <div class="profile-info-row">
            <label for="my-profile-gender" class="profile-info-label">
              <i class="pi pi-users" aria-hidden="true" />
              Sexo
            </label>
            <span class="profile-info-value">
              <Select
                label-id="my-profile-gender"
                :model-value="user.student.gender ?? null"
                :options="STUDENT_GENDERS"
                aria-label="Sexo"
                placeholder="Selecione…"
                size="small"
                :loading="savingGender"
                :disabled="savingGender"
                class="profile-gender-select"
                @update:model-value="handleGenderChange"
              />
            </span>
          </div>

          <div class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-check-circle" aria-hidden="true" />
              Situação
            </span>
            <span class="profile-info-value">
              <Tag
                :value="user.student.active ? 'Ativo' : 'Inativo'"
                :severity="user.student.active ? 'success' : 'warn'"
              />
            </span>
          </div>
        </template>
      </div>

      <StudentWhatsAppPreferencesPanel
        v-if="isStudentProfile && user.student"
        :preferences="user.student.whatsappNotifications"
        :phone="user.student.phone"
        @updated="handleWhatsAppPreferencesUpdated"
      />
    </div>

    <template #footer>
      <div class="profile-footer">
        <div class="profile-footer-actions">
          <Button
            v-if="user?.hasPassword !== false"
            type="button"
            label="Alterar senha"
            icon="pi pi-key"
            severity="secondary"
            outlined
            size="small"
            @click="handleOpenChangePassword"
          />
          <Button
            type="button"
            label="Sair"
            icon="pi pi-sign-out"
            severity="danger"
            text
            size="small"
            @click="handleLogout"
          />
        </div>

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
.profile-hero-avatar {
  width: 48px;
  height: 48px;
}

.profile-hero-text {
  min-width: 0;
  flex: 1;
}

.profile-hero-tag {
  margin-top: 0.3rem;
}

.profile-gender-select {
  min-width: 9.5rem;
}

.profile-footer {
  display: flex;
  align-items: center;
  justify-content: space-between;
  width: 100%;
  gap: 0.5rem;
  flex-wrap: wrap;
}

.profile-footer-actions {
  display: flex;
  align-items: center;
  gap: 0.35rem;
  flex-wrap: wrap;
}
</style>
