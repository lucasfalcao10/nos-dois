# Worker Nós Dois (notificações)

Cloudflare Workers Free. Recebe do app o aviso de que um evento mudou e manda
Web Push (VAPID) para os aparelhos do outro membro do casal.

Ele **não tem conta de serviço**: lê o Firestore via REST com o token Firebase
de quem fez a mudança, então as regras do Firestore valem também aqui.

## Rotas

- `POST /notificar` `{ casalId, eventoId, acao: "criado"|"alterado"|"removido", titulo? }`:
  avisa o par. `titulo` só é usado em `removido` (o evento já não existe).
- `POST /teste` `{ casalId }`: manda uma notificação de teste para os aparelhos de quem chamou.

Ambas exigem `Authorization: Bearer <ID token do Firebase>` e `Origin` igual a `ALLOWED_ORIGIN`.

## Configuração

Variáveis públicas em `wrangler.toml` (`ALLOWED_ORIGIN`, `FIREBASE_PROJECT_ID`, `VAPID_SUBJECT`).

Secrets:

```sh
node gerar-vapid.mjs
npx wrangler secret put VAPID_PRIVATE_JWK
npx wrangler secret put FIREBASE_WEB_API_KEY
npx wrangler deploy
```

Logs em tempo real: `npx wrangler tail`.
