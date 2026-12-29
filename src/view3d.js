// 3D view: rebuilds a three.js scene from the plan whenever the model changes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { wallFrame, wallExtensions, openingSpan, findRooms } from './geometry.js';
import { CATALOG, itemParts, roofLines, EAVE } from './catalog.js';
import { SLAB, levelElevation } from './model.js';
import { loadModel } from './models3d.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

const FRAME = 0.05; // door / window frame section

export class View3D {
  constructor(container, app) {
    this.container = container;
    this.app = app;
    this.model = app.model;
    this.dirty = true;
    this.framed = false;
    this.materials = new Map();

    const renderer = new THREE.WebGLRenderer({ antialias: true, preserveDrawingBuffer: true });
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.shadowMap.enabled = true;
    renderer.shadowMap.type = THREE.PCFSoftShadowMap;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.05;
    container.appendChild(renderer.domElement);
    this.renderer = renderer;

    const scene = new THREE.Scene();
    // Soft studio backdrop: pale sky fading to the horizon colour the ground dissolves into.
    const sky = document.createElement('canvas');
    sky.width = 4; sky.height = 256;
    const sg = sky.getContext('2d');
    const grad = sg.createLinearGradient(0, 0, 0, 256);
    grad.addColorStop(0, '#d5e3f3'); grad.addColorStop(0.5, '#eceff2'); grad.addColorStop(1, '#eceeed');
    sg.fillStyle = grad; sg.fillRect(0, 0, 4, 256);
    scene.background = new THREE.CanvasTexture(sky);
    scene.background.colorSpace = THREE.SRGBColorSpace;
    scene.fog = new THREE.Fog('#eceeed', 30, 95);
    this.scene = scene;

    this.camera = new THREE.PerspectiveCamera(45, 1, 0.1, 400);
    this.camera.position.set(14, 14, 18);
    this.controls = new OrbitControls(this.camera, renderer.domElement);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.1;
    this.controls.maxPolarAngle = Math.PI / 2 - 0.03;
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 120;

    // Light from all around (a neutral studio environment) so surfaces facing away from the sun
    // are not flat, with a weaker sky light on top.
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.12;
    pmrem.dispose();
    scene.add(new THREE.HemisphereLight("#ffffff", "#8a8f80", 1.0));
    const sun = new THREE.DirectionalLight('#fff4e0', 2.6);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.bias = -0.0004;
    sun.shadow.normalBias = 0.03;
    scene.add(sun, sun.target);
    this.sun = sun;

    const ground = new THREE.Mesh(
      new THREE.CircleGeometry(200, 64).rotateX(-Math.PI / 2),
      new THREE.MeshStandardMaterial({ color: '#e6e8e6', roughness: 1 }),
    );
    ground.position.y = -0.03;
    ground.receiveShadow = true;
    scene.add(ground);
    // A faint metre grid that dissolves into the fog gives the model something to stand on.
    const grid = new THREE.GridHelper(200, 200, '#b9c0c6', '#cfd4d8');
    grid.position.y = -0.02;
    grid.material.transparent = true;
    grid.material.opacity = 0.55;
    scene.add(grid);
    // The cut tops of walls are darker than their faces, so the plan reads clearly from above.
    this.capMat = new THREE.MeshStandardMaterial({ color: '#59616b', roughness: 0.9 });
    // A plain click is not a camera move: only count it once the view actually changes.
    this.controls.addEventListener('start', () => { this.interacting = true; });
    this.controls.addEventListener('end', () => { this.interacting = false; });
    this.controls.addEventListener('change', () => {
      if (this.interacting && !this.userMoved) { this.userMoved = true; this.onUserMove?.(); }
    });
    // Clicking (not dragging) an object in 3D selects it, as in the plan.
    let down = null;
    renderer.domElement.addEventListener('pointerdown', (e) => { down = { x: e.clientX, y: e.clientY }; });
    renderer.domElement.addEventListener('pointerup', (e) => {
      if (!down || Math.hypot(e.clientX - down.x, e.clientY - down.y) > 5 || e.button !== 0) return;
      this.app.pick3d?.(this.pick(e.clientX, e.clientY));
    });

    this.floorMat = new THREE.MeshStandardMaterial({ map: plankTexture(), roughness: 0.75, side: THREE.DoubleSide });
    this.glassMat = new THREE.MeshStandardMaterial({ color: '#bfe3f2', transparent: true, opacity: 0.32, roughness: 0.05, metalness: 0.1, side: THREE.DoubleSide });

    this.root = new THREE.Group();
    scene.add(this.root);

    new ResizeObserver(() => this.resize()).observe(container);
    this.model.on(() => { this.dirty = true; });
    this.controls.addEventListener('change', () => { this.needsRender = true; });
    this.setupComposer();
    renderer.setAnimationLoop(() => this.frame());
  }

  /** Ambient occlusion (soft shading where surfaces meet) on top of the normal render. */
  setupComposer() {
    try {
      const target = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4 });
      const composer = new EffectComposer(this.renderer, target);
      composer.addPass(new RenderPass(this.scene, this.camera));
      const ao = new GTAOPass(this.scene, this.camera, 4, 4);
      ao.updateGtaoMaterial({ radius: 0.45, distanceExponent: 1.4, thickness: 1.2, scale: 1.15, samples: 12 });
      ao.updatePdMaterial({ lumaPhi: 10, depthPhi: 2, normalPhi: 3, radius: 6, rings: 2, samples: 12 });
      ao.blendIntensity = 1;
      composer.addPass(ao);
      this.ao = ao;
      composer.addPass(new OutputPass());
      this.composer = composer;
    } catch (err) {
      console.warn('Ambient occlusion is unavailable', err);
      this.composer = null;
    }
  }

  /** What is under a point of the 3D view: { kind, id } of a wall or object, or null. */
  pick(clientX, clientY) {
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    for (const hit of ray.intersectObject(this.root, true)) {
      let sel = null, shown = true;
      for (let o = hit.object; o && o !== this.root; o = o.parent) { shown &&= o.visible; sel ??= o.userData.sel; }
      if (shown && sel) return sel;
      if (shown) return null; // a floor or other fixed surface is in front
    }
    return null;
  }

  /** Outline whatever is selected in the plan. */
  syncSelection() {
    const sel = this.app.selection;
    const key = sel ? sel.kind + sel.id : '';
    if (key === this.selKey) return;
    this.selKey = key;
    if (this.selBox) { this.scene.remove(this.selBox); this.selBox.geometry.dispose(); this.selBox = null; }
    let g = null;
    if (sel) this.root.traverse((c) => { if (c.userData.sel?.kind === sel.kind && c.userData.sel.id === sel.id) g = c; });
    if (g) {
      const box = new THREE.Box3();
      g.updateWorldMatrix(true, true);
      g.traverse((o) => { if (o.isMesh && o.visible) box.expandByObject(o); });
      if (!box.isEmpty()) {
        this.selBox = new THREE.Box3Helper(box.expandByScalar(0.02), '#00a0d1');
        this.selBox.material.depthTest = false;
        this.selBox.renderOrder = 10;
        this.scene.add(this.selBox);
      }
    }
    this.needsRender = true;
  }

  /** Draw one frame, through the effects when they are available. */
  draw() {
    this.needsRender = false;
    // Haze starts beyond the model however far the camera has pulled back.
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.scene.fog.near = Math.max(30, dist * 1.3);
    this.scene.fog.far = Math.max(95, dist * 3.6);
    if (this.composer) this.composer.render();
    else this.renderer.render(this.scene, this.camera);
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.composer?.setPixelRatio(this.renderer.getPixelRatio());
    this.composer?.setSize(w, h);
    this.needsRender = true;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    // Until the camera has been moved by hand, keep the model framed as the pane changes shape.
    if (!this.userMoved && this.framed) this.frameView(this.lastView ?? 'iso');
  }

  frame() {
    if (!this.container.clientWidth) return; // hidden in plan-only mode
    if (this.dirty) { this.rebuild(); this.dirty = false; this.needsRender = true; this.selKey = null; }
    this.syncSelection();
    this.controls.update();
    if (this.needsRender) this.draw(); // only when something changed: easy on tablet batteries
  }

  mat(color, opacity) {
    const key = color + (opacity ?? '');
    if (!this.materials.has(key)) {
      this.materials.set(key, new THREE.MeshStandardMaterial({
        color, roughness: 0.8, ...(opacity ? { transparent: true, opacity, roughness: 0.1 } : {}),
      }));
    }
    return this.materials.get(key);
  }

  box(parent, w, h, d, x, y, z, material, shadow = true) {
    if (w < 1e-4 || h < 1e-4 || d < 1e-4) return null;
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), material);
    m.position.set(x, y, z);
    m.userData.layer = this.layer;
    m.castShadow = shadow;
    m.receiveShadow = true;
    parent.add(m);
    return m;
  }

  rebuild() {
    this.root.traverse((o) => { if (!o.userData.shared) o.geometry?.dispose(); });
    this.root.clear();
    const all = this.model.data;
    const wallMat = this.mat('#f1eee8');
    const build = (this.buildId = (this.buildId ?? 0) + 1);
    const inside = (p, poly) => {
      let on = false;
      for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
        const a = poly[i], b = poly[j];
        if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on;
      }
      return on;
    };

    // One group per storey, lifted to its floor height. Storeys above the one being edited can be hidden.
    for (const [li, d] of all.levels.entries()) {
      if (!this.app.showAbove && li > this.model.level) continue;
      const root = new THREE.Group();
      root.position.y = levelElevation(all, li);
      this.root.add(root);


      // Floors, one per detected room. Above the ground they are slabs, open over the stairs below.
      const stairs = li ? all.levels[li - 1].items.filter((it) => it.type === 'stair') : [];
      for (const r of findRooms(d.walls)) {
        const shape = new THREE.Shape(r.poly.map((p) => new THREE.Vector2(p.x, p.y)));
        for (const st of stairs) {
          if (!inside(st, r.poly)) continue;
          const c = Math.cos((st.rot * Math.PI) / 180), s = Math.sin((st.rot * Math.PI) / 180);
          const hw = st.w / 2 + 0.05, hd = st.d / 2 + 0.05;
          const corners = [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => new THREE.Vector2(st.x + x * c - y * s, st.y + x * s + y * c));
          if (corners.every((q) => inside(q, r.poly))) shape.holes.push(new THREE.Path(corners));
        }
        const geo = li
          ? new THREE.ExtrudeGeometry(shape, { depth: SLAB, bevelEnabled: false }).rotateX(Math.PI / 2)
          : new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
        const floor = new THREE.Mesh(geo, this.floorMat);
        floor.castShadow = li > 0;
        floor.position.y = 0.012;
        floor.userData.layer = 'FLOORS';
        floor.receiveShadow = true;
        root.add(floor);
      }

      for (const w of d.walls) {
        const f = wallFrame(w);
        if (f.L < 0.01) continue;
        const g = new THREE.Group();
        g.userData.sel = { kind: 'wall', id: w.id, level: li };
        g.position.set(w.a.x, 0, w.a.y);
        g.rotation.y = -f.ang; // local +x runs along the wall, local +z is the plan normal
        root.add(g);
        const [ea, eb] = wallExtensions(w, d.walls);
        this.layer = 'WALLS';
        const H = w.height, T = w.thickness;
        const piece = (x0, x1, y0, y1) => {
          const m = this.box(g, x1 - x0, y1 - y0, T, (x0 + x1) / 2, (y0 + y1) / 2, 0, wallMat);
          if (m) {
            m.userData.wallPiece = true;
            if (y1 >= H - 1e-6) m.material = [wallMat, wallMat, this.capMat, wallMat, wallMat, wallMat]; // +y face is the cut top
          }
        };
        const holes = [];

        const ops = d.openings.filter((o) => o.wall === w.id)
          .map((o) => ({ o, sp: openingSpan(o, w) }))
          .sort((a, b) => a.sp.x0 - b.sp.x0);
        let cursor = -ea;
        for (const { o, sp } of ops) {
          const x0 = Math.max(sp.x0, cursor);
          if (sp.x1 <= x0) continue; // fully overlapped by the previous opening
          const bottom = o.type === 'window' ? Math.min(o.sill, H - 0.1) : 0;
          const top = Math.min(bottom + o.height, H);
          piece(cursor, x0, 0, H);
          piece(x0, sp.x1, 0, bottom);
          piece(x0, sp.x1, top, H);
          holes.push({ x0, x1: sp.x1, y0: bottom, y1: top });
          this.layer = o.type === 'door' ? 'DOORS' : 'WINDOWS';
          if (o.type === 'door') this.buildDoor(g, o, x0, sp.x1, top, T);
          else this.buildWindow(g, x0, sp.x1, bottom, top, T);
          this.layer = 'WALLS';
          cursor = sp.x1;
        }
        piece(cursor, f.L + eb, 0, H);
        if (li) this.box(g, f.L + ea + eb, SLAB, T, (f.L + eb - ea) / 2, -SLAB / 2, 0, wallMat); // faces the edge of the floor slab
        // Used by the elevation/section generator to draw each wall side as one face.
        g.userData.wallFaces = { x0: -ea, x1: f.L + eb, H, T, holes };
      }

      for (const it of d.items) {
        const g = new THREE.Group();
        g.userData.sel = { kind: 'item', id: it.id, level: li };
        g.position.set(it.x, it.z || 0, it.y);
        const def = CATALOG[it.type];
        const proxies = [];
        g.rotation.y = (-it.rot * Math.PI) / 180;
        this.layer = it.type === 'stair' ? 'STAIRS' : 'FURNITURE';
        if (def?.roof) { this.buildRoof(g, def.roof, it); root.add(g); continue; }
        for (const p of itemParts(it)) {
          const material = this.mat(p.c, p.op);
          let mesh;
          if (p.s === 'box') {
            mesh = this.box(g, p.w, p.h, p.d, p.x, p.z + p.h / 2, p.y, material, !p.op);
          } else if (p.s === 'cyl') {
            mesh = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.h, 28), material);
            mesh.position.set(p.x, p.z + p.h / 2, p.y);
            g.add(mesh);
          } else {
            mesh = new THREE.Mesh(new THREE.SphereGeometry(p.r, 20, 14), material);
            mesh.position.set(p.x, p.z + p.r, p.y);
            g.add(mesh);
          }
          if (mesh) { mesh.userData.layer = this.layer; mesh.castShadow = !p.op; mesh.receiveShadow = true; proxies.push(mesh); }
        }
        root.add(g);
        if (def?.model) {
          // Swap the placeholder box for the real model when it arrives. The box stays (hidden) as the
          // item's stand-in for elevation and section drawings.
          for (const m of proxies) m.visible = false;
          loadModel(def.model).then(({ object, size }) => {
            if (build !== this.buildId) return; // the scene was rebuilt meanwhile
            const c = object.clone();
            c.scale.set(it.w / size.x, it.h / size.y, it.d / size.z);
            c.traverse((o) => { if (o.isMesh) o.userData.layer = 'FURNITURE'; });
            g.add(c);
            this.selKey = null; // redraw the selection outline around the real model
            this.needsRender = true;
          }).catch(() => { for (const m of proxies) m.visible = true; });
        }
      }
    }

    // With nothing to shade the occlusion pass only produces artefacts.
    if (this.ao) this.ao.enabled = all.levels.some((l) => l.walls.length || l.items.length);
    this.updateSun();
    if (!this.framed && all.levels.some((l) => l.walls.length || l.items.length)) { this.resize(); this.frameView('iso'); this.framed = true; }
  }

  /** A roof as surfaces: slopes, the triangles closing a gable, and a slab that sits on the walls. */
  buildRoof(g, kind, it) {
    const { eave, ridge } = roofLines(kind, it.w, it.d);
    const h = it.h;
    const V = ([x, y], up = 0) => [x, up, y];
    const [e0, e1, e2, e3] = eave; // back-left, back-right, front-right, front-left
    const [r0, r1] = ridge;
    const tris = [], polys = []; // polys: the same surfaces as outlines, for elevation drawings
    const quad = (a, b, c, d) => { tris.push(a, b, c, a, c, d); polys.push([a, b, c, d]); };
    const tri = (a, b, c) => { tris.push(a, b, c); polys.push([a, b, c]); };
    if (kind === 'gable') {
      quad(V(e0), V(r0, h), V(r1, h), V(e3));
      quad(V(e1), V(e2), V(r1, h), V(r0, h));
    } else if (ridge[0][1] === ridge[1][1]) { // ridge runs across
      quad(V(e0), V(e1), V(r1, h), V(r0, h));
      quad(V(e3), V(r0, h), V(r1, h), V(e2));
      tri(V(e0), V(r0, h), V(e3)); tri(V(e1), V(e2), V(r1, h));
    } else {
      quad(V(e0), V(r0, h), V(r1, h), V(e3));
      quad(V(e1), V(e2), V(r1, h), V(r0, h));
      tri(V(e0), V(e1), V(r0, h)); tri(V(e3), V(r1, h), V(e2));
    }
    const mesh = (list, outline, material) => {
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(list.flat(), 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, material);
      m.userData.layer = 'ROOF';
      m.userData.polys = outline;
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    };
    mesh(tris, polys, this.roofMat ??= new THREE.MeshStandardMaterial({ color: '#8a5140', roughness: 0.85, side: THREE.DoubleSide }));
    if (kind === 'gable') {
      // Gable ends stand on the walls, set back from the edge of the roof.
      const y = it.d / 2, k = (it.w / 2) / (it.w / 2 + EAVE);
      const end = (s) => [[-it.w / 2, 0, s * y], [it.w / 2, 0, s * y], [0, h * k, s * y]];
      mesh([...end(1), ...end(-1)], [end(1), end(-1)], this.gableMat ??= new THREE.MeshStandardMaterial({ color: '#f1eee8', roughness: 0.8, side: THREE.DoubleSide }));
    }
    // Soffit and fascia: closes the gap above the walls and carries the eaves.
    this.layer = 'ROOF';
    this.box(g, it.w + 2 * EAVE, SLAB, it.d + 2 * EAVE, 0, -SLAB / 2, 0, this.mat('#e9e6df'));
  }

  buildDoor(g, o, x0, x1, top, T) {
    const frame = this.mat('#8a6a4c');
    const leafMat = this.mat('#c79a6b');
    const depth = T + 0.03;
    this.box(g, FRAME, top, depth, x0 + FRAME / 2, top / 2, 0, frame);
    this.box(g, FRAME, top, depth, x1 - FRAME / 2, top / 2, 0, frame);
    this.box(g, x1 - x0 - 2 * FRAME, FRAME, depth, (x0 + x1) / 2, top - FRAME / 2, 0, frame);

    const dir = o.flip ? -1 : 1;
    const s = o.swing ? 1 : -1;
    const lw = x1 - x0 - 2 * FRAME, lh = top - FRAME - 0.01;
    const pivot = new THREE.Group();
    pivot.position.set(o.flip ? x1 - FRAME : x0 + FRAME, 0, s * (T / 2 - 0.02));
    pivot.rotation.y = (-s * dir * (o.open ?? 0) * Math.PI) / 180;
    g.add(pivot);
    this.box(pivot, lw, lh, 0.04, (dir * lw) / 2, lh / 2 + 0.005, 0, leafMat);
    const steel = this.mat('#9aa0a8');
    for (const side of [-1, 1]) {
      this.box(pivot, 0.12, 0.02, 0.02, dir * (lw - 0.1), 1.0, side * 0.05, steel);
      this.box(pivot, 0.02, 0.02, 0.05, dir * (lw - 0.05), 1.0, side * 0.035, steel);
    }
  }

  buildWindow(g, x0, x1, bottom, top, T) {
    const frame = this.mat('#fafafa');
    const depth = Math.min(T, 0.1);
    const w = x1 - x0, h = top - bottom, cx = (x0 + x1) / 2;
    this.box(g, w, FRAME, depth, cx, bottom + FRAME / 2, 0, frame);
    this.box(g, w, FRAME, depth, cx, top - FRAME / 2, 0, frame);
    this.box(g, FRAME, h - 2 * FRAME, depth, x0 + FRAME / 2, bottom + h / 2, 0, frame);
    this.box(g, FRAME, h - 2 * FRAME, depth, x1 - FRAME / 2, bottom + h / 2, 0, frame);
    const panes = Math.max(1, Math.round(w / 0.9));
    for (let i = 1; i < panes; i++) {
      this.box(g, FRAME * 0.8, h - 2 * FRAME, depth, x0 + (w * i) / panes, bottom + h / 2, 0, frame);
    }
    this.box(g, w - 2 * FRAME, h - 2 * FRAME, 0.012, cx, bottom + h / 2, 0, this.glassMat, false);
    this.box(g, w + 0.08, 0.03, T + 0.08, cx, bottom - 0.015, 0, frame); // sill board
  }

  bounds() {
    const b = new THREE.Box3();
    const all = this.model.data;
    for (const [li, l] of all.levels.entries()) {
      if (!this.app.showAbove && li > this.model.level) continue;
      const z = levelElevation(all, li);
      for (const w of l.walls) {
        b.expandByPoint(new THREE.Vector3(w.a.x, z, w.a.y));
        b.expandByPoint(new THREE.Vector3(w.b.x, z + w.height, w.b.y));
      }
      for (const it of l.items) {
        const r = Math.hypot(it.w, it.d) / 2 * (CATALOG[it.type]?.roof ? 1 : 0);
        b.expandByPoint(new THREE.Vector3(it.x - r, z, it.y - r));
        b.expandByPoint(new THREE.Vector3(it.x + r, z + (it.z || 0) + it.h, it.y + r));
      }
    }
    if (b.isEmpty()) b.set(new THREE.Vector3(0, 0, 0), new THREE.Vector3(10, 2.7, 8));
    return b;
  }

  updateSun() {
    const b = this.bounds();
    const c = b.getCenter(new THREE.Vector3());
    const r = Math.max(8, b.getSize(new THREE.Vector3()).length() * 0.6);
    this.sun.position.set(c.x - r * 0.7, r * 1.5, c.z + r * 0.9);
    this.sun.target.position.set(c.x, 0, c.z);
    const cam = this.sun.shadow.camera;
    cam.left = -r; cam.right = r; cam.top = r; cam.bottom = -r;
    cam.near = 0.5; cam.far = r * 4;
    cam.updateProjectionMatrix();
  }

  /** Move the camera to a preset looking at the whole building. */
  frameView(kind) {
    this.lastView = kind;
    this.userMoved = false;
    const b = this.bounds();
    const c = b.getCenter(new THREE.Vector3());
    // Distance at which the bounding sphere fits both the vertical and horizontal field of view.
    const radius = Math.max(b.getSize(new THREE.Vector3()).length() / 2, 3);
    const vfov = (this.camera.fov * Math.PI) / 360;
    const hfov = Math.atan(Math.tan(vfov) * this.camera.aspect);
    const dist = (radius / Math.sin(Math.min(vfov, hfov))) * 1.16;
    const dir = kind === 'top' ? new THREE.Vector3(0, 1, 0.001)
      : kind === 'front' ? new THREE.Vector3(0, 0.25, 1)
      : new THREE.Vector3(0.5, 0.85, 0.85);
    this.controls.target.set(c.x, 0.6, c.z);
    this.camera.position.copy(this.controls.target).addScaledVector(dir.normalize(), dist);
    this.controls.update();
  }

  /**
   * Render the current camera to an image at a chosen size (0 = on-screen size).
   * The renderer is resized for one frame, with a sharper shadow map, then restored.
   */
  renderImage(width = 0, type = 'image/png') {
    if (!width) return this.snapshot(type).url;
    const r = this.renderer;
    const height = Math.round((width * 9) / 16);
    const size = r.getSize(new THREE.Vector2());
    const ratio = r.getPixelRatio();
    const aspect = this.camera.aspect;
    const shadow = this.sun.shadow;
    const setShadow = (n) => { shadow.mapSize.set(n, n); shadow.map?.dispose(); shadow.map = null; };
    if (this.dirty) { this.rebuild(); this.dirty = false; }
    try {
      r.setPixelRatio(1);
      r.setSize(width, height, false);
      this.composer?.setPixelRatio(1);
      this.composer?.setSize(width, height);
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      setShadow(4096);
      this.draw();
      return r.domElement.toDataURL(type, 0.92);
    } finally {
      setShadow(2048);
      r.setPixelRatio(ratio);
      r.setSize(size.x, size.y, false);
      this.composer?.setPixelRatio(ratio);
      this.composer?.setSize(size.x, size.y);
      this.camera.aspect = aspect;
      this.camera.updateProjectionMatrix();
      this.draw();
    }
  }

  /** Make sure the scene matches the model (it normally rebuilds lazily, once per frame). */
  ensureBuilt() {
    if (this.dirty) { this.rebuild(); this.dirty = false; }
    return this.root;
  }

  /** Fit the whole building in view without changing the viewing direction. */
  zoomExtents() {
    const b = this.bounds();
    const c = b.getCenter(new THREE.Vector3());
    const radius = Math.max(b.getSize(new THREE.Vector3()).length() / 2, 3);
    const vfov = (this.camera.fov * Math.PI) / 360;
    const hfov = Math.atan(Math.tan(vfov) * this.camera.aspect);
    const dir = this.camera.position.clone().sub(this.controls.target).normalize();
    this.controls.target.set(c.x, 0.6, c.z);
    this.camera.position.copy(this.controls.target).addScaledVector(dir, (radius / Math.sin(Math.min(vfov, hfov))) * 1.02);
    this.controls.update();
  }

  snapshot(type = 'image/png') {
    if (this.dirty) { this.rebuild(); this.dirty = false; }
    this.draw();
    const el = this.renderer.domElement;
    return { url: el.toDataURL(type, 0.92), aspect: el.width / Math.max(1, el.height) };
  }
}

/** Procedural timber floor so rooms do not look flat. One tile covers 2 m. */
function plankTexture() {
  const c = document.createElement('canvas');
  c.width = c.height = 512;
  const g = c.getContext('2d');
  const rows = 10, rh = 512 / rows;
  let seed = 7;
  const rnd = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let r = 0; r < rows; r++) {
    let x = -rnd() * 300;
    while (x < 512) {
      const len = 220 + rnd() * 200;
      const l = 62 + rnd() * 10;
      g.fillStyle = `hsl(${28 + rnd() * 6}, 38%, ${l}%)`;
      g.fillRect(x, r * rh, len, rh);
      g.fillStyle = 'rgba(60,35,15,0.35)';
      g.fillRect(x, r * rh, 1.5, rh);
      x += len;
    }
    g.fillStyle = 'rgba(60,35,15,0.35)';
    g.fillRect(0, r * rh, 512, 1.5);
  }
  const t = new THREE.CanvasTexture(c);
  t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.repeat.set(0.5, 0.5);
  t.colorSpace = THREE.SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}
