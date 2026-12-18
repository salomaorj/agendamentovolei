# AGENTS.md — Instruções e Padrões de IA do Projeto

Este documento orienta assistentes de IA (Antigravity, Cursor, GitHub Copilot, Claude Code, Windsurf, Codex) ao desenvolver, revisar ou fazer deploy neste repositório.

---

## 1. Visão Geral e Arquitetura

- **Domínio:** Sistema de agendamento de aulas de vôlei de praia, fila de espera, aluguel de quadras e torneios da **Escolinha Bernard de Vôlei - Arena Shopping Tijuca**.
- **Frontend (`frontend/`):** Vue 3.5 (`<script setup lang="ts">`, Composition API) + Vite 8 + PrimeVue 5 + Vue Router 5 + TypeScript.
- **Backend (`backend/`):** NestJS 12 + TypeScript (`NodeNext` ESM) + Mongoose 9 (MongoDB) + Vitest + Oxlint + Swagger (`/api/docs`).
- **Infraestrutura / Deploy:**
  - `docker-compose.yml`: stack de **produção no Coolify** (`backend` + `frontend` com Nginx fazendo proxy reverso interno de `/api/*` para `http://backend:3000/api/*`). **Nunca sobrescreva `docker-compose.yml` com configuração apenas local.**
  - `docker-compose.dev.yml`: banco **MongoDB 7** (`27017`) + **Mongo Express** (`8081`) para desenvolvimento local no VS Code.

---

## 2. Skills Obrigatórias e Disponíveis do Projeto (`.agents/skills/`)

As skills abaixo estão versionadas dentro de `.agents/skills/` e **DEVEM ser lidas e aplicadas em conjunto** antes de qualquer alteração relevante:

1. **[`vue-best-practices`](.agents/skills/vue-best-practices/SKILL.md)**
   - Usar **sempre** Composition API com `<script setup lang="ts">`.
   - Ler e aplicar as referências obrigatórias em `.agents/skills/vue-best-practices/references/` (`reactivity.md`, `sfc.md`, `component-data-flow.md`, `composables.md`).
   - Manter estado mínimo (`shallowRef`/`ref`/`reactive`), derivar tudo com `computed` puro, tipar contratos (`defineProps`, `defineEmits`, `defineModel`) e usar props em `kebab-case` nos templates.

2. **[`vue-router-best-practices`](.agents/skills/vue-router-best-practices/SKILL.md)**
   - Não usar o parâmetro depreciado `next()` em navigation guards (retornar destino ou booleano com `async/await`).
   - Evitar loops infinitos de redirecionamento, tratar mudanças de parâmetros/query na mesma rota e sincronizar filtros/abas/datas importantes na URL (`route.query`).

3. **[`web-design-guidelines`](.agents/skills/web-design-guidelines/SKILL.md)**
   - Seguir todas as regras de acessibilidade, foco, formulários, animação, toque e tipografia em [`.agents/skills/web-design-guidelines/references/command.md`](.agents/skills/web-design-guidelines/references/command.md):
     - Todos os botões somente-ícone e controles sem `<label>` visível precisam de `aria-label`;
     - Elementos interativos customizados devem ter suporte a teclado (`role="button"`, `tabindex="0"`, `@keydown.enter.self`, `@keydown.space.self.prevent`) e anel `:focus-visible`;
     - Proibido usar `transition: all` (listar propriedades explicitamente) e obrigatório respeitar `@media (prefers-reduced-motion: reduce)`;
     - Campos de e-mail com `type="email"` + `spellcheck="false"`, campos de telefone/WhatsApp com `type="tel"` + `inputmode="tel"`, placeholders/textos de loading com reticências tipográficas (`…`) e datas formatadas via `Intl.DateTimeFormat('pt-BR')`.

4. **[`verify-coolify-deploy`](.agents/skills/verify-coolify-deploy/SKILL.md)**
   - Sempre que fizer commit e `git push origin main` para deploy, acompanhar os GitHub Deployments (`gh api repos/morpheux/agendamentovolei/deployments`) até o estado final (`success`, `failure` ou `error`) e informar os links de ambiente e log do Coolify.

5. **[`ponytail`](.agents/skills/ponytail/SKILL.md)** *(obrigatória, nível `full` por padrão)*
   - Modo "dev sênior preguiçoso": menor mudança que resolve a tarefa completa, sem abstrações ou dependências desnecessárias, sem nunca cortar validação, segurança ou acessibilidade. Fonte oficial: `DietrichGebert/ponytail` (MIT). Níveis: `lite`, `full` (padrão), `ultra`.
   - Usar também, quando couber: `ponytail-review` (revisar mudanças), `ponytail-audit`, `ponytail-debt`, `ponytail-gain`, `ponytail-help`.

6. **[`owasp-security`](.agents/skills/owasp-security/SKILL.md)**
   - Guia e checklist de segurança (OWASP Top 10:2025, ASVS 5.0, LLM/Agentic AI 2026). Aplicar ao revisar código, mexer em autenticação, autorização, dados não confiáveis, arquivos/URLs, dependências ou Docker/CI. Fonte: `agamm/claude-code-owasp`.

7. **[`tech-docs`](.agents/skills/tech-docs/SKILL.md)**
   - Documentação técnica sincronizada com o código-fonte real, seguindo **Diátaxis** (`README.md`, `docs/how-to.md`, `docs/api.md`, `docs/reference.md`, ADRs em `docs/adr/` e `CHANGELOG.md`) e diagramas **Mermaid**.

8. **Skills Especializadas de Arquitetura, Documentação e Pacote do Cliente:**
   - **[`c4-architecture-c4-architecture`](.agents/skills/c4-architecture-c4-architecture/SKILL.md)** *(phoroth/AGENTIC)* — Modelagem C4 nos 4 níveis (`docs/architecture/`).
   - **[`design-doc-mermaid`](.agents/skills/design-doc-mermaid/SKILL.md)** *(spillwavesolutions/design-doc-mermaid)* — Documentos de design e diagramas Mermaid exportáveis para PNG (`docs/design/` e `docs/diagrams/`).
   - **[`api-doc-generator`](.agents/skills/api-doc-generator/SKILL.md)** *(accolver/skill-maker)* — Geração da referência de API e especificação OpenAPI 3.0 (`docs/api.md` e `docs/openapi.json`).
   - **[`technical-documentation`](.agents/skills/technical-documentation/SKILL.md)** *(bmcgauley/skills)* — Consolidação de guias técnicos, runbooks e validação documental.
   - **[`docx`](.agents/skills/docx/SKILL.md)**, **[`pdf`](.agents/skills/pdf/SKILL.md)** e **[`pptx`](.agents/skills/pptx/SKILL.md)** *(anthropics/skills)* — Geração e QA visual de entregáveis Word, PDF e PowerPoint para o cliente (`docs/handover/`).

> **Nota:** Não utilizar padrões ou skills de React (`vercel-react-best-practices`); o frontend deste projeto é 100% **Vue 3**.

---

## 3. Regras de Negócio Críticas

- **Capacidade e Fila de Espera:** Cada aula comporta até **16 alunos** (`MAX_STUDENTS_PER_CLASS = 16`). Quando uma vaga abre, o 1º aluno da fila de espera elegível (ativo e sem conflito de horário) é promovido atomicamente e notificado por e-mail e WhatsApp. Perfis da equipe (`admin`, `coach`, `coordinator`) também podem inserir alunos individualmente ou em lote com overflow automático para a fila de espera quando a aula atingir 16/16 (`POST /api/bookings/:id/students` + `POST /api/bookings/:id/waitlist/students`).
- **Cadastro e Sexo Obrigatório (`gender`):** Registro tradicional, conclusão de cadastro Google e cadastro administrativo de alunos exigem o campo `gender` (`Masculino` | `Feminino`) para validação de elegibilidade nas categorias do módulo de Torneios.
- **Torneios de Vôlei de Praia (`/torneio` e `/api/tournaments/*`):** 4 categorias pré-semeadas no bootstrap (`Duplas Mistas Iniciante/Plus`, `Duplas Mistas Intermediário/Plus`, `Duplas Masculinas Intermediário/Plus` e `Rei da Praia Masculino`). Suporta convidados externos (`tournament_guests`), sorteio de grupos com escalonamento em 2 quadras sem jogos consecutivos, desempate por sorteio quando necessário, mata-mata Séries Ouro/Prata ou Fase Final do Rei da Praia, placar ao vivo ponto a ponto com regra "vai a 2" (`pointsToWin` 15/18/21, `setsToWin` 1–5) e polling adaptativo na SPA.
- **Perfis de Acesso (`UserRole`):**
  - `admin`: acesso total (quadras, aulas, aluguéis, alunos, professores, coordenadores, promoção para admin, torneios e WhatsApp Evolution API).
  - `coach` e `coordinator`: visualizam grade/aulas/histórico/alunos, gerenciam presença/fila de espera nas aulas e lançam placar nos torneios (`coordinator` também gerencia aluguéis de quadra e fica oculto para não-admins).
  - `student`: faz check-in/check-out nas aulas compatíveis com seu nível, entra/sai da fila de espera, gerencia reservas de quadra, inscreve-se em torneios e configura sexo e preferências de notificação por WhatsApp no próprio perfil.
- **Notificações WhatsApp (Evolution API):**
  - Disparadas em promoção da fila de espera, troca de professor, cancelamento de aula, liberação de check-in e inclusão/remoção manual pela equipe (nunca em auto check-in/check-out feito pelo próprio aluno), respeitando sempre as preferências individuais de cada aluno (`whatsappNotifications`).
- **Privacidade Pública:** As rotas públicas (`/`, `/aluguel`, `/torneio` e endpoints `OptionalJwtAuthGuard`) jamais devem expor telefones, e-mails ou dados pessoais de alunos inscritos para visitantes não autenticados.

---

## 4. Validação Antes de Finalizar Qualquer Tarefa

Execute sempre os comandos abaixo para garantir zero regressões de tipos, testes ou build:

```bash
# Testes unitários, lint e build do backend
npm --prefix backend test
npm --prefix backend run lint
npm --prefix backend run build

# Testes e checagem estrita de tipos (vue-tsc) + build do frontend
npm --prefix frontend test
npm --prefix frontend run build
```

- Mantenha a comunicação com o usuário em **Português (pt-BR)** de forma concisa e objetiva.
