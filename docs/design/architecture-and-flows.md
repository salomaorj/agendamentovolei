# Documento de Design e Diagramas de Fluxo (Mermaid)

> Visão visual consolidada da infraestrutura, modelo de dados e fluxos críticos de negócio do sistema da **Escolinha Bernard de Vôlei - Arena Shopping Tijuca**. Os arquivos PNG correspondentes para uso em documentos corporativos estão em [`../diagrams/`](../diagrams/).

---

## 1. Arquitetura de Implantação (Coolify / Docker / Nginx)

```mermaid
flowchart TB
    Browser["Navegador / Celular (Vue 3.5 SPA)"]
    CoolifyProxy["Proxy TLS Coolify (HTTPS :443)"]

    subgraph Stack["Docker Compose (docker-compose.yml)"]
        Nginx["Container frontend (Nginx 1.27-alpine :80)"]
        SPA["Arquivos Estáticos (/usr/share/nginx/html)"]
        API["Container backend (NestJS 12 Node 22 non-root :3000)"]
        Poller["CheckinReleaseNotifier (60s)"]
        Queue["WhatsApp Fila Serial (400ms)"]
    end

    subgraph External["Serviços Externos"]
        Mongo["MongoDB 7 (Rede coolify :27017)"]
        Google["Google Identity Services (OAuth 2.0)"]
        SMTP["Servidor SMTP (Nodemailer)"]
        Evo["Evolution API (WhatsApp Baileys)"]
    end

    Browser -->|"HTTPS"| CoolifyProxy
    CoolifyProxy -->|"HTTP :80"| Nginx
    Nginx -->|"GET /assets/* (cache 1y) & SPA fallback"| SPA
    Nginx -->|"POST /api/auth/* (rate-limit 10r/m burst=15)"| API
    Nginx -->|"Proxy /api/*"| API
    API --- Poller
    API --- Queue
    API -->|"Mongoose 9"| Mongo
    Browser -->|"GSI Client"| Google
    API -->|"verifyIdToken"| Google
    API -->|"SMTP/TLS"| SMTP
    Queue -->|"HTTPS REST (apikey)"| Evo
```

---

## 2. Modelo Entidade-Relacionamento (7 Coleções MongoDB)

```mermaid
erDiagram
    COURTS ||--o{ BOOKINGS : "hospeda aulas"
    COURTS ||--o{ RENTALS : "disponibiliza alugueis"
    STUDENTS ||--o| USERS : "vincula conta"
    STUDENTS }o--o{ BOOKINGS : "inscrito ou pre-matriculado"
    STUDENTS ||--o{ RENTALS : "reserva horario"
    TOURNAMENT_CATEGORIES ||--o{ TOURNAMENT_GUESTS : "referencia convidados"
    STUDENTS ||--o{ TOURNAMENT_CATEGORIES : "participa via players.refId"

    COURTS {
        ObjectId _id PK
        number number UK
        number displayOrder
        string name
        string status "available | maintenance"
        string openTime
        string closeTime
    }

    USERS {
        ObjectId _id PK
        string name
        string email UK
        string passwordHash "select: false (scrypt)"
        boolean hasPassword
        string googleId UK
        string role "admin | coach | coordinator | student"
        ObjectId student FK
        boolean active
        number tokenVersion
    }

    STUDENTS {
        ObjectId _id PK
        string name
        string phone
        string email
        string level "Iniciante .. Avancado"
        string gender "Masculino | Feminino | null"
        boolean active
        object whatsappNotifications "5 flags booleanas"
    }

    BOOKINGS {
        ObjectId _id PK
        ObjectId court FK
        ObjectId[] students
        ObjectId[] preEnrolledStudents
        object[] waitlist "student + joinedAt"
        object[] withdrawalHistory
        number maxStudents "16"
        string classLevel
        string classType "Aula | Bate-bola"
        string date "YYYY-MM-DD"
        string startTime
        string endTime
        string status "confirmed | pending | completed | cancelled"
        string recurrenceGroupId
        Date checkinOpensAt
        Date checkinNotificationSentAt
    }

    RENTALS {
        ObjectId _id PK
        ObjectId court FK
        string date "YYYY-MM-DD"
        string startTime
        string endTime
        number price "BRL"
        string status "available | reserved | cancelled"
        ObjectId reservedByStudent FK
        Date reservedAt
        string recurrenceGroupId
    }

    TOURNAMENT_CATEGORIES {
        ObjectId _id PK
        string slug UK
        string name
        string format "doubles_mixed | doubles_male | king_of_the_beach"
        string date
        number maxEntries "16 ou 8"
        number pointsToWin "15 | 18 | 21"
        number setsToWin "1..5"
        boolean registrationOpen
        string status "registration | groups | knockout | final_group | completed"
        object[] entries
        object[] groups
        object[] matches
    }

    TOURNAMENT_GUESTS {
        ObjectId _id PK
        string name
        string phone
        string level
        string gender "Masculino | Feminino"
    }
```

---

## 3. Fluxo de Autenticação, Google OAuth e Revogação (`tokenVersion`)

```mermaid
sequenceDiagram
    actor U as Usuário / Navegador
    participant N as Nginx (/api/auth/* 10r/m)
    participant A as AuthController / AuthService
    participant G as Google Identity Services
    participant DB as MongoDB (users, students)

    alt Login tradicional (E-mail e Senha)
        U->>N: POST /api/auth/login { email, password }
        N->>A: Encaminha requisição
        A->>DB: Busca User (+passwordHash) e verifica scrypt + timingSafeEqual
        DB-->>A: User active=true + Student vinculado
        A-->>U: 200 OK { accessToken (HS256, 7d, tokenVersion), user }
    else Login social com Google (2 etapas para novos alunos)
        U->>N: POST /api/auth/google { idToken }
        N->>A: Encaminha requisição
        A->>G: verifyIdToken(idToken, GOOGLE_CLIENT_ID)
        G-->>A: { googleId, email, name }
        A->>DB: Busca User por googleId ou email
        alt Conta existente
            A-->>U: status="authenticated" + accessToken + user
        else Novo aluno
            A-->>U: status="needs_registration" + registrationToken (15m, purpose)
            U->>N: POST /api/auth/google/complete { registrationToken, name, phone, level, gender }
            N->>A: Encaminha requisição
            A->>DB: Cria/vincula Student + cria User (hasPassword=false)
            A-->>U: accessToken + user
        end
    end

    Note over U,DB: A cada requisição protegida, JwtAuthGuard valida tokenVersion no MongoDB.<br/>Troca de senha, reset administrativo ou promoção a admin incrementam tokenVersion.
```

---

## 4. Aulas: Check-in Atômico, Inserção em Lote e Fila de Espera FIFO

```mermaid
flowchart TD
    Start["Solicitação de vaga na aula"] --> Actor{"Quem solicita?"}

    Actor -->|"Aluno: POST /checkin"| OpenCheck{"Janela checkinOpensAt aberta?"}
    OpenCheck -->|"Não"| ErrClosed["HTTP 400: Check-in ainda não liberado"]
    OpenCheck -->|"Sim"| ConflictCheck["Verifica conflito no mesmo horário e status ativo"]
    ConflictCheck -->|"Sem conflito"| Atomic["findOneAndUpdate atômico: size(students) < maxStudents (16)"]
    Atomic -->|"Vaga garantida"| EnrolledSelf["Aluno entra em students (sem WhatsApp)"]
    Atomic -->|"Lotada (16/16)"| WaitlistBtn["Aluno entra na fila: POST /waitlist (ordem FIFO)"]

    Actor -->|"Equipe: Inserção em lote (liveEnrollment.ts)"| BatchLoop["Para cada studentId selecionado em ordem"]
    BatchLoop --> HasSpot{"Turma < 16 vagas?"}
    HasSpot -->|"Sim"| StaffAdd["POST /students (+ fallback se lotar no voo)"]
    HasSpot -->|"Não (16/16)"| StaffWait["POST /waitlist/students (overflow automático)"]
    StaffAdd --> NotifyEnroll["WhatsApp enrollmentChanged (se opt-in)"]

    Leave["Check-out do aluno ou remoção pela equipe"] --> RecordAudit["Grava withdrawalHistory (self | admin)"]
    RecordAudit --> Promote["promoteFromWaitlist(): ordena por joinedAt, pula inativos ou com choque"]
    Promote -->|"1º elegível"| Promoted["Move para students + atualiza promotedStudentName"]
    Promoted --> NotifyPromo["Envia E-mail (SMTP) + WhatsApp waitlistPromoted"]
```

---

## 5. Pipeline de Notificações (Poller 60s + Fila Serial WhatsApp + SMTP)

```mermaid
sequenceDiagram
    participant Poller as CheckinReleaseNotifierService (60s)
    participant BookingSvc as BookingsService
    participant DB as MongoDB (bookings, students)
    participant Mail as MailService (Nodemailer)
    participant WA as WhatsAppService (Fila Serial 400ms)
    participant Evo as Evolution API (Baileys)

    Poller->>BookingSvc: processRecentlyOpenedCheckins()
    BookingSvc->>DB: Busca aulas abertas nas últimas 2h com checkinNotificationSentAt=null
    BookingSvc->>DB: Claim atômico ($set checkinNotificationSentAt = now)
    DB-->>BookingSvc: Aulas reivindicadas
    BookingSvc->>DB: Busca alunos ativos do nível (exclui já inscritos)
    loop Para cada aluno com whatsappNotifications.checkinOpened != false
        BookingSvc->>WA: notifyCheckinOpened(agrupado por aluno)
        WA->>WA: Enfileira em sendQueue (intervalo 400ms)
        WA->>Evo: POST /message/sendText (retry payload v1/v2 e 9º dígito BR)
        Evo-->>WA: 200 OK / Erro
        WA->>WA: Registra nos últimos 30 disparos em memória
    end

    Note over BookingSvc,Mail: Em cancelamentos, remoções manuais e promoções de fila,<br/>MailService também dispara e-mails via SMTP (ou log em dev).
```

---

## 6. Ciclo de Vida e Escalonamento do Módulo de Torneios

```mermaid
stateDiagram-v2
    [*] --> registration: Seed das 4 categorias / Reset total
    registration --> groups: Admin sorteia grupos (draw-groups)
    groups --> groups: Admin sorteia desempate (resolve-tie)
    groups --> registration: Admin volta fase (reset-phase)
    groups --> knockout: Duplas — Admin sorteia Ouro/Prata (draw-next-phase)
    groups --> final_group: Rei da Praia — Admin sorteia Fase Final (draw-next-phase)
    knockout --> groups: Admin volta fase (reset-phase)
    final_group --> groups: Admin volta fase (reset-phase)
    knockout --> completed: Final Ouro (+ Prata se houver) concluída
    final_group --> completed: Todos os jogos finais concluídos e sem empate
```

```mermaid
sequenceDiagram
    actor Public as Visitante / Aluno (Home / Torneio)
    actor Staff as Admin / Professor / Coordenador
    participant SPA as useLiveTournamentCategories
    participant API as TournamentsController / Engine
    participant DB as MongoDB (tournament_categories)

    Note over SPA: Polling adaptativo: 3s se jogo in_progress, 8s se fase ativa, 30s ocioso.<br/>Usa AbortController e pausa automaticamente se aba oculta ou modal de placar aberto.

    Staff->>API: PATCH /api/tournaments/categories/:id/matches/:matchId/score
    API->>API: applyPointDelta (+1/-1) ou validateAndApplyFinalSets ("vai a 2")
    API->>API: propagateKnockoutResult() + isCategoryReadyToComplete()
    API->>DB: Salva categoria atualizada
    API-->>Staff: 200 OK Categoria atualizada

    SPA->>API: GET /api/tournaments/categories
    API->>DB: Lista 4 categorias ordenadas por displayOrder
    API-->>SPA: Categorias com grupos, classificação, placares e pódio
    SPA-->>Public: Atualiza placar ponto a ponto e próximos jogos (Quadra 1 e 2)
```

---

## 7. Fluxo de Aluguel de Quadras

```mermaid
flowchart LR
    Staff["Admin / Coordenador"] -->|"POST /api/rentals"| Slots["Cria horário(s) available em BRL (único ou recorrente)"]
    Slots --> Public["Visitantes veem disponibilidade e preço sem PII"]
    Slots --> Student["Aluno autenticado"]
    Student -->|"POST /api/rentals/:id/reserve"| Reserved["Status = reserved (reservedByStudent = aluno)"]
    Reserved -->|"DELETE /api/rentals/:id/reserve"| Slots
    Reserved -->|"POST /api/rentals/:id/release (Staff)"| Slots
```
