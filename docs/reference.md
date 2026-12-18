# Referência Técnica — Ambiente, Scripts, Frontend e Nginx

Contratos de configuração, scripts, roteamento da SPA e proxy de produção verificados diretamente no código-fonte.

## 1. Variáveis de Ambiente

### Backend (`backend/.env` ou ambiente do container)

| Variável | Obrigatória (Dev / Prod) | Padrão no código | Onde é lida | Comportamento |
| --- | --- | --- | --- | --- |
| `NODE_ENV` | Não / Sim (`production`) | — | `main.ts`, `auth.module.ts`, `seed.service.ts`, `checkin-release-notifier.service.ts` | Em `production`, endurece JWT/ADMIN/CORS/Swagger; em `test` desativa o poller de check-in |
| `PORT` | Não / Não | `3000` | `backend/src/main.ts` | Porta HTTP da API NestJS |
| `ENABLE_SWAGGER` | Não / Não | `false` em prod; ativo fora de prod | `backend/src/main.ts` | Se `true` em produção, habilita `/api/docs` |
| `MONGODB_URI` | Não / Sim | `mongodb://localhost:27017/agendamentovolei` | `backend/src/app.module.ts` | URI de conexão do MongoDB |
| `MONGODB_DB_NAME` | Não / Não | `agendamentovolei` | `backend/src/app.module.ts` | Nome do banco utilizado pelo Mongoose |
| `CORS_ORIGIN` | Não / Sim* | `*` bloqueado em prod; em dev libera origem | `backend/src/main.ts` | Origens permitidas separadas por vírgula; em prod, fallback usa `[APP_URL]` se `CORS_ORIGIN` vazio |
| `APP_URL` | Não / Recomendada | `""` | `main.ts`, `mail.service.ts`, `whatsapp.service.ts` | URL base em links de notificações e fallback único de CORS em produção |
| `JWT_SECRET` | Não / **Sim (>= 32 chars)** | Dev usa fallback local fixo | `backend/src/auth/auth.module.ts` | Segredo `HS256`; derruba o boot em produção se `< 32` caracteres |
| `ADMIN_NAME` | Não / Não | `Administrador` | `backend/src/seed/seed.service.ts` | Nome da conta inicial de administrador |
| `ADMIN_EMAIL` | Não / Não | `admin@escolinhabernard.com.br` | `backend/src/seed/seed.service.ts` | E-mail da conta inicial de administrador |
| `ADMIN_PASSWORD` | Não / **Sim (>= 8 chars)** | Dev usa `admin123` com aviso | `backend/src/seed/seed.service.ts` | Senha inicial do admin se ainda não houver admin no banco; derruba o boot em prod se `< 8` chars |
| `GOOGLE_CLIENT_ID` | Não / Não | `""` | `backend/src/auth/auth.service.ts` | OAuth 2.0 Web Client ID; se vazio, desabilita login com Google |
| `SMTP_HOST` | Não / Não | `""` | `backend/src/mail/mail.service.ts` | Host SMTP; se vazio, e-mails são apenas registrados em log |
| `SMTP_PORT` | Não / Não | `587` | `backend/src/mail/mail.service.ts` | Porta SMTP (`465` força `secure=true`) |
| `SMTP_SECURE` | Não / Não | `false` (`true` se porta `465`) | `backend/src/mail/mail.service.ts` | Ativa TLS explícito no `nodemailer` |
| `SMTP_USER` | Não / Não | `""` | `backend/src/mail/mail.service.ts` | Usuário SMTP (autentica quando combinado com `SMTP_PASS`) |
| `SMTP_PASS` | Não / Não | `""` | `backend/src/mail/mail.service.ts` | Senha SMTP |
| `SMTP_FROM` | Não / Não | `Escolinha Bernard de Vôlei ... <no-reply@escolinhabernard.com.br>` | `backend/src/mail/mail.service.ts` | Remetente padrão dos e-mails |
| `EVOLUTION_API_URL` | Não / Não | `""` | `backend/src/whatsapp/whatsapp.service.ts` | URL base da Evolution API (`http://` ou `https://`; remove `/manager` final) |
| `EVOLUTION_API_KEY` | Não / Não | `""` | `backend/src/whatsapp/whatsapp.service.ts` | Chave `apikey` enviada no header para a Evolution API |
| `EVOLUTION_INSTANCE_NAME` | Não / Não | `""` | `backend/src/whatsapp/whatsapp.service.ts` | Nome da instância WhatsApp na Evolution API |
| `EVOLUTION_DEFAULT_COUNTRY_CODE` | Não / Não | `55` | `backend/src/whatsapp/whatsapp.service.ts` | DDI padrão aplicado na normalização de telefones |
| `EVOLUTION_DEFAULT_DDD` | Não / Não | `21` | `backend/src/whatsapp/whatsapp.service.ts` | DDD padrão aplicado quando um número local brasileiro vem sem DDD (8 ou 9 dígitos) |

> **Observação sobre `docker-compose.yml`:** atualmente o bloco `environment:` do serviço `backend` em [`docker-compose.yml`](../docker-compose.yml) não repassa `ADMIN_NAME`, `ENABLE_SWAGGER` nem `EVOLUTION_DEFAULT_DDD`. Caso precise definir essas variáveis em um ambiente Docker Compose/Coolify, adicione-as manualmente ao `docker-compose.yml`.

### Frontend (`frontend/.env` ou build args)

| Variável | Obrigatória | Padrão | Onde é lida | Comportamento |
| --- | --- | --- | --- | --- |
| `VITE_API_URL` | Não | `/api` | `frontend/src/services/api.ts`, `frontend/Dockerfile` | Base URL do Axios; `/api` usa o proxy do Vite (dev) ou Nginx (prod) |
| `VITE_PRIMEUI_LICENSE` | Não | `undefined` | `frontend/src/main.ts`, `frontend/Dockerfile` | Chave de licença PrimeUI/PrimeVue (avaliada em **build-time** no Docker) |

---

## 2. Scripts npm

### `backend/package.json`

| Script | Comando executado | Finalidade |
| --- | --- | --- |
| `start` | `nest start` | Executa a API sem watch |
| `start:dev` | `nest start --watch` | Executa em desenvolvimento com hot reload |
| `start:debug` | `nest start --debug --watch` | Executa em modo debug com watch |
| `start:prod` | `node dist/main` | Roda bundle compilado em `dist/` |
| `build` | `nest build` | Compila TypeScript para `dist/` |
| `lint` | `oxlint --type-aware src/ test/` | Linter com checagem de tipos |
| `format` | `prettier --write "src/**/*.ts" "test/**/*.ts"` | Formata código fonte e testes |
| `test` | `vitest run` | Executa suíte de testes unitários |
| `test:watch` | `vitest` | Testes unitários em modo watch |
| `test:cov` | `vitest run --coverage` | Testes com cobertura V8 |
| `test:debug` | `vitest --inspect-brk --no-file-parallelism` | Debug de testes no Node |
| `test:e2e` | `vitest run --config ./vitest.config.e2e.ts` | Testes end-to-end |
| `deploy` | `nest deploy` | Script padrão do Nest CLI |

### `frontend/package.json`

| Script | Comando executado | Finalidade |
| --- | --- | --- |
| `dev` | `vite` | Servidor de desenvolvimento na porta `5173` (proxy `/api` → `http://localhost:3000`) |
| `build` | `vue-tsc -b && vite build` | Checagem estrita de tipos Vue + build de produção em `dist/` |
| `preview` | `vite preview` | Serve `dist/` localmente para conferência |
| `test` | `node --test tests/*.test.mjs` | Executa testes nativos Node das regras de torneio e helpers |

---

## 3. Rotas do Frontend (`frontend/src/router/index.ts`)

| Caminho | Nome | View | Guards (`meta`) | Acesso permitido |
| --- | --- | --- | --- | --- |
| `/entrar` | `auth` | `AuthView.vue` | `guestOnly` | Visitantes não autenticados (redireciona para `/` se logado) |
| `/` | `schedule` | `ScheduleView.vue` | — | Público (grade diária sem PII para visitantes + placar/pódio de torneios) |
| `/torneio` | `tournament` | `TournamentView.vue` | — | Público (visão geral, inscrições, grupos, chaves Ouro/Prata, Rei da Praia e placar ao vivo) |
| `/aluguel` | `rentals` | `RentalsView.vue` | — | Público (horários sem dados de terceiros) |
| `/minhas-aulas` | `my-classes` | `MyClassesView.vue` | `requiresAuth`, `requiresStudent` | Somente `student` |
| `/agendamentos` | `bookings` | `BookingsView.vue` | `requiresAuth`, `requiresStaff` | `admin`, `coach`, `coordinator` |
| `/historico` | `history` | `HistoryView.vue` | `requiresAuth`, `requiresStaff` | `admin`, `coach`, `coordinator` |
| `/alunos` | `students` | `StudentsView.vue` | `requiresAuth`, `requiresStaff` | `admin`, `coach`, `coordinator` |
| `/quadras` | `courts` | `CourtsView.vue` | `requiresAuth`, `requiresAdmin` | Somente `admin` |
| `/whatsapp` | `whatsapp` | `WhatsAppView.vue` | `requiresAuth`, `requiresAdmin` | Somente `admin` |
| `/coordenadores`, `/times` | — | — | Redirect | Redirecionam para `/alunos` |
| `/:pathMatch(.*)*` | — | — | Redirect | Catch-all redireciona para `/` |

---

## 4. Nginx e Hardening de Produção (`frontend/nginx.conf` e Dockerfiles)

- **Proxy reverso:** `location /api/` encaminha para `http://backend:3000/api/` com headers `X-Real-IP`, `X-Forwarded-For` e `X-Forwarded-Proto`.
- **Rate limit em autenticação:** `location /api/auth/` aplica `limit_req zone=auth_limit burst=15 nodelay` (`10r/m` por IP, retornando HTTP `429`).
- **Healthchecks:**
  - Frontend (`frontend/Dockerfile`): `GET http://127.0.0.1/healthz` → `200 ok`.
  - Backend (`backend/Dockerfile`): `GET http://127.0.0.1:3000/api/health`.
- **Cache de estáticos:** `location /assets/` define `expires 1y` e `Cache-Control: public, immutable`.
- **Headers de segurança (`nginx.conf`):** `server_tokens off`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` e `Content-Security-Policy` restrita a `'self'` + `https://accounts.google.com/gsi/` + Google Fonts (`frame-ancestors 'none'`, `object-src 'none'`).
- **Privilégio mínimo:** a imagem final do backend roda com `USER node` e apenas dependências de produção (`npm ci --omit=dev`).

---

## 5. Stack e Versões Verificadas (`package.json` e Dockerfiles)

| Camada | Pacote / Imagem | Versão Declarada |
| --- | --- | --- |
| **Runtime & Banco** | Node.js / MongoDB / Nginx | `node:22-alpine` / `mongo:7` / `nginx:1.27-alpine` |
| **Backend** | `@nestjs/core`, `@nestjs/mongoose`, `mongoose` | `^12.0.1`, `^12.0.2`, `^9.13.1` |
| **Backend Auth / Mail** | `@nestjs/jwt`, `google-auth-library`, `nodemailer` | `^12.0.5`, `^11.3.4`, `^10.6.3` |
| **Backend Qualidade** | `typescript`, `vitest`, `oxlint`, `@nestjs/swagger` | `^6.0.2`, `^4.1.2`, `^1.58.0`, `^12.1.3` |
| **Frontend** | `vue`, `vue-router`, `primevue`, `@primeuix/themes`, `axios` | `^3.5.46`, `^5.6.1`, `^5.0.6`, `^3.1.1`, `^1.21.1` |
| **Frontend Build** | `vite`, `typescript`, `vue-tsc` | `^8.4.0`, `~6.0.3`, `^3.3.14` |
