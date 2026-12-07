// Gera os ícones PNG do app sem dependências (só Node).
// Uso: node scripts/gerar-icones.mjs   (a partir da raiz do projeto)
import { deflateSync } from 'node:zlib';
import { writeFileSync, mkdirSync } from 'node:fs';

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => {
  let c = 0xffffffff;
  for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
};
const chunk = (tipo, dados) => {
  const len = Buffer.alloc(4); len.writeUInt32BE(dados.length);
  const td = Buffer.concat([Buffer.from(tipo), dados]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
};
const png = (w, h, rgba) => {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0); ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const linhas = Buffer.alloc((w * 4 + 1) * h);
  for (let y = 0; y < h; y++) {
    linhas[y * (w * 4 + 1)] = 0;
    rgba.copy(linhas, y * (w * 4 + 1) + 1, y * w * 4, (y + 1) * w * 4);
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr), chunk('IDAT', deflateSync(linhas, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
};

// u, v em [0,1]; escala < 1 encolhe o desenho (ícone "maskable" com margem).
// Marca: dois círculos que se encontram (um para cada um); a interseção é o "juntos".
function cor(u0, v0, escala) {
  const u = (u0 - 0.5) / escala + 0.5, v = (v0 - 0.5) / escala + 0.5;
  const fundo = [251 - 8 * v0, 246 - 10 * v0, 241 - 8 * v0];
  const r = 0.215, cy = 0.5, ax = 0.385, bx = 0.615;
  const emA = (u - ax) ** 2 + (v - cy) ** 2 <= r * r;
  const emB = (u - bx) ** 2 + (v - cy) ** 2 <= r * r;
  if (emA && emB) return [218, 150, 165];
  if (emB) return [180, 35, 74];
  if (emA) return [62, 48, 45];
  return fundo;
}

function icone(tam, escala = 1) {
  const buf = Buffer.alloc(tam * tam * 4);
  const ss = 4;
  for (let y = 0; y < tam; y++) {
    for (let x = 0; x < tam; x++) {
      let r = 0, g = 0, b = 0;
      for (let sy = 0; sy < ss; sy++) for (let sx = 0; sx < ss; sx++) {
        const [cr, cg, cb] = cor((x + (sx + 0.5) / ss) / tam, (y + (sy + 0.5) / ss) / tam, escala);
        r += cr; g += cg; b += cb;
      }
      const i = (y * tam + x) * 4, n = ss * ss;
      buf[i] = Math.round(r / n); buf[i + 1] = Math.round(g / n); buf[i + 2] = Math.round(b / n); buf[i + 3] = 255;
    }
  }
  return png(tam, tam, buf);
}

mkdirSync('icons', { recursive: true });
writeFileSync('icons/icon-192.png', icone(192));
writeFileSync('icons/icon-512.png', icone(512));
writeFileSync('icons/apple-touch-icon.png', icone(180));
writeFileSync('icons/icon-maskable-512.png', icone(512, 0.8));
writeFileSync('icons/badge-96.png', icone(96));
console.log('Ícones gerados em icons/');
