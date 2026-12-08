# Guias Operacionais (How-to)

Receitas diretas para deploy em produção, habilitação de integrações e operação em containers. Para o setup inicial no VS Code, siga [`../README.md`](../README.md).

---

## 1. Fazer Deploy em Produção no Coolify

1. Crie um recurso **Docker Compose** no Coolify apontando para `morpheux/agendamentovolei` usando o [`docker-compose.yml`](../docker-compose.yml) da raiz.
2. Em **General → Network**, habilite **Connect To Predefined Network** (`coolify`) se o MongoDB rodar em outro serviço do mesmo servidor.
3. Configure as variáveis de ambiente obrigatórias em produção:
   - `NODE_ENV=production` (já fixo no compose)
   - `MONGODB_URI` e `MONGODB_DB_NAME`
   - `JWT_SECRET` com **pelo menos 32 caracteres** (sem isso o container `backend` falha no boot)
   - `ADMIN_PASSWORD` com **pelo menos 8 caracteres** (obrigatória no primeiro boot para criar o admin inicial)
   - `ADMIN_EMAIL` (padrão `admin@escolinhabernard.com.br`)
   - `APP_URL` e `CORS_ORIGIN` com o domínio HTTPS público (ex.: `https://agenda.seudominio.com.br`)
   - `VITE_PRIMEUI_LICENSE` marcada como **Available at Buildtime** (caso utilize chave PrimeUI)
4. Associe o domínio HTTPS ao serviço **`frontend`** na porta `80` (`backend` não expõe porta externa; o Nginx roteia `/api/*`).
5. Confirme após o deploy:
   - Frontend: `GET https://<dominio>/healthz` retorna `ok`
   - API via proxy: `GET https://<dominio>/api/health` retorna `{ "status": "ok", ... }`

---

## 2. Habilitar o Swagger Temporariamente em Produção

Por segurança, `backend/src/main.ts` desativa `/api/docs` quando `NODE_ENV=production` a menos que `ENABLE_SWAGGER=true`.

1. Como [`docker-compose.yml`](../docker-compose.yml) ainda não lista `ENABLE_SWAGGER` no serviço `backend`, adicione `ENABLE_SWAGGER: ${ENABLE_SWAGGER:-false}` ao `environment:` do serviço `backend` (se rodar via Docker Compose) e defina `ENABLE_SWAGGER=true` nas variáveis de ambiente.
2. Reinicie o container `backend` e acesse `https://<dominio>/api/docs`.
3. Ao concluir os testes, remova `ENABLE_SWAGGER=true` (ou volte para `false`) e reinicie.

---

## 3. Configurar Login Social com Google

1. No Google Cloud Console, crie um **OAuth 2.0 Client ID** do tipo **Aplicativo da Web**.
2. Adicione em **Origens JavaScript autorizadas**:
   - Local: `http://localhost:5173`
   - Produção: `https://<dominio>`
3. Preencha `GOOGLE_CLIENT_ID` no `backend/.env` (ou variáveis do Coolify) e reinicie o backend.
4. Valide em `GET /api/auth/google/config` — deve retornar `{ "enabled": true, "clientId": "..." }`.
5. No primeiro acesso de um novo aluno via Google, o endpoint `POST /api/auth/google` retorna `status: "needs_registration"` e o frontend solicita telefone e nível antes de concluir em `POST /api/auth/google/complete`.

---

## 4. Configurar E-mails Transacionais (SMTP)

1. Defina `SMTP_HOST`, `SMTP_PORT` (ex.: `587` ou `465`), `SMTP_SECURE` (`true` para porta `465`), `SMTP_USER`, `SMTP_PASS` e `SMTP_FROM`.
2. Sem `SMTP_HOST`, o `MailService` apenas registra o conteúdo no console sem falhar as operações.
3. Os e-mails são enviados em cancelamento de aula, remoção manual de aluno e promoção da fila de espera.

---

## 5. Configurar e Diagnosticar WhatsApp (Evolution API)

1. Configure `EVOLUTION_API_URL`, `EVOLUTION_API_KEY`, `EVOLUTION_INSTANCE_NAME` e, se necessário, `EVOLUTION_DEFAULT_COUNTRY_CODE` (padrão `55`) e `EVOLUTION_DEFAULT_DDD` (padrão `21`).
2. **Eventos que disparam WhatsApp** (sempre respeitando as flags `whatsappNotifications` de cada aluno):
   - Promoção da fila de espera (`waitlistPromoted`)
   - Troca de professor (`coachChanged`)
   - Cancelamento de aula (`classCancelled`)
   - Liberação da janela de check-in, checada a cada 60s (`checkinOpened`)
   - Inclusão ou remoção manual pela equipe (`enrollmentChanged`)
   - *Obs.:* auto check-in/check-out feito pelo próprio aluno **não** envia WhatsApp.
3. Para validar após configurar:
   - Entre como `admin` e acesse `/whatsapp` no frontend (ou consulte `GET /api/whatsapp/status`).
   - Envie uma mensagem pela tela `/whatsapp` (ou `POST /api/whatsapp/test`).
   - Inspecione os últimos 30 disparos na própria tela (ou `GET /api/whatsapp/dispatches`).

---

## 6. Subir Stack Completa em Docker Local ou Resetar Banco Dev

### Banco local apenas (VS Code)
```bash
# Subir MongoDB 7 (27017) + Mongo Express (8081)
docker compose -f docker-compose.dev.yml up -d

# Resetar completamente o volume local
docker compose -f docker-compose.dev.yml down -v
```

### Stack completa igual à produção (`Nginx` + `NestJS` + `MongoDB`)
1. Garanta no `.env` da raiz valores válidos para produção: `JWT_SECRET` (>= 32 chars) e `ADMIN_PASSWORD` (>= 8 chars).
2. Suba o build combinado:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.local.yml up --build
   ```
3. Acesse `http://localhost:8080` (frontend + proxy `/api`) ou `http://localhost:3000/api/health` direto no backend.
4. Para derrubar e limpar o volume local da stack combinada:
   ```bash
   docker compose -f docker-compose.yml -f docker-compose.local.yml down -v
   ```
