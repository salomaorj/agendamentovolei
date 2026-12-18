# Arquitetura C4 — Nível 1: Contexto do Sistema (`C4Context`)

> Documentação gerada seguindo a metodologia **C4 Architecture** a partir do código-fonte real do repositório [`morpheux/agendamentovolei`](../../README.md).

## 1. Visão Geral do Sistema

- **Descrição Curta:** Plataforma web para gestão de aulas horárias de vôlei de praia, fila de espera automática, aluguel de quadras e torneios da **Escolinha Bernard de Vôlei - Arena Shopping Tijuca**.
- **Descrição Detalhada:**
  O sistema centraliza toda a operação de duas quadras oficiais de vôlei de praia (`Quadra 1` e `Quadra 2`) no fuso horário de Brasília (`America/Sao_Paulo`). Resolve problemas críticos de coordenação esportiva: controle atômico de lotação (até **16 alunos** por aula), promoção automática e auditável da fila de espera FIFO (evitando choques de horário), liberação agendada de janelas de check-in com disparo proativo de notificações, aluguel de horários avulsos e recorrentes em reais (BRL), controle de perfis de acesso (`admin`, `coach`, `coordinator`, `student`) com privacidade estrita na grade pública, além da operação completa de torneios internos e abertos (inscrições de duplas e Rei da Praia, escalonamento automático em 2 quadras sem partidas consecutivas, chaves Ouro/Prata, placar ao vivo ponto a ponto e pódio na página inicial).

---

## 2. Personas e Atores

| Persona | Tipo | Descrição e Necessidades | Objetivos Principais | Funcionalidades Utilizadas |
| --- | --- | --- | --- | --- |
| **Visitante Público** | Humano (não autenticado) | Pessoa interessada em consultar disponibilidade de horários da arena ou acompanhar o torneio ao vivo sem criar conta. | Ver grade diária de aulas (sem dados pessoais de terceiros), horários livres para aluguel e placares/pódio de torneios. | Grade Pública (`/`), Aluguéis (`/aluguel`), Torneios (`/torneio`), Login/Cadastro (`/entrar`). |
| **Aluno (`student`)** | Humano autenticado | Praticante matriculado na escolinha com nível técnico (`Iniciante` a `Avançado`) e sexo (`Masculino` \| `Feminino`) cadastrados. | Reservar vagas em aulas, entrar na fila de espera, alugar quadras, inscrever-se em torneios e receber avisos no WhatsApp. | Check-in/Check-out, Fila de Espera, Minhas Aulas (`/minhas-aulas`), Aluguel (`/aluguel`), Torneios (`/torneio`), Perfil e Preferências WhatsApp. |
| **Professor (`coach`)** | Humano autenticado | Profissional responsável pela condução das aulas e arbitragem de partidas em quadra. | Conferir lista de alunos e fila de espera, inserir/remover alunos na aula em tempo real, exportar listas e registrar placares de torneios. | Grade (`/`), Aulas (`/agendamentos`), Histórico (`/historico`), Alunos (`/alunos`), Placar ao vivo (`/torneio`). |
| **Coordenador (`coordinator`)** | Humano autenticado | Gestor operacional com os mesmos poderes de professor sobre aulas, acrescido de gestão de aluguel de quadras (perfil visível apenas para `admin`). | Operar aulas e presença, abrir/editar/liberar horários de aluguel e lançar placares de torneios. | Tudo de `coach` + CRUD e liberação de Aluguéis (`/aluguel`). |
| **Administrador (`admin`)** | Humano autenticado | Direção e administração plena da Escolinha Bernard de Vôlei. | Configurar quadras, criar séries recorrentes de aulas e aluguéis, gerenciar alunos/equipe/contas, operar sorteios de torneios e diagnosticar WhatsApp. | Acesso integral a todas as rotas, modais administrativos, `/quadras`, `/whatsapp`, promoção de contas e gestão de torneios. |
| **Sistemas Externos** | Programático | Serviços consumidos via API/protocolo para persistência, identidade e mensageria. | Garantir durabilidade dos dados, autenticação federada e notificações transacionais. | MongoDB 7, Google Identity Services, SMTP, Evolution API (WhatsApp). |

---

## 3. Mapa de Funcionalidades de Alto Nível

| Funcionalidade | Descrição | Personas | Jornada Relacionada |
| --- | --- | --- | --- |
| **Grade Diária e Check-in Atômico** | Exibição de aulas de hora em hora nas 2 quadras com capacidade máxima de 16 alunos, filtro por nível e janela agendada de liberação. | Visitante, Aluno, Professor, Coordenador, Admin | [Jornada 1](#jornada-1--check-in-e-fila-de-espera-do-aluno) |
| **Fila de Espera FIFO e Promoção** | Entrada na fila quando a aula está 16/16; promoção automática em desistência/remoção (pulando inativos ou com choque de horário) e inclusão direta pela equipe com overflow em lote. | Aluno, Professor, Coordenador, Admin | [Jornada 1](#jornada-1--check-in-e-fila-de-espera-do-aluno) e [Jornada 4](#jornada-4--operação-diária-da-equipe) |
| **Aluguel de Quadras** | Publicação de horários com valor em BRL e recorrência semanal; reserva e cancelamento autônomos pelo aluno e liberação manual por Coordenador/Admin. | Visitante, Aluno, Coordenador, Admin | [Jornada 2](#jornada-2--reserva-de-aluguel-de-quadra) |
| **Torneios e Placar Ao Vivo** | 4 categorias configuráveis (Duplas Mistas, Masculinas e Rei da Praia), convidados externos, sorteio automático de grupos em 2 quadras sem jogos consecutivos, Ouro/Prata e placar ao vivo ponto a ponto. | Visitante, Aluno, Professor, Coordenador, Admin | [Jornada 3](#jornada-3--torneio-de-fim-de-ano-e-placar-ao-vivo) |
| **Autenticação e Gestão de Contas** | Login tradicional (`scrypt`), Google OAuth em 2 etapas (com coleta de telefone, nível e sexo), revogação via `tokenVersion`, reset administrativo de senha/e-mail e promoção para `admin`. | Todos os perfis | [Jornada 5](#jornada-5--administração-e-diagnóstico-whatsapp) |
| **Mensageria Multicanal (WhatsApp + E-mail)** | Fila serial de envios WhatsApp (Evolution API, 400ms), fallback de 9º dígito, 5 preferências opt-in/out do aluno, poller de check-in a cada 60s e e-mail SMTP. | Aluno, Admin | [Jornada 5](#jornada-5--administração-e-diagnóstico-whatsapp) |

---

## 4. Jornadas do Usuário

### Jornada 1 — Check-in e Fila de Espera do Aluno
1. **Acesso:** O aluno acessa `/` ou `/entrar`, autentica-se com e-mail/senha ou Google (concluindo telefone, nível e sexo no primeiro acesso).
2. **Descoberta:** Na grade diária (`ScheduleView`), filtra por data ou nível compatível e verifica vagas (`X/16`) e se a janela de check-in já está aberta (`checkinOpensAt`).
3. **Reserva:**
   - Se houver vaga, clica em **Fazer Check-in** (`POST /api/bookings/:id/checkin`). O backend executa guarda atômica no MongoDB garantindo que não ultrapasse 16 alunos nem haja conflito no mesmo horário.
   - Se a aula estiver lotada (`16/16`), clica em **Entrar na Fila de Espera** (`POST /api/bookings/:id/waitlist`).
4. **Promoção:** Quando outro aluno faz check-out (`DELETE /api/bookings/:id/checkin`) ou é removido pela equipe, o 1º aluno elegível da fila é promovido automaticamente e notificado por E-mail (SMTP) e WhatsApp (se `waitlistPromoted !== false`).
5. **Acompanhamento:** O aluno consulta todas as suas aulas confirmadas e filas de espera em `/minhas-aulas`.

### Jornada 2 — Reserva de Aluguel de Quadra
1. **Criação de Grade:** Um Administrador ou Coordenador cria horários disponíveis únicos ou recorrentes em `/aluguel` informando quadra, horário e preço em reais (`POST /api/rentals`).
2. **Consulta Pública:** Visitantes e alunos visualizam os horários e preços sem ver dados pessoais dos locatários.
3. **Reserva e Cancelamento:** O aluno logado seleciona um horário `available`, confirma a reserva (`POST /api/rentals/:id/reserve`) e pode cancelá-la (`DELETE /api/rentals/:id/reserve`) ou ser liberado pela equipe (`POST /api/rentals/:id/release`).

### Jornada 3 — Torneio de Fim de Ano e Placar Ao Vivo
1. **Configuração e Inscrição:** O Administrador ajusta datas, pontos por set (`15`/`18`/`21`), quantidade de sets (`1` a `5`) e abertura de inscrições. Alunos escolhem parceiros elegíveis por sexo (`GET /api/tournaments/eligible-partners`) e inscrevem-se (`POST /api/tournaments/categories/:id/enroll`); o Admin pode inscrever alunos e convidados externos (`tournament_guests`).
2. **Sorteio dos Grupos:** O Admin aciona `POST /api/tournaments/categories/:id/draw-groups`, dividindo as duplas/atletas e gerando confrontos distribuídos nas 2 quadras evitando partidas consecutivas.
3. **Placar Ao Vivo:** Professores, Coordenadores e Admins atualizam o placar ponto a ponto (`+1`/`-1`) ou final em `PATCH /api/tournaments/categories/:id/matches/:matchId/score`. O frontend realiza polling adaptativo (`3s` quando há jogos `in_progress`, `8s` em fase ativa, `30s` ocioso, pausando com aba oculta) exibindo placares e próximos jogos por quadra na página inicial `/` e em `/torneio`.
4. **Fase Final e Pódio:** Havendo empate total em grupo, o Admin sorteia o desempate (`resolve-tie`); em seguida sorteia o mata-mata Ouro/Prata ou Fase Final do Rei da Praia (`draw-next-phase`). Ao concluir as finais, os vencedores são destacados automaticamente no pódio da Home.

### Jornada 4 — Operação Diária da Equipe
1. **Gestão ao Vivo:** Professores e Coordenadores acessam `/agendamentos` ou os cards da grade para inserir um ou múltiplos alunos simultaneamente; quando as vagas remanescentes terminam durante a inserção em lote, os demais selecionados vão automaticamente para a fila de espera (`liveEnrollment.ts`).
2. **Exportação e Histórico:** Exportam a lista de participantes e fila de espera em `.txt` ou área de transferência para divulgação e auditam faltas/saídas em `/historico`.

### Jornada 5 — Administração e Diagnóstico WhatsApp
1. **Administração de Contas:** O Admin gerencia quadras (`/quadras`), alunos/professores/coordenadores (`/alunos`), reseta senhas, altera e-mails (exceto contas Google) e promove usuários para `admin`.
2. **Diagnóstico de Mensageria:** Em `/whatsapp`, o Admin verifica o status da instância na Evolution API (`GET /api/whatsapp/status`), consulta os últimos 30 disparos (`GET /api/whatsapp/dispatches`) e dispara mensagens de teste (`POST /api/whatsapp/test`).

---

## 5. Sistemas Externos e Dependências

| Sistema Externo | Tipo | Protocolo / Integração | Propósito no Sistema |
| --- | --- | --- | --- |
| **MongoDB 7** | Banco de Dados NoSQL | TCP / Mongoose 9 (`MONGODB_URI`) | Persistência de usuários, alunos, quadras, aulas, aluguéis, categorias de torneio e convidados. |
| **Google Identity Services** | Provedor OAuth 2.0 / OIDC | HTTPS / `google-auth-library` + GSI Client | Validação de `idToken` no login social com Google (`GOOGLE_CLIENT_ID`). |
| **Servidor SMTP** | Relay de E-mail | SMTP/TLS / Nodemailer (`SMTP_HOST`) | Envio de notificações transacionais (cancelamento, remoção manual, promoção da fila). Em dev local, simula em log se não configurado. |
| **Evolution API (WhatsApp)** | Gateway WhatsApp (Baileys) | HTTPS REST (`EVOLUTION_API_URL`, header `apikey`) | Envio serializado de avisos WhatsApp para alunos e verificação de estado da instância. |
| **Coolify + Traefik/Docker** | Plataforma PaaS / Proxy TLS | Docker Compose (`docker-compose.yml`) | Orquestração dos containers `frontend` e `backend`, terminação HTTPS externa e rede `coolify`. |

---

## 6. Diagrama de Contexto do Sistema

```mermaid
C4Context
    title Diagrama de Contexto — Escolinha Bernard de Vôlei (Arena Shopping Tijuca)

    Person(visitor, "Visitante Público", "Consulta grade diária sem PII, aluguéis disponíveis e placares/pódio de torneios")
    Person(student, "Aluno", "Check-in em aulas, fila de espera, aluguel de quadra, inscrição em torneios e preferências WhatsApp")
    Person(coach, "Professor", "Gestão de alunos nas aulas, fila de espera, histórico e placar ao vivo de torneios")
    Person(coordinator, "Coordenador", "Poderes de professor + gestão de horários de aluguel de quadra (oculto para não-admins)")
    Person(admin, "Administrador", "Gestão completa: quadras, séries recorrentes, contas, sorteios de torneios e diagnóstico WhatsApp")

    System(arenaSystem, "Sistema Escolinha Bernard de Vôlei", "SPA Vue 3.5 + API REST NestJS 12 servidos via Nginx com proxy reverso e isolamento de PII")

    SystemDb_Ext(mongodb, "MongoDB 7", "Armazena 7 coleções: users, students, courts, bookings, rentals, tournament_categories e tournament_guests")
    System_Ext(googleAuth, "Google Identity Services", "Autenticação OAuth 2.0 / validação de ID Token")
    System_Ext(smtp, "Servidor SMTP", "Envio de e-mails transacionais via Nodemailer")
    System_Ext(evolutionApi, "Evolution API (WhatsApp)", "Envio serializado de mensagens WhatsApp e verificação de conexão")

    Rel(visitor, arenaSystem, "Consulta grade, aluguéis e torneios", "HTTPS")
    Rel(student, arenaSystem, "Faz check-in, entra na fila, reserva quadras e joga torneios", "HTTPS")
    Rel(coach, arenaSystem, "Gerencia aulas e lança placares ao vivo", "HTTPS")
    Rel(coordinator, arenaSystem, "Gerencia aulas, aluguéis e placares", "HTTPS")
    Rel(admin, arenaSystem, "Administra sistema, sorteios e WhatsApp", "HTTPS")

    Rel(arenaSystem, mongodb, "Lê e persiste dados atomicamente", "MongoDB Wire / Mongoose 9")
    Rel(arenaSystem, googleAuth, "Verifica ID Tokens OAuth", "HTTPS / google-auth-library")
    Rel(arenaSystem, smtp, "Envia notificações de aulas e fila", "SMTP / TLS")
    Rel(arenaSystem, evolutionApi, "Envia avisos WhatsApp em fila serial (400ms)", "HTTPS REST (apikey)")
```

---

## 7. Documentação Relacionada

- **Próximo nível (Containers):** [`c4-container.md`](./c4-container.md)
- **Nível de Componentes:** [`c4-component.md`](./c4-component.md)
- **Mapa de Código:** [`c4-code-map.md`](./c4-code-map.md)
- **Diagramas de Design e Fluxos:** [`../design/architecture-and-flows.md`](../design/architecture-and-flows.md)
- **Regras de Negócio e Features:** [`../features.md`](../features.md)
