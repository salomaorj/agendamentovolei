# Runbook de Operação e Troubleshooting (`runbook.md`)

Procedimentos de verificação pós-deploy, operação em produção (Coolify + Docker Compose) e resolução rápida de incidentes para a **Escolinha Bernard de Vôlei - Arena Shopping Tijuca**.

---

## 1. Verificação Rápida de Saúde (Pós-Deploy ou Incidente)

Execute os checks abaixo antes de declarar um deploy saudável ou ao investigar indisponibilidade:

| Camada | Verificação | Resultado Esperado |
| --- | --- | --- |
| **Frontend / Nginx** | `curl -fsS https://<dominio>/healthz` | `ok` (HTTP `200`) |
| **API via Proxy** | `curl -fsS https://<dominio>/api/health` | HTTP `200` com `{ "status": "ok", "courtsAvailable": 2, ... }` |
| **Torneios Seed** | `curl -fsS https://<dominio>/api/tournaments/categories \| jq length` | `4` categorias retornadas |
| **WhatsApp** | Login `admin` → `/whatsapp` (ou `GET /api/whatsapp/status`) | `{ "configured": true, "connected": true, "state": "open" }` |
| **Logs de Bootstrap** | Logs do container `backend` no Coolify | Presença de `Quadra 1 e Quadra 2 garantidas no MongoDB.` e `4 categorias do Torneio de Fim de Ano garantidas no MongoDB.` |

---

## 2. Matriz de Troubleshooting (Sintoma → Diagnóstico → Solução)

### 2.1 Container `backend` falha ao iniciar (CrashLoop após deploy)
- **Sintomas:** `/api/health` retorna `502 Bad Gateway` no Nginx; serviço `frontend` aguarda `backend` healthy e não sobe.
- **Causas comuns no código (`auth.module.ts`, `seed.service.ts`, `app.module.ts`):**
  1. `JWT_SECRET` ausente ou com menos de `32` caracteres em `NODE_ENV=production`.
  2. `ADMIN_PASSWORD` ausente ou com menos de `8` caracteres no primeiro boot sem nenhum admin prévio no MongoDB.
  3. `MONGODB_URI` inválida ou rede externa `coolify` desconectada no recurso Docker Compose.
- **Diagnóstico:** Inspecionar logs do container `backend` procurando por `JWT_SECRET obrigatória`, `ADMIN_PASSWORD obrigatória` ou `MongooseServerSelectionError`.
- **Solução:**
  1. Preencher `JWT_SECRET` (`openssl rand -hex 32`) e `ADMIN_PASSWORD` (>= 8 chars) nas **Environment Variables** do Coolify.
  2. Confirmar que **Connect To Predefined Network (`coolify`)** está marcado em **General → Network**.
  3. Reiniciar/redeployar o serviço.

### 2.2 Usuários recebem HTTP `429 Too Many Requests` ao tentar entrar
- **Sintomas:** Erro `429` em `/api/auth/login`, `/api/auth/register` ou `/api/auth/google`.
- **Causa:** `frontend/nginx.conf` aplica `limit_req zone=auth_limit burst=15 nodelay` (`10r/m` por IP cliente) em `location /api/auth/`. Em arenas onde dezenas de alunos compartilham o mesmo Wi-Fi NAT no mesmo minuto, o limite por IP pode disparar.
- **Diagnóstico:** Verificar logs de acesso/erro do Nginx (`limiting requests, excess: ... by zone "auth_limit"`).
- **Solução:**
  - Imediata: aguardar ~1 minuto ou solicitar que o aluno tente via rede móvel.
  - Estrutural (se recorrente no Wi-Fi da arena): ajustar `rate=10r/m` / `burst=15` em `frontend/nginx.conf` (preservando proteção contra força bruta) e garantir que o proxy TLS do Coolify encaminha `X-Forwarded-For` / `X-Real-IP`.

### 2.3 Login com Google falha ou bloqueio de CORS
- **Sintomas:** Botão Google não aparece, popup fecha com erro de origem não autorizada ou API bloqueia chamada browser.
- **Causas e Soluções:**
  1. `GET /api/auth/google/config` retorna `{ enabled: false }`: definir `GOOGLE_CLIENT_ID` no ambiente do `backend` e reiniciar.
  2. Erro de origem no popup Google: adicionar `https://<dominio>` em **Origens JavaScript autorizadas** no Google Cloud Console.
  3. Bloqueio de CORS no backend (`main.ts`): conferir `CORS_ORIGIN` e `APP_URL` com protocolo exato (`https://`, sem barra final).
  4. Bloqueio de CSP: `frontend/nginx.conf` libera `https://accounts.google.com/gsi/`. Evite carregar scripts de terceiros fora dessa origem.

### 2.4 Mensagens de WhatsApp não chegam para os alunos
- **Diagnóstico passo a passo:**
  1. Acesse `/whatsapp` como `admin` e cheque o card de status (`GET /api/whatsapp/status`).
  2. Consulte os **Últimos 30 envios** na mesma tela (`GET /api/whatsapp/dispatches`) para ver `status` (`sent`, `failed`, `not_configured`) e o erro exato (`detail`).
  3. Faça um envio de teste (`POST /api/whatsapp/test`) para o seu próprio número.
- **Causas comuns:**
  - **Auto check-in / auto check-out:** por regra de negócio (`AGENTS.md`), ações realizadas pelo próprio aluno **nunca** disparam WhatsApp.
  - **Opt-out do aluno:** o aluno desmarcou a respectiva flag em `whatsappNotifications` no modal de perfil.
  - **Instância desconectada (`state !== 'open'`):** reconectar o QR Code na Evolution API.
  - **URL com `/manager`:** embora `WhatsAppService` remova `/manager` automaticamente, certifique-se de que `EVOLUTION_API_URL` aponta para a raiz HTTP/HTTPS da Evolution API (ex.: `https://evo.seudominio.com.br`).
  - **Número sem DDD:** números locais com 8 ou 9 dígitos usam `EVOLUTION_DEFAULT_DDD` (padrão `21`). Se sua operação usar outro DDD e rodar via `docker-compose.yml`, repasse `EVOLUTION_DEFAULT_DDD` no `environment` do serviço `backend`.

### 2.5 Notificação automática de abertura de check-in não foi enviada
- **Causa e Regras (`BookingsService.processRecentlyOpenedCheckins` + `CheckinReleaseNotifierService`):**
  - O poller executa a cada **60 segundos** (e está desligado quando `NODE_ENV=test` ou `VITEST` estiver ativo).
  - Só notifica aulas em `confirmed` ou `pending` cuja `checkinOpensAt` caiu na janela recente (`CHECKIN_OPENED_LOOKBACK_MS`), com vagas disponíveis (`< 16`) e `checkinNotificationSentAt === null`.
  - Alunos que já estão matriculados na aula ou que desativaram `checkinOpened` não recebem.
- **Verificação:** conferir fuso horário configurado no container e valor de `checkinOpenDaysBefore` / `checkinOpenTime` (horário de Brasília `-03:00`).

### 2.6 Torneio bloqueado ao avançar de fase ou alterar regras
- **Sintoma A — Botão/endpoint `draw-next-phase` falha com aviso de empate:**
  - Todos os critérios numéricos (`vitórias`, `saldo de pontos`, `pontos pró`) empataram em algum grupo após a conclusão dos jogos.
  - **Ação:** o `admin` deve clicar em **Sortear Desempate** no respectivo grupo (`POST /api/tournaments/categories/:id/groups/:groupId/resolve-tie`) antes de sortear o mata-mata ou a Fase Final.
- **Sintoma B — Não permite alterar `pointsToWin` ou `setsToWin`:**
  - O backend bloqueia alteração de pontuação/sets assim que qualquer jogo não-BYE possuir placar (`status !== 'pending'` ou `sets.length > 0`).
  - **Ação:** zere o placar das partidas (`mode: 'reset'`) ou retroceda a fase (`POST /reset-phase`).
- **Sintoma C — Não permite excluir convidado externo (`DELETE /api/tournaments/guests/:id`):**
  - Remova primeiro a inscrição que referencia o convidado (ou retroceda a fase antes do sorteio).

### 2.7 E-mail de conta Google bloqueado ou sessão expirada após alteração
- **Troca de e-mail bloqueada:** Contas autenticadas via Google (`googleId` preenchido) não permitem troca de e-mail via `/auth/users/:id/email` ou `/auth/students/:studentId/email` para manter integridade de vínculo OAuth.
- **Sessão invalidada repentinamente (`401`):** Troca de senha, reset administrativo ou promoção a `admin` incrementam `tokenVersion`, revogando tokens antigos imediatamente; basta fazer novo login.

### 2.8 Swagger `/api/docs` retorna `404` em produção
- **Causa intencional:** Em `NODE_ENV=production`, `backend/src/main.ts` só monta o Swagger quando `ENABLE_SWAGGER=true`. Além disso, `docker-compose.yml` atual não repassa `ENABLE_SWAGGER` no serviço `backend`.
- **Solução:** Veja o passo a passo completo em [`how-to.md#2-habilitar-o-swagger-temporariamente-em-produção`](./how-to.md#2-habilitar-o-swagger-temporariamente-em-produção) e lembre-se de desligar após o diagnóstico.
