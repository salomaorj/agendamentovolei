<script setup lang="ts">
import { computed } from 'vue';
import Dialog from 'primevue/dialog';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import type { AuthUser } from '../types';
import { getClassLevelStyle } from '../utils/date';

const visible = defineModel<boolean>('visible', { required: true });

const { user } = defineProps<{
  user: AuthUser | null;
}>();

const emit = defineEmits<{
  'change-password': [];
  logout: [];
}>();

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

const avatarColor = computed(() => {
  switch (user?.role) {
    case 'admin':
      return '#D9622B';
    case 'coach':
      return '#1F7A5C';
    case 'coordinator':
      return '#334E68';
    default:
      return '#197B7D';
  }
});

const initials = computed(() => {
  const name = user?.name?.trim() ?? '';
  if (!name) return '?';
  const parts = name.split(/\s+/);
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return `${parts[0][0]}${parts[parts.length - 1][0]}`.toUpperCase();
});

function handleOpenChangePassword() {
  visible.value = false;
  emit('change-password');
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
    :style="{ width: '29rem', maxWidth: '94vw' }"
    :draggable="false"
  >
    <div v-if="user" class="form-grid">
      <div class="profile-hero">
        <div
          class="team-avatar"
          :style="{ background: avatarColor, width: '48px', height: '48px' }"
        >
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
          <span class="profile-info-value">{{ user.name }}</span>
        </div>

        <div class="profile-info-row">
          <span class="profile-info-label">
            <i class="pi pi-envelope" />
            E-mail
          </span>
          <span class="profile-info-value">{{ user.email }}</span>
        </div>

        <template v-if="user.student">
          <div class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-phone" />
              Telefone
            </span>
            <span class="profile-info-value tabular-nums">
              {{ user.student.phone || 'Não informado' }}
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
                :style="getClassLevelStyle(user.student.level)"
              >
                {{ user.student.level }}
              </span>
            </span>
          </div>

          <div class="profile-info-row">
            <span class="profile-info-label">
              <i class="pi pi-check-circle" />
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
.profile-hero-text {
  min-width: 0;
  flex: 1;
}

.profile-hero-tag {
  margin-top: 0.3rem;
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
