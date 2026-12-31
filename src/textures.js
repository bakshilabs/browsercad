// Surface patterns for wall finishes and roof coverings, drawn once per pattern and colour.
import * as THREE from 'three';

const cache = new Map();
const shade = (hex, k) => {
  // k > 0 lightens towards white, k < 0 darkens towards black.
  const n = parseInt(hex.slice(1), 16), c = [n >> 16, (n >> 8) & 255, n & 255];
  return 'rgb(' + c.map((v) => Math.round(k >= 0 ? v + (255 - v) * k : v * (1 + k))).join(',') + ')';
};
// A repeatable pseudo-random sequence, so a pattern looks the same every time.
const rng = (seed) => () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646;

/**
 * A repeating texture for a pattern in a colour, with the size in metres that one repeat covers:
 * { map, size: [across, up] }. Null for a plain surface.
 */
export function surface(pattern, colour) {
  if (!pattern || pattern === 'none') return null;
  const key = pattern + colour;
  if (cache.has(key)) return cache.get(key);
  const N = 256, c = document.createElement('canvas');
  c.width = c.height = N;
  const g = c.getContext('2d'), r = rng(7);
  g.fillStyle = colour; g.fillRect(0, 0, N, N);
  const line = (x0, y0, x1, y1, style, w = 2) => { g.strokeStyle = style; g.lineWidth = w; g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke(); };
  const speckle = (n, k) => { for (let i = 0; i < n; i++) { g.fillStyle = shade(colour, (r() - 0.5) * k); g.fillRect(r() * N, r() * N, 2 + r() * 3, 2 + r() * 3); } };
  let size = [1, 1];
  if (pattern === 'stucco') { size = [1.2, 1.2]; speckle(900, 0.14); }
  else if (pattern === 'lap') {
    // Two boards up the tile; each casts a thin shadow on the one below.
    size = [2.4, 0.3]; speckle(200, 0.05);
    for (const y of [0, N / 2]) { line(0, y + 2, N, y + 2, shade(colour, -0.34), 4); line(0, y + 6, N, y + 6, shade(colour, 0.22), 2); }
  } else if (pattern === 'batten') {
    size = [0.4, 1.2];
    g.fillStyle = shade(colour, 0.12); g.fillRect(N / 2 - 18, 0, 36, N);
    line(N / 2 - 18, 0, N / 2 - 18, N, shade(colour, -0.3), 3); line(N / 2 + 18, 0, N / 2 + 18, N, shade(colour, -0.3), 3);
  } else if (pattern === 'plank') {
    // Floorboards: four across, with butt joints staggered from board to board.
    size = [0.56, 2.4];
    const n = 4, bw = N / n;
    for (let i = 0; i < n; i++) {
      const cut = r() * N;
      for (const [y0, y1] of [[0, cut], [cut, N]]) { g.fillStyle = shade(colour, (r() - 0.5) * 0.22); g.fillRect(i * bw, y0, bw, y1 - y0); }
      for (let k = 0; k < 14; k++) line(i * bw + r() * bw, 0, i * bw + r() * bw, N, shade(colour, (r() - 0.5) * 0.12), 1);   // grain
      line(i * bw, cut, (i + 1) * bw, cut, shade(colour, -0.4), 1.5);
      line(i * bw, 0, i * bw, N, shade(colour, -0.4), 1.5);
    }
  } else if (pattern === 'square' || pattern === 'slab') {
    // Tiles with a grout line; a slab is a large format with a faint joint.
    const big = pattern === 'slab';
    size = big ? [1.2, 1.2] : [0.6, 0.6];
    speckle(big ? 500 : 250, 0.06);
    if (big) for (let k = 0; k < 5; k++) line(r() * N, r() * N, r() * N, r() * N, shade(colour, -0.1), 1);   // veining
    const grout = shade(colour, colour.toLowerCase() > '#9' ? -0.22 : 0.3), w = big ? 1.5 : 4;
    line(0, w / 2, N, w / 2, grout, w); line(w / 2, 0, w / 2, N, grout, w);
  } else if (pattern === 'seam' || pattern === 'ribs') {
    size = pattern === 'seam' ? [0.45, 1] : [0.2, 1];
    const n = pattern === 'seam' ? 1 : 2;
    for (let i = 0; i < n; i++) { const x = ((i + 0.5) * N) / n; line(x - 5, 0, x - 5, N, shade(colour, -0.35), 4); line(x + 3, 0, x + 3, N, shade(colour, 0.35), 4); }
  } else if (pattern === 'brick') {
    size = [0.44, 0.3];
    g.fillStyle = shade(colour, colour.toLowerCase() > '#d' ? -0.18 : 0.55); g.fillRect(0, 0, N, N);   // mortar
    const bw = N / 2, bh = N / 4, m = 5;
    for (let row = 0; row < 4; row++) for (let i = -1; i < 2; i++) {
      g.fillStyle = shade(colour, (r() - 0.5) * 0.3);
      g.fillRect(i * bw + (row % 2 ? bw / 2 : 0) + m / 2, row * bh + m / 2, bw - m, bh - m);
    }
  } else if (pattern === 'stone') {
    size = [1.6, 1.2];
    g.fillStyle = shade(colour, -0.4); g.fillRect(0, 0, N, N);
    const rows = 4, rh = N / rows;
    for (let row = 0; row < rows; row++) {
      let x = -r() * 40;
      while (x < N) { const w = 46 + r() * 60; g.fillStyle = shade(colour, (r() - 0.5) * 0.4); g.fillRect(x + 3, row * rh + 3, w - 6, rh - 6); if (x + w > N) g.fillRect(x + 3 - N, row * rh + 3, w - 6, rh - 6); x += w; }
    }
  } else if (pattern === 'shingle' || pattern === 'slate' || pattern === 'tile') {
    // Courses running across, each piece offset from the course below.
    const rows = 4, per = pattern === 'tile' ? 4 : 3, rh = N / rows, pw = N / per;
    size = pattern === 'tile' ? [1.0, 1.2] : pattern === 'slate' ? [0.9, 0.8] : [0.9, 0.56];
    for (let row = 0; row < rows; row++) for (let i = -1; i <= per; i++) {
      const x = i * pw + (row % 2 ? pw / 2 : 0), y = row * rh;
      g.fillStyle = shade(colour, (r() - 0.5) * (pattern === 'tile' ? 0.16 : 0.3));
      g.fillRect(x + 1, y, pw - 2, rh);
      if (pattern === 'tile') {
        // A rounded barrel: light along the middle, dark in the gap.
        const grad = g.createLinearGradient(x, 0, x + pw, 0);
        grad.addColorStop(0, 'rgba(0,0,0,0.32)'); grad.addColorStop(0.5, 'rgba(255,255,255,0.2)'); grad.addColorStop(1, 'rgba(0,0,0,0.32)');
        g.fillStyle = grad; g.fillRect(x, y, pw, rh);
      }
    }
    // The butt of each course shades the one below; canvas y runs down the slope.
    for (let row = 0; row < rows; row++) line(0, row * rh + 2, N, row * rh + 2, 'rgba(0,0,0,0.38)', 4);
  }
  const map = new THREE.CanvasTexture(c);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.colorSpace = THREE.SRGBColorSpace;
  map.anisotropy = 4;
  const out = { map, size };
  cache.set(key, out);
  return out;
}
