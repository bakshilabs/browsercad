// Models a person imports themselves (.glb files). Each is measured, pictured for the plan and the
// library, kept in this browser (IndexedDB) and, when signed in, stored in their account so it
// follows them to other devices. Projects refer to one as the item type "u_<id>".
import * as THREE from 'three';
import { loader } from './gltf.js';
import { CATALOG, registerUserModel } from './catalog.js';

const DB_NAME = 'browsercad-models';
const CHUNK = 1_400_000;
export const MAX_BYTES = 24 * CHUNK;
const req = (r) => new Promise((res, rej) => { r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error); });

let db = null;
let cloud = false;          // the account service answered
const remote = new Set();   // ids known to be in the account
const pending = new Map();  // id + kind -> Promise<Blob>

async function open() {
  if (db) return db;
  const r = indexedDB.open(DB_NAME, 1);
  r.onupgradeneeded = () => r.result.createObjectStore('models', { keyPath: 'id' });
  db = await req(r);
  return db;
}
const store = (mode = 'readonly') => db.transaction('models', mode).objectStore('models');
const put = (rec) => req(store('readwrite').put(rec));

async function api(method, path, body, type) {
  const headers = method === 'GET' ? {} : { 'x-browsercad': '1' };
  if (type) headers['content-type'] = type;
  const r = await fetch('/api/models' + path, { method, headers, body, redirect: 'manual', cache: method === 'GET' ? 'default' : 'no-store' });
  if (r.type === 'opaqueredirect' || !r.ok) throw new Error('account service: ' + (r.status || 'signed out'));
  return r;
}

/** Local records first (instant, works offline), then whatever the account holds. */
export async function initUserModels(onChange) {
  try { await open(); } catch { return; }
  const local = await req(store().getAll());
  for (const m of local) registerUserModel(m);
  if (local.length) onChange();
  let list;
  try {
    const r = await api('GET', '');
    if (!(r.headers.get('content-type') ?? '').includes('json')) return;
    list = (await r.json()).models;
  } catch { return; }
  cloud = true;
  for (const m of list) { remote.add(m.id); if (!local.some((l) => l.id === m.id)) registerUserModel(m); }
  for (const m of local) {
    if (remote.has(m.id)) continue;
    if (m.cloud) { await req(store('readwrite').delete(m.id)); delete CATALOG['u_' + m.id]; } // deleted on another device
    else upload(m).catch(() => {});
  }
  onChange();
}

/** The model file ('glb') or one of its pictures ('plan', 'thumb'). */
export function userBlob(id, kind) {
  const key = id + '.' + kind;
  if (!pending.has(key)) {
    pending.set(key, (async () => {
      await open();
      const rec = await req(store().get(id));
      if (rec?.[kind]) return rec[kind];
      const blob = await (await api('GET', `/${id}/${kind}`)).blob();
      return blob;
    })().catch((err) => { pending.delete(key); throw err; }));
  }
  return pending.get(key);
}

async function upload(rec) {
  const buf = await rec.glb.arrayBuffer();
  const chunks = Math.ceil(buf.byteLength / CHUNK);
  for (let i = 0; i < chunks; i++) await api('PUT', `/${rec.id}/glb/${i}`, buf.slice(i * CHUNK, (i + 1) * CHUNK), 'application/octet-stream');
  for (const kind of ['plan', 'thumb']) await api('PUT', `/${rec.id}/${kind}`, rec[kind], rec[kind].type);
  await api('PUT', `/${rec.id}`, JSON.stringify({ name: rec.name, w: rec.w, d: rec.d, h: rec.h, chunks, size: buf.byteLength }), 'application/json');
  remote.add(rec.id);
  await put({ ...rec, cloud: true });
}

const round = (v) => Math.max(0.01, Math.round(v * 100) / 100);
const tidy = (file) => {
  const s = file.replace(/\.glb$/i, '').replace(/[_-]+/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 60) || 'Model';
  return s[0].toUpperCase() + s.slice(1);
};

/** Top-down picture for the plan and a three-quarter view for the library card. */
export async function pictures(object, size) {
  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.outputColorSpace = THREE.SRGBColorSpace;
  const scene = new THREE.Scene();
  scene.add(object, new THREE.HemisphereLight(0xffffff, 0x9a968c, 2.4));
  const sun = new THREE.DirectionalLight(0xffffff, 2.2);
  sun.position.set(2, 5, 3);
  scene.add(sun);
  const shot = (camera, w, h) => {
    renderer.setSize(w, h, false);
    renderer.render(scene, camera);
    return new Promise((res) => renderer.domElement.toBlob((b) => res(b), 'image/webp', 0.86));
  };
  const k = 256 / Math.max(size.x, size.z);
  const top = new THREE.OrthographicCamera(-size.x / 2, size.x / 2, size.z / 2, -size.z / 2, 0.01, size.y + 2);
  top.position.set(0, size.y + 1, 0);
  top.up.set(0, 0, -1);
  top.lookAt(0, 0, 0);
  const plan = await shot(top, Math.max(8, Math.round(size.x * k)), Math.max(8, Math.round(size.z * k)));
  const r = Math.hypot(size.x, size.y, size.z) / 2;
  const cam = new THREE.PerspectiveCamera(28, 4 / 3, r / 20, r * 20);
  cam.position.set(0.75, 0.55, 1).normalize().multiplyScalar(r / Math.sin((14 * Math.PI) / 180) * 1.05).add(new THREE.Vector3(0, size.y / 2, 0));
  cam.lookAt(0, size.y / 2, 0);
  const thumb = await shot(cam, 320, 240);
  scene.remove(object);
  renderer.dispose();
  renderer.forceContextLoss?.();
  return { plan, thumb };
}

/** Read a .glb file, add it to the library and return its catalogue type. */
export async function importModel(file) {
  if (!/\.glb$/i.test(file.name)) throw new Error('Only .glb files can be imported');
  if (file.size > MAX_BYTES) throw new Error(`That file is over ${Math.round(MAX_BYTES / 1e6)} MB`);
  await open();
  const gltf = await loader.parseAsync(await file.arrayBuffer(), '');
  const box = new THREE.Box3().setFromObject(gltf.scene);
  const size = box.getSize(new THREE.Vector3());
  if (!(size.x > 0 && size.y > 0 && size.z > 0)) throw new Error('That file has no 3D shape in it');
  const c = box.getCenter(new THREE.Vector3());
  gltf.scene.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
  const holder = new THREE.Group();
  holder.add(gltf.scene);
  const { plan, thumb } = await pictures(holder, size);
  const id = 'i' + Date.now().toString(36) + Math.random().toString(36).slice(2, 7);
  const rec = { id, name: tidy(file.name), w: round(size.x), d: round(size.z), h: round(size.y), size: file.size, glb: new Blob([await file.arrayBuffer()], { type: 'model/gltf-binary' }), plan, thumb, cloud: false };
  await put(rec);
  registerUserModel(rec);
  if (cloud) upload(rec).catch((err) => console.error('Model upload failed', err));
  return 'u_' + id;
}

export async function renameUserModel(id, name) {
  const rec = await req(store().get(id));
  const def = CATALOG['u_' + id];
  def.name = name;
  if (rec) await put({ ...rec, name });
  if (cloud && remote.has(id)) {
    const meta = rec ?? def;
    await api('PUT', `/${id}`, JSON.stringify({ name, w: def.w, d: def.d, h: def.h, chunks: Math.ceil((meta.size || 1) / CHUNK), size: meta.size || 0 }), 'application/json').catch(() => {});
  }
}

/** Remove a model from the library. Objects already placed in projects fall back to a plain box. */
export async function deleteUserModel(id) {
  await req(store('readwrite').delete(id));
  delete CATALOG['u_' + id];
  if (cloud && remote.delete(id)) await api('DELETE', `/${id}`).catch(() => {});
}
