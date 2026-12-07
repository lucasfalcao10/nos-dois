// Worker "Nós Dois": avisa o par quando um evento é criado, alterado ou removido.
//
// Não usa conta de serviço: ele lê o Firestore com o token do próprio usuário
// que fez a mudança, então as regras do Firestore continuam valendo
// (só quem é do casal consegue ler o casal, o evento e as inscrições).
import { enviarPush } from './webpush.js';

function cors(env) {
  return {
    'Access-Control-Allow-Origin': env.ALLOWED_ORIGIN,
    'Access-Control-Allow-Headers': 'Authorization, Content-Type',
    'Access-Control-Allow-Methods': 'POST, OPTIONS',
    Vary: 'Origin',
  };
}

function json(corpo, status, env) {
  return new Response(JSON.stringify(corpo), {
    status,
    headers: { 'Content-Type': 'application/json; charset=utf-8', ...cors(env) },
  });
}

class Erro extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}

async function usuario(token, env) {
  const r = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(env.FIREBASE_WEB_API_KEY)}`,
    { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ idToken: token }) }
  );
  const corpo = await r.json().catch(() => ({}));
  const uid = corpo.users?.[0]?.localId;
  if (!r.ok || !uid) throw new Erro(401, 'Sessão inválida.');
  return uid;
}

// ---------- Firestore REST (com o token do usuário) ----------

function valor(v) {
  if (!v) return null;
  if ('stringValue' in v) return v.stringValue;
  if ('booleanValue' in v) return v.booleanValue;
  if ('integerValue' in v) return Number(v.integerValue);
  if ('doubleValue' in v) return v.doubleValue;
  if ('timestampValue' in v) return v.timestampValue;
  if ('nullValue' in v) return null;
  if ('arrayValue' in v) return (v.arrayValue.values || []).map(valor);
  if ('mapValue' in v) return campos(v.mapValue.fields);
  return null;
}
const campos = (f = {}) => Object.fromEntries(Object.entries(f).map(([k, v]) => [k, valor(v)]));

function fs(env, token) {
  const base = `https://firestore.googleapis.com/v1/projects/${env.FIREBASE_PROJECT_ID}/databases/(default)/documents/`;
  const h = { Authorization: `Bearer ${token}` };
  return {
    async get(caminho) {
      const r = await fetch(base + caminho, { headers: h });
      if (r.status === 404) return null;
      if (!r.ok) throw new Erro(r.status === 403 ? 403 : 502, `Firestore ${r.status}`);
      return campos((await r.json()).fields);
    },
    async listar(caminho) {
      const r = await fetch(`${base}${caminho}?pageSize=100`, { headers: h });
      if (!r.ok) throw new Erro(r.status === 403 ? 403 : 502, `Firestore ${r.status}`);
      return ((await r.json()).documents || []).map((d) => ({ id: d.name.split('/').pop(), ...campos(d.fields) }));
    },
    async apagar(caminho) {
      await fetch(base + caminho, { method: 'DELETE', headers: h });
    },
  };
}

// ---------- Texto da notificação ----------

const DIAS = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'];
const MESES = ['jan', 'fev', 'mar', 'abr', 'mai', 'jun', 'jul', 'ago', 'set', 'out', 'nov', 'dez'];

function quando(ev) {
  const [a, m, d] = String(ev.data).split('-').map(Number);
  const dt = new Date(Date.UTC(a, m - 1, d, 12));
  let s = `${DIAS[dt.getUTCDay()]}, ${d} ${MESES[m - 1]}`;
  if (ev.dataFim && ev.dataFim !== ev.data) {
    const [, m2, d2] = ev.dataFim.split('-').map(Number);
    s += ` a ${d2} ${MESES[m2 - 1]}`;
  }
  if (!ev.diaInteiro && ev.hora) s += ` às ${ev.hora}`;
  return s;
}

function primeiroNome(casal, uid) {
  return String(casal.info?.[uid]?.nome || 'Seu par').split(' ')[0];
}

// ---------- Rotas ----------

async function notificar(req, env, token, uid) {
  const { casalId, eventoId, acao, titulo } = await req.json();
  if (!/^[A-Za-z0-9]{10,40}$/.test(casalId || '') || !/^[A-Za-z0-9]{10,40}$/.test(eventoId || '')) {
    throw new Erro(400, 'Parâmetros inválidos.');
  }
  if (!['criado', 'alterado', 'removido'].includes(acao)) throw new Erro(400, 'Ação inválida.');

  const db = fs(env, token);
  const casal = await db.get(`casais/${casalId}`);
  if (!casal || !(casal.membros || []).includes(uid)) throw new Erro(403, 'Você não faz parte deste calendário.');

  const autor = primeiroNome(casal, uid);
  let dados;
  if (acao === 'removido') {
    dados = {
      title: `${autor} removeu um evento`,
      body: String(titulo || 'Evento removido').slice(0, 120),
      url: './',
      tag: `evento-${eventoId}`,
    };
  } else {
    const ev = await db.get(`casais/${casalId}/eventos/${eventoId}`);
    if (!ev) return { enviados: 0, motivo: 'evento não encontrado' };
    const juntos = (ev.participantes || []).length >= 2;
    const titulo = `${ev.emoji ? ev.emoji + ' ' : ''}${ev.titulo}`;
    dados = {
      title: acao === 'criado'
        ? `${autor} ${juntos ? 'marcou algo para vocês ❤️' : 'adicionou um evento'}`
        : `${autor} alterou um evento`,
      body: `${titulo} · ${quando(ev)}${ev.local ? ` · ${ev.local}` : ''}`.slice(0, 180),
      url: `./?evento=${eventoId}`,
      tag: `evento-${eventoId}`,
    };
  }

  const inscricoes = (await db.listar(`casais/${casalId}/inscricoes`)).filter((i) => i.uid !== uid);
  return enviarParaTodas(db, env, casalId, inscricoes, dados);
}

async function teste(req, env, token, uid) {
  const { casalId } = await req.json();
  if (!/^[A-Za-z0-9]{10,40}$/.test(casalId || '')) throw new Erro(400, 'Parâmetros inválidos.');
  const db = fs(env, token);
  const inscricoes = (await db.listar(`casais/${casalId}/inscricoes`)).filter((i) => i.uid === uid);
  return enviarParaTodas(db, env, casalId, inscricoes, {
    title: 'Notificações funcionando ✅',
    body: 'É assim que você vai saber dos novos eventos.',
    url: './',
    tag: 'teste',
  });
}

async function enviarParaTodas(db, env, casalId, inscricoes, dados) {
  const privJwk = JSON.parse(env.VAPID_PRIVATE_JWK);
  let enviados = 0;
  await Promise.all(inscricoes.map(async (i) => {
    try {
      const status = await enviarPush(i, dados, { privJwk, subject: env.VAPID_SUBJECT });
      if (status >= 200 && status < 300) enviados++;
      else if (status === 404 || status === 410) await db.apagar(`casais/${casalId}/inscricoes/${i.id}`);
      else console.log('push recusado', status, new URL(i.endpoint).host);
    } catch (e) {
      console.log('falha no push', e.message);
    }
  }));
  return { enviados, aparelhos: inscricoes.length };
}

export default {
  async fetch(req, env) {
    if (req.headers.get('Origin') !== env.ALLOWED_ORIGIN) return json({ erro: 'Origem não autorizada.' }, 403, env);
    if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: cors(env) });
    if (req.method !== 'POST') return json({ erro: 'Método não permitido.' }, 405, env);

    try {
      const token = req.headers.get('Authorization')?.replace(/^Bearer\s+/i, '');
      if (!token) throw new Erro(401, 'Sem sessão.');
      const uid = await usuario(token, env);
      const rota = new URL(req.url).pathname;
      if (rota === '/notificar') return json(await notificar(req, env, token, uid), 200, env);
      if (rota === '/teste') return json(await teste(req, env, token, uid), 200, env);
      return json({ erro: 'Rota não encontrada.' }, 404, env);
    } catch (e) {
      return json({ erro: e.message }, e.status || 500, env);
    }
  },
};
