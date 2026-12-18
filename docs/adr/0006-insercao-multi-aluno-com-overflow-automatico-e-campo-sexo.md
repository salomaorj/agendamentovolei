# 0006 - Inserção Multi-aluno com Overflow Automático e Campo Sexo Obrigatório

- **Status:** Aceito
- **Data:** 2026-12-18

## Contexto
1. Professores e administradores frequentemente precisam inserir vários alunos de uma só vez em uma aula prestes a lotar (`16/16`), garantindo que os primeiros preencham as vagas restantes e os excedentes entrem automaticamente na fila de espera sem erro manual.
2. O módulo de Torneios exige validação estrita de elegibilidade para categorias **Duplas Mistas** (1 homem + 1 mulher) e **Masculinas/Rei da Praia**, o que exigia formalizar o atributo de sexo (`gender`) no cadastro de alunos.

## Decisão
1. **Inserção sequencial em lote com overflow automático (`frontend/src/utils/liveEnrollment.ts`):**
   - A função `enrollOrWaitlistBatch()` itera os `studentIds` selecionados na ordem exata de escolha, chamando os endpoints atômicos existentes (`POST /api/bookings/:id/students` enquanto houver vaga e `POST /api/bookings/:id/waitlist/students` quando atingir 16/16, com fallback automático se a lotação mudar em paralelo).
   - Falhas individuais (ex.: choque de horário de um aluno específico) são acumuladas sem interromper os demais alunos selecionados.
2. **Campo obrigatório `gender` (`Masculino` | `Feminino`) no cadastro e perfil:**
   - Adicionado ao schema `Student` (`gender: StudentGender | null`, permitindo `null` apenas para contas legadas anteriores à feature), exigido nos DTOs `CreateStudentDto`, `RegisterDto` e `GoogleRegisterDto`.
   - Criado endpoint dedicado `PATCH /api/auth/me/profile` para que alunos já cadastrados anteriormente possam preencher ou atualizar seu sexo diretamente no modal de perfil (`UserProfileModal.vue`).

## Alternativas Consideradas
- **Novo endpoint batch transacional no backend para inserção de múltiplos alunos:** descartada (seguindo o princípio `ponytail` e conforme registrado no código em `liveEnrollment.ts`) porque o reuso dos endpoints atômicos individuais garante a ordem FIFO exata na fila e notificação individual sem duplicar regras de conflito e lock no servidor.
- **Inferir sexo pelo primeiro nome do aluno:** descartada por ser imprecisa e sujeita a erros de elegibilidade esportiva.

## Consequências
- **Positivas:** zero duplicação de lógica atômica no backend, UX previsível com prévia explícita de overflow antes de confirmar e integridade nas inscrições de torneios mistos/masculinos.
- **Negativas / Trade-offs:** em redes móveis muito lentas, inserir 10+ alunos de uma só vez executa `N` chamadas HTTP sequenciais (registrado como `shortcut:` em `liveEnrollment.ts` para eventual upgrade para endpoint batch caso a equipe passe a inserir lotes grandes sob alta latência).
