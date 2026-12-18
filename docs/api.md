# Referência da API REST e Modelo de Dados

Documentação técnica completa da API **NestJS 12** + **Mongoose 9** extraída diretamente dos controllers, DTOs e schemas em `backend/src/`. A especificação OpenAPI 3.0.3 equivalente em JSON está disponível em [`openapi.json`](./openapi.json).

---

## 1. Convenções Gerais e Autenticação

- **Prefixo global e Base URL:** todas as rotas são servidas sob `/api` (`backend/src/main.ts`).
  - **Local (desenvolvimento):** `http://localhost:3000/api`
  - **Produção (atrás do proxy Nginx):** `https://<dominio>/api`
- **Validação de entrada:** `ValidationPipe` global com `whitelist: true`, `forbidNonWhitelisted: true` e `transform: true` (campos ausentes do DTO são rejeitados com HTTP `400 Bad Request`).
- **Autenticação (`bearerAuth`):** header `Authorization: Bearer <accessToken>` (JWT `HS256`, validade `7d`).
  - Tanto `JwtAuthGuard` quanto `OptionalJwtAuthGuard` consultam o usuário no MongoDB a cada requisição, exigindo `active: true` e igualdade de `tokenVersion` para impedir reutilização de tokens revogados.
  - Tokens temporários de cadastro Google (`purpose: "google-registration"`, validade `15m`) são bloqueados para qualquer rota protegida.
- **Documentação Swagger:** disponível em `/api/docs` fora de produção, ou em produção apenas quando `ENABLE_SWAGGER=true`.
- **Privacidade pública:** rotas com `OptionalJwtAuthGuard` (`/api/bookings/schedule`, `/api/bookings/stats`, `/api/rentals*`, `/api/tournaments/categories`) nunca retornam e-mails ou telefones pessoais de alunos a visitantes não autenticados; na grade de aulas e aluguéis para público, listas nominais e locatários também são omitidos.

---

## 2. Perfis de Acesso (`UserRole`)

| Perfil (`role`) | Capacidades Principais |
| --- | --- |
| `admin` | Acesso total: quadras, aulas, aluguéis, alunos, professores, coordenadores, promoção para `admin`, gestão completa de torneios e diagnóstico WhatsApp |
| `coach` | Visualiza grade, aulas, histórico e alunos; insere/remove alunos (inclusive na fila de espera) e lança placares ao vivo nos torneios |
| `coordinator` | Mesmos poderes de `coach` em aulas/alunos/torneios e também cria/edita/libera/remove horários de aluguel de quadra; contas `coordinator` ficam ocultas para não-admins |
| `student` | Faz check-in/check-out, entra/sai da fila de espera, reserva/cancela aluguel de quadra, inscreve-se em torneios e configura sexo e preferências de WhatsApp |

---

## 3. Padrão de Erros HTTP

O NestJS retorna respostas JSON padronizadas para erros de validação, autenticação, permissão, ausência e conflito:

| Status HTTP | Causa Típica | Formato de Resposta |
| --- | --- | --- |
| `400 Bad Request` | Erro de validação DTO (`forbidNonWhitelisted`, formato de data/hora, regra de negócio como janela de check-in fechada ou turma lotada) | `{ "statusCode": 400, "message": ["..."] \| "...", "error": "Bad Request" }` |
| `401 Unauthorized` | Token ausente, expirado, assinatura inválida, conta inativa ou `tokenVersion` revogado | `{ "statusCode": 401, "message": "Sessão expirada ou token inválido. Faça login novamente.", "error": "Unauthorized" }` |
| `403 Forbidden` | Usuário autenticado sem o perfil exigido em `@Roles(...)` | `{ "statusCode": 403, "message": "Acesso restrito. Esta ação é permitida apenas para administradores.", "error": "Forbidden" }` |
| `404 Not Found` | ID válido não encontrado no MongoDB (aula, aluno, quadra, aluguel, categoria ou convidado) | `{ "statusCode": 404, "message": "Aula não encontrada.", "error": "Not Found" }` |
| `409 Conflict` | E-mail duplicado, conflito de horário em quadra/aluno ou inscrição já existente | `{ "statusCode": 409, "message": "...", "error": "Conflict" }` |
| `429 Too Many Requests` | Rate-limit do Nginx em `/api/auth/*` (`10r/m`, `burst=15`) | HTML/JSON `429` retornado pelo proxy Nginx antes de atingir o backend |
| `500 Internal Server Error` | Falha inesperada de infraestrutura (ex.: indisponibilidade de banco) | `{ "statusCode": 500, "message": "Internal server error" }` |

---

## 4. Endpoints da API (83 rotas)

### 4.1 Sistema (`AppController` — 1 rota)

| Método | Rota | Acesso | Descrição |
| --- | --- | --- | --- |
| `GET` | `/api/health` | Público | Retorna `{ status, service, courtsAvailable, timestamp }` |

### 4.2 Autenticação e Contas (`AuthController` — 22 rotas)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `GET` | `/api/auth/google/config` | Público | Retorna `{ enabled, clientId }` |
| `POST` | `/api/auth/google` | Público | `{ idToken }` — autentica ou retorna `needs_registration` com `registrationToken` (15m) |
| `POST` | `/api/auth/google/complete` | Público | `{ registrationToken, name, phone, level, gender }` — conclui cadastro Google de aluno |
| `POST` | `/api/auth/register` | Público | `{ name, email, password (>=8), phone, level?, gender }` — cria conta de aluno (`gender`: `Masculino` \| `Feminino`) |
| `POST` | `/api/auth/login` | Público | `{ email, password (>=6) }` — login de qualquer perfil |
| `GET` | `/api/auth/me` | Autenticado | Retorna perfil atual do usuário e aluno vinculado |
| `PATCH` | `/api/auth/password` | Autenticado | `{ currentPassword, newPassword (>=8) }` — incrementa `tokenVersion` |
| `PATCH` | `/api/auth/me/whatsapp-notifications` | `student` | Flags opcionais: `waitlistPromoted`, `coachChanged`, `classCancelled`, `checkinOpened`, `enrollmentChanged` |
| `PATCH` | `/api/auth/me/profile` | `student` | `{ gender }` (`Masculino` \| `Feminino`) — atualiza dados editáveis do perfil do aluno |
| `GET` | `/api/auth/users/:id/profile` | `admin` | Consulta perfil de professor, coordenador ou usuário aluno |
| `PATCH` | `/api/auth/users/:id/promote-admin` | `admin` | Promove usuário ativo para `admin`, limpa vínculo `student` e incrementa `tokenVersion` |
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

### 4.3 Quadras (`CourtsController` — 4 rotas)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `GET` | `/api/courts` | Público | Lista quadras ordenadas por `displayOrder` e `number` |
| `PATCH` | `/api/courts/order` | `admin` | `{ courtIds: string[] }` — redefine a ordem de exibição |
| `GET` | `/api/courts/:id` | Público | Retorna detalhes de uma quadra |
| `PATCH` | `/api/courts/:id` | `admin` | Campos opcionais: `name`, `displayOrder`, `description`, `surface`, `hasLighting`, `isCovered`, `openTime`, `closeTime`, `status`, `maintenanceNote` |

### 4.4 Alunos (`StudentsController` — 5 rotas)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `POST` | `/api/students` | `admin` | `{ name, phone, email?, level?, gender, notes?, active? }` — cadastra aluno (`gender` obrigatório) |
| `GET` | `/api/students` | `admin`, `coach`, `coordinator` | Query opcional: `search`, `active` (`true` \| `false`), `level` |
| `GET` | `/api/students/:id` | `admin`, `coach`, `coordinator` | Busca aluno por ID |
| `PATCH` | `/api/students/:id` | `admin` | Atualização parcial do cadastro do aluno |
| `DELETE` | `/api/students/:id` | `admin` | Remove aluno e desvincula das aulas |

### 4.5 Aulas (`BookingsController` — 21 rotas)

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
| `POST` | `/api/bookings/:id/students` | `admin`, `coach`, `coordinator` | `{ studentId }` — insere aluno na aula (dispara WhatsApp se opt-in) |
| `POST` | `/api/bookings/:id/waitlist/students` | `admin`, `coach`, `coordinator` | `{ studentId }` — insere aluno na fila de espera quando lotada (16/16) |
| `DELETE` | `/api/bookings/:id/students/:studentId` | `admin`, `coach`, `coordinator` | Remove aluno, grava `withdrawalHistory` (`removedBy: 'admin'`), notifica e promove da fila |
| `DELETE` | `/api/bookings` | `admin` | Apaga todas as aulas cadastradas |
| `DELETE` | `/api/bookings/:id` | `admin` | Query `?scope=single\|future` — apaga apenas esta aula ou esta e futuras da série |

### 4.6 Aluguel de Quadras (`RentalsController` — 11 rotas)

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

### 4.7 Torneios (`TournamentsController` — 16 rotas)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `GET` | `/api/tournaments/categories` | Opcional JWT | Lista todas as categorias do torneio com inscritos, grupos, classificação, jogos, placares e pódio (sem expor telefone/e-mail) |
| `GET` | `/api/tournaments/eligible-partners` | Autenticado (todos) | Query opcional `categoryId` — lista alunos ativos elegíveis para dupla (filtrando sexo compatível e excluindo já inscritos) |
| `POST` | `/api/tournaments/categories/:id/enroll` | `student` | `{ partnerStudentId? }` — inscreve aluno ou dupla na categoria (`partnerStudentId` omitido no Rei da Praia) |
| `DELETE` | `/api/tournaments/categories/:id/enroll` | `student` | Cancela inscrição antes do sorteio dos grupos |
| `PATCH` | `/api/tournaments/categories/:id/config` | `admin` | `{ date?, pointsToWin? (15\|18\|21), setsToWin? (1..5), registrationOpen? }` |
| `POST` | `/api/tournaments/categories/:id/entries` | `admin` | `{ players: [{ source: 'student'\|'guest', refId }] }` — inscreve dupla ou participante manualmente |
| `DELETE` | `/api/tournaments/categories/:id/entries/:entryId` | `admin` | Remove inscrição antes do sorteio dos grupos |
| `POST` | `/api/tournaments/categories/:id/draw-groups` | `admin` | Sorteia grupos e gera agenda distribuída nas 2 quadras sem jogos consecutivos |
| `POST` | `/api/tournaments/categories/:id/groups/:groupId/resolve-tie` | `admin` | Sorteia desempate quando todos os critérios numéricos empatam |
| `POST` | `/api/tournaments/categories/:id/draw-next-phase` | `admin` | Sorteia mata-mata Ouro/Prata (duplas) ou Fase Final (Rei da Praia) |
| `POST` | `/api/tournaments/categories/:id/reset-phase` | `admin` | Volta uma fase (`completed`/`knockout`/`final_group` → `groups`; `groups` → `registration`) |
| `PATCH` | `/api/tournaments/categories/:id/matches/:matchId/score` | `admin`, `coach`, `coordinator` | `{ mode: 'point'\|'final'\|'reset', side?: 'A'\|'B', delta?: 1\|-1, sets?: [{ scoreA, scoreB }] }` |
| `GET` | `/api/tournaments/guests` | `admin` | Lista convidados externos cadastrados para torneios |
| `POST` | `/api/tournaments/guests` | `admin` | `{ name, phone, level, gender }` — cadastra convidado não-aluno |
| `PATCH` | `/api/tournaments/guests/:id` | `admin` | Atualiza dados de convidado |
| `DELETE` | `/api/tournaments/guests/:id` | `admin` | Remove convidado (bloqueado se já inscrito em categoria ativa) |

### 4.8 WhatsApp — Evolution API (`WhatsAppController` — 3 rotas)

| Método | Rota | Acesso | Parâmetros / Corpo e Comportamento |
| --- | --- | --- | --- |
| `GET` | `/api/whatsapp/status` | `admin` | Consulta estado da instância Evolution API (`configured`, `connected`, `state`, `instanceName`) |
| `GET` | `/api/whatsapp/dispatches` | `admin` | Lista os últimos 30 envios registrados em memória |
| `POST` | `/api/whatsapp/test` | `admin` | `{ phone, message? }` — envia mensagem de teste pela fila serial |

---

## 5. Exemplos de Uso (`curl`)

### Login e consulta ao perfil

```bash
# Login
curl -X POST https://agenda.exemplo.com.br/api/auth/login \
  -H "Content-Type: application/json" \
  -d '{"email":"aluno@example.com","password":"minhasenha123"}'

# Perfil autenticado
curl -H "Authorization: Bearer <TOKEN>" \
  https://agenda.exemplo.com.br/api/auth/me
```

### Check-in e fila de espera em aula

```bash
# Check-in do aluno
curl -X POST https://agenda.exemplo.com.br/api/bookings/<BOOKING_ID>/checkin \
  -H "Authorization: Bearer <TOKEN_ALUNO>"

# Inserção pela equipe na fila de espera quando 16/16
curl -X POST https://agenda.exemplo.com.br/api/bookings/<BOOKING_ID>/waitlist/students \
  -H "Authorization: Bearer <TOKEN_STAFF>" \
  -H "Content-Type: application/json" \
  -d '{"studentId":"<STUDENT_ID>"}'
```

### Placar ao vivo de torneio

```bash
# Incrementar +1 ponto para o Lado A no jogo em andamento
curl -X PATCH https://agenda.exemplo.com.br/api/tournaments/categories/<CAT_ID>/matches/<MATCH_ID>/score \
  -H "Authorization: Bearer <TOKEN_STAFF>" \
  -H "Content-Type: application/json" \
  -d '{"mode":"point","side":"A","delta":1}'
```

---

## 6. Coleções MongoDB (7 Schemas)

| Coleção | Schema (`backend/src/*/schemas/`) | Campos-chave e Enums | Índices Relevantes |
| --- | --- | --- | --- |
| `users` | [`User`](../backend/src/auth/schemas/user.schema.ts) | `name`, `email` (unique), `passwordHash` (`select: false`), `hasPassword`, `googleId`, `role` (`admin` \| `coach` \| `coordinator` \| `student`), `student` (ref), `active`, `tokenVersion` | `email` (unique), `googleId` (unique sparse), `role` |
| `students` | [`Student`](../backend/src/students/schemas/student.schema.ts) | `name`, `phone`, `email`, `level` (`Iniciante`, `Iniciante Plus`, `Intermediário`, `Intermediário Plus`, `Avançado`), `gender` (`Masculino` \| `Feminino` \| `null`), `notes`, `active`, `whatsappNotifications` (5 booleans) | `{ name: 1 }`, `{ active: 1, name: 1 }`, `{ active: 1, level: 1 }` |
| `courts` | [`Court`](../backend/src/courts/schemas/court.schema.ts) | `number` (1 ou 2, unique), `displayOrder`, `name`, `description`, `surface`, `hasLighting`, `isCovered`, `openTime`, `closeTime`, `status` (`available` \| `maintenance`), `maintenanceNote` | `number` (unique), `displayOrder` |
| `bookings` | [`Booking`](../backend/src/bookings/schemas/booking.schema.ts) | `court` (ref), `students[]`, `preEnrolledStudents[]`, `waitlist[]`, `withdrawalHistory[]`, `maxStudents` (16), `classLevel`, `classType` (`Aula` \| `Bate-bola`), `date`, `startTime`, `endTime`, `coachName`, `status` (`confirmed` \| `pending` \| `completed` \| `cancelled`), `recurrenceGroupId`, `recurrenceDaysOfWeek[]`, `recurrenceEndDate`, `checkinOpenDaysBefore`, `checkinOpenTime`, `checkinOpensAt`, `checkinNotificationSentAt` | `{ court: 1, date: 1, status: 1 }`, `{ students: 1, date: 1, status: 1 }`, `{ 'waitlist.student': 1, date: 1, status: 1 }`, `{ recurrenceGroupId: 1, date: 1 }`, `{ status: 1, checkinOpensAt: 1, checkinNotificationSentAt: 1 }` |
| `rentals` | [`CourtRental`](../backend/src/rentals/schemas/rental.schema.ts) | `court` (ref), `date`, `startTime`, `endTime`, `price` (BRL), `status` (`available` \| `reserved` \| `cancelled`), `reservedByStudent` (ref), `reservedAt`, `cancellationReason`, `notes`, `recurrenceGroupId`, `recurrenceDaysOfWeek[]`, `recurrenceEndDate` | `{ court: 1, date: 1, status: 1 }`, `{ reservedByStudent: 1, date: 1, status: 1 }`, `{ recurrenceGroupId: 1, date: 1 }` |
| `tournament_categories` | [`TournamentCategory`](../backend/src/tournaments/schemas/tournament-category.schema.ts) | `slug` (unique), `name`, `categoryLabel`, `format` (`doubles_mixed` \| `doubles_male` \| `king_of_the_beach`), `date`, `maxEntries`, `pointsToWin` (15/18/21), `setsToWin` (1..5), `registrationOpen`, `status` (`registration` \| `groups` \| `knockout` \| `final_group` \| `completed`), `displayOrder`, `entries[]`, `groups[]`, `matches[]` (`courtNumber`, `scheduleSlot`, `sets[]`, `series`: `ouro`\|`prata`) | `slug` (unique), `displayOrder` |
| `tournament_guests` | [`TournamentGuest`](../backend/src/tournaments/schemas/tournament-guest.schema.ts) | `name`, `phone`, `level` (`StudentLevel`), `gender` (`StudentGender`) | `{ name: 1 }` |
