<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router';
import Button from 'primevue/button';
import Toast from 'primevue/toast';
import ConfirmDialog from 'primevue/confirmdialog';
import BookingModal from './components/BookingModal.vue';
import { useBookingModal } from './composables/useBookingModal';

const { openCreate } = useBookingModal();

const navItems = [
  { to: '/', label: 'Grade das Quadras', icon: 'pi pi-calendar' },
  { to: '/agendamentos', label: 'Agendamentos', icon: 'pi pi-list' },
  { to: '/times', label: 'Times', icon: 'pi pi-users' },
  { to: '/quadras', label: 'Quadras (2)', icon: 'pi pi-map-marker' },
];
</script>

<template>
  <div class="app-shell">
    <Toast position="top-right" />
    <ConfirmDialog />
    <BookingModal />

    <header class="app-header">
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
            <span class="brand-name">Escolinha Bernard de Vôlei - Arena Shopping Tijuca</span>
            <span class="brand-sub">Escola de Vôlei de Praia · 2 Quadras</span>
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

        <Button
          id="btn-header-new-booking"
          label="Novo Agendamento"
          icon="pi pi-plus"
          @click="openCreate()"
        />
      </div>
    </header>

    <main class="app-main">
      <RouterView />
    </main>
  </div>
</template>
