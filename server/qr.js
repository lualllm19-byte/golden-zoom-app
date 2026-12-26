'use strict';
// Small QR code encoder (byte mode, error level L, versions 1 to 10) for the two-factor setup screen.
// Made on this server on purpose: the secret inside the code must never be sent to an outside image service.
const EXP = new Uint8Array(512), LOG = new Uint8Array(256);
for (let i = 0, x = 1; i < 255; i++) { EXP[i] = x; LOG[x] = i; x <<= 1; if (x & 256) x ^= 0x11d; }
for (let i = 255; i < 512; i++) EXP[i] = EXP[i - 255];
// [error-correction bytes per block, block sizes...] for level L
const BLOCKS = [null, [7, 19], [10, 34], [15, 55], [20, 80], [26, 108], [18, 68, 68], [20, 78, 78], [24, 97, 97], [30, 116, 116], [18, 68, 68, 69, 69]];
const ALIGN = [null, [], [6, 18], [6, 22], [6, 26], [6, 30], [6, 34], [6, 22, 38], [6, 24, 42], [6, 26, 46], [6, 28, 50]];

function errorBytes(data, n) {
  let gen = [1];
  for (let i = 0; i < n; i++) { const next = new Array(gen.length + 1).fill(0); gen.forEach((g, j) => { next[j] ^= g; if (g) next[j + 1] ^= EXP[LOG[g] + i]; }); gen = next; }
  const rem = [...data, ...new Array(n).fill(0)];
  for (let i = 0; i < data.length; i++) { const f = rem[i]; if (f) gen.forEach((g, j) => { if (g) rem[i + j] ^= EXP[LOG[g] + LOG[f]]; }); }
  return rem.slice(data.length);
}
const bch = (value, poly, bits) => { let r = value << bits; const top = 31 - Math.clz32(poly); for (let i = 31 - Math.clz32(r); r && i >= top; i = 31 - Math.clz32(r)) r ^= poly << (i - top); return (value << bits) | r; };
const MASKS = [(r, c) => (r + c) % 2 === 0, (r) => r % 2 === 0, (r, c) => c % 3 === 0, (r, c) => (r + c) % 3 === 0, (r, c) => ((r >> 1) + Math.floor(c / 3)) % 2 === 0, (r, c) => ((r * c) % 2) + ((r * c) % 3) === 0, (r, c) => (((r * c) % 2) + ((r * c) % 3)) % 2 === 0, (r, c) => (((r + c) % 2) + ((r * c) % 3)) % 2 === 0];

function penalty(m) {
  const n = m.length; let score = 0, dark = 0;
  for (const get of [(a, b) => m[a][b], (a, b) => m[b][a]]) {
    for (let a = 0; a < n; a++) {
      let run = 1, line = '';
      for (let b = 0; b < n; b++) { line += get(a, b); if (b && get(a, b) === get(a, b - 1)) { run++; if (run === 5) score += 3; else if (run > 5) score++; } else run = 1; }
      for (const p of ['10111010000', '00001011101']) for (let i = line.indexOf(p); i >= 0; i = line.indexOf(p, i + 1)) score += 40;
    }
  }
  for (let r = 0; r < n; r++) for (let c = 0; c < n; c++) { dark += m[r][c]; if (r && c && m[r][c] === m[r - 1][c] && m[r][c] === m[r][c - 1] && m[r][c] === m[r - 1][c - 1]) score += 3; }
  return score + Math.floor(Math.abs((dark * 100) / (n * n) - 50) / 5) * 10;
}

// Returns the code as rows of "0" and "1".
function qr(text) {
  const bytes = [...Buffer.from(text)];
  let ver = 1, cap = 0;
  for (; ver <= 10; ver++) { cap = BLOCKS[ver].slice(1).reduce((a, b) => a + b, 0); if (bytes.length + (ver > 9 ? 3 : 2) <= cap) break; }
  if (ver > 10) throw new Error('text too long for a QR code');
  let bits = '0100' + bytes.length.toString(2).padStart(ver > 9 ? 16 : 8, '0') + bytes.map((b) => b.toString(2).padStart(8, '0')).join('');
  bits += '0'.repeat(Math.min(4, cap * 8 - bits.length)); bits += '0'.repeat((8 - (bits.length % 8)) % 8);
  const data = bits.match(/.{8}/g).map((b) => parseInt(b, 2));
  for (let i = 0; data.length < cap; i++) data.push(i % 2 ? 17 : 236);
  const [ecLen, ...sizes] = BLOCKS[ver]; let at = 0;
  const blocks = sizes.map((s) => data.slice(at, (at += s))), ecs = blocks.map((b) => errorBytes(b, ecLen)), stream = [];
  for (let i = 0; i < Math.max(...sizes); i++) for (const b of blocks) if (i < b.length) stream.push(b[i]);
  for (let i = 0; i < ecLen; i++) for (const e of ecs) stream.push(e[i]);

  const n = 17 + 4 * ver, base = Array.from({ length: n }, () => new Array(n).fill(null));
  const put = (r, c, v) => { if (r >= 0 && c >= 0 && r < n && c < n) base[r][c] = v ? 1 : 0; };
  for (const [r0, c0] of [[0, 0], [0, n - 7], [n - 7, 0]]) for (let r = -1; r < 8; r++) for (let c = -1; c < 8; c++) { const d = Math.max(Math.abs(r - 3), Math.abs(c - 3)); put(r0 + r, c0 + c, d !== 2 && d < 4); }
  for (const r of ALIGN[ver]) for (const c of ALIGN[ver]) if (base[r][c] === null) for (let y = -2; y < 3; y++) for (let x = -2; x < 3; x++) put(r + y, c + x, Math.max(Math.abs(y), Math.abs(x)) !== 1);
  for (let i = 8; i < n - 8; i++) { put(6, i, i % 2 === 0); put(i, 6, i % 2 === 0); }
  const format = (m, mask) => {
    const f = bch((1 << 3) | mask, 0x537, 10) ^ 0x5412;
    for (let i = 0; i < 15; i++) {
      const b = (f >> i) & 1;
      m[i < 6 ? i : i < 8 ? i + 1 : n - 15 + i][8] = b;
      m[8][i < 8 ? n - 1 - i : i === 8 ? 7 : 14 - i] = b;
    }
    m[n - 8][8] = 1;
  };
  format(base, 0);
  if (ver > 6) { const vi = bch(ver, 0x1f25, 12); for (let i = 0; i < 18; i++) { const b = (vi >> i) & 1, a = Math.floor(i / 3), z = (i % 3) + n - 11; base[a][z] = b; base[z][a] = b; } }

  let best = null;
  MASKS.forEach((mask, k) => {
    const m = base.map((r) => [...r]); let i = 0;
    for (let right = n - 1, up = true; right > 0; right -= 2, up = !up) {
      if (right === 6) right--;
      for (let j = 0; j < n; j++) { const r = up ? n - 1 - j : j; for (const c of [right, right - 1]) if (base[r][c] === null) { const b = i >> 3 < stream.length ? (stream[i >> 3] >> (7 - (i & 7))) & 1 : 0; i++; m[r][c] = b ^ (mask(r, c) ? 1 : 0); } }
    }
    format(m, k);
    const score = penalty(m); if (!best || score < best.score) best = { m, score };
  });
  return best.m.map((r) => r.join(''));
}
module.exports = { qr };
