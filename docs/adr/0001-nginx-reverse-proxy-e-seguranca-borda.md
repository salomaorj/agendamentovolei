# 0001 - Nginx como proxy reverso e borda de segurança

- **Status:** Aceito
- **Data:** 2026-12-07

## Contexto
O frontend (SPA Vue 3.5 + Vite 8) e o backend (NestJS 12) são implantados juntos no Coolify via `docker-compose.yml`. Expor duas origens públicas exigiria configuração complexa de CORS, duplicaria TLS e deixaria endpoints sensíveis (`/api/auth/*`) sem proteção de taxa na borda.

## Decisão
O container `frontend` (Nginx 1.27 Alpine, [`frontend/nginx.conf`](../../frontend/nginx.conf)) atua como ponto único de entrada HTTP (porta `80`):
1. Serve os estáticos compilados em `/usr/share/nginx/html` com fallback SPA (`try_files $uri $uri/ /index.html`) e cache imutável de 1 ano para `/assets/`.
2. Faz proxy reverso interno de `/api/*` para `http://backend:3000/api/*`; o serviço `backend` usa apenas `expose: ["3000"]` em `docker-compose.yml`.
3. Aplica `limit_req_zone` (`10r/m`, `burst=15 nodelay`, resposta HTTP `429`) especificamente em `/api/auth/`.
4. Injeta headers de hardening (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `Permissions-Policy` e `Content-Security-Policy` permitindo apenas `'self'`, Google Identity e Google Fonts) e desativa `server_tokens`.

## Alternativas Consideradas
- **Subdomínios separados para API e frontend:** descartada por exigir CORS multi-origem em produção, certificados extras no Coolify e menor resiliência contra abuso em `/api/auth/`.
- **Servir o frontend estático direto pelo NestJS:** descartada para não acoplar entrega de assets/cache HTTP/rate-limit ao processo Node.js da API.

## Consequências
- **Positivas:** mesma origem (`/api`) para SPA e API em dev (Vite) e prod (Nginx), superfície de ataque reduzida na borda e proteção nativa contra brute-force em autenticação.
- **Negativas / Trade-offs:** a diretiva `Content-Security-Policy` precisa ser atualizada em `frontend/nginx.conf` sempre que um novo domínio externo de script, fonte ou API for adicionado ao frontend.
