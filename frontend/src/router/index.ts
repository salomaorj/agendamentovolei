import { createRouter, createWebHistory } from 'vue-router';
import { useAuth } from '../composables/useAuth';
import { setupNavigationLoading } from '../composables/useNavigationLoading';

const router = createRouter({
  history: createWebHistory(),
  scrollBehavior(to, from, savedPosition) {
    if (savedPosition) {
      return savedPosition;
    }
    if (to.hash) {
      return { el: to.hash, top: 80 };
    }
    if (to.path !== from.path) {
      return { top: 0 };
    }
    return false;
  },
  routes: [
    {
      path: '/entrar',
      name: 'auth',
      component: () => import('../views/AuthView.vue'),
      meta: { title: 'Entrar', guestOnly: true },
    },
    {
      path: '/',
      name: 'schedule',
      component: () => import('../views/ScheduleView.vue'),
      meta: { title: 'Grade das Quadras' },
    },
    {
      path: '/aluguel',
      name: 'rentals',
      component: () => import('../views/RentalsView.vue'),
      meta: {
        title: 'Aluguel de Quadra',
        requiresAuth: true,
        requiresAdmin: true,
      },
    },
    {
      path: '/torneio',
      name: 'tournament',
      component: () => import('../views/TournamentView.vue'),
      meta: { title: 'Torneios' },
    },
    {
      path: '/aula-rapida',
      name: 'quick-class-action',
      component: () => import('../views/QuickClassActionView.vue'),
      meta: { title: 'Gerenciar Vaga na Aula' },
    },
    {
      path: '/minhas-aulas',
      name: 'my-classes',
      component: () => import('../views/MyClassesView.vue'),
      meta: { title: 'Minhas Aulas', requiresAuth: true, requiresStudent: true },
    },
    {
      path: '/agendamentos',
      name: 'bookings',
      component: () => import('../views/BookingsView.vue'),
      meta: { title: 'Aulas', requiresAuth: true, requiresStaff: true },
    },
    {
      path: '/historico',
      name: 'history',
      component: () => import('../views/HistoryView.vue'),
      meta: {
        title: 'Histórico de Aulas',
        requiresAuth: true,
        requiresAdmin: true,
      },
    },
    {
      path: '/alunos',
      name: 'students',
      component: () => import('../views/StudentsView.vue'),
      meta: { title: 'Alunos & Professores', requiresAuth: true, requiresStaff: true },
    },
    {
      path: '/coordenadores',
      redirect: '/alunos',
    },
    {
      path: '/recepcao',
      redirect: '/alunos',
    },
    {
      path: '/times',
      redirect: '/alunos',
    },
    {
      path: '/quadras',
      name: 'courts',
      component: () => import('../views/CourtsView.vue'),
      meta: { title: 'Quadras', requiresAuth: true, requiresAdmin: true },
    },
    {
      path: '/whatsapp',
      name: 'whatsapp',
      component: () => import('../views/WhatsAppView.vue'),
      meta: { title: 'WhatsApp', requiresAuth: true, requiresAdmin: true },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
});

setupNavigationLoading(router);

router.beforeEach(async (to) => {
  const auth = useAuth();
  try {
    await auth.init();
  } catch {
    if (to.meta.requiresAuth) {
      return {
        name: 'auth',
        ...(to.fullPath && to.fullPath !== '/'
          ? { query: { redirect: to.fullPath } }
          : {}),
      };
    }
    return true;
  }

  if (to.meta.guestOnly && auth.isAuthenticated.value) {
    return { name: 'schedule' };
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated.value) {
    return {
      name: 'auth',
      ...(to.fullPath && to.fullPath !== '/'
        ? { query: { redirect: to.fullPath } }
        : {}),
    };
  }

  if (to.meta.requiresAdmin && !auth.isAdmin.value) {
    return { name: 'schedule' };
  }

  if (to.meta.requiresStaff && !auth.isStaff.value) {
    return { name: 'schedule' };
  }

  if (to.meta.requiresStudent && !auth.isStudent.value) {
    return { name: 'schedule' };
  }

  return true;
});

router.afterEach((to) => {
  const title = to.meta?.title as string | undefined;
  document.title = title
    ? `${title} — Escolinha Bernard de Vôlei - Arena Shopping Tijuca`
    : 'Escolinha Bernard de Vôlei - Arena Shopping Tijuca — Agendamento de Vôlei de Praia';
});

export default router;
