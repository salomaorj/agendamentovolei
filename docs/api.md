# Referência da API REST e Modelo de Dados

Documentação técnica da API **NestJS 12** + **Mongoose 9** extraída diretamente dos controllers, DTOs e schemas em `backend/src/`.

## Convenções Gerais

- **Prefixo global:** todas as rotas são servidas sob `/api` (`backend/src/main.ts`).
- **Validação de entrada:** `ValidationPipe` global com `whitelist: true`, `forbidNonWhitelisted: true` e `transform: true` (campos não declarados no DTO retornam HTTP `400`).
- **Autenticação:** header `Authorization: Bearer <token>` (JWT `HS256`, validade `7d`, emitido no login/cadastro).
  - Tanto `JwtAuthGuard` quanto `OptionalJwtAuthGuard` consultam o usuário no MongoDB a cada requisição, exigindo `active: true` e igualdade de `tokenVersion` para impedir uso de tokens revogados.
- **Documentação OpenAPI (Swagger):** disponível em `/api/docs` fora de produção, ou em produção apenas quando `ENABLE_SWAGGER=true`.
- **Privacidade pública:** rotas com `OptionalJwtAuthGuard` (`/api/bookings/schedule`, `/api/bookings/stats`, `/api/rentals*`) jamais retornam nomes, e-mails ou telefones de alunos a visitantes sem token válido.

## Perfis de Acesso (`UserRole`)

| Perfil (`role`) | Capacidades principais |
| --- | --- |
| `admin` | Acesso total: quadras, aulas, aluguéis, alunos, professores, coordenadores, promoção para admin e diagnóstico WhatsApp |
| `coach` | Visualiza grade, aulas, histórico e alunos; insere/remove alunos e gerencia fila de espera em aulas |
| `coordinator` | Mesmos poderes de `coach` em aulas/alunos e também cria/edita/libera/remove horários de aluguel de quadra; contas `coordinator` ficam ocultas para não-admins |
| `student` | Faz check-in/check-out, entra/sai da fila de espera, reserva/cancela aluguel de quadra e configura preferências de WhatsApp |

---

## Fluxos Principais

### 1. Autenticação (E-mail/Senha e Google em 2 etapas)

```mermaid
sequenceDiagram
    actor U as Usuário
    participant N as Nginx (/api/auth/* 10r/m)
    participant A as AuthController / AuthService
    participant G as Google Identity
    participant DB as MongoDB (users, students)

    alt Login tradicional (e-mail e senha)
        U->>N: POST /api/auth/login
        N->>A: Encaminha requisição
        A->>DB: Busca usuário (+passwordHash) e verifica scrypt
        DB-->>A: Usuário ativo + student
        A-->>U: accessToken (JWT HS256 com tokenVersion) + user
    else Login social com Google
        U->>N: POST /api/auth/google (idToken)
        N->>A: Encaminha requisição
        A->>G: verifyIdToken(idToken, GOOGLE_CLIENT_ID)
        G-->>A: googleId, email, name
        A->>DB: Busca por googleId ou email
        alt Conta já existe
            A-->>U: status="authenticated" + accessToken + user
        else Novo aluno
            A-->>U: status="needs_registration" + registrationToken (15m)
            U->>N: POST /api/auth/google/complete (registrationToken, name, phone, level)
            N->>A: Encaminha requisição
            A->>DB: Cria ou vincula Student + cria User (hasPassword=false)
            A-->>U: accessToken + user
        end
    end
```

### 2. Aula, Check-in Atômico, Fila de Espera e Notificações

```mermaid
flowchart TD
    Start["Aluno solicita vaga em aula (POST /api/bookings/:id/checkin)"] --> CheckOpen{"Janela de check-in aberta?"}
    CheckOpen -->|"Não (checkinOpensAt futuro)"| Denied["HTTP 400: Check-in ainda não liberado"]
    CheckOpen -->|"Sim"| Atomic["findOneAndUpdate atômico (students.length < maxStudents = 16)"]
    Atomic -->|"Vaga confirmada"| Enrolled["Aluno entra em students (sem WhatsApp de auto check-in)"]
    Atomic -->|"Aula lotada (16/16)"| Waitlist["Aluno entra em waitlist por ordem de chegada (POST /api/bookings/:id/waitlist)"]
    Leave["Check-out do aluno ou remoção pela equipe"] --> Promote["promoteFromWaitlist: promove próximo elegível (ativo e sem conflito de horário)"]
    Promote -->|"Promovido"| Notify["Envia E-mail (MailService) + WhatsApp (se whatsappNotifications.waitlistPromoted != false)"]
    Poller["CheckinReleaseNotifierService (a cada 60s)"] -->|"Claim atômico (checkinNotificationSentAt = null)"| NotifyOpen["Envia WhatsApp agrupado para alunos do nível com checkinOpened != false"]
```

---

## Endpoints da API (66 rotas)

### Sistema (`AppController` — 1)

| Método | Rota | Acesso | Descrição |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Público | Retorna `{ status, service, courtsAvailable, timestamp }` |

### Autenticação e Contas (`AuthController` — 21)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `GET` | `/api/auth/google/config` | Público | Retorna `{ enabled, clientId }` |
| `POST` | `/api/auth/google` | Público | `{ idToken }` — autentica ou retorna `needs_registration` com `registrationToken` (15m) |
| `POST` | `/api/auth/google/complete` | Público | `{ registrationToken, name, phone, level }` — finaliza cadastro de aluno Google |
| `POST` | `/api/auth/register` | Público | `{ name, email, password (>=8), phone, level? }` — cria conta de aluno |
| `POST` | `/api/auth/login` | Público | `{ email, password (>=6) }` — login de qualquer perfil |
| `GET` | `/api/auth/me` | Autenticado | Retorna perfil atual do usuário e aluno vinculado |
| `PATCH` | `/api/auth/password` | Autenticado | `{ currentPassword, newPassword (>=8) }` — incrementa `tokenVersion` |
| `PATCH` | `/api/auth/me/whatsapp-notifications` | `student` | Flags opcionais: `waitlistPromoted`, `coachChanged`, `classCancelled`, `checkinOpened`, `enrollmentChanged` |
| `GET` | `/api/auth/users/:id/profile` | `admin` | Consulta perfil de professor, coordenador ou usuário aluno |
| `PATCH` | `/api/auth/users/:id/promote-admin` | `admin` | Promove usuário ativo para `admin`, limpa `student` e incrementa `tokenVersion` |
| `PATCH` | `/api/auth/users/:id/password` | `admin` | `{ newPassword, confirmPassword }` — redefine senha (exceto de outro admin) e incrementa `tokenVersion` |
| `PATCH` | `/api/auth/users/:id/email` | `admin` | `{ email }` — altera e-mail (bloqueado em contas Google) |
| `GET` | `/api/auth/students/:studentId/profile` | `admin` | Retorna perfil e status de acesso vinculado ao aluno |
| `PATCH` | `/api/auth/students/:studentId/password` | `admin` | `{ newPassword, confirmPassword }` — define ou altera senha de acesso do aluno e incrementa `tokenVersion` |
| `PATCH` | `/api/auth/students/:studentId/email` | `admin` | `{ email }` — altera e-mail do aluno (bloqueado em contas Google) |
| `GET` | `/api/auth/coaches` | `admin`, `coach`, `coordinator` | Lista contas de professores |
| `POST` | `/api/auth/coaches` | `admin` | `{ name, email, password (>=8) }` — cria conta de professor |
| `DELETE` | `/api/auth/coaches/:id` | `admin` | Remove conta de professor |
| `GET` | `/api/auth/coordinators` | `admin` | Lista contas de coordenadores |
| `POST` | `/api/auth/coordinators` | `admin` | `{ name, email, password (>=8) }` — cria conta de coordenador |
| `DELETE` | `/api/auth/coordinators/:id` | `admin` | Remove conta de coordenador |

### Quadras (`CourtsController` — 4)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `GET` | `/api/courts` | Público | Lista quadras ordenadas por `displayOrder` e `number` |
| `PATCH` | `/api/courts/order` | `admin` | `{ courtIds: string[] }` — redefine a ordem de exibição |
| `GET` | `/api/courts/:id` | Público | Retorna detalhes de uma quadra |
| `PATCH` | `/api/courts/:id` | `admin` | Campos opcionais: `name`, `displayOrder`, `description`, `surface`, `hasLighting`, `isCovered`, `openTime`, `closeTime`, `status`, `maintenanceNote` |

### Alunos (`StudentsController` — 5)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `POST` | `/api/students` | `admin` | `{ name, phone, email?, level?, notes?, active? }` — cadastra aluno |
| `GET` | `/api/students` | `admin`, `coach`, `coordinator` | Query opcional: `search`, `active` (`true` \| `false`), `level` |
| `GET` | `/api/students/:id` | `admin`, `coach`, `coordinator` | Busca aluno por ID |
| `PATCH` | `/api/students/:id` | `admin` | Atualização parcial do cadastro do aluno |
| `DELETE` | `/api/students/:id` | `admin` | Remove aluno e desvincula das aulas |

### Aulas (`BookingsController` — 21)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `POST` | `/api/bookings` | `admin` | Cria aula (ou série semanal). Corpo: `courtId`, `date`, `startTime`, `endTime?`, `studentIds?`, `classLevel?`, `classType?`, `coachName?`, `status?`, `cancellationReason?`, `notes?`, `repeatDaysOfWeek?`, `repeatEndDate?`, `checkinOpenDaysBefore?`, `checkinOpenTime?` |
| `GET` | `/api/bookings` | Autenticado | Query: `date`, `startDate`, `endDate`, `courtId`, `studentId`, `classLevel`, `classType`, `status`, `includeFuture`, `search`. Visibilidade conforme perfil |
| `GET` | `/api/bookings/history` | `admin`, `coach`, `coordinator` | Mesmo `QueryBookingDto`; retorna histórico de aulas e frequência por aluno |
| `GET` | `/api/bookings/mine` | `student` | Aulas em que o aluno está inscrito ou na fila de espera |
| `GET` | `/api/bookings/schedule` | Opcional JWT | Query obrigatório `date=YYYY-MM-DD`; público retorna apenas quantidades e metadados sem PII |
| `GET` | `/api/bookings/stats` | Opcional JWT | Query opcional `date=YYYY-MM-DD`; estatísticas do dia e ocupação |
| `GET` | `/api/bookings/:id` | Autenticado | Detalhes da aula conforme visibilidade do usuário |
| `POST` | `/api/bookings/:id/checkin` | `student` | Reserva 1 das 16 vagas (operação atômica) |
| `DELETE` | `/api/bookings/:id/checkin` | `student` | Sai da aula, registra `withdrawalHistory` (`removedBy: 'self'`) e promove 1º da fila |
| `POST` | `/api/bookings/:id/waitlist` | `student` | Entra na fila de espera quando a aula está lotada |
| `DELETE` | `/api/bookings/:id/waitlist` | `student` | Sai da fila de espera |
| `DELETE` | `/api/bookings/:id/waitlist/:studentId` | `admin`, `coach`, `coordinator` | Remove um aluno da fila de espera |
| `PATCH` | `/api/bookings/:id` | `admin` | Atualização parcial; aceita `applyToFutureSeries` para propagar à série futura |
| `PATCH` | `/api/bookings/:id/recurrence-end` | `admin` | `{ repeatEndDate }` — redefine data final da série recorrente |
| `PATCH` | `/api/bookings/:id/status` | `admin` | `{ status, cancellationReason? }` — notifica alunos ao cancelar |
| `POST` | `/api/bookings/:id/cancel` | `admin` | `{ reason? }` — cancela aula e notifica alunos inscritos |
| `POST` | `/api/bookings/:id/students` | `admin`, `coach`, `coordinator` | `{ studentId }` — insere aluno na aula (dispara notificação) |
| `POST` | `/api/bookings/:id/waitlist/students` | `admin`, `coach`, `coordinator` | `{ studentId }` — insere aluno na fila de espera quando lotada |
| `DELETE` | `/api/bookings/:id/students/:studentId` | `admin`, `coach`, `coordinator` | Remove aluno, grava `withdrawalHistory` (`removedBy: 'admin'`), notifica e promove da fila |
| `DELETE` | `/api/bookings` | `admin` | Apaga todas as aulas cadastradas |
| `DELETE` | `/api/bookings/:id` | `admin` | Query `?scope=single\|future` — apaga apenas esta aula ou esta e futuras da série |

### Aluguel de Quadras (`RentalsController` — 11)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `POST` | `/api/rentals` | `admin`, `coordinator` | `{ courtId, date, startTime, endTime?, price, status?, cancellationReason?, notes?, repeatDaysOfWeek?, repeatEndDate? }` |
| `GET` | `/api/rentals` | Opcional JWT | Query: `date`, `startDate`, `endDate`, `courtId`, `status`. Oculta locatário para público/outros alunos |
| `GET` | `/api/rentals/schedule` | Opcional JWT | Query obrigatório `date=YYYY-MM-DD`; grade diária de aluguéis |
| `GET` | `/api/rentals/mine` | `student` | Lista reservas de quadra do aluno autenticado |
| `GET` | `/api/rentals/:id` | Opcional JWT | Detalhes de um horário de aluguel |
| `POST` | `/api/rentals/:id/reserve` | `student` | Reserva horário disponível |
| `DELETE` | `/api/rentals/:id/reserve` | `student` | Cancela a própria reserva |
| `POST` | `/api/rentals/:id/release` | `admin`, `coordinator` | Libera reserva do aluno e devolve horário para `available` |
| `PATCH` | `/api/rentals/:id` | `admin`, `coordinator` | Atualização parcial; aceita `releaseReservation` e `applyToFutureSeries` |
| `PATCH` | `/api/rentals/:id/recurrence-end` | `admin`, `coordinator` | `{ repeatEndDate }` — redefine término da série recorrente |
| `DELETE` | `/api/rentals/:id` | `admin`, `coordinator` | Query `?scope=single\|future` — remove horário único ou futuros da série |

### WhatsApp — Evolution API (`WhatsAppController` — 3)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `GET` | `/api/whatsapp/status` | `admin` | Consulta estado da instância Evolution API (`configured`, `connected`, `state`, `instanceName`) |
| `GET` | `/api/whatsapp/dispatches` | `admin` | Lista os últimos 30 envios registrados em memória |
| `POST` | `/api/whatsapp/test` | `admin` | `{ phone, message? }` — envia mensagem de teste pela fila serial |

---

## Coleções MongoDB (Schemas)

| Coleção | Schema (`backend/src/*/schemas/`) | Campos-chave e Enums | Índices relevantes |
| --- | --- | --- | --- |
| `users` | `User` (`auth/schemas/user.schema.ts`) | `name`, `email` (unique), `passwordHash` (`select: false`), `hasPassword`, `googleId`, `role` (`admin` \| `coach` \| `coordinator` \| `student`), `student` (ref), `active`, `tokenVersion` | `email` (unique), `googleId` (unique sparse), `role` |
| `students` | `Student` (`students/schemas/student.schema.ts`) | `name`, `phone`, `email`, `level` (`Iniciante`, `Iniciante Plus`, `Intermediário`, `Intermediário Plus`, `Avançado`), `notes`, `active`, `whatsappNotifications` (5 booleans) | `{ name: 1 }`, `{ active: 1, name: 1 }`, `{ active: 1, level: 1 }` |
| `courts` | `Court` (`courts/schemas/court.schema.ts`) | `number` (1 ou 2, unique), `displayOrder`, `name`, `description`, `surface`, `hasLighting`, `isCovered`, `openTime`, `closeTime`, `status` (`available` \| `maintenance`), `maintenanceNote` | `number` (unique), `displayOrder` |
| `bookings` | `Booking` (`bookings/schemas/booking.schema.ts`) | `court` (ref), `students[]`, `preEnrolledStudents[]`, `waitlist[]`, `withdrawalHistory[]`, `maxStudents` (16), `classLevel`, `classType` (`Aula` \| `Bate-bola`), `date`, `startTime`, `endTime`, `coachName`, `status` (`confirmed` \| `pending` \| `completed` \| `cancelled`), `recurrenceGroupId`, `recurrenceDaysOfWeek[]`, `recurrenceEndDate`, `checkinOpenDaysBefore`, `checkinOpenTime`, `checkinOpensAt`, `checkinNotificationSentAt` | `{ court: 1, date: 1, status: 1 }`, `{ students: 1, date: 1, status: 1 }`, `{ 'waitlist.student': 1, date: 1, status: 1 }`, `{ recurrenceGroupId: 1, date: 1 }`, `{ status: 1, checkinOpensAt: 1, checkinNotificationSentAt: 1 }` |
| `rentals` | `CourtRental` (`rentals/schemas/rental.schema.ts`) | `court` (ref), `date`, `startTime`, `endTime`, `price` (BRL), `status` (`available` \| `reserved` \| `cancelled`), `reservedByStudent` (ref), `reservedAt`, `cancellationReason`, `notes`, `recurrenceGroupId`, `recurrenceDaysOfWeek[]`, `recurrenceEndDate` | `{ court: 1, date: 1, status: 1 }`, `{ reservedByStudent: 1, date: 1, status: 1 }`, `{ recurrenceGroupId: 1, date: 1 }` |
