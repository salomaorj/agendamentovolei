---
name: verify-coolify-deploy
description: Sempre verificar se o deploy no Coolify terminou após commitar e fazer push para a branch main no repositório morpheux/agendamentovolei (ou qualquer repositório com GitHub Deployments do Coolify). Use sempre que o usuário pedir para commitar e deployar.
---
# Verificar Deploy no Coolify via GitHub Deployments

Sempre que o usuário pedir para commitar e fazer deploy (push para `main`), verifique automaticamente o status do deploy até a conclusão final (`success`, `failure` ou `error`) e confirme ao usuário.

## Passo a passo

1. Após `git push origin main`, obtenha o SHA do commit enviado (`git rev-parse HEAD`).
2. Aguarde o deployment correspondente aparecer na API do GitHub:
   ```bash
   gh api repos/<owner>/<repo>/deployments --jq '.[0:3] | map({id, sha, created_at})'
   ```
3. Acompanhe o status do deployment (`deployments/<id>/statuses`) até sair de `queued` / `pending` / `in_progress`:
   ```bash
   gh api repos/<owner>/<repo>/deployments/<deployment_id>/statuses \
     --jq '.[0] | {state, description, environment_url, log_url, created_at}'
   ```
4. Informe ao usuário o resultado final (`state`), a URL do ambiente (se disponível) e o link dos logs do Coolify (`log_url`).