# 0005 - Motor de Torneios Puro, Escalonamento em Duas Quadras e Polling Ao Vivo

- **Status:** Aceito
- **Data:** 2026-12-18

## Contexto
A arena realiza torneios internos e abertos (Torneio de Fim de Ano) com múltiplos formatos (Duplas Mistas, Duplas Masculinas e Rei da Praia), participação eventual de convidados externos que não são alunos regulares da escolinha, jogos simultâneos em **Quadra 1** e **Quadra 2** e necessidade de placar ponto a ponto atualizado em tempo real tanto na aba `/torneio` quanto na página inicial `/`.

## Decisão
1. **Motor algorítmico puro e determinístico (`backend/src/tournaments/tournament-engine.ts`):**
   - Toda a lógica de sorteio, escalonamento, contagem de sets/pontos ("vai a 2"), classificação por vitórias/saldo/pontos pró, resolução de empate, mata-mata Ouro/Prata, Rei da Praia e pódio é isolada em funções puras sem dependência do Mongoose e com `rng` injetável para testes determinísticos em Vitest.
2. **Escalonamento paralelo em 2 quadras (`scheduleDoublesTwoCourts` e Rei da Praia 8 atletas):**
   - Ao sortear grupos, os confrontos são distribuídos em `courtNumber` (`1` e `2`) e `scheduleSlot` buscando evitar que uma mesma dupla jogue rodadas consecutivas sem descanso.
3. **Seed idempotente das 4 categorias e coleção separada de convidados:**
   - `TournamentsService` garante no `OnApplicationBootstrap` as 4 categorias padrão via `$setOnInsert`, preservando inscrições e placares já existentes.
   - Convidados externos residem em `tournament_guests` para não poluir a base regular de alunos (`students`) nem liberar check-in em aulas.
4. **Polling adaptativo compartilhado em vez de WebSockets (`frontend/src/composables/useLiveTournamentCategories.ts`):**
   - Intervalo adaptativo de **3s** quando há jogo `in_progress`, **8s** em fases ativas (`groups`, `knockout`, `final_group`), **30s** quando ocioso e **15s** após falha transitória.
   - Cancela requisições anteriores com `AbortController` e pausa automaticamente quando a aba do navegador está oculta (`visibilitychange`) ou o modal de lançamento de placar está aberto.

## Alternativas Consideradas
- **WebSockets / Server-Sent Events (Socket.IO / Redis Pub/Sub):** descartada por exigir gerenciamento de conexões persistentes no Nginx/Coolify e infraestrutura extra para uma carga atendida com folga por polling HTTP adaptativo com cancelamento.
- **Cadastrar convidados como alunos inativos na coleção `students`:** descartada para evitar vazamento de dados operacionais de torneio nos filtros de aulas, histórico e notificações da escolinha.

## Consequências
- **Positivas:** altíssima testabilidade unitária no backend (`tournament-engine.spec.ts` e `tournaments.service.spec.ts`) e no frontend (`tests/tournament.test.mjs`), deploy simples sem WebSocket sticky sessions e atualização responsiva do placar ao vivo sem sobrecarregar o servidor quando a aba está inativa.
- **Negativas / Trade-offs:** latência máxima de atualização para espectadores de até 3 segundos durante jogos ao vivo (aceitável para acompanhamento de placar de vôlei de praia).
