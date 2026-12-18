# Arquitetura C4 — Nível 2: Containers (`C4Container`)

> Mapeamento exato das unidades executáveis e implantáveis definidas em [`docker-compose.yml`](../../docker-compose.yml), [`docker-compose.dev.yml`](../../docker-compose.dev.yml), [`docker-compose.local.yml`](../../docker-compose.local.yml), [`backend/Dockerfile`](../../backend/Dockerfile) e [`frontend/Dockerfile`](../../frontend/Dockerfile).

---

## 1. Visão Geral dos Containers

| Container | Tipo | Tecnologia | Porta / Exposição | Deployment |
| --- | --- | --- | --- | --- |
| **`frontend`** | Web Application + Reverse Proxy | Vue 3.5.46 + Vite 8.4 + PrimeVue 5.0 + Vue Router 5.6 servidos por **Nginx 1.27-alpine** | Expõe porta `80` (Coolify termina HTTPS) | Docker (`frontend/Dockerfile`, multi-stage build) |
| **`backend`** | API REST + Scheduler Interno | **NestJS 12.0.1** + TypeScript 6.0 (`NodeNext` ESM) + Mongoose 9.13 + Node.js 22-alpine | `expose: 3000` (apenas rede interna Docker) | Docker (`backend/Dockerfile`, multi-stage, `USER node` non-root) |
| **`mongodb`** | Banco de Dados Documental | **MongoDB 7** | `27017` (rede `coolify` em prod ou `127.0.0.1:27017` em dev) | Serviço externo no servidor Coolify ou `docker-compose.dev.yml` |
| **`mongo-express`** *(dev)* | Ferramenta Administrativa DB | `mongo-express:1.0.2-20-alpine3.19` | `127.0.0.1:8081` (somente local) | `docker-compose.dev.yml` |

---

## 2. Detalhamento por Container

### 2.1 Container `frontend` (SPA + Borda Nginx)
- **Propósito:** Entregar a Single Page Application estática ao navegador e atuar como proxy reverso único de borda para a API, eliminando necessidade de expor a porta `3000` do backend na internet.
- **Componentes hospedados:** Ver [`c4-component.md`](./c4-component.md#3-componentes-do-container-frontend) (`Router`, `10 Views`, `Components`, `6 Composables`, `Axios Client`, `Utils`, `ArenaPreset`).
- **Build & Runtime (`frontend/Dockerfile` + `frontend/nginx.conf`):**
  - Build args: `VITE_API_URL` (padrão `/api`) e `VITE_PRIMEUI_LICENSE` (avaliada **em build-time** no stage Node 22-alpine).
  - Cache agressivo (`1y`, `public, immutable`) para `/assets/` com hash do Vite e fallback SPA (`try_files $uri $uri/ /index.html`).
  - **Rate Limiting:** `zone=auth_limit:10m rate=10r/m` (`burst=15 nodelay`, HTTP `429`) exclusivo para `/api/auth/`.
  - **Security Headers:** `server_tokens off`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy: strict-origin-when-cross-origin`, `Permissions-Policy: camera=(), microphone=(), geolocation=()` e `Content-Security-Policy` permitindo apenas `'self'`, Google Identity (`https://accounts.google.com/gsi/`) e Google Fonts.
  - **Healthcheck:** `GET http://127.0.0.1/healthz` a cada `15s` (`200 ok`).

### 2.2 Container `backend` (API NestJS 12)
- **Propósito:** Executar toda a lógica de domínio, autenticação/autorização, validações DTO (`whitelist: true`, `forbidNonWhitelisted: true`, `transform: true`), atomicidade de vagas, rotina em background de abertura de check-in e despacho de notificações.
- **Componentes hospedados:** 10 módulos NestJS (`App`, `Auth`, `Courts`, `Students`, `Bookings`, `Rentals`, `Tournaments`, `Mail`, `WhatsApp`, `Seed`).
- **Interfaces e Contratos:**
  - **83 endpoints REST** sob o prefixo global `/api` documentados em [`../api.md`](../api.md) e especificados em [`../openapi.json`](../openapi.json).
  - Swagger interativo em `/api/docs` (ativo em dev; em produção exige `ENABLE_SWAGGER=true`).
  - **Rotinas automáticas:**
    - `SeedService` (`OnApplicationBootstrap`): cria Quadras 1 e 2, admin inicial, migrações defensivas e 12 alunos iniciais se coleção vazia.
    - `TournamentsService` (`OnApplicationBootstrap`): garante as 4 categorias do Torneio de Fim de Ano via `$setOnInsert`.
    - `CheckinReleaseNotifierService`: poller a cada `60s` (`5s` após boot; desligado em `NODE_ENV=test`/`VITEST`) que reivindica aulas recém-liberadas atomicamente.
- **Segurança & Privilégio Mínimo (`backend/Dockerfile`):**
  - Imagem final executa com `USER node` (não-root) contendo somente `dist/` e `npm ci --omit=dev`.
  - Healthcheck: `GET http://127.0.0.1:3000/api/health` a cada `15s` (`start_period: 20s`).
  - Fail-fast no boot em produção se `JWT_SECRET < 32` chars ou `ADMIN_PASSWORD < 8` chars (quando não há admin prévio).

### 2.3 Container `mongodb` (MongoDB 7)
- **Propósito:** Persistir as **7 coleções** do sistema (`users`, `students`, `courts`, `bookings`, `rentals`, `tournament_categories`, `tournament_guests`) garantindo consistência por documento em operações críticas como check-in (`$expr: { $lt: [{ $size: "$students" }, "$maxStudents"] }`) e claim de notificação (`checkinNotificationSentAt: null`).
- **Infraestrutura e Redes:**
  - Em produção no Coolify, o backend conecta-se pela rede externa `coolify` via `MONGODB_URI` e `MONGODB_DB_NAME` (padrão `agendamentovolei`).
  - Em desenvolvimento local, `docker-compose.dev.yml` cria o volume persistente `mongodb_dev_data` e expõe `mongo-express` em `127.0.0.1:8081`.

---

## 3. Infraestrutura, Escalabilidade e Limites Conhecidos

- **Redes Docker (`docker-compose.yml`):** `default` (comunicação privada `frontend` → `backend:3000`) e `coolify` (`external: true`, permitindo acesso ao banco MongoDB gerenciado no Coolify e roteamento do proxy reverso do servidor).
- **Escalabilidade:**
  - O container `backend` é majoritariamente stateless (estado de sessão revogável consultado no MongoDB via `tokenVersion`), **com duas ressalvas importantes de instância única**:
    1. A fila serial de envios WhatsApp (`sendQueue` com intervalo de `400ms`) e o histórico diagnóstico `dispatchLog` (últimos 30 disparos) residem em memória no processo Node (`WhatsAppService`), visando evitar sessões concorrentes na Evolution API (Baileys).
    2. O poller de check-in (`CheckinReleaseNotifierService`) usa claim atômico no MongoDB (seguro contra múltiplas réplicas), mas recomenda-se **1 réplica do backend** por conta do `sendQueue` WhatsApp.
- **Lacuna conhecida no `docker-compose.yml`:** Conforme registrado em [`../reference.md`](../reference.md), o arquivo de produção não lista explicitamente `ADMIN_NAME`, `ENABLE_SWAGGER` e `EVOLUTION_DEFAULT_DDD` no bloco `environment:` do `backend` (devem ser adicionados se for preciso customizá-los em deploy via Compose).

---

## 4. Diagrama de Containers (`C4Container`)

```mermaid
C4Container
    title Diagrama de Containers — Escolinha Bernard de Vôlei

    Person(user, "Usuário / Visitante", "Aluno, Professor, Coordenador, Admin ou Visitante")

    System_Boundary(coolifyStack, "Stack Docker Compose (Coolify / Produção)") {
        Container(frontend, "Frontend SPA + Nginx", "Vue 3.5, PrimeVue 5, Nginx 1.27", "Serve assets estáticos, aplica CSP e rate-limit /api/auth/ (10r/m) e faz proxy /api/*")
        Container(backend, "Backend API", "NestJS 12, Node.js 22 (USER node)", "Expõe 83 endpoints REST (/api/*), regras de negócio, guards JWT+RBAC, poller 60s e fila WhatsApp 400ms")
    }

    SystemDb_Ext(mongodb, "MongoDB 7", "Banco NoSQL (7 coleções + índices compostos)")
    System_Ext(google, "Google Identity Services", "OAuth 2.0 / OIDC (verificação idToken)")
    System_Ext(smtp, "Servidor SMTP", "Nodemailer (envio transacional de e-mails)")
    System_Ext(evolution, "Evolution API", "Gateway WhatsApp REST (Baileys)")

    Rel(user, frontend, "Acessa SPA e consome /api/*", "HTTPS (443 -> 80)")
    Rel(frontend, backend, "Proxy reverso interno", "HTTP (http://backend:3000/api/*)")
    Rel(backend, mongodb, "Queries e updates atômicos", "Mongoose 9 / TCP 27017")
    Rel(user, google, "Obtém credential Google GSI", "HTTPS")
    Rel(backend, google, "Valida idToken OAuth", "HTTPS")
    Rel(backend, smtp, "Envia e-mails de aulas/fila", "SMTP / TLS")
    Rel(backend, evolution, "Envia mensagens e consulta status", "HTTPS REST")
```

---

## 5. Documentação Relacionada

- **Nível anterior (Contexto):** [`c4-context.md`](./c4-context.md)
- **Próximo nível (Componentes):** [`c4-component.md`](./c4-component.md)
- **Referência da API (83 endpoints):** [`../api.md`](../api.md) e [`../openapi.json`](../openapi.json)
- **Variáveis de Ambiente e Nginx:** [`../reference.md`](../reference.md)
- **Guia de Deploy no Coolify:** [`../how-to.md`](../how-to.md)
