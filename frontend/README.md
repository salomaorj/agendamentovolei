# Frontend — Escolinha Bernard de Vôlei (Vue 3 SPA)

Aplicação web **SPA** em **Vue 3.5** (`<script setup lang="ts">`), **Vite 8**, **PrimeVue 5** e **Vue Router 5**. Em produção é compilada e servida por **Nginx 1.27** (`nginx.conf`).

## Estrutura (`src/`)

| Pasta | Conteúdo |
| --- | --- |
| `views/` | 10 páginas principais: `ScheduleView`, `TournamentView`, `RentalsView`, `MyClassesView`, `BookingsView`, `HistoryView`, `StudentsView`, `CourtsView`, `WhatsAppView`, `AuthView` |
| `components/` | Modais e painéis reutilizáveis (aulas, aluguéis, torneios, alunos, professores/coordenadores, perfil, WhatsApp, exportação) |
| `composables/` | Estado e lógica compartilhada (`useAuth`, `useLiveTournamentCategories`, `useBookingModal`, `useRentalModal`, `useExportBookingModal`, `useNavigationLoading`) |
| `router/` | Rotas e navigation guards por perfil (`index.ts`) |
| `services/` | Cliente Axios (`api.ts`) configurado com `VITE_API_URL` (padrão `/api`) e interceptor de Bearer token |
| `types/` | Contratos TypeScript compartilhados com a API |
| `utils/` | Helpers de datas (`pt-BR`/Brasília), `liveEnrollment.ts`, `tournament.ts`, usuário e exportação |
| `theme/` | Preset visual PrimeVue (`preset.ts`) |

## Scripts (`package.json`)

| Comando | Ação |
| --- | --- |
| `npm run dev` | Sobe o servidor Vite em `http://localhost:5173` com proxy `/api` → `http://localhost:3000` |
| `npm run build` | Executa checagem estrita de tipos (`vue-tsc -b`) e gera build em `dist/` (`vite build`) |
| `npm run preview` | Pré-visualiza o bundle gerado em `dist/` |
| `npm test` | Roda testes unitários nativos (`node --test tests/*.test.mjs`) |

## Proxy e Produção

- **Desenvolvimento (`vite.config.ts`):** encaminha `/api` para `http://localhost:3000`.
- **Produção (`nginx.conf` + `Dockerfile`):** serve `dist/`, aplica headers de segurança/CSP, cache de 1 ano em `/assets/`, rate-limit (`10r/m`) em `/api/auth/` e proxy de `/api/` para `http://backend:3000/api/`.

## Documentação Relacionada

- Setup local e visão geral: [`../README.md`](../README.md)
- Arquitetura C4 (4 níveis): [`../docs/architecture/c4-component.md`](../docs/architecture/c4-component.md)
- Guia funcional e regras de negócio: [`../docs/features.md`](../docs/features.md)
- Rotas SPA, variáveis `VITE_*` e Nginx: [`../docs/reference.md`](../docs/reference.md)
- Regras de Vue/Router/UI do projeto: [`../AGENTS.md`](../AGENTS.md)
