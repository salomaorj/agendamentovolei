# Escolinha Bernard de Vôlei - Arena Shopping Tijuca — Sistema de Agendamento de Vôlei de Praia

Sistema completo para gestão de alunos, aluguel de quadras, **torneios com placar ao vivo** e agendamento de aulas de hora em hora (até **16 alunos por aula** + fila de espera automática) em uma arena de vôlei de praia com **2 quadras oficiais**, desenvolvido com **Vue 3.5 + Vite 8 + PrimeVue 5** no frontend, **NestJS 12 + TypeScript** no backend e **MongoDB 7** (Mongoose 9).

---

## Documentação Completa do Projeto (Diátaxis + C4 + Handover)

| Categoria | Conteúdo | Documento |
| --- | --- | --- |
| **Tutorial** | Setup local passo a passo no VS Code | Este [`README.md`](./README.md) |
| **Arquitetura (C4)** | Contexto, Containers, Componentes e Mapa de Código (4 níveis) | [`docs/architecture/c4-context.md`](./docs/architecture/c4-context.md) |
| **Design & Fluxos** | Arquitetura, ER (7 coleções) e fluxos em Mermaid + PNGs em `docs/diagrams/` | [`docs/design/architecture-and-flows.md`](./docs/design/architecture-and-flows.md) |
| **Funcionalidades** | Regras de negócio, RBAC, aulas, fila, aluguel, torneios e WhatsApp | [`docs/features.md`](./docs/features.md) |
| **API Reference** | **83 endpoints REST**, erros HTTP, `curl` e 7 coleções MongoDB | [`docs/api.md`](./docs/api.md) · [`docs/openapi.json`](./docs/openapi.json) |
| **Referência Técnica** | Variáveis de ambiente, scripts npm, 10 rotas SPA, versões e Nginx | [`docs/reference.md`](./docs/reference.md) |
| **How-to Operacional** | Coolify, Swagger, Google OAuth, SMTP, WhatsApp, backup e torneios | [`docs/how-to.md`](./docs/how-to.md) |
| **Runbook** | Verificação pós-deploy e troubleshooting (sintoma → causa → solução) | [`docs/runbook.md`](./docs/runbook.md) |
| **Segurança** | Controles mapeados para OWASP Top 10:2025 e ASVS 5.0 | [`docs/security.md`](./docs/security.md) |
| **ADRs** | Decisões arquiteturais registradas (`0001` a `0006`) | [`docs/adr/`](./docs/adr/0001-nginx-reverse-proxy-e-seguranca-borda.md) |
| **Pacote do Cliente** | Manual do Usuário (`.docx`), Entrega Técnica (`.docx`) e Handover (`.pptx`) | [`docs/handover/`](./docs/handover/) |
| **Histórico** | Evolução recente do projeto | [`CHANGELOG.md`](./CHANGELOG.md) |

---

## Arquitetura do Projeto

```mermaid
flowchart LR
    Browser["Navegador (Vue 3.5 SPA)"] -->|"HTTP / HTTPS"| Nginx["Nginx 1.27 (frontend:80)"]
    Nginx -->|"Estáticos + Cache /assets/"| Browser
    Nginx -->|"Proxy /api/* e rate-limit /api/auth/"| API["NestJS 12 API (backend:3000)"]
    API -->|"Mongoose 9"| DB["MongoDB 7"]
    API -->|"Nodemailer"| SMTP["Servidor SMTP"]
    API -->|"Fila serial (400ms)"| WhatsApp["Evolution API (WhatsApp)"]
    API -->|"google-auth-library"| Google["Google Identity Services"]
```

```text
agendamentovolei/
├── .agents/skills/          # Skills de IA (Vue, Router, Web Design, Coolify, Ponytail, OWASP, Tech-Docs, C4, Mermaid, API, Docx/PDF/PPTX)
├── AGENTS.md                # Instruções e regras obrigatórias para assistentes de IA
├── CHANGELOG.md             # Histórico resumido das mudanças recentes
├── docs/
│   ├── architecture/        # Documentação C4 nos 4 níveis (Context, Container, Component, Code)
│   ├── design/              # Documento de design com diagramas Mermaid consolidados
│   ├── diagrams/            # Diagramas PNG de alta resolução gerados a partir do Mermaid
│   ├── handover/            # Pacote definitivo do cliente (.docx Manual, .docx Entrega Técnica, .pptx Handover)
│   ├── adr/                 # Architecture Decision Records (0001 a 0006)
│   ├── api.md               # Referência completa da API REST (83 endpoints) e 7 coleções MongoDB
│   ├── openapi.json         # Especificação OpenAPI 3.0.3 (83 operações)
│   ├── features.md          # Guia funcional e regras de negócio detalhadas
│   ├── how-to.md            # Guias operacionais (Coolify, integrações, backup, torneios)
│   ├── reference.md         # Variáveis de ambiente, scripts, 10 rotas SPA, versões e Nginx
│   ├── runbook.md           # Runbook de operação e troubleshooting
│   └── security.md          # Postura de segurança (OWASP Top 10:2025 / ASVS 5.0)
├── backend/                 # API NestJS 12 + TypeScript + Mongoose 9 + Vitest + Oxlint + Swagger
│   └── .env.example         # Variáveis de ambiente locais do backend
├── frontend/                # SPA Vue 3.5 + Vite 8 + PrimeVue 5 + Vue Router 5 + Nginx (prod)
│   └── .env.example         # Variáveis de ambiente locais do frontend
├── docker-compose.dev.yml   # MongoDB 7 (porta 27017) + Mongo Express (porta 8081) p/ dev local
├── docker-compose.yml       # Stack de produção usada pelo Coolify (backend + frontend)
├── docker-compose.local.yml # Override opcional p/ subir backend + frontend + mongo em containers
└── .env.example             # Referência completa das variáveis de ambiente do projeto
```

---

## Setup Local no VS Code (Passo a Passo)

### 1. Pré-requisitos

- **Node.js recomendado:** **v22 LTS** (`>= 22.12`, também compatível com Node 24.x) e **npm >= 10**
  - Verifique com `node -v` e `npm -v`.
- **Docker Desktop / Docker Engine** (opcional — recomendado para rodar o MongoDB local com 1 comando; alternativa: **MongoDB Atlas** na nuvem).
- **Extensões recomendadas no VS Code** (já configuradas em `.vscode/extensions.json`):
  - `Vue - Official` (`Vue.volar`)
  - `Prettier - Code formatter` (`esbenp.prettier-vscode`)
  - `Oxc` (`oxc.oxc-vscode`)

---

### 2. Instalar Dependências (`backend` e `frontend`)

Na raiz do projeto no terminal integrado do VS Code, instale as dependências das duas pastas:

```bash
# Instalar dependências do Backend (NestJS)
cd backend
npm install

# Instalar dependências do Frontend (Vue 3 + Vite)
cd ../frontend
npm install

# Voltar para a raiz
cd ..
```

---

### 3. Configurar Variáveis de Ambiente

Crie os arquivos `.env` locais (já ignorados pelo `.gitignore`) a partir dos exemplos:

```bash
cp backend/.env.example backend/.env
cp frontend/.env.example frontend/.env
```

Principais variáveis em `backend/.env` (lista completa com comportamento em [`docs/reference.md`](./docs/reference.md)):

| Variável | Padrão Local | Descrição |
| --- | --- | --- |
| `NODE_ENV` | `development` | Ambiente de execução (`development` ou `production`) |
| `PORT` | `3000` | Porta HTTP da API NestJS (`http://localhost:3000/api`) |
| `ENABLE_SWAGGER` | `false` | Em produção, só expõe `/api/docs` quando `true` (sempre ativo fora de `production`) |
| `MONGODB_URI` | `mongodb://localhost:27017/agendamentovolei` | String de conexão do MongoDB (Docker local ou Atlas) |
| `MONGODB_DB_NAME` | `agendamentovolei` | Nome do banco utilizado pelo Mongoose |
| `CORS_ORIGIN` | `http://localhost:5173,http://localhost:8080` | Origens liberadas no CORS (separadas por vírgula) |
| `APP_URL` | `http://localhost:5173` | URL base usada em links de e-mail, WhatsApp e fallback de CORS em prod |
| `JWT_SECRET` | *(fallback local automático)* | Segredo HS256 dos tokens JWT (**obrigatório com >= 32 chars em produção**) |
| `ADMIN_NAME` | `Administrador` | Nome inicial do admin criado no primeiro boot |
| `ADMIN_EMAIL` | `admin@escolinhabernard.com.br` | E-mail inicial do admin criado no primeiro boot |
| `ADMIN_PASSWORD` | *(vazio -> usa `admin123` localmente)* | Senha inicial do admin (**obrigatória com >= 8 chars em produção**) |
| `GOOGLE_CLIENT_ID` | *(opcional)* | Client ID OAuth 2.0 Web para login social com Google |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` | *(opcionais)* | Envio real de e-mails (sem `SMTP_HOST`, registra apenas no log) |
| `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE_NAME`, `EVOLUTION_DEFAULT_COUNTRY_CODE`, `EVOLUTION_DEFAULT_DDD` | *(opcionais)* | Disparo serial de notificações WhatsApp via Evolution API (`55` e DDD `21` por padrão) |

Principais variáveis em `frontend/.env`:

| Variável | Padrão Local | Descrição |
| --- | --- | --- |
| `VITE_API_URL` | `/api` | Usa automaticamente o proxy do Vite (`/api` -> `http://localhost:3000`) |
| `VITE_PRIMEUI_LICENSE` | *(opcional)* | Chave de licença PrimeUI/PrimeVue |

---

### 4. Conectar ao MongoDB (Docker Local ou MongoDB Atlas)

Escolha **uma** das duas opções abaixo:

#### Opção A — MongoDB Local via Docker Compose (Recomendado)

Suba o **MongoDB 7** (com volume persistente `mongodb_dev_data`) e o **Mongo Express** usando o arquivo `docker-compose.dev.yml`:

```bash
docker compose -f docker-compose.dev.yml up -d
```

- **MongoDB:** `mongodb://localhost:27017/agendamentovolei` (já configurado por padrão no `backend/.env.example`)
- **Mongo Express (interface visual no navegador):** `http://localhost:8081`
- Comandos úteis:
  ```bash
  # Ver status/logs do banco local
  docker compose -f docker-compose.dev.yml ps
  docker compose -f docker-compose.dev.yml logs -f mongodb

  # Parar os containers mantendo os dados salvos no volume
  docker compose -f docker-compose.dev.yml down

  # Parar e apagar todos os dados do volume (reset completo do banco local)
  docker compose -f docker-compose.dev.yml down -v
  ```

#### Opção B — MongoDB Atlas (Nuvem, sem precisar de Docker)

1. Crie um cluster gratuito (M0) em https://cloud.mongodb.com.
2. Em **Database Access**, crie um usuário e senha do banco.
3. Em **Network Access**, libere seu IP atual (ou `0.0.0.0/0` apenas para ambiente de testes).
4. Clique em **Connect → Drivers** e copie a connection string.
5. Edite `backend/.env` substituindo `MONGODB_URI`:
   ```env
   MONGODB_URI=mongodb+srv://SEU_USUARIO:SUA_SENHA@SEU_CLUSTER.mongodb.net/?retryWrites=true&w=majority
   MONGODB_DB_NAME=agendamentovolei
   ```

---

### 5. Seed Inicial e Migrações (`SeedService` e `TournamentsService`)

**Não é necessário rodar nenhum comando manual de seed ou migração.**

Ao iniciar o backend (`npm run start:dev`), os serviços `SeedService` (`backend/src/seed/seed.service.ts`) e `TournamentsService` (`backend/src/tournaments/tournaments.service.ts`) rodam automaticamente no hook `OnApplicationBootstrap` de forma **idempotente** (só criam o que ainda não existe):

1. Garante o cadastro da **Quadra 1** e **Quadra 2** com horários, ordem de exibição (`displayOrder`) e especificações padrão;
2. Garante a conta inicial de **Administrador**:
   - **E-mail padrão:** `admin@escolinhabernard.com.br` (ou o valor de `ADMIN_EMAIL` no `backend/.env`)
   - **Senha padrão local:** `admin123` (caso `ADMIN_PASSWORD` esteja vazio em desenvolvimento; em produção exige `ADMIN_PASSWORD` com pelo menos 8 caracteres);
3. Executa migrações automáticas de campos legados nas coleções de alunos e aulas;
4. Popula **12 alunos iniciais** caso a coleção `students` esteja vazia (sem criar aulas de demonstração);
5. Garante as **4 categorias do Torneio de Fim de Ano** na coleção `tournament_categories`.

---

### 6. Iniciar o Projeto em Modo de Desenvolvimento

Abra **2 terminais** no VS Code:

**Terminal 1 — Backend (NestJS com Watch / Hot Reload):**

```bash
cd backend
npm run start:dev
```

- API REST: `http://localhost:3000/api`
- Healthcheck: `http://localhost:3000/api/health`
- Documentação Swagger (OpenAPI): `http://localhost:3000/api/docs`

**Terminal 2 — Frontend (Vue 3 + Vite com HMR):**

```bash
cd frontend
npm run dev
```

- Aplicação Web: `http://localhost:5173`
  - O `vite.config.ts` redireciona automaticamente chamadas `/api/*` para `http://localhost:3000`, evitando qualquer erro de CORS durante o desenvolvimento.

---

## Scripts Úteis (Testes, Lint e Build)

```bash
# Rodar testes unitários do backend (Vitest)
npm --prefix backend test

# Rodar lint com checagem de tipos no backend (Oxlint)
npm --prefix backend run lint

# Gerar build de produção do backend
npm --prefix backend run build

# Rodar testes unitários do frontend (node --test)
npm --prefix frontend test

# Checar tipos (vue-tsc) e gerar build de produção do frontend
npm --prefix frontend run build
```

---

## Alternativa: Rodar Tudo em Containers (Stack Completa Local)

Se quiser testar os Dockerfiles de produção (`Nginx` + `NestJS` + `MongoDB`) localmente igual ao Coolify, defina `JWT_SECRET` (>= 32 caracteres) e `ADMIN_PASSWORD` (>= 8 caracteres) no `.env` da raiz (pois `docker-compose.yml` roda com `NODE_ENV=production`) e execute:

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build
```

- Frontend + Proxy Nginx: `http://localhost:8080`
- Backend API: `http://localhost:3000/api` (o Swagger `/api/docs` permanece desligado por padrão em `NODE_ENV=production`; veja [`docs/how-to.md`](./docs/how-to.md) para detalhes).

---

## Deploy em Produção no Coolify

1. No painel do **Coolify**, crie um recurso **Docker Compose** apontando para o repositório GitHub (`morpheux/agendamentovolei`), usando o `docker-compose.yml` da raiz.
2. Em **General → Network**, ative **Connect To Predefined Network** (`coolify`) caso o MongoDB rode em outro recurso dentro do mesmo servidor Coolify.
3. Configure as variáveis listadas em `.env.example` na aba **Environment Variables** do Coolify — atenção especial a `JWT_SECRET` (>= 32 chars), `ADMIN_PASSWORD` (>= 8 chars), `MONGODB_URI`, `APP_URL`, `CORS_ORIGIN` e `VITE_PRIMEUI_LICENSE` (*Available at Buildtime* se utilizada).
4. Associe o domínio HTTPS ao serviço **`frontend`** na porta `80` (o Nginx interno encaminha `/api/*` para `http://backend:3000/api/*`).

Para guias detalhados de deploy, Google OAuth, SMTP e WhatsApp, consulte [`docs/how-to.md`](./docs/how-to.md).
