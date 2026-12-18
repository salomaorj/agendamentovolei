# Arquitetura C4 — Nível 4: Mapa de Código (`C4Code`)

> Mapeamento verificado diretamente nos diretórios `backend/src/` e `frontend/src/`, com assinaturas dos principais serviços, funções puras, schemas e composables.

---

## 1. Estrutura de Código do Backend (`backend/src/`)

### 1.1 Raiz e Autenticação (`app.*` e `auth/`)

| Diretório / Arquivo | Principais Elementos e Assinaturas | Responsabilidade |
| --- | --- | --- |
| [`app.controller.ts`](../../backend/src/app.controller.ts) | `getHealth()` | Retorna status de saúde, nome do serviço e total de quadras disponíveis. |
| [`auth.service.ts`](../../backend/src/auth/auth.service.ts) | `getGoogleConfig()`, `loginWithGoogle(idToken: string)`, `completeGoogleRegistration(dto: GoogleRegisterDto)`, `registerStudent(dto: RegisterDto)`, `login(dto: LoginDto)`, `getProfile(userId: string)`, `changePassword(userId: string, dto: ChangePasswordDto)`, `updateMyProfile(userId: string, dto: UpdateMyProfileDto)`, `updateMyWhatsAppNotifications(userId: string, dto: UpdateWhatsAppNotificationsDto)`, `adminPromoteToAdmin(userId: string, actingUserId: string)`, `adminGetUserProfile(userId: string)`, `adminResetUserPassword(userId: string, dto)`, `adminUpdateUserEmail(userId: string, dto)`, `adminGetStudentProfile(studentId: string)`, `adminResetStudentPassword(studentId: string, dto)`, `adminUpdateStudentEmail(studentId: string, dto)`, `listCoaches()`, `createCoach(dto)`, `removeCoach(id)`, `listCoordinators()`, `createCoordinator(dto)`, `removeCoordinator(id)` | Autenticação JWT (`HS256`, `7d`), verificação Google OAuth, cadastro com `gender` obrigatório, gestão de senhas/e-mails, promoção para `admin` e controle de equipe. |
| [`password.util.ts`](../../backend/src/auth/password.util.ts) | `hashPassword(password: string): Promise<string>`, `verifyPassword(password: string, storedHash: string): Promise<boolean>` | Hashing com `node:crypto` `scrypt` + salt aleatório de 16 bytes e comparação em tempo constante (`timingSafeEqual`). |
| [`guards/jwt-auth.guard.ts`](../../backend/src/auth/guards/jwt-auth.guard.ts) | `canActivate(context: ExecutionContext): Promise<boolean>` | Valida assinatura `HS256`, rejeita tokens com `purpose`, consulta `User` (`active` e `tokenVersion`) no MongoDB e popula `request.user`. |
| [`guards/optional-jwt-auth.guard.ts`](../../backend/src/auth/guards/optional-jwt-auth.guard.ts) | `canActivate(context: ExecutionContext): Promise<boolean>` | Anexa `request.user` apenas se houver token válido e ativo; caso contrário mantém `undefined` (acesso público). |
| [`guards/roles.guard.ts`](../../backend/src/auth/guards/roles.guard.ts) | `canActivate(context: ExecutionContext): boolean` | Valida decorator `@Roles(...)` contra `request.user.role`. |
| [`schemas/user.schema.ts`](../../backend/src/auth/schemas/user.schema.ts) | `UserRole` (`admin` \| `coach` \| `coordinator` \| `student`), `User` | Coleção `users` com índices únicos em `email` e `googleId` (`sparse`), `passwordHash` (`select: false`) e `tokenVersion`. |

### 1.2 Quadras, Alunos, Aulas e Aluguéis (`courts/`, `students/`, `bookings/`, `rentals/`)

| Diretório / Arquivo | Principais Elementos e Assinaturas | Responsabilidade |
| --- | --- | --- |
| [`courts.service.ts`](../../backend/src/courts/courts.service.ts) | `findAll(): Promise<CourtDocument[]>`, `findOne(id: string)`, `update(id: string, dto: UpdateCourtDto)`, `reorder(courtIds: string[])` | Gestão e ordenação (`displayOrder`) das 2 quadras oficiais. |
| [`students.service.ts`](../../backend/src/students/students.service.ts) | `create(dto: CreateStudentDto)`, `findAll(query: QueryStudentDto)`, `findOne(id: string)`, `update(id: string, dto: UpdateStudentDto)`, `remove(id: string)` | CRUD de alunos com `level` (5 níveis), `gender` (`Masculino` \| `Feminino`) e preferências de WhatsApp. |
| [`bookings.service.ts`](../../backend/src/bookings/bookings.service.ts) | `create(dto: CreateBookingDto)`, `findAll(query, visibility)`, `findStudentClasses(studentId)`, `findOne(id, visibility)`, `update(id, dto: UpdateBookingDto)`, `updateStatus(id, status, reason?)`, `cancelClass(id, reason?)`, `addStudentToBooking(id, studentId, visibility)`, `addStudentToWaitlistByStaff(id, studentId, visibility)`, `removeStudentFromBooking(id, studentId, visibility)`, `checkIn(bookingId, studentId)`, `checkOut(bookingId, studentId)`, `joinWaitlist(bookingId, studentId)`, `leaveWaitlist(bookingId, studentId, visibility)`, `getClassHistory(queryDto)`, `updateRecurrenceEndDate(bookingId, repeatEndDate)`, `remove(id, scope)`, `removeAll()`, `getDailySchedule(date, visibility)`, `getStats(date?, visibility)`, `processRecentlyOpenedCheckins(referenceDate?)` | Núcleo de aulas: séries recorrentes semanais no fuso de Brasília, check-in atômico (`$lt` sobre `students` vs `maxStudents = 16`), fila de espera FIFO com promoção e checagem de conflito, histórico `withdrawalHistory`, mascaramento público de PII e processamento de liberação de check-in. |
| [`checkin-release-notifier.service.ts`](../../backend/src/bookings/checkin-release-notifier.service.ts) | `onModuleInit()`, `onModuleDestroy()`, `tick(): Promise<void>` | Poller a cada `60s` (`POLL_INTERVAL_MS = 60_000`, desabilitado em `NODE_ENV=test`/`VITEST`) que chama `processRecentlyOpenedCheckins()`. |
| [`rentals.service.ts`](../../backend/src/rentals/rentals.service.ts) | `create(dto: CreateRentalDto)`, `findAll(query, visibility, currentStudentId)`, `findOne(id, visibility, currentStudentId)`, `findStudentRentals(studentId)`, `getDailySchedule(date, visibility, currentStudentId)`, `update(id, dto: UpdateRentalDto)`, `updateRecurrenceEndDate(id, repeatEndDate)`, `reserve(rentalId, studentId)`, `cancelReservation(rentalId, studentId)`, `releaseReservationByStaff(rentalId)`, `remove(id, scope)` | Gestão de aluguel de quadras em BRL com recorrência e isolamento de dados do locatário. |

### 1.3 Torneios (`tournaments/`)

| Arquivo | Principais Elementos e Assinaturas | Responsabilidade |
| --- | --- | --- |
| [`tournaments.service.ts`](../../backend/src/tournaments/tournaments.service.ts) | `onApplicationBootstrap()`, `seedDefaultCategories()`, `listCategories(currentUser?)`, `listEligiblePartners(categoryId?, currentUser?)`, `selfEnroll(categoryId, userId, studentId, dto)`, `selfWithdraw(categoryId, userId, studentId)`, `updateCategoryConfig(categoryId, dto)`, `adminAddEntry(categoryId, dto)`, `adminRemoveEntry(categoryId, entryId)`, `drawGroups(categoryId)`, `resolveGroupTie(categoryId, groupId)`, `drawNextPhase(categoryId)`, `resetPhase(categoryId)`, `updateMatchScore(categoryId, matchId, dto)`, `listGuests()`, `createGuest(dto)`, `updateGuest(id, dto)`, `removeGuest(id)` | Orquestra as 4 categorias do torneio, valida elegibilidade (sexo, unicidade, limite), persiste estados no MongoDB e delega algoritmos puros ao `tournament-engine.ts`. |
| [`tournament-engine.ts`](../../backend/src/tournaments/tournament-engine.ts) | `shuffleArray(items, rng?)`, `evaluateSetWinner(set, pointsToWin)`, `applyPointDelta(currentSets, side, delta, pointsToWin, setsToWin)`, `validateAndApplyFinalSets(inputSets, pointsToWin, setsToWin)`, `computeGroupStandings(group, entries, matches)`, `resolveGroupTieBreak(standings, rng?)`, `generateDoublesGroupStage(entries, rng?)`, `generateDoublesKnockout(groups, entries, groupMatches, rng?)`, `generateKingOfBeachGroupStage(entries, rng?)`, `generateKingOfBeachFinalStage(groups, entries, groupMatches)`, `propagateKnockoutResult(matches, updatedMatchId)`, `computePodium(format, status, entries, groups, matches)`, `isCategoryReadyToComplete(format, status, matches, standings)` | Motor puro e determinístico (testável com `rng` injetável): sorteio de grupos, escalonamento em 2 quadras (`courtNumber` 1/2 e `scheduleSlot`) minimizando jogos consecutivos, pontuação com regra "vai a 2", classificação por vitórias/saldo/pontos pró/confronto direto, chaveamento Ouro/Prata e Rei da Praia e cálculo do pódio. |

### 1.4 Mensageria e Seed (`mail/`, `whatsapp/`, `seed/`)

| Arquivo | Principais Elementos e Assinaturas | Responsabilidade |
| --- | --- | --- |
| [`mail.service.ts`](../../backend/src/mail/mail.service.ts) | `notifyClassCancelled(ctx)`, `notifyStudentsRemoved(ctx)`, `notifyPromotedFromWaitlist(ctx)` | Envio transacional via `nodemailer`; apenas loga quando `SMTP_HOST` não está configurado. |
| [`whatsapp.service.ts`](../../backend/src/whatsapp/whatsapp.service.ts) | `isConfigured()`, `normalizePhoneNumber(rawPhone?)`, `notifyPromotedFromWaitlist(ctx)`, `notifyCoachChanged(ctx)`, `notifyClassCancelled(ctx)`, `notifyEnrollmentChanged(ctx)`, `notifyCheckinOpened(ctx)`, `getConnectionState()`, `sendTestMessage(rawPhone, customMessage?)`, `getRecentDispatches()`, `sendTextMessage(number, text)` | Integração Evolution API com sanitização de URL (remove `/manager`), fila serial (`400ms`), fallback de 3 formatos de payload, retry automático com/sem 9º dígito brasileiro e histórico em memória de até 30 envios. |
| [`seed.service.ts`](../../backend/src/seed/seed.service.ts) | `onApplicationBootstrap()` + `seedCourts()`, `ensureCourtDisplayOrder()`, `seedDefaultAdmin()`, `migrateLegacyBookings()`, `seedInitialStudentsAndClasses()` | Bootstrap idempotente de quadras, admin inicial, migrações de campos legados e 12 alunos iniciais (se coleção vazia). |

---

## 2. Estrutura de Código do Frontend (`frontend/src/`)

### 2.1 Roteamento, Serviços e Composables

| Arquivo | Exportações Principais | Responsabilidade |
| --- | --- | --- |
| [`router/index.ts`](../../frontend/src/router/index.ts) | `router` (10 rotas nomeadas + 2 redirects legados + catch-all) | Navegação SPA com lazy loading, título de aba e guards RBAC assíncronos (`beforeEach`). |
| [`services/api.ts`](../../frontend/src/services/api.ts) | `AUTH_TOKEN_KEY`, `setUnauthorizedHandler()`, `isRequestCanceled()`, `extractErrorMessage()`, `authApi`, `courtsApi`, `studentsApi`, `bookingsApi`, `rentalsApi`, `whatsappApi`, `tournamentsApi` | Cliente Axios centralizado com timeout de `10s`, injeção de JWT e cancelamento via `AbortSignal`. |
| [`composables/useAuth.ts`](../../frontend/src/composables/useAuth.ts) | `useAuth()` (`init`, `login`, `loginWithGoogle`, `completeGoogleRegistration`, `register`, `logout`, `changePassword`, `updateMyWhatsAppNotifications`, `updateMyProfile`, flags `isAuthenticated`, `isAdmin`, `isCoach`, `isCoordinator`, `isStaff`, `isStudent`) | Estado global de autenticação compartilhado entre views e guards. |
| [`composables/useLiveTournamentCategories.ts`](../../frontend/src/composables/useLiveTournamentCategories.ts) | `useLiveTournamentCategories(options?)` (`categories`, `loading`, `loadError`, `refresh`, `replaceCategory`) | Polling compartilhado dos torneios com `AbortController`, pausa quando modal aberto ou aba oculta (`visibilitychange`) e backoff adaptativo (`3s` / `8s` / `30s` / `15s` em erro). |
| [`composables/useBookingModal.ts`](../../frontend/src/composables/useBookingModal.ts) | `useBookingModal()` | Controle centralizado de abertura e presets do modal de criação/edição de aulas. |
| [`composables/useRentalModal.ts`](../../frontend/src/composables/useRentalModal.ts) | `useRentalModal()` | Controle do modal de criação/edição de aluguéis. |
| [`composables/useExportBookingModal.ts`](../../frontend/src/composables/useExportBookingModal.ts) | `useExportBookingModal()` | Controle do modal de exportação da lista da aula e fila de espera. |
| [`composables/useNavigationLoading.ts`](../../frontend/src/composables/useNavigationLoading.ts) | `useNavigationLoading()`, `setupNavigationLoading(router)` | Barra/estado de carregamento em transições de rota. |

### 2.2 Utilitários Puros (`frontend/src/utils/`) e Views (`frontend/src/views/`)

| Arquivo | Principais Exportações | Responsabilidade |
| --- | --- | --- |
| [`utils/liveEnrollment.ts`](../../frontend/src/utils/liveEnrollment.ts) | `enrollOrWaitlistOnServer()`, `enrollOrWaitlistBatch()`, `buildOverflowPreviewText()`, `buildBatchEnrollmentToast()`, `formatBatchEnrollmentErrors()` | Inserção de 1 ou mais alunos pela equipe com fallback automático e overflow para fila de espera preservando ordem de seleção. |
| [`utils/tournament.ts`](../../frontend/src/utils/tournament.ts) | `FIM_DE_ANO_TOURNAMENT_CONFIG`, `buildTournamentEdition()`, `selectFeaturedTournament()`, `extractOverviewMatches()`, `canScoreOverviewMatch()`, `getPreferredCategorySection()`, `extractCompletedPodiumHighlights()`, `getTournamentPollIntervalMs()`, `selectUpcomingMatchesByCourt()`, `extractHomeUpcomingMatchesByCourt()` | Regras de apresentação de torneios, intervalos de polling, seleção dos próximos jogos por quadra e pódio na Home. |
| [`utils/date.ts`](../../frontend/src/utils/date.ts) | `formatDurationLabel()`, `getStatusMeta()`, `getClassLevelStyle()`, `getClassTypeStyle()`, helpers de fuso Brasília | Formatação de datas/horários (`Intl.DateTimeFormat('pt-BR')`) e estilos visuais por nível/tipo de aula. |
| [`utils/exportBooking.ts`](../../frontend/src/utils/exportBooking.ts) | `formatBookingExportText()`, `copyTextToClipboard()`, `downloadExportTextFile()` | Geração de texto formatado com inscritos e fila de espera para WhatsApp e download `.txt`. |
| [`views/`](../../frontend/src/views/) | `ScheduleView`, `TournamentView`, `RentalsView`, `AuthView`, `MyClassesView`, `BookingsView`, `HistoryView`, `StudentsView`, `CourtsView`, `WhatsAppView` | Interfaces das 10 rotas da SPA construídas em Vue 3 `<script setup lang="ts">` + PrimeVue 5. |

---

## 3. Documentação Relacionada

- **Visão C4 completa:** [`c4-context.md`](./c4-context.md) · [`c4-container.md`](./c4-container.md) · [`c4-component.md`](./c4-component.md)
- **Especificação de API:** [`../api.md`](../api.md) e [`../openapi.json`](../openapi.json)
- **Guia de Funcionalidades:** [`../features.md`](../features.md)
