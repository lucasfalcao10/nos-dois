# Nós Dois

Calendário compartilhado do casal, em PWA (HTML + CSS + JS num arquivo só, sem build).
Os dois marcam compromissos, veem o que é de cada um e o que é **juntos** (❤️), e
recebem notificação no iPhone quando o outro cria, altera ou exclui um evento.

Tudo no plano gratuito:

- **Firebase Hosting**: hospeda o app em <https://nos-dois-55196.web.app> (o GitHub guarda o código).
- **Firebase Spark**: login com Google e Firestore (com cache offline).
- **Cloudflare Workers Free**: envia as notificações (Web Push padrão, sem Cloud Functions).

## Arquivos

- `index.html`: o app inteiro
- `config.js`: configuração pública (Firebase, URL do Worker, chave pública VAPID)
- `manifest.json`, `sw.js`, `icons/`: PWA (ícone, tela cheia, offline, notificações)
- `firestore.rules`: regras de segurança (só o casal vê o calendário)
- `worker/`: Worker que manda as notificações
- `scripts/gerar-icones.mjs`: gera os ícones (`node scripts/gerar-icones.mjs`)

## Configuração (uma vez, ~15 min)

### 1. Firebase

1. Em <https://console.firebase.google.com>, crie um projeto novo (Analytics pode ficar desligado).
2. **Authentication → Sign-in method** → ative **Google**.
3. **Authentication → Settings → Authorized domains** → adicione `lucasfalcao10.github.io`.
4. **Firestore Database** → Criar banco (modo produção, região `southamerica-east1`).
5. **Firestore → Regras** → cole o conteúdo de `firestore.rules` e publique.
6. **Configurações do projeto → Seus apps → Web (`</>`)** → registre o app e copie o `firebaseConfig` para `config.js`.

Os valores do `firebaseConfig` não são secretos: a proteção é feita pelas regras do Firestore.

### 2. Worker de notificações (Cloudflare)

Dentro de `worker/`:

```sh
node gerar-vapid.mjs                       # gera o par de chaves (uma vez só)
npx wrangler login
npx wrangler secret put VAPID_PRIVATE_JWK     # cole a linha JSON da chave privada
npx wrangler secret put FIREBASE_WEB_API_KEY  # a apiKey do firebaseConfig
# edite wrangler.toml: FIREBASE_PROJECT_ID = "<id do projeto Firebase>"
npx wrangler deploy
```

Depois, em `config.js`, preencha `workerUrl` (a URL `*.workers.dev` que o deploy mostrou)
e `vapidPublicKey` (a chave pública que o `gerar-vapid.mjs` mostrou).

A chave privada **nunca** vai para o repositório: só fica no Worker.

### 3. Publicar (Firebase Hosting)

```sh
npx firebase-tools login          # uma vez, com a conta Google do projeto
npx firebase-tools deploy --only hosting
```

O app fica em <https://nos-dois-55196.web.app>. Esse domínio já vem autorizado no login Google.
Ao publicar mudanças, aumente `VERSAO` em `sw.js` para os celulares pegarem a versão nova.

## Usando no iPhone

1. Abra o link no **Safari**, entre com o Google e toque em **Criar nosso calendário**.
2. Em **Convidar**, mande o link para ela. Ela abre no Safari, entra com a conta Google dela e aceita.
3. Cada um instala: Compartilhar → **Adicionar à Tela de Início**. Abra pelo ícone e entre de novo
   (o app instalado tem sessão própria, separada do Safari).
4. No app instalado: **Ajustes → Notificações → Ativar** e depois **Testar**.

As notificações só funcionam no app aberto pelo ícone da Tela de Início (iOS 16.4 ou mais novo).

## Como funciona a notificação

1. Quem cria/altera/exclui o evento grava no Firestore.
2. Assim que o servidor confirma, o app chama o Worker com o token do Firebase.
3. O Worker lê o casal, o evento e as inscrições **com o token do próprio usuário** (as regras do
   Firestore continuam valendo, sem conta de serviço), monta o texto e manda o push para os
   aparelhos do outro. Inscrições expiradas são apagadas.

## Modelo de dados

```
users/{uid}                          { casalId }
casais/{casalId}                     { membros: [uid, uid], criadoPor, criadoEm,
                                       info: { uid: { nome, foto, cor } } }
casais/{casalId}/eventos/{id}        { titulo, emoji, data: "AAAA-MM-DD", dataFim?: "AAAA-MM-DD",
                                       diaInteiro, hora?: "HH:MM", horaFim?: "HH:MM",
                                       participantes: [uid] | [uid, uid], local, notas,
                                       criadoPor, criadoEm, atualizadoPor, atualizadoEm }
casais/{casalId}/inscricoes/{id}     { uid, endpoint, p256dh, auth, aparelho, atualizadoEm }
```

## Testar localmente

```sh
python3 -m http.server 5500
```

Abra <http://localhost:5500> (o `localhost` já vem autorizado no Firebase Auth).
Notificação não funciona no localhost do iPhone: teste pelo GitHub Pages.

## Ideias para depois

- Eventos que se repetem (toda semana, todo ano)
- Lembrete antes do evento (Cron Trigger do Worker; precisa de conta de serviço do Firebase)
- Lista de "coisas para fazer juntos"
- Datas especiais (aniversário de namoro) com contagem regressiva
