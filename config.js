// Configuração pública do app. Nada aqui é segredo:
// a proteção dos dados é feita pelas regras do Firestore (firestore.rules).
// Depois de alterar este arquivo, aumente VERSAO em sw.js.
window.NOS_DOIS_CONFIG = {
  // Firebase → Configurações do projeto → Seus apps → Web → firebaseConfig
  firebase: {
    apiKey: 'AIzaSyC25cSgHpvmDyZmxz579ZMvuKeHHGPQ9pk',
    authDomain: 'nos-dois-55196.firebaseapp.com',
    projectId: 'nos-dois-55196',
    storageBucket: 'nos-dois-55196.firebasestorage.app',
    messagingSenderId: '699467660809',
    appId: '1:699467660809:web:2b2d52b2d66d8a2aab82d8',
  },
  // URL do Cloudflare Worker (ex.: https://nos-dois-push.SEU-SUBDOMINIO.workers.dev)
  workerUrl: '',
  // Chave pública VAPID gerada por worker/gerar-vapid.mjs
  vapidPublicKey: '',
};
