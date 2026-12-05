import { defineConfig } from 'vite';
import vue from '@vitejs/plugin-vue';

export default defineConfig({
  plugins: [vue()],
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            {
              name: 'vue-vendor',
              test: /node_modules[\\/](vue|@vue|vue-router)[\\/]/,
              priority: 30,
            },
            {
              name: 'primevue-theme',
              test: /node_modules[\\/]@primeuix[\\/](themes|styled)[\\/]/,
              priority: 25,
            },
            {
              name: 'primevue-table',
              test: /node_modules[\\/]primevue[\\/](datatable|column|paginator|row)[\\/]/,
              priority: 24,
            },
            {
              name: 'primevue-forms',
              test: /node_modules[\\/]primevue[\\/](datepicker|multiselect|inputnumber|password|select)[\\/]/,
              priority: 23,
            },
            {
              name: 'primevue',
              test: /node_modules[\\/](primevue|@primeuix)[\\/]/,
              priority: 20,
            },
            {
              name: 'vendor',
              test: /node_modules[\\/]/,
              priority: 10,
            },
          ],
        },
      },
    },
  },
  server: {
    port: 5173,
    proxy: {
      '/api': {
        target: 'http://localhost:3000',
        changeOrigin: true,
      },
    },
  },
});
