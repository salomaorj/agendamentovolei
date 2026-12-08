---
name: tech-docs
description: Cria e atualiza documentação técnica (README, ADRs em docs/adr, guias de uso e referência de API) sempre sincronizada com o código-fonte real, seguindo Diátaxis e diagramas Mermaid. Use quando precisar documentar mudanças, registrar decisões arquiteturais ou revisar docs desatualizadas.
---

# Technical Documentation Skill

Use este fluxo para criar ou atualizar documentação técnica de forma objetiva, verificável e sincronizada com o estado real do repositório.

## Regras Inegociáveis
1. **Verdade no código:** Nunca invente comandos, rotas, payloads, flags ou variáveis de ambiente. Leia diretamente `package.json`, `.env.example`, arquivos de rota/controllers, schemas e código-fonte antes de escrever.
2. **Separação Diátaxis:** Não misture tudo em um único bloco. Classifique o conteúdo:
   - **Tutorial:** passo a passo guiado para primeiro uso/onboarding.
   - **How-to:** receita direta para resolver uma tarefa específica.
   - **Reference:** contratos técnicos (endpoints, parâmetros, tipos, variáveis de ambiente, scripts).
   - **Explanation:** contexto arquitetural e trade-offs (ADRs em `docs/adr/`).
3. **Atualização incremental:** Ao documentar uma tarefa concluída, inspecione o `git diff` ou os arquivos modificados e atualize apenas as seções impactadas — sem reescrever partes não relacionadas.
4. **Diagramas em Mermaid:** Para fluxos de dados, autenticação, estados ou arquitetura de componentes, use blocos `mermaid` em vez de parágrafos longos.

## Fluxo de Execução
1. **Inspeção:** Leia os arquivos alterados (ou rode `git status` / `git diff --stat`) e identifique o que mudou: novo script, variável de ambiente, endpoint, componente ou decisão arquitetural.
2. **Mapeamento de impacto:** Defina quais arquivos de documentação precisam de atualização (`README.md`, `docs/adr/`, `docs/api.md`, `CHANGELOG.md`).
3. **Escrita enxuta:** Escreva frases curtas, exemplos reais testáveis e tabelas para parâmetros/variáveis.
4. **Validação cruzada:** Confira cada comando e caminho de arquivo citado contra o repositório real antes de finalizar.

## Template Padrão para ADR (`docs/adr/NNNN-titulo-curto.md`)
```markdown
# NNNN - Título curto da decisão

- **Status:** Proposto | Aceito | Substituído por NNNN
- **Data:** AAAA-MM-DD

## Contexto
Qual problema técnico ou de negócio motivou esta decisão e quais restrições existiam.

## Decisão
O que foi escolhido e como será aplicado no projeto.

## Alternativas Consideradas
- **Opção A:** por que foi descartada.
- **Opção B:** por que foi descartada.

## Consequências
- **Positivas:** ganhos esperados.
- **Negativas / Trade-offs:** custos, riscos ou dívida técnica assumida.