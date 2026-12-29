// Photo render: traces light paths through the current 3D scene for soft shadows, bounced
// light and real glass. Slow by nature, so it runs in its own window and refines as you watch.
import * as THREE from 'three';
import { WebGLPathTracer, GradientEquirectTexture } from 'three-gpu-pathtracer';

const SIZES = { draft: [960, 540, 60], good: [1600, 900, 200], best: [1920, 1080, 500] };

export class PhotoRender {
  /** @param view the live 3D view; its model, camera and sun are copied, never changed. */
  constructor(view, { canvasHost, onProgress }) {
    this.view = view;
    this.onProgress = onProgress;
    this.renderer = new THREE.WebGLRenderer({ antialias: false, preserveDrawingBuffer: true });
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 0.95;
    canvasHost.replaceChildren(this.renderer.domElement);
    this.tracer = new WebGLPathTracer(this.renderer);
    this.tracer.bounces = 5;
    this.tracer.transmissiveBounces = 6;
    this.tracer.filterGlossyFactor = 0.5;
    this.tracer.renderDelay = 0;
    this.tracer.fadeDuration = 0;
    this.tracer.minSamples = 1;
    this.tracer.dynamicLowRes = false;
    this.tracer.tiles.set(2, 2);
  }

  /** A stand-alone copy of what the 3D view shows, lit by the same sun and a soft sky. */
  buildScene() {
    const v = this.view;
    const scene = new THREE.Scene();
    const root = v.root.clone(true);
    // Drop stand-in boxes and helper lines: only real surfaces can be traced.
    const drop = [];
    root.traverse((o) => { if (!o.visible || o.isLine || o.isPoints || o.isSprite) drop.push(o); });
    for (const o of drop) o.parent?.remove(o);
    // The tracer wants one material per mesh; wall pieces carry a second one for their dark tops.
    root.traverse((o) => { if (o.isMesh && Array.isArray(o.material)) { o.material = o.material[0]; o.geometry = o.geometry.clone(); o.geometry.clearGroups(); } });
    scene.add(root);

    const ground = new THREE.Mesh(
      new THREE.PlaneGeometry(400, 400).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#dfe2de', roughness: 1 }),
    );
    ground.position.y = -0.03;
    scene.add(ground);

    const sun = new THREE.DirectionalLight('#fff4e0', 2.2);
    sun.position.copy(v.sun.position);
    sun.target.position.copy(v.sun.target.position);
    scene.add(sun, sun.target);

    // A plain sky: blue overhead fading to a pale horizon. It lights the scene and fills the backdrop.
    const sky = new GradientEquirectTexture();
    sky.topColor.set('#a9c6e8');
    sky.bottomColor.set('#f3f1ea');
    sky.update();
    this.env = sky;
    scene.environment = sky;
    scene.background = sky;
    scene.environmentIntensity = 0.75;
    return scene;
  }

  async start(quality = 'good') {
    const [w, h, samples] = SIZES[quality] ?? SIZES.good;
    this.target = samples;
    this.stopped = false;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    const camera = this.view.camera.clone();
    // Keep the same width of view as on screen when the 3D pane is narrower than the picture.
    const live = this.view.camera.aspect;
    if (live < w / h) camera.fov = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(camera.fov) / 2) * live / (w / h)));
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld(true);
    const scene = this.buildScene();
    scene.updateMatrixWorld(true);
    this.onProgress?.(0, samples, 'Preparing the scene…');
    await new Promise((r) => setTimeout(r, 30)); // let the message paint before the heavy step
    this.tracer.setScene(scene, camera);
    if (this.stopped) return;
    const step = () => {
      if (this.stopped) return;
      this.tracer.renderSample();
      const n = Math.floor(this.tracer.samples);
      this.onProgress?.(n, samples);
      if (n < samples) this.raf = requestAnimationFrame(step);
      else this.onProgress?.(samples, samples, 'Finished');
    };
    step();
  }

  get samples() { return Math.floor(this.tracer.samples); }

  blob(type = 'image/png') {
    return new Promise((res) => this.renderer.domElement.toBlob(res, type, 0.95));
  }

  stop() {
    this.stopped = true;
    cancelAnimationFrame(this.raf);
    try {
      this.tracer.dispose();
      this.env?.dispose();
      this.renderer.dispose();
      this.renderer.forceContextLoss();
    } catch { /* already gone */ }
  }
}
