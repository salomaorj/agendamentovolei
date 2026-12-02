import { createApp } from 'vue';
import PrimeVue from 'primevue/config';
import ToastService from 'primevue/toastservice';
import ConfirmationService from 'primevue/confirmationservice';
import Tooltip from 'primevue/tooltip';
import 'primeicons/primeicons.css';
import './style.css';
import App from './App.vue';
import router from './router';
import { ArenaPreset, ptBrLocale } from './theme/preset';

const app = createApp(App);

app.use(router);
app.use(PrimeVue, {
  license: import.meta.env.VITE_PRIMEUI_LICENSE || undefined,
  theme: {
    preset: ArenaPreset,
    options: {
      darkModeSelector: false,
    },
  },
  locale: ptBrLocale,
});
app.use(ToastService);
app.use(ConfirmationService);
app.directive('tooltip', Tooltip);

app.mount('#app');
