// One glTF loader for the whole app: library models are Meshopt-compressed, and models people
// import themselves are often Draco-compressed.
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/examples/jsm/loaders/DRACOLoader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';

const draco = new DRACOLoader().setDecoderPath(new URL('draco/', document.baseURI).href);
export const loader = new GLTFLoader().setMeshoptDecoder(MeshoptDecoder).setDRACOLoader(draco);
