// Loads library models (Meshopt-compressed GLB) once each and hands out clones.
import * as THREE from 'three';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder);
const cache = new Map();

/** Resolves to { object, size }: the model re-centred on its footprint with its base at y = 0. */
export function loadModel(id) {
  if (!cache.has(id)) {
    const url = new URL(`models/${id}.glb`, document.baseURI).href;
    cache.set(id, loader.loadAsync(url).then((gltf) => {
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
    img.src = new URL(`lib/${key}.webp`, document.baseURI).href;
    images.set(key, img);
  }
  if (!img.complete && onload) img.addEventListener('load', onload, { once: true });
  return img;
}
