# Backend — Escolinha Bernard de Vôlei (NestJS API)

API REST em **NestJS 12**, **TypeScript** (`NodeNext` ESM) e **Mongoose 9** (MongoDB), com testes unitários e E2E em **Vitest**, lint em **Oxlint** e documentação OpenAPI/Swagger em `/api/docs`.

## Módulos (`src/`)

| Pasta | Responsabilidade |
| --- | --- |
| `app.*` | Módulo raiz e endpoint `GET /api/health` |
| `auth/` | Autenticação JWT (`HS256`), Login Google, `scrypt` de senhas, gestão de contas e RBAC (`admin`, `coach`, `coordinator`, `student`) |
| `courts/` | Cadastro, manutenção e ordenação das 2 quadras (`Quadra 1` e `Quadra 2`) |
| `students/` | Cadastro, níveis técnicos e preferências de WhatsApp dos alunos |
| `bookings/` | Aulas horárias (até 16 alunos), séries recorrentes, check-in agendado, fila de espera FIFO e notificador a cada 60s |
| `rentals/` | Horários de aluguel de quadra, recorrência, precificação em BRL e reservas de alunos |
| `tournaments/` | Categorias do Torneio de Fim de Ano, convidados externos, motor puro (`tournament-engine.ts`), sorteios em 2 quadras, Ouro/Prata, Rei da Praia e placar ao vivo |
| `mail/` | Envio transacional via `nodemailer` (fallback em log se `SMTP_HOST` vazio) |
| `whatsapp/` | Integração Evolution API com fila serial (400ms), fallback de payload/9º dígito e buffer de 30 envios |
| `seed/` | `SeedService` idempotente no `OnApplicationBootstrap` (quadras, admin inicial, migrações de campos e 12 alunos iniciais) |

## Scripts (`package.json`)

| Comando | Ação |
| --- | --- |
| `npm run start:dev` | Sobe a API com watch / hot reload (`http://localhost:3000/api`) |
| `npm run start` | Sobe a API sem watch |
| `npm run start:debug` | Sobe em modo debug com watch |
| `npm run build` | Compila TypeScript para `dist/` (`nest build`) |
| `npm run start:prod` | Executa a build compilada (`node dist/main`) |
| `npm run lint` | Roda `oxlint --type-aware src/ test/` |
| `npm run format` | Formata `src/**/*.ts` e `test/**/*.ts` com Prettier |
| `npm test` | Roda testes unitários com Vitest (`vitest run`) |
| `npm run test:watch` | Vitest em modo watch |
| `npm run test:cov` | Testes unitários com cobertura V8 |
| `npm run test:debug` | Vitest com `--inspect-brk --no-file-parallelism` |
| `npm run test:e2e` | Testes E2E (`vitest.config.e2e.ts`) |
| `npm run deploy` | Comando padrão Nest CLI (`nest deploy`) |

## Documentação Relacionada

- Setup local passo a passo: [`../README.md`](../README.md)
- Arquitetura C4 (4 níveis): [`../docs/architecture/c4-context.md`](../docs/architecture/c4-context.md)
- Contratos de endpoints e schemas: [`../docs/api.md`](../docs/api.md) · [`../docs/openapi.json`](../docs/openapi.json)
- Variáveis de ambiente e referência técnica: [`../docs/reference.md`](../docs/reference.md)
- Runbook operacional e troubleshooting: [`../docs/runbook.md`](../docs/runbook.md)
- Decisões arquiteturais (ADRs): [`../docs/adr/0002-autenticacao-jwt-revogavel-e-rbac.md`](../docs/adr/0002-autenticacao-jwt-revogavel-e-rbac.md)
