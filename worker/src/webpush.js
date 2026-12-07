// Web Push padrão (RFC 8291 + RFC 8292/VAPID) só com WebCrypto.
// Funciona no Cloudflare Workers e no Node 20+, sem bibliotecas.

const enc = new TextEncoder();

export function b64url(bytes) {
  let s = '';
  for (const b of new Uint8Array(bytes)) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

export function deB64url(str) {
  const s = str.replace(/-/g, '+').replace(/_/g, '/');
  const bin = atob(s + '='.repeat((4 - (s.length % 4)) % 4));
  return Uint8Array.from(bin, (c) => c.charCodeAt(0));
}

function juntar(...partes) {
  const total = partes.reduce((n, p) => n + p.length, 0);
  const out = new Uint8Array(total);
  let i = 0;
  for (const p of partes) { out.set(p, i); i += p.length; }
  return out;
}

async function hkdf(salt, ikm, info, tamanho) {
  const chave = await crypto.subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, chave, tamanho * 8);
  return new Uint8Array(bits);
}

// Criptografa a mensagem para uma inscrição (aes128gcm, um único registro).
export async function criptografar(mensagem, p256dh, auth) {
  const uaPublic = deB64url(p256dh);
  const segredo = deB64url(auth);

  const local = await crypto.subtle.generateKey({ name: 'ECDH', namedCurve: 'P-256' }, true, ['deriveBits']);
  const asPublic = new Uint8Array(await crypto.subtle.exportKey('raw', local.publicKey));
  const uaChave = await crypto.subtle.importKey('raw', uaPublic, { name: 'ECDH', namedCurve: 'P-256' }, false, []);
  const ecdh = new Uint8Array(await crypto.subtle.deriveBits({ name: 'ECDH', public: uaChave }, local.privateKey, 256));

  const ikm = await hkdf(segredo, ecdh, juntar(enc.encode('WebPush: info\0'), uaPublic, asPublic), 32);
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const cek = await hkdf(salt, ikm, enc.encode('Content-Encoding: aes128gcm\0'), 16);
  const nonce = await hkdf(salt, ikm, enc.encode('Content-Encoding: nonce\0'), 12);

  const aes = await crypto.subtle.importKey('raw', cek, 'AES-GCM', false, ['encrypt']);
  const claro = juntar(enc.encode(mensagem), new Uint8Array([2]));
  const cifrado = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: nonce }, aes, claro));

  const cab = new Uint8Array(16 + 4 + 1 + asPublic.length);
  cab.set(salt, 0);
  new DataView(cab.buffer).setUint32(16, 4096);
  cab[20] = asPublic.length;
  cab.set(asPublic, 21);
  return juntar(cab, cifrado);
}

// Cabeçalho Authorization VAPID. privJwk: chave privada ECDSA P-256 em JWK.
export async function cabecalhoVapid(endpoint, privJwk, subject) {
  const chave = await crypto.subtle.importKey(
    'jwk', { ...privJwk, key_ops: ['sign'] }, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']
  );
  const cab = b64url(enc.encode(JSON.stringify({ typ: 'JWT', alg: 'ES256' })));
  const corpo = b64url(enc.encode(JSON.stringify({
    aud: new URL(endpoint).origin,
    exp: Math.floor(Date.now() / 1000) + 12 * 3600,
    sub: subject,
  })));
  const assinatura = await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, chave, enc.encode(`${cab}.${corpo}`));
  const publica = juntar(new Uint8Array([4]), deB64url(privJwk.x), deB64url(privJwk.y));
  return `vapid t=${cab}.${corpo}.${b64url(assinatura)}, k=${b64url(publica)}`;
}

// Envia um push. Retorna o status HTTP do serviço de push (201 = ok; 404/410 = inscrição morta).
export async function enviarPush(inscricao, dados, { privJwk, subject, ttl = 86400 }) {
  const corpo = await criptografar(JSON.stringify(dados), inscricao.p256dh, inscricao.auth);
  const resp = await fetch(inscricao.endpoint, {
    method: 'POST',
    headers: {
      Authorization: await cabecalhoVapid(inscricao.endpoint, privJwk, subject),
      'Content-Encoding': 'aes128gcm',
      'Content-Type': 'application/octet-stream',
      TTL: String(ttl),
      Urgency: 'high',
    },
    body: corpo,
  });
  return resp.status;
}
