// Loads library models (Meshopt-compressed GLB) once each and hands out clones.
import * as THREE from 'three';
import { loader } from './gltf.js';
import { userBlob } from './usermodels.js';

const cache = new Map();

/** Resolves to { object, size }: the model re-centred on its footprint with its base at y = 0. */
export function loadModel(id) {
  if (!cache.has(id)) {
    const url = new URL(`models/${id}.glb`, document.baseURI).href;
    // Imported models ('u:<id>') come from this browser's store or the person's account.
    const file = id.startsWith('u:') ? userBlob(id.slice(2), 'glb').then((b) => b.arrayBuffer()).then((buf) => loader.parseAsync(buf, '')) : loader.loadAsync(url);
    cache.set(id, file.then((gltf) => {
      const box = new THREE.Box3().setFromObject(gltf.scene);
      const size = box.getSize(new THREE.Vector3());
      const c = box.getCenter(new THREE.Vector3());
      gltf.scene.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
      const object = new THREE.Group();
      object.add(gltf.scene);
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

const images = new Map();
/** Plan-view picture ('plan') or library thumbnail ('thumb') of a model; onload fires once when it arrives. */
export function modelImage(id, kind, onload) {
  const key = id + '.' + kind;
  let img = images.get(key);
  if (!img) {
    img = new Image();
    if (id.startsWith('u:')) userBlob(id.slice(2), kind).then((b) => { img.src = URL.createObjectURL(b); }).catch(() => {});
    else img.src = new URL(`lib/${key}.webp`, document.baseURI).href;
    images.set(key, img);
  }
  if ((!img.complete || !img.src) && onload) img.addEventListener('load', onload, { once: true });
  return img;
}

/** Forget a model's cached files, after it is deleted or replaced. */
export function forgetModel(id) {
  cache.delete(id);
  for (const k of ['plan', 'thumb']) images.delete(id + '.' + k);
}
