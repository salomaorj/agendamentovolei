# Postura de Segurança e Conformidade (`security.md`)

Mapeamento dos controles de segurança implementados no código-fonte contra **OWASP Top 10:2025** e **OWASP ASVS 5.0**.

---

## 1. Controles Implementados no Código

| Categoria OWASP 2025 | Controles Verificados no Repositório | Onde Encontrar no Código |
| --- | --- | --- |
| **A01 — Broken Access Control** | RBAC explícito via `@Roles(...)` + `RolesGuard`; checagem estrita de vínculo `studentId` nas rotas de aluno; ocultação de contas `coordinator` para não-admins; proteção SSRF na Evolution API (`validateBaseUrl` só aceita `http:`/`https:` e `redirect: 'error'`); isolamento público de PII em rotas `OptionalJwtAuthGuard`. | [`roles.guard.ts`](../backend/src/auth/guards/roles.guard.ts), [`bookings.controller.ts`](../backend/src/bookings/bookings.controller.ts), [`rentals.controller.ts`](../backend/src/rentals/rentals.controller.ts), [`whatsapp.service.ts`](../backend/src/whatsapp/whatsapp.service.ts) |
| **A02 — Security Misconfiguration** | `server_tokens off`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, `Referrer-Policy`, `Permissions-Policy` e `Content-Security-Policy` restritiva (`object-src 'none'`, `frame-ancestors 'none'`) no Nginx; CORS restrito por `CORS_ORIGIN`/`APP_URL` em produção; Swagger `/api/docs` desligado em produção por padrão (`ENABLE_SWAGGER=true` explícito); container backend rodando como `USER node` (non-root) com `--omit=dev`. | [`nginx.conf`](../frontend/nginx.conf), [`main.ts`](../backend/src/main.ts), [`backend/Dockerfile`](../backend/Dockerfile) |
| **A03 — Software Supply Chain** | Dependências travadas via `package-lock.json` (`npm ci` nos Dockerfiles); separação de runtime enxuto sem devDependencies na imagem final do backend. | [`backend/package-lock.json`](../backend/package-lock.json), [`frontend/package-lock.json`](../frontend/package-lock.json) |
| **A04 — Cryptographic Failures** | Senhas com `node:crypto` `scrypt` + salt aleatório de 16 bytes por usuário e comparação via `timingSafeEqual`; algoritmo JWT travado em `HS256` tanto na assinatura quanto na verificação; `passwordHash` marcado com `select: false` no schema `User`. | [`password.util.ts`](../backend/src/auth/password.util.ts), [`auth.module.ts`](../backend/src/auth/auth.module.ts), [`user.schema.ts`](../backend/src/auth/schemas/user.schema.ts) |
| **A05 — Injection** | `ValidationPipe` global com `whitelist: true`, `forbidNonWhitelisted: true` e `transform: true`; validação explícita `isValidObjectId` antes de queries por ID; consultas parametrizadas via Mongoose sem interpolação de strings; escape/sanitização automática de templates Vue 3 (sem `v-html` com entrada de usuário). | [`main.ts`](../backend/src/main.ts), DTOs em `backend/src/*/dto/*.ts` |
| **A06 — Insecure Design** | Guarda atômica de capacidade (`$lt` sobre `students` vs `maxStudents = 16`) evitando race conditions; claim atômico (`checkinNotificationSentAt: null`) no poller; token temporário dedicado (`purpose: 'google-registration'`) rejeitado pelos guards de API; rate limiting de borda em `/api/auth/` (`10r/m`, `burst=15`). | [`bookings.service.ts`](../backend/src/bookings/bookings.service.ts), [`nginx.conf`](../frontend/nginx.conf) |
| **A07 — Authentication Failures** | `JWT_SECRET` exigida com `>= 32` chars e `ADMIN_PASSWORD` com `>= 8` chars no boot de produção (fail-fast); revogação imediata de sessões via `tokenVersion` verificado no MongoDB a cada request (`JwtAuthGuard` e `OptionalJwtAuthGuard`); senha mínima de 8 caracteres no registro e troca; bloqueio de conta inativa (`active: false`). | [`auth.module.ts`](../backend/src/auth/auth.module.ts), [`jwt-auth.guard.ts`](../backend/src/auth/guards/jwt-auth.guard.ts), [`seed.service.ts`](../backend/src/seed/seed.service.ts) |
| **A09 — Logging & Alerting** | Logs estruturados de bootstrap, erros de integração Evolution/SMTP e buffer diagnóstico dos últimos 30 envios WhatsApp acessível apenas a `admin`. | [`whatsapp.service.ts`](../backend/src/whatsapp/whatsapp.service.ts), [`mail.service.ts`](../backend/src/mail/mail.service.ts) |
| **A10 — Exceptional Conditions** | Tratamento explícito de erros com mensagens genéricas seguras para falhas internas; timeouts (`AbortSignal.timeout`) na Evolution API e timeout de `10s` no cliente Axios; falhas de SMTP/WhatsApp nunca quebram transações principais de check-out/cancelamento. | [`whatsapp.service.ts`](../backend/src/whatsapp/whatsapp.service.ts), [`api.ts`](../frontend/src/services/api.ts) |

---

## 2. Recomendações Operacionais para o Cliente (Handover)

1. **TLS / HTTPS obrigatório:** mantenha o proxy reverso do Coolify (Traefik/Caddy) com certificado TLS válido ativo na frente do container `frontend` (porta `80`).
2. **Gestão de segredos:** armazene `JWT_SECRET`, `ADMIN_PASSWORD`, `SMTP_PASS` e `EVOLUTION_API_KEY` exclusivamente no painel de variáveis do Coolify (nunca em commits ou backups em texto claro).
3. **Troca de senha pós-entrega:** após o primeiro login em produção, altere a senha padrão da conta inicial de administrador em **Alterar Senha**.
4. **Swagger restrito:** mantenha `ENABLE_SWAGGER=false` em produção; ative apenas temporariamente durante homologações.
5. **Backups periódicos do MongoDB:** configure rotina diária de `mongodump` (ver [`how-to.md`](./how-to.md#7-backup-e-restauração-do-mongodb)).
