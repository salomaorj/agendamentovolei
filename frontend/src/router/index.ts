import { createRouter, createWebHistory } from 'vue-router';
import ScheduleView from '../views/ScheduleView.vue';
import BookingsView from '../views/BookingsView.vue';
import StudentsView from '../views/StudentsView.vue';
import CourtsView from '../views/CourtsView.vue';

const router = createRouter({
  history: createWebHistory(),
  routes: [
    {
      path: '/',
      name: 'schedule',
      component: ScheduleView,
      meta: { title: 'Grade das Quadras' },
    },
    {
      path: '/agendamentos',
      name: 'bookings',
      component: BookingsView,
      meta: { title: 'Aulas' },
    },
    {
      path: '/alunos',
      name: 'students',
      component: StudentsView,
      meta: { title: 'Alunos' },
    },
    {
      path: '/times',
      redirect: '/alunos',
    },
    {
      path: '/quadras',
      name: 'courts',
      component: CourtsView,
      meta: { title: 'Quadras' },
    },
  ],
});

router.afterEach((to) => {
  const title = to.meta?.title as string | undefined;
  document.title = title
    ? `${title} — Escolinha Bernard de Vôlei - Arena Shopping Tijuca`
    : 'Escolinha Bernard de Vôlei - Arena Shopping Tijuca — Agendamento de Vôlei de Praia';
});

export default router;
