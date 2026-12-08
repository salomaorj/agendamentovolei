# 0004 - Seed e migrações idempotentes no bootstrap

- **Status:** Aceito
- **Data:** 2026-12-07

## Contexto
O projeto precisa garantir que as 2 quadras oficiais, a conta inicial de administrador e novos campos adicionados em evoluções dos schemas (como `displayOrder`, `classType`, `waitlist`, `withdrawalHistory`) existam automaticamente ao subir um ambiente novo ou após deploy no Coolify, sem passos manuais propensos a esquecimento.

## Decisão
`SeedService` (`backend/src/seed/seed.service.ts`) implementa `OnApplicationBootstrap` e executa 5 rotinas idempotentes na inicialização da aplicação:
1. Garante `Quadra 1` e `Quadra 2` via `updateOne(..., { $setOnInsert }, { upsert: true })` quando há menos de 2 quadras.
2. Preenche `displayOrder` ausente nas quadras existentes.
3. Cria a conta inicial de administrador se nenhum usuário `admin` existir — exigindo `ADMIN_PASSWORD` com pelo menos 8 caracteres em `NODE_ENV=production` (e usando `admin123` apenas localmente se vazio).
4. Executa migrações defensivas via `updateMany` para preencher campos legados em `students` e `bookings`.
5. Popula 12 alunos iniciais se `students` estiver completamente vazia (sem criar aulas de demonstração).

## Alternativas Consideradas
- **Scripts manuais de seed e ferramenta externa de migração (`migrate-mongo`):** descartada para manter deploy single-step no Coolify sem etapa adicional de pré-deploy sujeita a falha humana.

## Consequências
- **Positivas:** ambientes novos sobem prontos para uso e evoluções retrocompatíveis de documentos ocorrem automaticamente no boot.
- **Negativas / Trade-offs:** o boot falha intencionalmente em produção se ainda não existir usuário `admin` e `ADMIN_PASSWORD` tiver menos de 8 caracteres; se houver múltiplas réplicas subindo pela primeira vez ao mesmo tempo, a criação inicial pode competir antes do índice único de `email`.
