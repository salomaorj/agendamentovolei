<script setup lang="ts">
import { computed, ref, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import Button from 'primevue/button';
import Tag from 'primevue/tag';
import Toast from 'primevue/toast';
import ConfirmDialog from 'primevue/confirmdialog';
import BookingModal from './components/BookingModal.vue';
import ExportBookingModal from './components/ExportBookingModal.vue';
import ChangePasswordModal from './components/ChangePasswordModal.vue';
import { useBookingModal } from './composables/useBookingModal';
import { useAuth } from './composables/useAuth';

const route = useRoute();
const router = useRouter();
const { openCreate } = useBookingModal();
const {
  state: authState,
  isAuthenticated,
  isAdmin,
  isCoach,
  isCoordinator,
  logout,
} = useAuth();

const passwordModalVisible = ref(false);

const adminNavItems = [
  { to: '/', label: 'Grade', icon: 'pi pi-calendar' },
  { to: '/agendamentos', label: 'Aulas', icon: 'pi pi-list' },
  { to: '/historico', label: 'Histórico', icon: 'pi pi-history' },
  { to: '/alunos', label: 'Alunos & Prof.', icon: 'pi pi-users' },
  { to: '/quadras', label: 'Quadras', icon: 'pi pi-map-marker' },
];

const coachNavItems = [
  { to: '/', label: 'Grade', icon: 'pi pi-calendar' },
  { to: '/agendamentos', label: 'Aulas', icon: 'pi pi-list' },
  { to: '/historico', label: 'Histórico', icon: 'pi pi-history' },
  { to: '/alunos', label: 'Alunos & Professores', icon: 'pi pi-users' },
];

const studentNavItems = [
  { to: '/', label: 'Horários & Check-in', icon: 'pi pi-calendar' },
  { to: '/minhas-aulas', label: 'Minhas Aulas', icon: 'pi pi-check-circle' },
];

const publicNavItems = [
  { to: '/', label: 'Grade de Horários', icon: 'pi pi-calendar' },
];

const navItems = computed(() => {
  if (!isAuthenticated.value) return publicNavItems;
  if (isAdmin.value) return adminNavItems;
  if (isCoach.value || isCoordinator.value) return coachNavItems;
  return studentNavItems;
});

const roleLabel = computed(() => {
  if (isAdmin.value) return 'Admin';
  if (isCoach.value) return 'Professor';
  if (isCoordinator.value) return 'Coordenador';
  return 'Aluno';
});

const roleSeverity = computed<'warn' | 'success' | 'info' | 'contrast'>(() => {
  if (isAdmin.value) return 'warn';
  if (isCoach.value) return 'success';
  if (isCoordinator.value) return 'contrast';
  return 'info';
});

const isAuthRoute = computed(() => route.name === 'auth');

watch(isAuthenticated, (loggedIn) => {
  if (!loggedIn && route.meta.requiresAuth) {
    router.replace({ name: 'auth' });
  }
});

async function handleLogout() {
  logout();
  await router.replace({ name: 'schedule' });
}
</script>

<template>
  <div class="app-shell">
    <Toast position="top-right" />
    <ConfirmDialog />
    <BookingModal v-if="isAuthenticated && isAdmin" />
    <ExportBookingModal
      v-if="isAuthenticated && (isAdmin || isCoach || isCoordinator)"
    />
    <ChangePasswordModal
      v-if="isAuthenticated"
      v-model:visible="passwordModalVisible"
    />

    <header v-if="!isAuthRoute" class="app-header">
      <div class="app-header-inner">
        <RouterLink to="/" class="brand-link">
          <div class="brand-mark" aria-hidden="true">
            <svg
              width="22"
              height="22"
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
          <div class="brand-text">
            <span class="brand-name">
              Escolinha Bernard de Vôlei - Arena Shopping Tijuca
            </span>
            <span class="brand-sub">
              Aulas de Hora em Hora · Quadra 1 e Quadra 2
            </span>
          </div>
        </RouterLink>

        <nav class="app-nav" aria-label="Navegação principal">
          <RouterLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="nav-item"
          >
            <i :class="item.icon" style="font-size: 0.88rem" />
            <span>{{ item.label }}</span>
          </RouterLink>
        </nav>

        <div class="header-actions">
          <template v-if="isAuthenticated">
            <Button
              v-if="isAdmin"
              id="btn-header-new-booking"
              label="Nova Aula"
              icon="pi pi-plus"
              size="small"
              @click="openCreate()"
            />

            <div class="user-chip">
              <Tag :value="roleLabel" :severity="roleSeverity" />
              <span class="user-chip-name">{{ authState.user?.name }}</span>
              <Button
                icon="pi pi-key"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Alterar senha"
                v-tooltip.bottom="'Alterar senha'"
                @click="passwordModalVisible = true"
              />
              <Button
                icon="pi pi-sign-out"
                severity="secondary"
                text
                rounded
                size="small"
                aria-label="Sair"
                v-tooltip.bottom="'Sair'"
                @click="handleLogout"
              />
            </div>
          </template>

          <RouterLink v-else to="/entrar" style="text-decoration: none">
            <Button
              id="btn-header-login"
              label="Entrar / Criar Conta"
              icon="pi pi-sign-in"
              size="small"
            />
          </RouterLink>
        </div>
      </div>
    </header>

    <main :class="isAuthRoute ? 'auth-main' : 'app-main'">
      <RouterView />
    </main>
  </div>
</template>
