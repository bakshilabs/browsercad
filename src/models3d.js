// Loads library models (Meshopt-compressed GLB) once each and hands out clones.
import * as THREE from 'three';
import { loader } from './gltf.js';
import { userBlob } from './usermodels.js';
import { CATALOG } from './catalog.js';

const cache = new Map();

/** Resolves to { object, size }: the model re-centred on its footprint with its base at y = 0. */
export function loadModel(id) {
  if (!cache.has(id)) {
    const url = new URL(`models/${id}.glb`, document.baseURI).href;
    // Imported models ('u:<id>') come from this browser's store or the person's account.
    const file = id.startsWith('u:') ? userBlob(id.slice(2), 'glb').then((b) => b.arrayBuffer()).then((buf) => loader.parseAsync(buf, '')) : loader.loadAsync(url);
    cache.set(id, file.then((gltf) => {
      // Some catalogue models are stored lying down or upside down; right them first.
      const turn = CATALOG['m_' + id]?.turn, turned = new THREE.Group();
      turned.add(gltf.scene);
      turned.rotation.x = turn === 1 ? Math.PI / 2 : turn === 2 ? Math.PI : 0;
      turned.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(turned);
      const size = box.getSize(new THREE.Vector3());
      const c = box.getCenter(new THREE.Vector3());
      turned.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
      const object = new THREE.Group();
      object.add(turned);
      // Converted OBJ models are not reliably wound outward, so they are drawn two-sided.
      const twoSided = /^(cc0|fal|ccby|kator|luca|scopia|trees)_/.test(id);
      object.traverse((o) => {
        if (!o.isMesh) return;
        o.castShadow = true; o.receiveShadow = true; o.userData.shared = true;
        if (twoSided) o.material.side = THREE.DoubleSide;
      });
      return { object, size };
    }).catch((err) => { cache.delete(id); throw err; }));
  }
  return cache.get(id);
}

const images = new Map(), failed = new Map(), outlined = new Map();

/**
 * A plan picture with a thin grey edge, so white furniture shows on a pale floor. The picture is
 * drawn slightly inset so that the edge also appears where the shape touches the picture's border.
 */
export function outlinedPicture(img) {
  let c = outlined.get(img);
  if (!c) {
    const w = img.naturalWidth, h = img.naturalHeight, e = 2;
    c = document.createElement('canvas');
    c.width = w; c.height = h;
    const ctx = c.getContext('2d');
    for (const [dx, dy] of [[-e, 0], [e, 0], [0, -e], [0, e], [-e, -e], [e, e], [-e, e], [e, -e]]) ctx.drawImage(img, e + dx, e + dy, w - 2 * e, h - 2 * e);
    ctx.globalCompositeOperation = 'source-in';
    ctx.fillStyle = '#8b9199';
    ctx.fillRect(0, 0, w, h);
    ctx.globalCompositeOperation = 'source-over';
    ctx.drawImage(img, e, e, w - 2 * e, h - 2 * e);
    outlined.set(img, c);
  }
  return c;
}
/** Plan-view picture ('plan') or library thumbnail ('thumb') of a model; onload fires once when it arrives. */
export function modelImage(id, kind, onload) {
  const key = id + '.' + kind;
  let img = images.get(key);
  if (!img) {
    img = new Image();
    if (id.startsWith('u:')) userBlob(id.slice(2), kind).then((b) => { img.src = URL.createObjectURL(b); }).catch(() => {});
    else img.src = new URL(`lib/${key}.webp`, document.baseURI).href;
    images.set(key, img);
    // A picture that fails to arrive is asked for again a few times, so it does not stay a plain box.
    img.addEventListener('error', () => {
      const n = (failed.get(key) ?? 0) + 1;
      failed.set(key, n);
      if (n <= 3 && !id.startsWith('u:')) setTimeout(() => { images.delete(key); onload?.(); }, 2500 * n);
    }, { once: true });
  }
  if ((!img.complete || !img.src) && onload) img.addEventListener('load', onload, { once: true });
  return img;
}

/** Forget a model's cached files, after it is deleted or replaced. */
export function forgetModel(id) {
  cache.delete(id);
  for (const k of ['plan', 'thumb']) images.delete(id + '.' + k);
}
