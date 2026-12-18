# Guia Funcional e Regras de Negócio (`features.md`)

Descrição detalhada de todos os módulos funcionais do sistema **Escolinha Bernard de Vôlei - Arena Shopping Tijuca**, sincronizada com a implementação real do backend NestJS e do frontend Vue 3.

---

## 1. Matriz de Permissões por Perfil (RBAC)

| Funcionalidade / Rota | Visitante Público | `student` (Aluno) | `coach` (Professor) | `coordinator` (Coordenador) | `admin` (Administrador) |
| --- | :---: | :---: | :---: | :---: | :---: |
| Consultar grade diária (`/`) sem PII | Sim | Sim | Sim | Sim | Sim |
| Ver nomes e lista de presença nas aulas | Não | Apenas aulas | Sim | Sim | Sim |
| Fazer check-in / check-out e entrar na fila | Não | Sim | Não | Não | Não |
| Minhas Aulas (`/minhas-aulas`) e Preferências WhatsApp | Não | Sim | Não | Não | Não |
| Consultar horários de aluguel (`/aluguel`) | Sim *(sem locatário)* | Sim *(vê própria reserva)* | Sim | Sim | Sim |
| Reservar / cancelar próprio aluguel | Não | Sim | Não | Não | Não |
| Criar, editar, liberar ou excluir aluguéis | Não | Não | Não | Sim | Sim |
| Consultar torneios (`/torneio`) e placares ao vivo | Sim | Sim | Sim | Sim | Sim |
| Inscrever-se / cancelar inscrição em torneios | Não | Sim | Não | Não | Não |
| Lançar placar ao vivo em jogos de torneios | Não | Não | Sim | Sim | Sim |
| Inserir / remover alunos e gerenciar fila em aulas | Não | Não | Sim | Sim | Sim |
| Consultar histórico de aulas (`/historico`) | Não | Não | Sim | Sim | Sim |
| Criar/editar/cancelar aulas e séries recorrentes | Não | Não | Não | Não | Sim |
| Cadastrar/editar/excluir alunos e gerenciar contas | Não | Não | Somente leitura | Somente leitura | Sim |
| Visualizar contas `coordinator` e promover para `admin` | Não | Não | Não | Não | Sim |
| Configurar torneio, convidados externos e sorteios | Não | Não | Não | Não | Sim |
| Configurar quadras (`/quadras`) e diagnóstico WhatsApp (`/whatsapp`) | Não | Não | Não | Não | Sim |

---

## 2. Grade Diária, Aulas e Fila de Espera Automática

### 2.1 Estrutura das Aulas (`bookings`)
- **Quadras suportadas:** `Quadra 1` e `Quadra 2` (ordenadas dinamicamente por `displayOrder` e `number`).
- **Capacidade máxima:** `MAX_STUDENTS_PER_CLASS = 16` alunos por aula.
- **Níveis técnicos (`ClassLevel` / `StudentLevel`):** `Iniciante`, `Iniciante Plus`, `Intermediário`, `Intermediário Plus`, `Avançado`.
- **Classificações (`ClassType`):** `Aula` ou `Bate-bola`.
- **Status (`BookingStatus`):** `confirmed`, `pending`, `completed`, `cancelled`.
- **Fuso horário de referência:** todas as janelas de data, hora e recorrência operam no fuso de Brasília (`America/Sao_Paulo`, `-03:00`).

### 2.2 Séries Recorrentes Semanais e Propagação
- O Administrador pode criar aulas recorrentes especificando os dias da semana (`repeatDaysOfWeek`: `0=Dom` a `6=Sáb`) e uma data limite (`repeatEndDate`, ou padrão de 12 meses quando omitida).
- As ocorrências da série compartilham `recurrenceGroupId`.
- Ao editar (`PATCH /api/bookings/:id` com `applyToFutureSeries: true`), alterar dias da semana ou redefinir término (`PATCH /api/bookings/:id/recurrence-end`), as alterações propagam para as ocorrências futuras respeitando o fuso de Brasília.
- A exclusão suporta escopo unitário (`?scope=single`) ou futuro (`?scope=future`).

### 2.3 Janela Agendada de Liberação de Check-in e Poller 60s
- Cada aula pode ter check-in imediato (`checkinOpenDaysBefore = null`) ou agendado (`checkinOpenDaysBefore` entre `0` [mesmo dia] e `30` dias antes, com horário `checkinOpenTime` em `HH:MM` de Brasília), computando `checkinOpensAt`.
- Tentativas de check-in ou entrada na fila antes de `checkinOpensAt` retornam `HTTP 400`.
- O serviço `CheckinReleaseNotifierService` roda a cada **60 segundos** (desabilitado em testes), reivindica aulas recém-abertas via claim atômico (`checkinNotificationSentAt: null`) e envia uma única mensagem WhatsApp agrupada por aluno compatível com o nível (exceto já matriculados ou que desativaram `checkinOpened`).

### 2.4 Check-in Atômico, Fila de Espera FIFO e Inserção em Lote
- **Check-in atômico (`POST /api/bookings/:id/checkin`):** usa `findOneAndUpdate` condicional (`$lt: [{ $size: "$students" }, "$maxStudents"]`) garantindo que requisições concorrentes nunca ultrapassem 16 alunos, além de impedir choque de horário para o mesmo aluno.
- **Fila de espera FIFO (`waitlist`):** quando a turma atinge `16/16`, alunos podem entrar por ordem de chegada (`joinedAt`).
- **Promoção automática (`promoteFromWaitlist`):** ao sair da aula (`DELETE /checkin`) ou ser removido pela equipe (`DELETE /students/:studentId`), o sistema grava `withdrawalHistory` (`removedBy: 'self' | 'admin'`), percorre a fila por `joinedAt` pulando alunos inativos ou com choque de horário (mantendo-os na fila) e promove o primeiro elegível com notificação automática por **E-mail** e **WhatsApp**.
- **Inserção multi-aluno pela equipe (`liveEnrollment.ts`):** no modal da equipe (`BookingStudentsSection.vue` e `CoachClassModal.vue`), é possível selecionar múltiplos alunos de uma vez; o cliente mostra prévia de quantos entrarão nas vagas restantes e quantos transbordarão automaticamente para a fila de espera, executando em sequência `POST /students` e `POST /waitlist/students` (com fallback automático caso ocorra concorrência durante o envio).
- **Exportação de lista (`exportBooking.ts`):** permite copiar para a área de transferência (pronto para WhatsApp) ou baixar `.txt` incluindo alunos confirmados e lista ordenada da fila de espera.

---

## 3. Aluguel de Quadras (`/aluguel` e `/api/rentals`)

- **Criação e Recorrência:** `admin` e `coordinator` publicam horários disponíveis informando quadra, data, horário inicial/final e **preço em BRL (`price >= 0`)**, podendo repetir semanalmente até `repeatEndDate` (ou 12 meses).
- **Reserva e Cancelamento:** alunos autenticados reservam horários `available` (`POST /api/rentals/:id/reserve`) e podem cancelar (`DELETE /api/rentals/:id/reserve`), devolvendo o horário para `available`.
- **Liberação pela equipe:** `admin` e `coordinator` podem liberar qualquer reserva de aluno (`POST /api/rentals/:id/release` ou `PATCH` com `releaseReservation: true`).
- **Privacidade:** visitantes públicos e outros alunos veem disponibilidade e valor, nunca o nome ou dados do aluno que reservou.

---

## 4. Torneios de Vôlei de Praia (`/torneio` e Home `/`)

### 4.1 Categorias Pré-semeadas (`TournamentsService.onApplicationBootstrap`)
1. **Duplas Mistas — Iniciante / Iniciante Plus** (`doubles_mixed`, máx. `16` duplas)
2. **Duplas Mistas — Intermediário / Intermediário Plus** (`doubles_mixed`, máx. `16` duplas)
3. **Duplas Masculinas — Intermediário / Intermediário Plus** (`doubles_male`, máx. `16` duplas)
4. **Rei da Praia Masculino — Intermediário / Intermediário Plus** (`king_of_the_beach`, máx. `8` atletas)

### 4.2 Inscrições, Sexo Obrigatório e Convidados Externos
- **Elegibilidade por sexo:** categorias mistas exigem 1 atleta `Masculino` + 1 `Feminino`; categorias masculinas exigem apenas `Masculino`. Por isso o campo `gender` é obrigatório no registro e editável em `PATCH /api/auth/me/profile` para alunos legados.
- **Convidados externos (`tournament_guests`):** apenas o `admin` cadastra participantes externos (não-alunos) e os combina com alunos ou outros convidados em `POST /api/tournaments/categories/:id/entries`.
- **Configuração por categoria (`PATCH /config`):** `date` (`YYYY-MM-DD` ou vazio para *"A definir"*), `pointsToWin` (`15`, `18` ou `21`), `setsToWin` (`1` a `5`) e `registrationOpen` (`true`/`false`). A alteração de pontos/sets é bloqueada após o lançamento de qualquer placar.

### 4.3 Sorteios, Escalonamento em 2 Quadras e Mata-mata
- **Fase de Grupos (`draw-groups`):**
  - **Duplas** (mín. 4 duplas): `>=12` duplas → 4 grupos (`A..D`); `>=6` → 2 grupos (`A, B`); `<6` → 1 grupo (`A`). O algoritmo `scheduleDoublesTwoCourts` distribui os jogos em turnos paralelos nas **Quadra 1** e **Quadra 2** (`courtNumber`, `scheduleSlot`) evitando jogos consecutivos para a mesma dupla.
  - **Rei da Praia** (4 a 8 atletas): com `4` atletas vai direto à `final_group` (3 rodadas rotacionando duplas); com `5`–`7` cria Grupo Único com tabelas balanceadas; com `8` cria Grupos `A` e `B` em paralelo nas Quadras 1 e 2.
- **Classificação e Desempate:** ordena por **vitórias**, **saldo de pontos (`pointDiff`)** e **pontos pró (`pointsFor`)**. Havendo empate numérico exato após todos os jogos do grupo, o `admin` aciona `POST /groups/:groupId/resolve-tie` para sorteio aleatório (`tieBreakOrder`).
- **Fase Final (`draw-next-phase`):**
  - **Duplas:** classifica para **Série Ouro** e **Série Prata** (quando aplicável pelo tamanho da chave), gerando Quartas/Semis/3º Lugar/Final com BYEs automáticos quando necessário e propagação imediata de vencedores/perdedores (`propagateKnockoutResult`).
  - **Rei da Praia:** classifica os 4 melhores (`2` de cada grupo ou top `4` do grupo único) para a `final_group`.
- **Retroceder Fase (`reset-phase`):** permite voltar de `completed`/`knockout`/`final_group` para `groups`, ou de `groups` para `registration`.

### 4.4 Placar Ao Vivo, Polling Compartilhado e Destaque na Home
- **Lançamento (`PATCH /matches/:matchId/score`):** `admin`, `coach` e `coordinator` operam via modo ponto a ponto (`mode: 'point'`, `delta: +1 | -1`), placar final fechado (`mode: 'final'`) ou zerar jogo (`mode: 'reset'`). O set exige mínimo `pointsToWin` com diferença mínima de 2 pontos (*"vai a 2"*).
- **Polling adaptativo (`useLiveTournamentCategories.ts`):** `3s` quando há partida `in_progress`, `8s` quando há categorias fora da fase de inscrição e `30s` quando ocioso (`15s` após erro). Cancela requisições anteriores com `AbortController` e pausa automaticamente quando a aba fica oculta (`visibilitychange`) ou o modal de placar está aberto.
- **Home (`ScheduleTournamentHighlight.vue`):** exibe automaticamente jogos ao vivo ponto a ponto, próximo jogo por quadra (1 de Quadra 1 + 1 de Quadra 2) e pódio completo dos vencedores quando categorias são concluídas.

---

## 5. Alunos, Equipe, Quadras e Mensageria

- **Gestão de Contas (`AuthController` + `/alunos`):**
  - Admin pode inspecionar perfil e vínculo de acesso de qualquer aluno/professor/coordenador, resetar senhas diretamente, alterar e-mail (bloqueado em contas Google) e **promover** qualquer conta ativa para `admin` (`PATCH /api/auth/users/:id/promote-admin`, removendo eventual vínculo `student`).
  - O reset ou alteração de senha incrementa `tokenVersion`, invalidando sessões antigas na requisição seguinte.
- **Quadras (`/quadras`):** edição de nome, descrição, superfície, iluminação, cobertura, horários, status (`available` \| `maintenance`), nota de manutenção e reordenação visual (`PATCH /api/courts/order`).
- **WhatsApp (`/whatsapp` e Evolution API):**
  - 5 preferências independentes por aluno (`waitlistPromoted`, `coachChanged`, `classCancelled`, `checkinOpened`, `enrollmentChanged`), todas habilitadas por padrão.
  - Auto check-in e auto check-out pelo próprio aluno **nunca** enviam WhatsApp.
  - Fila serial de `400ms` por envio, fallback de 3 formatos de payload da Evolution API, retry automático com/sem o 9º dígito brasileiro (`55` + DDD) e buffer em memória com os últimos 30 disparos para auditoria na tela `/whatsapp`.
