# Arquitetura C4 — Nível 3: Componentes (`C4Component`)

> Índice mestre de componentes de software do **Backend (NestJS 12)** e do **Frontend (Vue 3.5)**, mapeados diretamente de `backend/src/` e `frontend/src/`.

---

## 1. Visão Geral dos Componentes

O sistema é dividido em **10 módulos de domínio/infraestrutura no Backend** (orquestrados por [`AppModule`](../../backend/src/app.module.ts)) e **6 camadas funcionais no Frontend** (orquestradas por [`main.ts`](../../frontend/src/main.ts) e [`router/index.ts`](../../frontend/src/router/index.ts)).

---

## 2. Componentes do Container Backend (`backend/src/`)

| Componente / Módulo | Tipo | Fronteira e Responsabilidades | Interfaces / Endpoints | Dependências |
| --- | --- | --- | --- | --- |
| **`AppModule` / `AppController`** | Core / Health | Módulo raiz, configuração global (`ConfigModule`), conexão Mongoose e healthcheck de disponibilidade das quadras. | `GET /api/health` | MongoDB (`Court`), todos os demais módulos. |
| **`AuthModule`** *(Global)* | Segurança / Identidade | Login tradicional (`scrypt` + `timingSafeEqual`), OAuth Google em 2 etapas, registro de alunos (com `gender` obrigatório), gestão de perfil, contas `coach`/`coordinator`, reset de senha/e-mail pelo admin, promoção para `admin` e guards globais (`JwtAuthGuard`, `OptionalJwtAuthGuard`, `RolesGuard`). | `22 rotas` em `/api/auth/*` | `User`, `Student`, `JwtModule` (`HS256`), `google-auth-library`. |
| **`CourtsModule`** | Domínio / Infraestrutura Física | Cadastro, atualização de atributos/manutenção e ordenação de exibição (`displayOrder`) de `Quadra 1` e `Quadra 2`. | `4 rotas` em `/api/courts/*` | `Court`. |
| **`StudentsModule`** | Domínio / Alunos | CRUD administrativo de alunos, filtros por busca/status/nível, validação de `gender` e desvinculação segura ao excluir. | `5 rotas` em `/api/students/*` | `Student`, `User`, `Booking`. |
| **`BookingsModule`** | Domínio Central / Aulas | Criação de aulas individuais e séries recorrentes semanais, propagação futura, janelas de check-in, guarda atômica (16 vagas), fila de espera FIFO com promoção automática, histórico de saídas, estatísticas, mascaramento de PII e `CheckinReleaseNotifierService` (poller 60s). | `21 rotas` em `/api/bookings/*` | `Booking`, `Court`, `Student`, `MailService`, `WhatsAppService`. |
| **`RentalsModule`** | Domínio / Aluguel | Gestão de horários avulsos e recorrentes de aluguel em BRL, reserva/cancelamento pelo aluno, liberação por equipe e ocultação de locatário para público/terceiros. | `11 rotas` em `/api/rentals/*` | `CourtRental`, `Court`, `Student`. |
| **`TournamentsModule`** | Domínio / Torneios | Seed das 4 categorias, inscrições de alunos e convidados externos (`tournament_guests`), motor puro determinístico (`tournament-engine.ts`), escalonamento em 2 quadras sem jogos consecutivos, desempate, mata-mata Ouro/Prata, Fase Final Rei da Praia e placar ao vivo ponto a ponto. | `16 rotas` em `/api/tournaments/*` | `TournamentCategory`, `TournamentGuest`, `Student`. |
| **`WhatsAppModule`** *(Global)* | Integração / Mensageria | Normalização E.164 (`55` + DDD `21`), fila serial de envios (400ms), fallback de payloads v1/v2 e 9º dígito, buffer em memória dos últimos 30 disparos e checagem de status da Evolution API. | `3 rotas` em `/api/whatsapp/*` + métodos de serviço | Evolution API REST (`fetch`). |
| **`MailModule`** *(Global)* | Integração / Mensageria | Envio de e-mails HTML/texto via `nodemailer` para cancelamento de aula, remoção manual e promoção da fila de espera (simula em log se `SMTP_HOST` vazio). | Métodos internos `notify*` | Servidor SMTP (`nodemailer`). |
| **`SeedModule`** | Bootstrap / Migração | Execução idempotente no `OnApplicationBootstrap`: garante `Quadra 1` e `Quadra 2`, `displayOrder`, admin inicial, migrações de campos legados e 12 alunos iniciais (se coleção vazia). | `OnApplicationBootstrap` | `Court`, `User`, `Student`, `Booking`. |

### Diagrama de Componentes — Backend

```mermaid
C4Component
    title Componentes do Backend (NestJS 12)

    Container_Boundary(api, "Backend API (NestJS 12)") {
        Component(guards, "Auth Guards & RBAC", "JwtAuthGuard, OptionalJwtAuthGuard, RolesGuard", "Valida JWT HS256, tokenVersion no MongoDB e perfis")
        Component(auth, "AuthModule", "AuthController / AuthService", "Login, Google OAuth 2 etapas, contas, senhas e perfil")
        Component(bookings, "BookingsModule", "BookingsController / BookingsService / CheckinNotifier", "Aulas horárias, capacidade 16, fila FIFO e poller 60s")
        Component(tournaments, "TournamentsModule", "TournamentsController / Service / tournament-engine", "Categorias, grupos, 2 quadras, Ouro/Prata, Rei da Praia e placar")
        Component(rentals, "RentalsModule", "RentalsController / RentalsService", "Aluguéis recorrentes em BRL, reserva e liberação")
        Component(students, "StudentsModule", "StudentsController / StudentsService", "Cadastro, níveis, sexo e preferências de alunos")
        Component(courts, "CourtsModule", "CourtsController / CourtsService", "Quadra 1 e 2, manutenção e displayOrder")
        Component(whatsapp, "WhatsAppModule", "WhatsAppController / WhatsAppService", "Fila serial 400ms, retry 9º dígito, log 30 envios")
        Component(mail, "MailModule", "MailService (Nodemailer)", "Notificações SMTP de cancelamento, remoção e fila")
        Component(seed, "SeedModule", "SeedService", "Bootstrap idempotente e migrações")
    }

    SystemDb_Ext(db, "MongoDB 7", "7 coleções")
    System_Ext(evo, "Evolution API", "WhatsApp REST")
    System_Ext(smtp, "Servidor SMTP", "E-mail")
    System_Ext(google, "Google Identity", "OAuth 2.0")

    Rel(guards, db, "Consulta active e tokenVersion")
    Rel(auth, google, "Verifica idToken")
    Rel(auth, db, "Lê/grava users e students")
    Rel(bookings, whatsapp, "Dispara avisos respeitando opt-in")
    Rel(bookings, mail, "Envia e-mails de fila/cancelamento")
    Rel(bookings, db, "Updates atômicos em bookings")
    Rel(tournaments, db, "Persiste categorias, jogos e convidados")
    Rel(rentals, db, "Persiste horários e reservas")
    Rel(students, db, "CRUD de alunos")
    Rel(courts, db, "CRUD e ordenação de quadras")
    Rel(seed, db, "Upsert e migrações no boot")
    Rel(whatsapp, evo, "POST sendText / GET connectionState")
    Rel(mail, smtp, "Envia mensagens SMTP")
```

---

## 3. Componentes do Container Frontend (`frontend/src/`)

| Camada | Diretório / Arquivos | Responsabilidades | Principais Módulos |
| --- | --- | --- | --- |
| **Camada de Roteamento** | `router/index.ts` | 10 rotas nomeadas, lazy loading de views, título dinâmico, indicador de navegação e guards por perfil (`guestOnly`, `requiresAuth`, `requiresStudent`, `requiresStaff`, `requiresAdmin`). | `setupNavigationLoading`, `router.beforeEach` |
| **Views (Páginas)** | `views/` (10 views) | Páginas de tela cheia em `<script setup lang="ts">`. | `ScheduleView`, `TournamentView`, `RentalsView`, `AuthView`, `MyClassesView`, `BookingsView`, `HistoryView`, `StudentsView`, `CourtsView`, `WhatsAppView` |
| **Componentes de Domínio** | `components/` (31 componentes) | Modais e painéis encapsulados divididos por domínio: `booking/` (4), `rental/` (1), `schedule/` (3), `students/` (3), `tournament/` (7), `whatsapp/` (2) e modais raiz (11). | `BookingModal`, `CoachClassModal`, `StudentClassModal`, `TournamentOverviewPanel`, `TournamentEditionSection`, `ScheduleTournamentHighlight`, `UserProfileModal`, etc. |
| **Composables (Estado)** | `composables/` (6 composables) | Estado reativo compartilhado e polling resiliente com `AbortController` e pausa em aba oculta. | `useAuth`, `useBookingModal`, `useRentalModal`, `useExportBookingModal`, `useLiveTournamentCategories`, `useNavigationLoading` |
| **Cliente HTTP** | `services/api.ts` | Instância Axios (`/api`), injeção de `Bearer` token, interceptor `401` (exceto endpoints de login/registro) e clientes tipados (`authApi`, `courtsApi`, `studentsApi`, `bookingsApi`, `rentalsApi`, `whatsappApi`, `tournamentsApi`). | `api.ts` |
| **Utilitários & Tema** | `utils/` (5) e `theme/preset.ts` | Regras puras de formatação de data em Brasília (`date.ts`), inserção em lote com overflow (`liveEnrollment.ts`), lógica de torneios e intervalos de polling (`tournament.ts`), exportação `.txt`/clipboard (`exportBooking.ts`) e tema `ArenaPreset`. | `liveEnrollment.ts`, `tournament.ts`, `date.ts`, `exportBooking.ts`, `user.ts`, `preset.ts` |

### Diagrama de Componentes — Frontend

```mermaid
C4Component
    title Componentes do Frontend (Vue 3.5 SPA)

    Container_Boundary(spa, "Frontend SPA (Vue 3.5 + PrimeVue 5)") {
        Component(router, "Vue Router 5", "router/index.ts", "Guards RBAC e 10 rotas lazy-loaded")
        Component(viewsPublic, "Views Públicas", "ScheduleView, RentalsView, TournamentView, AuthView", "Grade sem PII, aluguéis, torneios ao vivo e login/cadastro")
        Component(viewsMember, "Views Autenticadas", "MyClassesView, BookingsView, HistoryView, StudentsView, CourtsView, WhatsAppView", "Painéis de aluno, professor/coordenador e admin")
        Component(components, "Componentes & Modais", "components/**/*.vue", "Modais de aula, aluguel, torneio, perfil e WhatsApp")
        Component(composables, "Composables", "useAuth, useLiveTournamentCategories, use*Modal", "Estado global de sessão, modais e polling adaptativo 3s/8s/30s")
        Component(utils, "Utilitários Puros", "liveEnrollment, tournament, date, exportBooking", "Overflow multi-aluno, regras de torneio, fuso Brasília e exportação")
        Component(apiClient, "Cliente Axios", "services/api.ts", "Injeção de JWT, tratamento de 401 e 7 namespaces de API")
    }

    Container_Ext(nginxApi, "Nginx Proxy (/api/*)", "Encaminha para NestJS Backend")

    Rel(router, composables, "Verifica sessão via useAuth().init()")
    Rel(router, viewsPublic, "Renderiza rotas públicas")
    Rel(router, viewsMember, "Renderiza rotas protegidas por perfil")
    Rel(viewsPublic, components, "Compõe timeline, destaque de torneio e painéis")
    Rel(viewsMember, components, "Abre modais de gestão")
    Rel(components, composables, "Consome estado e ações")
    Rel(components, utils, "Calcula overflow, status e datas")
    Rel(composables, apiClient, "Executa chamadas tipadas com AbortSignal")
    Rel(apiClient, nginxApi, "HTTP/HTTPS JSON (Authorization: Bearer)")
```

---

## 4. Documentação Relacionada

- **Nível anterior (Containers):** [`c4-container.md`](./c4-container.md)
- **Próximo nível (Mapa de Código):** [`c4-code-map.md`](./c4-code-map.md)
- **Contratos da API:** [`../api.md`](../api.md) e [`../openapi.json`](../openapi.json)
