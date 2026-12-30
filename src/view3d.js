// 3D view: rebuilds a three.js scene from the plan whenever the model changes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { wallFrame, wallExtensions, openingSpan, findRooms, projectOnWall } from './geometry.js';
import { CATALOG, itemParts, roofShape, stairGuard, COVERINGS, EAVE } from './catalog.js';
import { SLAB, levelElevation } from './model.js';
import { loadModel } from './models3d.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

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
    sun.shadow.normalBias = 0.05;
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
    renderer.setAnimationLoop(() => this.frame());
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

  /** Draw one frame. */
  draw() {
    this.needsRender = false;
    // Haze starts beyond the model however far the camera has pulled back.
    const dist = this.camera.position.distanceTo(this.controls.target);
    this.scene.fog.near = Math.max(30, dist * 1.3);
    this.scene.fog.far = Math.max(95, dist * 3.6);
    this.renderer.render(this.scene, this.camera);
    this.onDraw?.();
  }

  resize() {
    const w = this.container.clientWidth, h = this.container.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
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

  mat(color, opacity, metal = 0) {
    const key = color + (opacity ?? '') + (metal ? 'm' + metal : '');
    if (!this.materials.has(key)) {
      this.materials.set(key, new THREE.MeshStandardMaterial({
        color, roughness: metal ? 0.35 : 0.8, metalness: metal, ...(opacity ? { transparent: true, opacity, roughness: 0.1 } : {}),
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
      // Floor openings cut their own storey; stairs cut the one above, unless an opening already covers them.
      const rect = (st) => {
        const c = Math.cos((st.rot * Math.PI) / 180), s = Math.sin((st.rot * Math.PI) / 180);
        const m = CATALOG[st.type]?.hole ? 0 : 0.05, hw = st.w / 2 + m, hd = st.d / 2 + m;
        return [[-hw, -hd], [hw, -hd], [hw, hd], [-hw, hd]].map(([x, y]) => new THREE.Vector2(st.x + x * c - y * s, st.y + x * s + y * c));
      };
      const voids = d.items.filter((it) => CATALOG[it.type]?.hole).map(rect);
      const stairs = (li ? all.levels[li - 1].items.filter((it) => CATALOG[it.type]?.stair && !it.z) : []).map(rect)
        .filter((q) => !voids.some((v) => q.some((pt) => inside(pt, v))));
      const cuts = [...voids, ...stairs];
      for (const r of findRooms(d.walls)) {
        const shape = new THREE.Shape(r.poly.map((p) => new THREE.Vector2(p.x, p.y)));
        for (const corners of cuts) if (corners.every((q) => inside(q, r.poly))) shape.holes.push(new THREE.Path(corners));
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

      // A balustrade round each stair opening, left open where the stair arrives.
      if (li) {
        for (const st of all.levels[li - 1].items) {
          if (!CATALOG[st.type]?.stair || st.z || st.guard === false) continue;
          const corners = rect(st);
          if (voids.some((v) => corners.some((pt) => inside(pt, v))) || !findRooms(d.walls).some((r) => corners.every((q) => inside(q, r.poly)))) continue;
          const c = Math.cos((st.rot * Math.PI) / 180), sn = Math.sin((st.rot * Math.PI) / 180);
          // Sides that run along a wall of this storey need no balustrade.
          const walled = (x, y) => { const q = { x: st.x + x * c - y * sn, y: st.y + x * sn + y * c }; return d.walls.some((w) => projectOnWall(q, w).dist < w.thickness / 2 + 0.2); };
          const g = new THREE.Group();
          g.position.set(st.x, 0.012, st.y);
          g.rotation.y = (-st.rot * Math.PI) / 180;
          this.layer = 'STAIRS';
          for (const p of stairGuard(st, walled)) this.addPart(g, p);
          root.add(g);
        }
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
        const wallMat = this.mat(w.color ?? '#f1eee8');
        const cap = w.color || H < 2 ? wallMat : this.capMat; // low and finished walls are capped in their own colour
        const piece = (x0, x1, y0, y1) => {
          const m = this.box(g, x1 - x0, y1 - y0, T, (x0 + x1) / 2, (y0 + y1) / 2, 0, wallMat);
          if (m) {
            m.userData.wallPiece = true;
            if (y1 >= H - 1e-6) m.material = [wallMat, wallMat, cap, wallMat, wallMat, wallMat]; // +y face is the cut top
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
          else this.buildWindow(g, x0, sp.x1, bottom, top, T, o.color);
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
        // Paving, lawns and planting are left out of elevations and sections.
        g.userData.site = !!CATALOG[it.type]?.flat || ['Garden & outdoor', 'Rugs & plants'].includes(CATALOG[it.type]?.cat);
        g.position.set(it.x, CATALOG[it.type]?.ground ? -0.015 : it.z || 0, it.y);
        const def = CATALOG[it.type];
        const proxies = [];
        g.rotation.y = (-it.rot * Math.PI) / 180;
        this.layer = def?.stair ? 'STAIRS' : 'FURNITURE';
        if (def?.roof) { this.buildRoof(g, def.roof, it); root.add(g); continue; }
        if (def?.hole) continue; // an opening has nothing to show in 3D
        for (const p of itemParts(it)) {
          const mesh = this.addPart(g, p);
          if (mesh) proxies.push(mesh);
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

    this.updateSun();
    if (!this.framed && all.levels.some((l) => l.walls.length || l.items.length)) { this.resize(); this.frameView('iso'); this.framed = true; }
  }

  /** Build one catalogue part (box, cylinder, sphere, handrail or glass pane) inside a group. */
  addPart(g, p) {
    const material = this.mat(p.c, p.op, p.m);
    let mesh;
    if (p.s === 'box') {
      mesh = this.box(g, p.w, p.h, p.d, p.x, p.z + p.h / 2, p.y, material, !p.op);
      if (mesh && p.a != null) mesh.rotation.y = -p.a;
    } else if (p.s === 'pane') {
      // A pane of glass standing under the handrail.
      const v = p.pts.map(([x, y, z]) => [x, z, y]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([v[0], v[1], v[2], v[0], v[2], v[3]].flat(), 3));
      geo.computeVertexNormals();
      this.paneMats ??= {};
      mesh = new THREE.Mesh(geo, this.paneMats[p.c] ??= new THREE.MeshStandardMaterial({ color: p.c, transparent: true, opacity: p.op, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
      g.add(mesh);
    } else if (p.s === 'rail') {
      // A handrail: one tube along the whole run, curved on a spiral.
      const pts = p.pts.map(([x, y, z]) => new THREE.Vector3(x, z, y));
      const curve = new THREE.CatmullRomCurve3(pts, false, 'catmullrom', p.smooth ? 0.5 : 0);
      mesh = new THREE.Mesh(new THREE.TubeGeometry(curve, pts.length * (p.smooth ? 6 : 4), p.r, 8), material);
      mesh.userData.polys = pts.slice(1).map((b2, k) => { const a2 = pts[k]; return [[a2.x, a2.y - p.r, a2.z], [b2.x, b2.y - p.r, b2.z], [b2.x, b2.y + p.r, b2.z], [a2.x, a2.y + p.r, a2.z]]; });
      g.add(mesh);
    } else if (p.s === 'cyl') {
      mesh = new THREE.Mesh(new THREE.CylinderGeometry(p.r, p.r, p.h, 28), material);
      mesh.position.set(p.x, p.z + p.h / 2, p.y);
      g.add(mesh);
    } else {
      mesh = new THREE.Mesh(new THREE.SphereGeometry(p.r, 20, 14), material);
      mesh.position.set(p.x, p.z + p.r, p.y);
      g.add(mesh);
    }
    if (mesh) { mesh.userData.layer = this.layer; mesh.castShadow = !p.op; mesh.receiveShadow = true; }
    return mesh;
  }

  /** A roof as surfaces: slopes, the triangles closing a gable, and a slab that sits on the walls. */
  buildRoof(g, kind, it) {
    const over = it.eave ?? EAVE;
    const shape = roofShape(kind, it.w, it.d, it.pitch, over);
    const V = ([x, y, up]) => [x, up, y];
    // Each surface as triangles for the mesh and as an outline for elevation drawings.
    const mesh = (faces, material) => {
      if (!faces.length) return;
      const polys = faces.map((f) => f.map(V)), tris = [];
      for (const f of polys) for (let n = 1; n < f.length - 1; n++) tris.push(f[0], f[n], f[n + 1]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, material);
      m.userData.layer = 'ROOF';
      m.userData.polys = polys;
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    };
    const cover = COVERINGS[it.cover] ?? COVERINGS.tile;
    const tile = it.color ?? cover[1], key = tile + cover[2] + cover[3];
    this.roofMats ??= {};
    mesh(shape.faces, this.roofMats[key] ??= new THREE.MeshStandardMaterial({ color: tile, roughness: cover[2], metalness: cover[3], side: THREE.DoubleSide }));
    // Gable ends and the like stand on the walls, set back from the edge of the roof.
    mesh(shape.walls, this.gableMat ??= new THREE.MeshStandardMaterial({ color: '#f1eee8', roughness: 0.8, side: THREE.DoubleSide }));
    // Soffit and fascia: closes the gap above the walls and carries the eaves.
    this.layer = 'ROOF';
    const soffit = this.mat(it.soffit ?? '#e9e6df');
    this.box(g, it.w + 2 * over, SLAB, it.d + 2 * over, 0, -SLAB / 2, 0, soffit);
    if (kind === 'flat') {
      // A parapet round the edge of the deck.
      const a = it.w / 2 + over, b = it.d / 2 + over, T = 0.2, H = 0.4;
      for (const s of [-1, 1]) {
        this.box(g, 2 * a, H, T, 0, H / 2, s * (b - T / 2), soffit);
        this.box(g, T, H, 2 * b - 2 * T, s * (a - T / 2), H / 2, 0, soffit);
      }
    }
  }

  buildDoor(g, o, x0, x1, top, T) {
    const frame = this.mat(o.color ?? '#8a6a4c');
    const leafMat = this.mat(o.color ?? '#c79a6b');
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
    if (o.glazed) {
      // A glazed door: stiles and rails round a pane, in leaves no wider than 1.1 m.
      const n = Math.max(1, Math.ceil(lw / 1.1)), w1 = lw / n, st = 0.07;
      for (let i = 0; i < n; i++) {
        const cx = dir * (i + 0.5) * w1;
        this.box(pivot, st, lh, 0.05, cx - (w1 - st) / 2, lh / 2, 0, frame);
        this.box(pivot, st, lh, 0.05, cx + (w1 - st) / 2, lh / 2, 0, frame);
        this.box(pivot, w1 - 2 * st, st, 0.05, cx, st / 2, 0, frame);
        this.box(pivot, w1 - 2 * st, st, 0.05, cx, lh - st / 2, 0, frame);
        this.box(pivot, w1 - 2 * st, lh - 2 * st, 0.012, cx, lh / 2, 0, this.glassMat, false);
      }
    } else this.box(pivot, lw, lh, 0.04, (dir * lw) / 2, lh / 2 + 0.005, 0, leafMat);
    const steel = this.mat('#9aa0a8');
    for (const side of [-1, 1]) {
      this.box(pivot, 0.12, 0.02, 0.02, dir * (lw - 0.1), 1.0, side * 0.05, steel);
      this.box(pivot, 0.02, 0.02, 0.05, dir * (lw - 0.05), 1.0, side * 0.035, steel);
    }
  }

  buildWindow(g, x0, x1, bottom, top, T, color) {
    const frame = this.mat(color ?? '#fafafa');
    const depth = Math.min(T, 0.1);
    const w = x1 - x0, h = top - bottom, cx = (x0 + x1) / 2;
    this.box(g, w, FRAME, depth, cx, bottom + FRAME / 2, 0, frame);
    this.box(g, w, FRAME, depth, cx, top - FRAME / 2, 0, frame);
    this.box(g, FRAME, h - 2 * FRAME, depth, x0 + FRAME / 2, bottom + h / 2, 0, frame);
    this.box(g, FRAME, h - 2 * FRAME, depth, x1 - FRAME / 2, bottom + h / 2, 0, frame);
    const panes = Math.max(1, Math.round(w / (color ? 1.3 : 0.9)));
    for (let i = 1; i < panes; i++) {
      this.box(g, FRAME * 0.8, h - 2 * FRAME, depth, x0 + (w * i) / panes, bottom + h / 2, 0, frame);
    }
    this.box(g, w - 2 * FRAME, h - 2 * FRAME, 0.012, cx, bottom + h / 2, 0, this.glassMat, false);
    if (bottom > 0.2) this.box(g, w + 0.08, 0.03, T + 0.08, cx, bottom - 0.015, 0, frame); // sill board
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

  /** Look at the whole model from a direction (x right, y up, z towards the front). */
  lookFrom(dir) {
    this.userMoved = true;
    const b = this.bounds();
    const c = b.getCenter(new THREE.Vector3());
    const radius = Math.max(b.getSize(new THREE.Vector3()).length() / 2, 3);
    const vfov = (this.camera.fov * Math.PI) / 360;
    const hfov = Math.atan(Math.tan(vfov) * this.camera.aspect);
    const v = new THREE.Vector3(...dir).normalize();
    const level = Math.abs(v.y) < 0.01, down = v.y > 0.999;
    // Elevations look at the middle of the building's height; straight down needs a hair of tilt for the controls.
    this.controls.target.set(c.x, level ? c.y : 0.6, c.z);
    if (down) v.set(0, 1, 0.001).normalize();
    this.camera.position.copy(this.controls.target).addScaledVector(v, (radius / Math.sin(Math.min(vfov, hfov))) * 1.08);
    this.controls.update();
    this.needsRender = true;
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
      this.camera.aspect = width / height;
      this.camera.updateProjectionMatrix();
      setShadow(4096);
      this.draw();
      return r.domElement.toDataURL(type, 0.92);
    } finally {
      setShadow(2048);
      r.setPixelRatio(ratio);
      r.setSize(size.x, size.y, false);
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
