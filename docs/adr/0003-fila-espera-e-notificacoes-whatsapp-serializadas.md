# 0003 - Fila de espera com guarda atômica e envio serial de WhatsApp

- **Status:** Aceito
- **Data:** 2026-12-07

## Contexto
Cada aula suporta no máximo **16 alunos** (`MAX_STUDENTS_PER_CLASS = 16`). Alunos concorrem pelas últimas vagas simultaneamente (condição de corrida no check-in), janelas de check-in podem ser agendadas e a sessão Baileys da Evolution API descarta ou falha mensagens quando recebe múltiplos `POST` simultâneos ou números brasileiros com variação do 9º dígito.

## Decisão
1. **Guarda atômica de capacidade (`backend/src/bookings/bookings.service.ts`):** `checkIn()` usa `findOneAndUpdate` condicional verificando `$lt` sobre o tamanho de `students` e `maxStudents`, impedindo ultrapassar 16 alunos mesmo sob concorrência.
2. **Promoção ordenada da fila de espera:** ao sair ou ser removido um aluno, `promoteFromWaitlist()` ordena `waitlist` por `joinedAt`, pula alunos inativos ou com conflito de horário no mesmo horário (mantendo-os na fila), promove e notifica por e-mail e WhatsApp.
3. **Notificador de abertura de check-in (`checkin-release-notifier.service.ts`):** poller interno a cada 60s (desativado em `NODE_ENV=test` / `VITEST`) realiza claim atômico com `checkinNotificationSentAt: null` antes de notificar os alunos do nível elegíveis.
4. **Fila serial WhatsApp (`backend/src/whatsapp/whatsapp.service.ts`):**
   - `sendTextMessage()` encadeia envios em `sendQueue` com intervalo de `400ms`.
   - `postText()` tenta formatos de payload v1/v2 da Evolution API e `doSendTextMessage()` faz retry com/sem o 9º dígito para números brasileiros (`55` + DDD).
   - Os últimos 30 disparos ficam em buffer em memória (`dispatchLog`) para diagnóstico em `GET /api/whatsapp/dispatches`.
   - Sempre respeita `student.whatsappNotifications` e nunca dispara no auto check-in/check-out do próprio aluno.

## Alternativas Consideradas
- **Fila externa (BullMQ + Redis) para WhatsApp e cron:** descartada para evitar complexidade e custo operacional de Redis em um volume restrito à grade de 2 quadras.
- **Disparo paralelo com `Promise.all`:** descartada porque a Evolution API (Baileys) perde mensagens em rajadas simultâneas.

## Consequências
- **Positivas:** garantia de limite de 16 alunos sem overbooking, ausência de notificações duplicadas e alta taxa de entrega no WhatsApp com diagnóstico imediato no painel `/whatsapp`.
- **Negativas / Trade-offs:** `sendQueue` e `dispatchLog` (últimos 30 envios) vivem na memória do processo — escalar o `backend` para múltiplas réplicas simultâneas exigiria mover a fila e o log para banco/broker compartilhado.
