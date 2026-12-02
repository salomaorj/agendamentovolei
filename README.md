# Escolinha Bernard de Vôlei - Arena Shopping Tijuca — Sistema de Agendamento de Vôlei de Praia

Sistema completo para gestão de alunos e agendamento de aulas de hora em hora (até **16 alunos por aula**) em uma escola de vôlei de praia com **2 quadras oficiais disponíveis**, desenvolvido com **Vue 3 + PrimeVue 4**, **NestJS** e **MongoDB**, pronto para deploy no **Coolify**.

---

## Funcionalidades

- **Visualização Pública sem Cadastro (`/`)**: Qualquer visitante pode consultar os horários das aulas na **Quadra 1** e **Quadra 2**, nível da turma e quantidade de vagas ocupadas (`X / 16 alunos`), **sem expor os nomes dos alunos** (protegido no próprio backend).
- **Perfis de Acesso (Admin e Aluno com JWT)**:
  - **Perfil Admin**: entra com e-mail e senha, cria/edita/apaga aulas, define o nível da turma (**Iniciante**, **Iniciante Plus**, **Intermediário**, **Intermediário Plus**, **Avançado**), cancela aulas informando motivo (ex.: chuva, falta de alunos), adiciona ou remove alunos das aulas, gerencia o cadastro de alunos (`/alunos`) e configura a **Quadra 1** e a **Quadra 2** (`/quadras`).
  - **Perfil Aluno**: cria conta com e-mail e senha (`/entrar`), reserva 1 das **16 vagas** da aula (check-in encerrado automaticamente ao atingir 16 alunos) e acompanha suas reservas e avisos de cancelamento em `/minhas-aulas`.
- **Notificações por E-mail (SMTP)**: Envia e-mail automático ao aluno sempre que uma aula em que ele está inscrito for **cancelada/removida** (incluindo o motivo) ou quando o **nome do aluno for retirado da aula** pela administração (configure `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASS`, `SMTP_FROM` e `APP_URL` no Coolify).
- **Prevenção de Conflitos e Controle Atômico no Backend (MongoDB + NestJS)**:
  - Garante aulas em horários cheios de 1 hora (`HH:00`, duração fixa de 1h) e limite atômico de até **16 alunos por aula**.
  - Bloqueia sobreposição de horários na mesma quadra e impede que o mesmo aluno se inscreva simultaneamente nas duas quadras no mesmo horário.
  - Valida horário de funcionamento de cada quadra e bloqueios de manutenção.
- **Seed Automático**: Ao iniciar, garante **Quadra 1** e **Quadra 2**, conta inicial de Admin (`ADMIN_EMAIL` / `ADMIN_PASSWORD`), alunos iniciais e aulas de exemplo.
- **Documentação OpenAPI (Swagger)**: Disponível em `/api/docs`.

---

## Arquitetura

```text
agendamentovolei/
├── backend/                 # API NestJS + TypeScript + Mongoose (MongoDB) + Swagger
├── frontend/                # SPA Vue 3 + TypeScript + PrimeVue 4 + Nginx reverse proxy
├── docker-compose.yml       # Stack pronta para deploy no Coolify
├── docker-compose.local.yml # Override para expor portas localmente via Docker Compose
└── .env.example             # Variáveis de ambiente recomendadas para o Coolify
```

Em produção (Coolify), o container `frontend` (Nginx) serve o app Vue e faz proxy reverso interno de `/api/*` para `http://backend:3000/api/*`. Assim, **apenas 1 domínio HTTPS** precisa ser configurado no Coolify, mantendo o backend e o MongoDB isolados na rede interna e eliminando problemas de CORS.

---

## Deploy no Coolify (com MongoDB externo já criado no Coolify)

1. No painel do **Coolify**, clique em **+ New Resource** → **Public / Private Repository (GitHub)** e selecione este repositório (`morpheux/agendamentovolei`).
2. Em **Build Pack**, selecione **Docker Compose** (o Coolify detectará automaticamente o [`docker-compose.yml`](docker-compose.yml) na raiz com os serviços `backend` e `frontend`).
3. Em **General → Network**, ative a opção **Connect To Predefined Network** (`coolify`) para que o serviço `backend` consiga resolver o hostname interno do seu MongoDB no Coolify.
4. Na aba **Environment Variables**, adicione (sem commitar credenciais no repositório):
   ```env
   MONGODB_URI=mongodb://root:SUA_SENHA@HOST_DO_MONGO_NO_COOLIFY:27017/?directConnection=true
   MONGODB_DB_NAME=agendamentovolei
   CORS_ORIGIN=https://seu-dominio.com.br
   VITE_PRIMEUI_LICENSE=sua-chave-primeui-aqui
   ```
   > - Mesmo que a connection string do Coolify não traga o nome do banco na URL (`/?directConnection=true`), o backend usa automaticamente `MONGODB_DB_NAME` (`agendamentovolei`).
   > - Para **`VITE_PRIMEUI_LICENSE`** (chave gratuita Community em https://primeui.dev/licenses), marque **Available at Buildtime** no Coolify, pois o Vite injeta variáveis `VITE_*` durante o build do frontend.
5. Na configuração do serviço **`frontend`**, informe o seu domínio (ex.: `https://volei.suaempresa.com.br:80`) para que o Traefik do Coolify gere o SSL automaticamente.
   - O serviço `backend` **não** precisa de domínio público — o Nginx do `frontend` faz proxy reverso interno de `/api/*` para `http://backend:3000/api/*`.
6. Clique em **Deploy**. Após o deploy:
   - Sistema Web: `https://seu-dominio.com.br`
   - Healthcheck da API: `https://seu-dominio.com.br/api/health`
   - Swagger UI: `https://seu-dominio.com.br/api/docs`

---

## Executando Localmente

### Opção 1: Docker Compose completo (igual ao Coolify)

```bash
docker compose -f docker-compose.yml -f docker-compose.local.yml up --build
```

Acesse:
- Frontend (com proxy para API): `http://localhost:8080`
- Backend API / Swagger: `http://localhost:3000/api/docs`

### Opção 2: Modo Desenvolvimento (Hot Reload)

1. Inicie o MongoDB (Docker ou local):
   ```bash
   docker run -d --name volei-mongodb -p 27017:27017 mongo:7
   ```
2. Inicie o Backend NestJS:
   ```bash
   cd backend
   cp .env.example .env
   npm install
   npm run start:dev
   ```
3. Inicie o Frontend Vue + PrimeVue:
   ```bash
   cd frontend
   npm install
   npm run dev
   ```
4. Acesse `http://localhost:5173`.

---

## Principais Endpoints da API

| Método | Rota | Descrição |
| --- | --- | --- |
| `GET` | `/api/health` | Status da API |
| `GET` | `/api/courts` | Lista as 2 quadras disponíveis |
| `PATCH` | `/api/courts/:id` | Atualiza horários, specs ou status de manutenção da quadra |
| `GET` | `/api/students` | Lista alunos cadastrados (filtros: `search`, `active`, `level`) |
| `POST` | `/api/students` | Cadastra um novo aluno |
| `PATCH` | `/api/students/:id` | Atualiza dados do aluno |
| `DELETE` | `/api/students/:id` | Remove um aluno e o desvincula das aulas |
| `GET` | `/api/bookings` | Lista aulas (filtros: `date`, `startDate`, `endDate`, `courtId`, `studentId`, `status`) |
| `GET` | `/api/bookings/schedule?date=YYYY-MM-DD` | Grade diária das 2 quadras + taxa de ocupação e alunos inscritos |
| `GET` | `/api/bookings/stats?date=YYYY-MM-DD` | Estatísticas do dia, alunos ativos e próximas aulas |
| `POST` | `/api/bookings` | Cria aula de 1h (até 16 alunos) com validação de conflitos |
| `PATCH` | `/api/bookings/:id` | Edita aula/alunos com validação de conflitos |
| `PATCH` | `/api/bookings/:id/status` | Atualiza apenas o status da aula |
| `DELETE` | `/api/bookings/:id` | Exclui permanentemente uma aula |
