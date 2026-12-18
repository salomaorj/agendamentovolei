# Changelog

Registro resumido das mudanças recentes no repositório, baseado no histórico real do Git.

## [2026-12-18]
### Torneios, Cadastros, Documentação e Pacote de Entrega
- **Módulo de Torneios e Placar Ao Vivo (`d089a3a`, `dd5bf31`, `10b1e25`, `39d197d`, `dff09d7`, `5dcc71d`):** criação completa de `/torneio` e `/api/tournaments/*` (16 endpoints, 4 categorias pré-semeadas no bootstrap, convidados externos em `tournament_guests`, escalonamento em 2 quadras sem jogos consecutivos, sorteio de grupos e desempates, mata-mata Ouro/Prata e Fase Final do Rei da Praia, placar ponto a ponto com regra "vai a 2", destaque ao vivo/próximos jogos por quadra/pódio na página inicial `/` e polling adaptativo compartilhado em `useLiveTournamentCategories.ts`).
- **Inserção Multi-aluno e Sexo Obrigatório (`32e8e34`, `b6cc9ff`):** inserção sequencial em lote pela equipe com overflow automático para fila de espera (`liveEnrollment.ts`) e obrigatoriedade do campo `gender` (`Masculino` \| `Feminino`) no registro, Google OAuth, cadastro de alunos e edição via `PATCH /api/auth/me/profile`.
- **Documentação Técnica Completa & Pacote do Cliente:** instalação das skills `c4-architecture-c4-architecture`, `design-doc-mermaid`, `api-doc-generator`, `technical-documentation`, `docx`, `pdf` e `pptx`; criação de `docs/architecture/` (C4 4 níveis), `docs/design/` + `docs/diagrams/*.png`, `docs/openapi.json` (83 rotas), `docs/features.md`, `docs/runbook.md`, `docs/security.md`, ADRs `0005`–`0006` e entregáveis definitivos do cliente em `docs/handover/`.

## [2026-12-07]
### Segurança e Documentação
- **Hardening OWASP (`b957930`):** validação rigorosa de `JWT_SECRET` (>= 32 chars) e `ADMIN_PASSWORD` (>= 8 chars) em produção, revogação de sessões via `tokenVersion` nos guards, restrição de CORS/Swagger em produção (`ENABLE_SWAGGER`), headers de segurança + CSP + rate-limit `/api/auth/` no Nginx e container backend não-root (`USER node`).
- **Documentação Diátaxis:** atualização do [`README.md`](./README.md), substituição dos READMEs de `backend/` e `frontend/`, criação de [`docs/api.md`](./docs/api.md), [`docs/reference.md`](./docs/reference.md), [`docs/how-to.md`](./docs/how-to.md), ADRs em [`docs/adr/`](./docs/adr/0001-nginx-reverse-proxy-e-seguranca-borda.md) e instalação da skill [`tech-docs`](./.agents/skills/tech-docs/SKILL.md).

## [2026-12-06]
### Funcionalidades e Qualidade
- **Promoção para Admin (`451ba2a`):** administradores podem promover outros usuários ativos para `admin` diretamente pelo modal de perfil.
- **WhatsApp resiliente (`c56619c`):** fila serial de envios (intervalo de 400ms), fallback de payloads e retry de 9º dígito brasileiro, sanitização de variáveis de ambiente e painel de diagnóstico com últimos 30 envios em `/whatsapp`.
- **Gestão unificada de aulas (`4357953`):** consolidação do fluxo ao vivo de matrícula, remoção, promoção da fila de espera e disparo de notificações WhatsApp.
- **Setup VS Code e Skills (`2a84f6b`, `970b06c`, `94e2ab5`, `f0a0eff`, `cf3ade0`):** criação de `docker-compose.dev.yml`, `AGENTS.md` e skills locais (`ponytail*`, `owasp-security`).
- **Acessibilidade e UX (`2984cb9`):** ajustes de foco, teclado, rótulos ARIA e padrões Vue/Router no frontend.

## [2026-12-05]
### Funcionalidades
- **WhatsApp e preferências (`be9116d`, `c9e4956`, `7311f98`):** notificações via Evolution API para promoção da fila, troca de professor, cancelamento, check-in liberado e inclusão/remoção pela equipe; painel de preferências do aluno e tela `/whatsapp` para admin.
- **Fila de espera pela equipe (`8468f77`):** `admin`, `coach` e `coordinator` podem adicionar alunos diretamente na fila de espera quando a aula atingir 16/16 vagas.
- **Gestão de contas pela administração (`33e3156`, `4f3352a`):** inspeção de perfis, reset direto de senha e alteração de e-mail (exceto contas Google), além de exibição do e-mail vinculado nos cards de alunos (`f0b6474`).
- **Recorrência e quadras (`3005e9d`, `7630d8e`, `dbb8266`, `2fcf0d3`):** edição de dias da semana e propagação em série futura nas aulas recorrentes, correção de exclusão futura no fuso de Brasília e renomeação/ordenação de quadras.
- **Grade e frontend (`3dbd907`, `a5a52d9`):** foco automático da grade diária no horário atual e refatoração para Vue 3.5+ / Vue Router best practices.

## [2026-12-04]
### Funcionalidades
- **Aluguel de quadras (`ab9f360`, `e0983fe`):** módulo completo (`/aluguel` e `/api/rentals`) com recorrência, precificação em BRL e reserva/cancelamento por alunos.
- **Login com Google (`f39c7b6`):** autenticação OAuth via Google Identity Services com etapa obrigatória de telefone e nível para novos alunos.
- **Grade, tipos de aula e exportação (`cb0621a`, `fb77142`, `c53803d`, `26490e0`, `1f7a550`, `1036342`):** classificação `Aula` / `Bate-bola`, cards do dia do aluno, filtro por nível persistido, inclusão da fila de espera na exportação `.txt`/cópia e modal de perfil no cabeçalho.

## [2026-12-03] — [2026-12-02]
### Base de Agendamento e Recorrência
- **Aulas recorrentes e histórico (`6515a28`, `a6fd28b`, `bd1a612`, `a16d5d9`, `8b9108e`, `62bef59`, `3168162`):** séries recorrentes semanais com data limite, histórico de aulas/saídas para equipe, alunos pré-matriculados, janela agendada de liberação de check-in, duplicação de aulas, seleção de professores cadastrados e exportação de lista.
