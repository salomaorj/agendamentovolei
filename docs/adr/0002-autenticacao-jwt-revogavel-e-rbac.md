# 0002 - Autenticação JWT revogável com tokenVersion e RBAC

- **Status:** Aceito
- **Data:** 2026-12-07

## Contexto
O sistema atende 4 perfis (`admin`, `coach`, `coordinator` e `student`), inclui rotas públicas visitadas por pessoas não autenticadas (grade diária e horários de aluguel) e permite que administradores redefinam senhas, promovam usuários ou desativem contas. Tokens JWT puramente stateless continuariam válidos por até 7 dias mesmo após troca de senha, promoção ou desativação.

## Decisão
1. **Tokens `HS256` revogáveis (`backend/src/auth/auth.module.ts`, `jwt-auth.guard.ts`, `optional-jwt-auth.guard.ts`):**
   - `JWT_SECRET` tem validação estrita em produção (`>= 32` caracteres) e algoritmo fixado em `HS256`.
   - Toda requisição autenticada (ou opcionalmente autenticada) consulta `User` no MongoDB (`active`, `role`, `student`, `tokenVersion`) e rejeita tokens com `purpose` especial (como `google-registration`), conta inativa ou `tokenVersion` divergente.
   - Alteração de senha, reset pelo admin e promoção para admin incrementam `tokenVersion`.
2. **Hash de senhas sem dependência nativa externa (`backend/src/auth/password.util.ts`):** uso de `node:crypto` (`scrypt` com salt aleatório de 16 bytes e comparação via `timingSafeEqual`).
3. **RBAC + privacidade pública:** `RolesGuard` aplica `@Roles(...)` em 4 perfis, ocultando contas `coordinator` de usuários não-admins e removendo PII de alunos (`students: []`, `waitlist: []`, `reservedByStudent: null`) quando a visibilidade é `public`.

## Alternativas Consideradas
- **JWT 100% stateless sem leitura no banco:** descartada porque impediria revogação imediata após troca de senha ou bloqueio de conta.
- **Armazenar sessões em Redis:** descartada por introduzir mais um serviço de infraestrutura para uma escala atendida com folga por uma consulta enxuta (`.select('active role student tokenVersion').lean()`) no MongoDB.

## Consequências
- **Positivas:** revogação imediata de sessões antigas, zero dependências nativas frágeis (como `bcrypt`/`argon2` compilado em Alpine) e proteção contra vazamento de PII nas rotas públicas.
- **Negativas / Trade-offs:** cada requisição autenticada executa 1 leitura indexada por `_id` na coleção `users`.
