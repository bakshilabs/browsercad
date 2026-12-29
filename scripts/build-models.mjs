// Fetches public-domain models from Poly Haven and prepares them for the web:
// simplified, 512 px WebP textures, Meshopt-compressed GLB. Writes out/<id>.glb and out/manifest.json.
import { NodeIO } from '@gltf-transform/core';
import { ALL_EXTENSIONS } from '@gltf-transform/extensions';
import { dedup, prune, weld, simplify, textureCompress, meshopt, getBounds, flatten, join } from '@gltf-transform/functions';
import { MeshoptEncoder, MeshoptSimplifier, MeshoptDecoder } from 'meshoptimizer';
import sharp from 'sharp';
import { mkdirSync, writeFileSync, existsSync, readFileSync } from 'node:fs';
import { dirname, join as pj } from 'node:path';

const UA = { 'user-agent': 'furniture-library-build/1.0' };
const LIST = JSON.parse(readFileSync('list.json', 'utf8'));
const MAX_TRIS = 9000;
await MeshoptEncoder.ready; await MeshoptSimplifier.ready; await MeshoptDecoder.ready;
const io = new NodeIO().registerExtensions(ALL_EXTENSIONS).registerDependencies({ 'meshopt.encoder': MeshoptEncoder, 'meshopt.decoder': MeshoptDecoder });
mkdirSync('out', { recursive: true }); mkdirSync('raw', { recursive: true });
const manifest = existsSync('out/manifest.json') ? JSON.parse(readFileSync('out/manifest.json', 'utf8')) : {};

async function get(url, file) {
  if (existsSync(file)) return;
  const r = await fetch(url, { headers: UA });
  if (!r.ok) throw new Error(url + ' ' + r.status);
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, Buffer.from(await r.arrayBuffer()));
}

for (const id of LIST) {
  if (manifest[id]) continue;
  try {
    const info = await (await fetch('https://api.polyhaven.com/info/' + id, { headers: UA })).json();
    const files = await (await fetch('https://api.polyhaven.com/files/' + id, { headers: UA })).json();
    const g = files.gltf['1k'].gltf;
    const dir = pj('raw', id), main = pj(dir, id + '.gltf');
    await get(g.url, main);
    for (const [rel, f] of Object.entries(g.include)) await get(f.url, pj(dir, rel));
    const doc = await io.read(main);
    const tris0 = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? p.getAttribute('POSITION').getCount()) / 3, 0);
    await doc.transform(dedup(), flatten(), join(), weld(),
      ...(tris0 > MAX_TRIS ? [simplify({ simplifier: MeshoptSimplifier, ratio: MAX_TRIS / tris0, error: 0.02 })] : []),
      prune(), textureCompress({ encoder: sharp, targetFormat: 'webp', resize: [512, 512], quality: 78 }), meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
    const b = getBounds(doc.getRoot().listScenes()[0]);
    const glb = await io.writeBinary(doc);
    writeFileSync(pj('out', id + '.glb'), glb);
    const tris = doc.getRoot().listMeshes().flatMap((m) => m.listPrimitives()).reduce((s, p) => s + (p.getIndices()?.getCount() ?? 0) / 3, 0);
    manifest[id] = { name: info.name, authors: Object.keys(info.authors ?? {}), cats: info.categories, min: b.min.map((v) => +v.toFixed(4)), max: b.max.map((v) => +v.toFixed(4)), bytes: glb.length, tris: Math.round(tris), tris0: Math.round(tris0) };
    console.log(id, (glb.length / 1024 | 0) + 'KB', Math.round(tris0), '->', Math.round(tris), b.min.map((v) => v.toFixed(2)).join(','), b.max.map((v) => v.toFixed(2)).join(','));
  } catch (e) { console.log('FAILED', id, e.message); }
  writeFileSync('out/manifest.json', JSON.stringify(manifest, null, 1));
}
