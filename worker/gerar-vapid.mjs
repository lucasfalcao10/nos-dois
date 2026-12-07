// Gera o par de chaves VAPID (assinatura das notificações). Rode UMA vez:
//   node gerar-vapid.mjs
// - A chave PÚBLICA vai no config.js (vapidPublicKey). Não é segredo.
// - A chave PRIVADA vai só no Worker:  npx wrangler secret put VAPID_PRIVATE_JWK
//   (cole a linha JSON inteira). Nunca coloque no repositório.
// Trocar as chaves depois invalida as inscrições: cada um reativa as notificações.
const par = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const priv = await crypto.subtle.exportKey('jwk', par.privateKey);
const pub = new Uint8Array(await crypto.subtle.exportKey('raw', par.publicKey));
const b64url = (b) => Buffer.from(b).toString('base64url');
console.log('\nChave pública (config.js → vapidPublicKey):\n' + b64url(pub));
console.log('\nChave privada (wrangler secret put VAPID_PRIVATE_JWK):\n' + JSON.stringify({ kty: priv.kty, crv: priv.crv, x: priv.x, y: priv.y, d: priv.d }) + '\n');
