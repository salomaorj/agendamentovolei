<script setup lang="ts">
import { computed, defineAsyncComponent, shallowRef, watch } from 'vue';
import { RouterLink, RouterView, useRoute, useRouter } from 'vue-router';
import Button from 'primevue/button';
import Toast from 'primevue/toast';
import ConfirmDialog from 'primevue/confirmdialog';
import { useBookingModal } from './composables/useBookingModal';
import { useRentalModal } from './composables/useRentalModal';
import { useExportBookingModal } from './composables/useExportBookingModal';
import { useAuth } from './composables/useAuth';
import { useNavigationLoading } from './composables/useNavigationLoading';

const BookingModal = defineAsyncComponent({
  loader: () => import('./components/BookingModal.vue'),
  delay: 200,
  timeout: 15000,
});
const RentalModal = defineAsyncComponent({
  loader: () => import('./components/RentalModal.vue'),
  delay: 200,
  timeout: 15000,
});
const ExportBookingModal = defineAsyncComponent({
  loader: () => import('./components/ExportBookingModal.vue'),
  delay: 200,
  timeout: 15000,
});
const ChangePasswordModal = defineAsyncComponent({
  loader: () => import('./components/ChangePasswordModal.vue'),
  delay: 200,
  timeout: 15000,
});
const UserProfileModal = defineAsyncComponent({
  loader: () => import('./components/UserProfileModal.vue'),
  delay: 200,
  timeout: 15000,
});

const route = useRoute();
const router = useRouter();
const { isNavigating } = useNavigationLoading();
const { state: bookingModalState, openCreate } = useBookingModal();
const { state: rentalModalState, openCreate: openCreateRental } =
  useRentalModal();
const { state: exportModalState } = useExportBookingModal();
const {
  state: authState,
  isAuthenticated,
  isAdmin,
  isCoach,
  isCoordinator,
  logout,
} = useAuth();

const passwordModalVisible = shallowRef(false);
const profileModalVisible = shallowRef(false);

// Latch flags: download & mount each async modal only when first opened,
// then keep mounted while authenticated so Dialog close animations stay smooth.
const bookingModalLoaded = shallowRef(false);
const rentalModalLoaded = shallowRef(false);
const exportModalLoaded = shallowRef(false);
const passwordModalLoaded = shallowRef(false);
const profileModalLoaded = shallowRef(false);

watch(
  () => bookingModalState.visible,
  (open) => {
    if (open) bookingModalLoaded.value = true;
  },
);
watch(
  () => rentalModalState.visible,
  (open) => {
    if (open) rentalModalLoaded.value = true;
  },
);
watch(
  () => exportModalState.visible,
  (open) => {
    if (open) exportModalLoaded.value = true;
  },
);
watch(passwordModalVisible, (open) => {
  if (open) passwordModalLoaded.value = true;
});
watch(profileModalVisible, (open) => {
  if (open) profileModalLoaded.value = true;
});

const adminNavItems = [
  { to: '/', label: 'Grade', icon: 'pi pi-calendar' },
  { to: '/agendamentos', label: 'Aulas', icon: 'pi pi-list' },
  { to: '/aluguel', label: 'Aluguel', icon: 'pi pi-key' },
  { to: '/torneio', label: 'Torneio', icon: 'pi pi-trophy' },
  { to: '/historico', label: 'Histórico', icon: 'pi pi-history' },
  { to: '/alunos', label: 'Alunos & Prof.', icon: 'pi pi-users' },
  { to: '/quadras', label: 'Quadras', icon: 'pi pi-map-marker' },
  { to: '/whatsapp', label: 'WhatsApp', icon: 'pi pi-whatsapp' },
];

const coachNavItems = [
  { to: '/', label: 'Grade', icon: 'pi pi-calendar' },
  { to: '/agendamentos', label: 'Aulas', icon: 'pi pi-list' },
  { to: '/aluguel', label: 'Aluguel', icon: 'pi pi-key' },
  { to: '/torneio', label: 'Torneio', icon: 'pi pi-trophy' },
  { to: '/historico', label: 'Histórico', icon: 'pi pi-history' },
  { to: '/alunos', label: 'Alunos & Prof.', icon: 'pi pi-users' },
];

const studentNavItems = [
  { to: '/', label: 'Horários & Check-in', icon: 'pi pi-calendar' },
  { to: '/minhas-aulas', label: 'Minhas Aulas', icon: 'pi pi-check-circle' },
  { to: '/aluguel', label: 'Aluguel', icon: 'pi pi-key' },
  { to: '/torneio', label: 'Torneio', icon: 'pi pi-trophy' },
];

const publicNavItems = [
  { to: '/', label: 'Grade de Horários', icon: 'pi pi-calendar' },
  { to: '/aluguel', label: 'Aluguel', icon: 'pi pi-key' },
  { to: '/torneio', label: 'Torneio', icon: 'pi pi-trophy' },
];

const navItems = computed(() => {
  if (!isAuthenticated.value) return publicNavItems;
  if (isAdmin.value) return adminNavItems;
  if (isCoach.value || isCoordinator.value) return coachNavItems;
  return studentNavItems;
});

const userFirstName = computed(() => {
  const fullName = authState.user?.name?.trim() ?? '';
  if (!fullName) return '';
  return fullName.split(/\s+/)[0] ?? fullName;
});

const isAuthRoute = computed(() => route.name === 'auth');
const isRentalsRoute = computed(() => route.name === 'rentals');

watch(isAuthenticated, (loggedIn) => {
  if (!loggedIn) {
    profileModalVisible.value = false;
    passwordModalVisible.value = false;
    bookingModalLoaded.value = false;
    rentalModalLoaded.value = false;
    exportModalLoaded.value = false;
    passwordModalLoaded.value = false;
    profileModalLoaded.value = false;
  }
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
    <a href="#main-content" class="skip-link">
      Pular para o conteúdo principal
    </a>

    <div v-if="isNavigating" class="route-loading-bar" aria-hidden="true" />
    <Toast position="top-right" />
    <ConfirmDialog />
    <BookingModal v-if="isAuthenticated && isAdmin && bookingModalLoaded" />
    <RentalModal
      v-if="isAuthenticated && (isAdmin || isCoordinator) && rentalModalLoaded"
    />
    <ExportBookingModal
      v-if="
        isAuthenticated &&
        (isAdmin || isCoach || isCoordinator) &&
        exportModalLoaded
      "
    />
    <ChangePasswordModal
      v-if="isAuthenticated && passwordModalLoaded"
      v-model:visible="passwordModalVisible"
    />
    <UserProfileModal
      v-if="isAuthenticated && profileModalLoaded"
      v-model:visible="profileModalVisible"
      :user="authState.user"
      @change-password="passwordModalVisible = true"
      @logout="handleLogout"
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
          <div class="brand-text" translate="no">
            <span class="brand-name">Escolinha Bernard de Vôlei</span>
            <span class="brand-sub">Arena Shopping Tijuca</span>
          </div>
        </RouterLink>

        <nav class="app-nav" aria-label="Navegação principal">
          <RouterLink
            v-for="item in navItems"
            :key="item.to"
            :to="item.to"
            class="nav-item"
          >
            <i :class="item.icon" class="nav-item-icon" aria-hidden="true" />
            <span>{{ item.label }}</span>
          </RouterLink>
        </nav>

        <div class="header-actions">
          <template v-if="isAuthenticated">
            <Button
              v-if="isRentalsRoute && (isAdmin || isCoordinator)"
              id="btn-header-new-rental"
              label="Criar Aluguel"
              icon="pi pi-plus"
              size="small"
              aria-label="Criar Aluguel"
              @click="openCreateRental()"
            />
            <Button
              v-else-if="isAdmin"
              id="btn-header-new-booking"
              label="Nova Aula"
              icon="pi pi-plus"
              size="small"
              aria-label="Nova Aula"
              @click="openCreate()"
            />

            <div class="user-chip">
              <button
                id="btn-user-profile"
                type="button"
                class="user-chip-trigger"
                aria-label="Ver meu perfil"
                v-tooltip.bottom="'Ver meu perfil'"
                @click="profileModalVisible = true"
              >
                <i class="pi pi-user user-chip-icon" aria-hidden="true" />
                <span class="user-chip-name">{{ userFirstName }}</span>
              </button>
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

          <RouterLink v-else to="/entrar" class="header-login-link">
            <Button
              id="btn-header-login"
              label="Entrar"
              icon="pi pi-sign-in"
              size="small"
            />
          </RouterLink>
        </div>
      </div>
    </header>

    <main
      id="main-content"
      tabindex="-1"
      :class="isAuthRoute ? 'auth-main' : 'app-main'"
    >
      <RouterView />
    </main>
  </div>
</template>

<style scoped>
.skip-link {
  position: fixed;
  top: 0.65rem;
  left: 0.75rem;
  z-index: 200;
  padding: 0.55rem 0.95rem;
  border-radius: 10px;
  background: var(--ink-900);
  color: #ffffff;
  font-weight: 700;
  font-size: 0.85rem;
  text-decoration: none;
  box-shadow: var(--shadow-lg);
  transform: translateY(-200%);
  transition: transform 0.16s ease;
}

.skip-link:focus-visible {
  transform: translateY(0);
  outline: 2px solid var(--sun-500);
  outline-offset: 2px;
}

.route-loading-bar {
  position: fixed;
  top: 0;
  left: 0;
  right: 0;
  height: 3px;
  z-index: 100;
  background: linear-gradient(
    90deg,
    var(--sun-500),
    var(--ocean-500),
    var(--sun-500)
  );
  background-size: 200% 100%;
  animation: route-loading-slide 1.1s linear infinite;
}

.user-chip-icon {
  font-size: 0.78rem;
  color: var(--sun-600);
}

.header-login-link {
  text-decoration: none;
}

@media (prefers-reduced-motion: reduce) {
  .route-loading-bar {
    animation: none;
  }

  .skip-link {
    transition: none;
  }
}

@keyframes route-loading-slide {
  from {
    background-position: 200% 0;
  }
  to {
    background-position: 0% 0;
  }
}
</style>
