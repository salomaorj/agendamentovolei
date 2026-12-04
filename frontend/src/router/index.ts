import { createRouter, createWebHistory } from 'vue-router';
import ScheduleView from '../views/ScheduleView.vue';
import RentalsView from '../views/RentalsView.vue';
import BookingsView from '../views/BookingsView.vue';
import HistoryView from '../views/HistoryView.vue';
import StudentsView from '../views/StudentsView.vue';
import CourtsView from '../views/CourtsView.vue';
import MyClassesView from '../views/MyClassesView.vue';
import AuthView from '../views/AuthView.vue';
import { useAuth } from '../composables/useAuth';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/entrar',
      name: 'auth',
      component: AuthView,
      meta: { title: 'Entrar', guestOnly: true },
    },
    {
      path: '/',
      name: 'schedule',
      component: ScheduleView,
      meta: { title: 'Grade das Quadras' },
    },
    {
      path: '/aluguel',
      name: 'rentals',
      component: RentalsView,
      meta: { title: 'Aluguel de Quadra' },
    },
    {
      path: '/minhas-aulas',
      name: 'my-classes',
      component: MyClassesView,
      meta: { title: 'Minhas Aulas', requiresAuth: true, requiresStudent: true },
    },
    {
      path: '/agendamentos',
      name: 'bookings',
      component: BookingsView,
      meta: { title: 'Aulas', requiresAuth: true, requiresStaff: true },
    },
    {
      path: '/historico',
      name: 'history',
      component: HistoryView,
      meta: { title: 'Histórico de Aulas', requiresAuth: true, requiresStaff: true },
    },
    {
      path: '/alunos',
      name: 'students',
      component: StudentsView,
      meta: { title: 'Alunos & Professores', requiresAuth: true, requiresStaff: true },
    },
    {
      path: '/coordenadores',
      redirect: '/alunos',
    },
    {
      path: '/times',
      redirect: '/alunos',
    },
    {
      path: '/quadras',
      name: 'courts',
      component: CourtsView,
      meta: { title: 'Quadras', requiresAuth: true, requiresAdmin: true },
    },
    {
      path: '/:pathMatch(.*)*',
      redirect: '/',
    },
  ],
});

router.beforeEach(async (to) => {
  const auth = useAuth();
  await auth.init();

  if (to.meta.guestOnly && auth.isAuthenticated.value) {
    return { name: 'schedule' };
  }

  if (to.meta.requiresAuth && !auth.isAuthenticated.value) {
    return { name: 'auth' };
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
