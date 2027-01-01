// 3D view: rebuilds a three.js scene from the plan whenever the model changes.
import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { wallFrame, wallExtensions, openingSpan, findRooms, projectOnWall, wallSides, roomFloor } from './geometry.js';
import { surface } from './textures.js';
import { mergeModelRoofs } from './roofmerge.js';
import { CATALOG, itemParts, roofShape, stairGuard, COVERINGS, FINISHES, FLOORS, BAY, EAVE, roofThick, DOORS } from './catalog.js';
import { SLAB, levelElevation, roofHost } from './model.js';
import { loadModel } from './models3d.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';

const FRAME = 0.05; // door / window frame section

// The usual daylight, and the light for each time of day the render brief offers.
const DAY = { sun: '#fff4e0', power: 2.6, fill: 1.0, sky: ['#d5e3f3', '#eceff2', '#eceeed'] };
const LIGHTS = {
  sunrise: { alt: 9, sun: '#ffbf80', power: 2.6, fill: 0.7, tint: '#dfe6ff', sky: ['#a9c3e6', '#f6d9bf', '#f3dccb'] },
  morning: { alt: 30, sun: '#fff0d6', power: 2.7, fill: 0.9, sky: ['#c3d9f2', '#e9eef3', '#e9ecec'] },
  midday: { alt: 62, sun: '#ffffff', power: 2.9, fill: 1.0, sky: ['#bcd6f5', '#e6eef6', '#e8ebeb'] },
  golden: { alt: 8, sun: '#ffa95e', power: 2.6, fill: 0.65, tint: '#ffe9d6', sky: ['#9fb9dc', '#f7cfa4', '#f0d3b8'] },
  dusk: { alt: 14, sun: '#8ea0cf', power: 0.7, fill: 0.5, tint: '#b9c6ee', sky: ['#243357', '#8a7fa3', '#c9a08e'] },
  night: { alt: 40, sun: '#9db2e3', power: 0.35, fill: 0.22, tint: '#aebcf0', sky: ['#070c1c', '#141d36', '#1d2740'] },
  overcast: { alt: 65, sun: '#ffffff', power: 0.9, fill: 1.35, sky: ['#c6cbd1', '#dcdfe2', '#dddfe0'] },
};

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
    this.paintSky = (top, mid, low) => {
      const grad = sg.createLinearGradient(0, 0, 0, 256);
      grad.addColorStop(0, top); grad.addColorStop(0.5, mid); grad.addColorStop(1, low);
      sg.fillStyle = grad; sg.fillRect(0, 0, 4, 256);
      if (scene.background) scene.background.needsUpdate = true;
      scene.fog?.color.set(low);
    };
    this.paintSky(...DAY.sky);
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
    // The eye-level view looks up a little, past that limit; orbiting by hand puts the limit back.
    this.controls.addEventListener('start', () => { this.controls.maxPolarAngle = Math.PI / 2 - 0.03; });
    this.controls.minDistance = 1.5;
    this.controls.maxDistance = 120;

    // Light from all around (a neutral studio environment) so surfaces facing away from the sun
    // are not flat, with a weaker sky light on top.
    const pmrem = new THREE.PMREMGenerator(renderer);
    scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    scene.environmentIntensity = 0.12;
    pmrem.dispose();
    this.hemi = new THREE.HemisphereLight("#ffffff", "#8a8f80", 1.0);
    scene.add(this.hemi);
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
    this.lastHit = null;
    const r = this.renderer.domElement.getBoundingClientRect();
    const ray = new THREE.Raycaster();
    ray.setFromCamera(new THREE.Vector2(((clientX - r.left) / r.width) * 2 - 1, -((clientY - r.top) / r.height) * 2 + 1), this.camera);
    for (const hit of ray.intersectObject(this.root, true)) {
      let sel = null, shown = true;
      for (let o = hit.object; o && o !== this.root; o = o.parent) { shown &&= o.visible; sel ??= o.userData.sel; }
      if (shown) this.lastHit = hit.point;   // where the click landed, for tools that work on a place rather than a thing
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

  /** A material showing a surface pattern in a colour; its texture repeats every `userData.tile` metres. */
  surfaceMat(pattern, colour, rough = 0.9, metal = 0) {
    const key = 's' + pattern + colour + rough + metal;
    if (!this.materials.has(key)) {
      const s = surface(pattern, colour);
      const m = new THREE.MeshStandardMaterial({ color: s ? '#ffffff' : colour, map: s?.map ?? null, roughness: rough, metalness: metal, side: THREE.DoubleSide });
      m.userData.tile = s?.size ?? [1, 1];
      m.userData.colour = colour;
      this.materials.set(key, m);
    }
    return this.materials.get(key);
  }

  /** Lay a box's side faces out in metres, so a pattern keeps its real size whatever the box's. */
  tileUV(mesh, [tw, th]) {
    const pos = mesh.geometry.attributes.position, uv = mesh.geometry.attributes.uv;
    for (let i = 0; i < 8; i++) uv.setXY(i, pos.getZ(i) / tw, (pos.getY(i) + mesh.position.y) / th);                                   // the two ends
    for (let i = 16; i < 24; i++) uv.setXY(i, (pos.getX(i) + mesh.position.x) / tw, (pos.getY(i) + mesh.position.y) / th);          // the two long faces
    uv.needsUpdate = true;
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
      const rooms = findRooms(d.walls);
      for (const r of rooms) {
        const shape = new THREE.Shape(r.poly.map((p) => new THREE.Vector2(p.x, p.y)));
        for (const corners of cuts) if (corners.every((q) => inside(q, r.poly))) shape.holes.push(new THREE.Path(corners));
        const geo = li
          ? new THREE.ExtrudeGeometry(shape, { depth: SLAB, bevelEnabled: false }).rotateX(Math.PI / 2)
          : new THREE.ShapeGeometry(shape).rotateX(Math.PI / 2);
        // A room with a floor finish is laid out in metres, like the wall finishes.
        const fin = roomFloor(r, d.floors), F = fin && FLOORS[fin.finish];
        const mat = F ? this.surfaceMat(F[2], fin.color ?? F[1], F[3]) : this.floorMat;
        if (F) { const uv = geo.attributes.uv, [tw, th] = mat.userData.tile; for (let n = 0; n < uv.count; n++) uv.setXY(n, uv.getX(n) / tw, uv.getY(n) / th); }
        const floor = new THREE.Mesh(geo, mat);
        floor.castShadow = li > 0;
        floor.position.y = 0.012;
        floor.userData.layer = 'FLOORS';
        // For drawings: the slab's outline and the openings cut in it, so a section shows it cut and shows its holes.
        if (li) floor.userData.slab = { loops: [r.poly.map((p) => [p.x, p.y]), ...shape.holes.map((h) => h.getPoints().map((p) => [p.x, p.y]))], depth: SLAB };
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
        // A finish covers the faces that look outdoors (and the wall's ends, which show at corners).
        const sides = wallSides(w, rooms);
        const fin = FINISHES[w.finish] && (sides.plus || sides.minus) ? this.surfaceMat(FINISHES[w.finish][2], w.outColor ?? FINISHES[w.finish][1]) : null;
        const plain = !fin && w.outColor && (sides.plus || sides.minus) ? this.mat(w.outColor) : null;
        const outer = fin ?? plain;
        // At a corner one wall's end lies in the plane of the other's face: the end is drawn a hair behind, so the two patterns do not flicker.
        const endMat = outer ? (outer.userData.behind ??= Object.assign(outer.clone(), { polygonOffset: true, polygonOffsetFactor: 1, polygonOffsetUnits: 4 })) : wallMat;
        const faceMats = (top, endA = true, endB = true) => [endB ? endMat : this.noMat, endA ? endMat : this.noMat, top ? cap : wallMat, wallMat, outer && sides.plus ? outer : wallMat, outer && sides.minus ? outer : wallMat];
        const piece = (x0, x1, y0, y1) => {
          const m = this.box(g, x1 - x0, y1 - y0, T, (x0 + x1) / 2, (y0 + y1) / 2, 0, wallMat);
          if (m) {
            m.userData.wallPiece = true;
            // +y face is the cut top. On a finished wall only the wall's real ends are drawn: the ends of
            // pieces beside an opening would flicker against their neighbours (the jambs are lined below).
            if (outer || y1 >= H - 1e-6) m.material = faceMats(y1 >= H - 1e-6, !outer || x0 <= -ea + 1e-6, !outer || x1 >= f.L + eb - 1e-6);
            if (fin) this.tileUV(m, fin.userData.tile);
          }
        };
        const holes = [];

        const ops = d.openings.filter((o) => o.wall === w.id)
          .map((o) => ({ o, sp: openingSpan(o, w) }))
          .sort((a, b) => a.sp.x0 - b.sp.x0);
        let cursor = -ea;
        // The side of the wall that faces a room, when the other faces outdoors.
        const inner = outer && sides.plus !== sides.minus ? (sides.plus ? -1 : 1) : 0;
        this.noMat ??= new THREE.MeshBasicMaterial({ visible: false });
        for (const [k, { o, sp }] of ops.entries()) {
          const x0 = Math.max(sp.x0, cursor);
          if (sp.x1 <= x0) continue; // fully overlapped by the previous opening
          const bottom = o.type === 'window' ? Math.min(o.sill, H - 0.1) : 0;
          const top = Math.min(bottom + o.height, H);
          piece(cursor, x0, 0, H);
          // The pieces under and over the opening lap a little into the solid wall beside them:
          // pieces that only touch leave hairline cracks along the jambs.
          const la = x0 - cursor > 0.01 ? 0.004 : 0, lb = (ops[k + 1] ? Math.max(ops[k + 1].sp.x0, sp.x1) : f.L + eb) - sp.x1 > 0.01 ? 0.004 : 0;
          piece(x0 - la, sp.x1 + lb, 0, bottom);
          piece(x0 - la, sp.x1 + lb, top, H);
          holes.push({ x0, x1: sp.x1, y0: bottom, y1: top });
          // The jambs of a finished wall: the finish returns on the outdoor half, the room's half keeps the inside colour.
          if (outer) for (const [x, s] of [[x0, 1], [sp.x1, -1]]) for (const z of inner ? [-1, 1] : [0]) {
            const m = this.box(g, 0.004, top - bottom, z ? T / 2 : T, x + s * 0.002, (bottom + top) / 2, (z * T) / 4, z === inner && z ? wallMat : outer, false);
            if (m) { m.userData.lining = true; if (fin && m.material === fin) this.tileUV(m, fin.userData.tile); }
          }
          this.layer = o.type === 'door' ? 'DOORS' : 'WINDOWS';
          if (o.type === 'door') this.buildDoor(g, o, x0, sp.x1, top, T);
          else this.buildWindow(g, x0, sp.x1, bottom, top, T, o, sides.out);
          this.layer = 'WALLS';
          cursor = sp.x1;
        }
        piece(cursor, f.L + eb, 0, H);
        if (li) { const m = this.box(g, f.L + ea + eb, SLAB, T, (f.L + eb - ea) / 2, -SLAB / 2, 0, wallMat); if (m && outer) { m.material = faceMats(false); if (fin) this.tileUV(m, fin.userData.tile); } } // faces the edge of the floor slab
        // Used by the elevation/section generator to draw each wall side as one face.
        const tone = outer ? w.outColor ?? FINISHES[w.finish]?.[1] : null; // what the outdoor faces are finished in
        g.userData.wallFaces = { x0: -ea, x1: f.L + eb, H, T, holes, tone: { 1: sides.plus ? tone : null, [-1]: sides.minus ? tone : null } };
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
        if (def?.onRoof && this.buildOnRoof(g, def.onRoof, it, li, all)) { root.add(g); continue; }
        if (def?.roof) { this.buildRoof(g, def.roof, it, levelElevation(all, li) + (it.z || 0)); root.add(g); continue; }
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
          this.loading = (this.loading ?? 0) + 1;
          loadModel(def.model).finally(() => { this.loading--; }).then(({ object, size }) => {
            if (build !== this.buildId) return; // the scene was rebuilt meanwhile
            const c = object.clone();
            c.scale.set(it.w / size.x, it.h / size.y, it.d / size.z);
            c.traverse((o) => { if (o.isMesh) o.userData.layer = 'FURNITURE'; });
            c.userData.libraryModel = true;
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
      if (mesh && p.step) mesh.userData.step = p.step;
    } else if (p.s === 'pane') {
      // A pane of glass standing under the handrail.
      const v = p.pts.map(([x, y, z]) => [x, z, y]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute([v[0], v[1], v[2], v[0], v[2], v[3]].flat(), 3));
      geo.computeVertexNormals();
      this.paneMats ??= {};
      mesh = new THREE.Mesh(geo, this.paneMats[p.c] ??= new THREE.MeshStandardMaterial({ color: p.c, transparent: true, opacity: p.op, roughness: 0.1, side: THREE.DoubleSide, depthWrite: false }));
      mesh.userData.polys = [v];   // drawings show the pane as a sheet of glass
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
  /**
   * A rooflight or a dormer: it takes its height and slope from the roof under its middle. Returns false
   * when there is no roof there (the object then shows as its plain block).
   */
  /** Resolves once the library models in the scene have arrived (or after ten seconds). */
  async modelsReady() {
    for (let i = 0; i < 100 && this.loading > 0; i++) await new Promise((r) => setTimeout(r, 100));
  }

  buildOnRoof(g, what, it, li, all) {
    const host = roofHost(all, li, it);
    if (!host) return false;
    const m = Math.hypot(host.gx, host.gy);
    if (what === 'dormer' && m < 0.05) return false;   // nothing to stand out of on a flat roof
    g.position.set(0, 0, 0); g.rotation.y = 0;
    this.layer = 'ROOF';
    const at = (x, y) => host.z + host.gx * (x - it.x) + host.gy * (y - it.y);   // the roof's surface, carried on as a plane
    // `outline` is what drawings show of the piece: the part of it standing above the roof.
    const hostPoly = host.poly.map((p) => [p.x, at(p.x, p.y), p.y]);
    const mesh = (quads, material, tile, outline = quads) => {
      const pos = [], uv = [];
      for (const q of quads) {
        // Laid out in metres: across along the quad's far edge, up along its first edge (the slope).
        const d3 = (a, b) => [b[0] - a[0], b[1] - a[1], b[2] - a[2]], unit = (v) => { const l = Math.hypot(...v) || 1; return v.map((k) => k / l); };
        const up = unit(d3(q[0], q[1])), across = unit(d3(q[0], q[q.length - 1])), dot = (a, b) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
        for (const k of q.length === 3 ? [0, 1, 2] : [0, 1, 2, 0, 2, 3]) { pos.push(q[k][0], q[k][2], q[k][1]); const r = d3(q[0], q[k]); uv.push(dot(r, across) / (tile?.[0] ?? 1), dot(r, up) / (tile?.[1] ?? 1)); }
      }
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, material);
      m.userData.layer = 'ROOF'; m.castShadow = true; m.receiveShadow = true;
      m.userData.polys = outline.map((q) => q.map((p) => [p[0], p[2], p[1]]));
      m.userData.onPoly = hostPoly;   // drawn after the slope it stands on
      g.add(m);
    };
    const side = (c) => new THREE.MeshStandardMaterial({ color: c, roughness: 0.7, side: THREE.DoubleSide });
    const frame = this.roofFrame ??= side('#4f565e'), wall = this.dormerWall ??= side('#f1eee8');
    if (what === 'light') {
      // A pane lying on the slope, in a dark frame that stands a little proud of the covering.
      const a = (it.rot * Math.PI) / 180, cs = Math.cos(a), sn = Math.sin(a);
      const rect = (w, d, up) => [[-w, -d], [w, -d], [w, d], [-w, d]].map(([x, y]) => { const X = it.x + x * cs - y * sn, Y = it.y + x * sn + y * cs; return [X, Y, at(X, Y) + up]; });
      const outer = rect(it.w / 2, it.d / 2, 0.06), low = rect(it.w / 2, it.d / 2, -0.05);
      mesh([outer, ...outer.map((p, i) => [low[i], low[(i + 1) % 4], outer[(i + 1) % 4], p])], frame);
      mesh([rect(it.w / 2 - 0.06, it.d / 2 - 0.06, 0.075)], this.glassMat);
      return true;
    }
    // A dormer faces down the slope, whichever way the object is turned.
    const f = [-host.gx / m, -host.gy / m], s = [-f[1], f[0]], W = it.w / 2, ov = 0.18, pitch = 0.62;
    const P = (along, across, z) => [it.x + f[0] * along + s[0] * across, it.y + f[1] * along + s[1] * across, z];
    const front = it.d / 2, zF = at(...P(front, 0, 0)), eave = zF + it.h * 0.62, ridge = eave + W * pitch;
    const back = (z) => front - Math.min(9, (z - zF) / m + 0.1);   // where the main roof has risen to height z
    // Front and cheeks, standing through the main roof (which hides what is below it).
    const b = back(eave), foot = zF - 0.5;
    mesh([
      [P(front, -W, foot), P(front, W, foot), P(front, W, eave), P(front, -W, eave)],
      [P(front, -W, foot), P(b, -W, foot), P(b, -W, eave), P(front, -W, eave)],
      [P(front, W, foot), P(b, W, foot), P(b, W, eave), P(front, W, eave)],
      [P(front, -W, eave), P(front, W, eave), P(front, 0, ridge)],
    ], wall, null, [
      [P(front, -W, zF), P(front, W, zF), P(front, W, eave), P(front, 0, ridge), P(front, -W, eave)],
      [P(front, -W, zF), P(b, -W, eave), P(front, -W, eave)],
      [P(front, W, zF), P(b, W, eave), P(front, W, eave)],
    ]);
    // Its own little gable roof, in the covering of the roof it stands on.
    const cover = COVERINGS[host.roof.cover] ?? COVERINGS.tile, tiles = this.surfaceMat(cover[4], host.roof.color ?? cover[1], cover[2], cover[3]);
    const lip = front + ov, low = eave - ov * pitch, far = back(ridge);
    mesh([-1, 1].map((k) => [P(lip, k * (W + ov), low), P(lip, 0, ridge), P(far, 0, ridge), P(far, k * (W + ov), low)]), tiles, tiles.userData.tile,
      [-1, 1].map((k) => [P(lip, k * (W + ov), low), P(lip, 0, ridge), P(far, 0, ridge), P(back(low), k * (W + ov), low)]));
    mesh([-1, 1].map((k) => [P(lip, k * (W + ov), low), P(lip, 0, ridge), P(lip, 0, ridge - 0.12), P(lip, k * (W + ov), low - 0.12)]), frame);
    // A window in the front.
    const ww = W * 0.72, sill = zF + Math.min(0.35, (eave - zF) * 0.3), head = eave - 0.12;
    mesh([[P(front + 0.02, -ww, sill), P(front + 0.02, ww, sill), P(front + 0.02, ww, head), P(front + 0.02, -ww, head)]], frame);
    mesh([[P(front + 0.035, -ww + 0.06, sill + 0.06), P(front + 0.035, -0.03, sill + 0.06), P(front + 0.035, -0.03, head - 0.06), P(front + 0.035, -ww + 0.06, head - 0.06)], [P(front + 0.035, 0.03, sill + 0.06), P(front + 0.035, ww - 0.06, sill + 0.06), P(front + 0.035, ww - 0.06, head - 0.06), P(front + 0.035, 0.03, head - 0.06)]], this.dormerGlass ??= new THREE.MeshStandardMaterial({ color: '#9fc6da', roughness: 0.1, metalness: 0.2, side: THREE.DoubleSide }));
    return true;
  }

  buildRoof(g, kind, it, height = 3) {
    const over = it.eave ?? EAVE;
    const shape = roofShape(kind, it.w, it.d, it.pitch, over, it.ends);
    // Where roofs overlap, each shows only the part above the others.
    const cut = mergeModelRoofs(this.model.data).get(it.id);
    const V = ([x, y, up]) => [x, up, y];
    // Each surface as triangles for the mesh and as an outline for elevation drawings.
    const mesh = (whole, material, faces = whole, shell = false) => {
      if (!faces.length) return;
      const polys = faces.map((f) => f.map(V)), tris = [];
      for (const f of polys) for (let n = 1; n < f.length - 1; n++) tris.push(f[0], f[n], f[n + 1]);
      const geo = new THREE.BufferGeometry();
      geo.setAttribute('position', new THREE.Float32BufferAttribute(tris.flat(), 3));
      // Lay each surface out in metres: across along the eaves, up along the slope.
      const [tw, th] = material.userData.tile ?? [1, 1], uvs = [], up = new THREE.Vector3(0, 1, 0);
      for (const f of polys) {
        // The surface's direction from all of its corners: a trimmed piece can start with three in a line.
        const n = new THREE.Vector3();
        f.forEach((p, i) => { const q = f[(i + 1) % f.length]; n.x += (p[1] - q[1]) * (p[2] + q[2]); n.y += (p[2] - q[2]) * (p[0] + q[0]); n.z += (p[0] - q[0]) * (p[1] + q[1]); });
        n.normalize();
        if (n.y < 0) n.negate();
        const u = n.y > 0.999 ? new THREE.Vector3(1, 0, 0) : up.clone().cross(n).normalize(), v = n.clone().cross(u);
        for (let k = 1; k < f.length - 1; k++) for (const q of [f[0], f[k], f[k + 1]]) { const P = new THREE.Vector3(...q); uvs.push(P.dot(u) / tw, P.dot(v) / th); }
      }
      geo.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
      geo.computeVertexNormals();
      const m = new THREE.Mesh(geo, material);
      m.userData.layer = 'ROOF';
      m.userData.polys = whole.map((f) => f.map(V));
      if (shell) m.userData.shell = polys;   // the surfaces as built (trimmed): a section cuts these   // drawings outline the untrimmed surface and hide the rest by depth
      m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    };
    const cover = COVERINGS[it.cover] ?? COVERINGS.tile;
    // The roof has thickness: the covering sits that much above the underside, with a fascia round the edge.
    const t = roofThick(it), lift = (fs) => fs.map((f) => f.map(([x, y, h]) => [x, y, h + t]));
    const shown = cut?.merged ? cut.faces : shape.faces;
    // Where the rooms of a taller storey stand in the way, every part of the roof stops at their walls.
    const clear = cut?.blocked ? (ps) => lift(cut.trim(ps.map((f) => f.map(([x, y, h]) => [x, y, h - t])))) : (ps) => ps;
    const slab = (x0, x1, y0, y1, h0, h1) => [
      [[x0, y0, h1], [x1, y0, h1], [x1, y1, h1], [x0, y1, h1]], [[x0, y0, h0], [x1, y0, h0], [x1, y1, h0], [x0, y1, h0]],
      [[x0, y0, h0], [x1, y0, h0], [x1, y0, h1], [x0, y0, h1]], [[x0, y1, h0], [x1, y1, h0], [x1, y1, h1], [x0, y1, h1]],
      [[x0, y0, h0], [x0, y1, h0], [x0, y1, h1], [x0, y0, h1]], [[x1, y0, h0], [x1, y1, h0], [x1, y1, h1], [x1, y0, h1]],
    ];
    // A flat four-cornered plate with thickness: top, bottom and sides.
    const slabOf = (pts, h0, h1) => [pts.map(([x, y]) => [x, y, h1]), pts.map(([x, y]) => [x, y, h0]), ...pts.map(([x, y], i) => { const [u, v] = pts[(i + 1) % pts.length]; return [[x, y, h0], [u, v, h0], [u, v, h1], [x, y, h1]]; })];
    mesh(lift(shape.faces), this.surfaceMat(cover[4], it.color ?? cover[1], cover[2], cover[3]), lift(shown), true);
    const under = this.roofUnder ??= new Map(), col = it.soffit ?? '#e9e6df';
    if (!under.has(col)) under.set(col, new THREE.MeshStandardMaterial({ color: col, roughness: 0.85, side: THREE.DoubleSide }));
    if (t > 0 && kind !== 'flat') {
      // Edges that belong to one surface only are the rim of the roof.
      const seen = new Map(), key = (p) => p.map((n) => n.toFixed(3)).join(',');
      for (const f of shape.faces) f.forEach((p, i) => { const q = f[(i + 1) % f.length], k = [key(p), key(q)].sort().join('|'); seen.set(k, seen.has(k) ? null : [p, q]); });
      const rim = [...seen.values()].filter(Boolean).map(([p, q]) => [p, q, [q[0], q[1], q[2] + t], [p[0], p[1], p[2] + t]]);
      // The underside is cut where the covering is (other roofs, taller rooms); the rim only by rooms.
      mesh([...shape.faces, ...rim], under.get(col), [...shown, ...clear(rim)], true);
    }
    // Gable ends and the like stand on the walls, set back from the edge of the roof.
    mesh(shape.walls, this.gableMat ??= new THREE.MeshStandardMaterial({ color: '#f1eee8', roughness: 0.8, side: THREE.DoubleSide }), cut?.merged ? cut.walls : undefined);
    // Under the roof: the slab on top of the walls, and a soffit board under each eave.
    this.layer = 'ROOF';
    const a = it.w / 2 + over, b = it.d / 2 + over;
    // A flat roof's deck is the slab itself, out to the edge. Under a pitched roof the slab stops at the
    // walls, so that the eaves stand clear of them.
    // The slab reaches the outside face of the walls under the roof, wherever the roof was measured to.
    let x0 = -it.w / 2, x1 = it.w / 2, y0 = -it.d / 2, y1 = it.d / 2;
    if (kind === 'flat') [x0, x1, y0, y1] = [-a, a, -b, b];
    else {
      const ra = (it.rot * Math.PI) / 180, cs = Math.cos(ra), sn = Math.sin(ra), lim = 0.02;
      let X0 = Infinity, X1 = -Infinity, Y0 = Infinity, Y1 = -Infinity;
      for (const l of this.model.data.levels) for (const w of l.walls) for (const p of [w.a, w.b]) {
        const lx = (p.x - it.x) * cs + (p.y - it.y) * sn, ly = -(p.x - it.x) * sn + (p.y - it.y) * cs, h = w.thickness / 2;
        if (Math.abs(lx) > it.w / 2 + h + lim || Math.abs(ly) > it.d / 2 + h + lim) continue;
        X0 = Math.min(X0, lx - h); X1 = Math.max(X1, lx + h); Y0 = Math.min(Y0, ly - h); Y1 = Math.max(Y1, ly + h);
      }
      const e = 0.004;
      if (X0 < X1 && Y0 < Y1) [x0, x1, y0, y1] = [Math.max(-a, X0 - e), Math.min(a, X1 + e), Math.max(-b, Y0 - e), Math.min(b, Y1 + e)];
    }
    if (cut?.blocked) mesh(slab(x0, x1, y0, y1, -SLAB, 0), under.get(col), clear(slab(x0, x1, y0, y1, -SLAB, 0)));
    else this.box(g, x1 - x0, SLAB, y1 - y0, (x0 + x1) / 2, -SLAB / 2, (y0 + y1) / 2, this.mat(col));
    if (kind !== 'flat' && kind !== 'butterfly') {
      // A level edge at eaves height is an eave: board it in back to the wall. Sloping edges (a gable's
      // verge) are left open, with the roof itself standing out past the wall.
      const seen = new Map(), key = (p) => p.map((n) => n.toFixed(3)).join(',');
      for (const f of shape.faces) f.forEach((p, i) => { const q = f[(i + 1) % f.length], k = [key(p), key(q)].sort().join('|'); seen.set(k, seen.has(k) ? null : [p, q]); });
      const eaves = [...seen.values()].filter((e) => e && Math.abs(e[0][2]) < 1e-3 && Math.abs(e[1][2]) < 1e-3 && (Math.abs(e[0][0] - e[1][0]) < 1e-6 || Math.abs(e[0][1] - e[1][1]) < 1e-6));
      const ends = new Map();
      for (const e of eaves) for (const p of e) ends.set(key(p), (ends.get(key(p)) ?? 0) + 1);
      const inX = (x) => Math.max(x0, Math.min(x1, x)), inY = (y) => Math.max(y0, Math.min(y1, y));
      // Where a downpipe would stand inside a lower part of the house, it is put at the other end or left out.
      const rooms = (this.roomsFor?.id === this.buildId ? this.roomsFor : (this.roomsFor = { id: this.buildId, list: this.model.data.levels.flatMap((l, i) => findRooms(l.walls).map((r) => ({ r, z: levelElevation(this.model.data, i) }))) })).list;
      const ra = (it.rot * Math.PI) / 180, cs = Math.cos(ra), sn = Math.sin(ra);
      const indoors = (x, y) => { const P = { x: it.x + x * cs - y * sn, y: it.y + x * sn + y * cs }; return rooms.some(({ r, z }) => z < height - 0.5 && inPoly(P, r.poly)); };
      const inPoly = (p, poly) => { let on = false; for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const a = poly[i], b = poly[j]; if ((a.y > p.y) !== (b.y > p.y) && p.x < ((b.x - a.x) * (p.y - a.y)) / (b.y - a.y) + a.x) on = !on; } return on; };
      const boards = [], gutters = [];
      for (const e of eaves) {
        const alongY = Math.abs(e[0][0] - e[1][0]) < 1e-6;
        // An end where the eave meets a verge stops at the wall; at a hip corner it runs on to meet the next eave.
        const [p, q] = e.map((c) => (ends.get(key(c)) > 1 ? c : alongY ? [c[0], inY(c[1]), 0] : [inX(c[0]), c[1], 0]));
        const back = ([x, y]) => (alongY ? [inX(x), y, 0] : [x, inY(y), 0]);
        if (Math.hypot(back(p)[0] - p[0], back(p)[1] - p[1]) > 1e-3) boards.push(...slabOf([p, q, back(q), back(p)], -0.04, 0));
        if (it.gutter) {
          // A gutter hung on the fascia, and a downpipe at one end running down the wall to the ground.
          const G = 0.13, [g0, g1] = e, out = ([x, y]) => (alongY ? [x + Math.sign(x) * G, y] : [x, y + Math.sign(y) * G]);
          gutters.push(...slabOf([g0, g1, out(g1), out(g0)], t - 0.1, t));
          const s = 0.04, pipe = (c) => { const w = back(c); return alongY ? [w[0] + Math.sign(c[0]) * (s + 0.01), w[1] - Math.sign(w[1] || 1) * 0.25] : [w[0] - Math.sign(w[0] || 1) * 0.25, w[1] + Math.sign(c[1]) * (s + 0.01)]; };
          const at = [pipe(p), pipe(q)].find(([x, y]) => !indoors(x, y));
          if (at) {
            gutters.push(...slabOf([[at[0] - s, at[1] - s], [at[0] + s, at[1] - s], [at[0] + s, at[1] + s], [at[0] - s, at[1] + s]], -height, 0));
            // From the gutter back to the wall, under the eave.
            const o = out(alongY ? [e[0][0], at[1]] : [at[0], e[0][1]]), lo = (k) => Math.min(o[k], at[k]) - s, hi = (k) => Math.max(o[k], at[k]) + s;
            if (Math.hypot(o[0] - at[0], o[1] - at[1]) > 0.2) gutters.push(...slabOf(alongY ? [[lo(0), at[1] - s], [hi(0), at[1] - s], [hi(0), at[1] + s], [lo(0), at[1] + s]] : [[at[0] - s, lo(1)], [at[0] + s, lo(1)], [at[0] + s, hi(1)], [at[0] - s, hi(1)]], -0.12, -0.04));
          }
        }
      }
      if (boards.length) mesh(boards, under.get(col), clear(boards));
      if (gutters.length) mesh(gutters, this.gutterMat ??= new THREE.MeshStandardMaterial({ color: '#5d646c', roughness: 0.6, side: THREE.DoubleSide }), clear(gutters));
    }
    if (kind === 'flat') {
      // A parapet round the edge of the deck, standing above the covering.
      const T = 0.2, H = t + 0.4;
      const sides = [-1, 1].flatMap((s) => [slab(-a, a, s * b - (s > 0 ? T : 0), s * b + (s < 0 ? T : 0), 0, H), slab(s * a - (s > 0 ? T : 0), s * a + (s < 0 ? T : 0), -b + T, b - T, 0, H)]).flat();
      mesh(sides, under.get(col), clear(sides));
    }
  }

  buildDoor(g, o, x0, x1, top, T) {
    const usual = DOORS[o.style]?.color;   // a type's own colour, unless the door has been given one
    const frame = this.mat(o.color ?? (usual ? '#fafafa' : '#8a6a4c'));
    const leafMat = this.mat(o.color ?? usual ?? '#c79a6b');
    const depth = T + 0.03;
    this.box(g, FRAME, top, depth, x0 + FRAME / 2, top / 2, 0, frame);
    this.box(g, FRAME, top, depth, x1 - FRAME / 2, top / 2, 0, frame);
    this.box(g, x1 - x0 - 2 * FRAME, FRAME, depth, (x0 + x1) / 2, top - FRAME / 2, 0, frame);

    const dir = o.flip ? -1 : 1;
    const s = o.swing ? 1 : -1;
    const lw = x1 - x0 - 2 * FRAME, lh = top - FRAME - 0.01;
    const type = DOORS[o.style], op = type?.op ?? 'swing', look = o.glazed ? 'glass' : type?.look ?? 'panel';   // (a glass type is saved glazed)
    const open = (o.open ?? 0) / 90;   // 0 shut, 1 fully open
    const steel = this.mat('#9aa0a8'), dark = this.mat(o.color ?? '#2f3338');
    // One leaf, w wide and h high, standing on the floor with its middle at cx (in `parent`'s own frame).
    const leaf = (parent, cx, w, h, y0 = 0.005, z = 0) => {
      const st = 0.07;
      const rim = (m, t = 0.05) => {
        this.box(parent, st, h, t, cx - (w - st) / 2, y0 + h / 2, z, m); this.box(parent, st, h, t, cx + (w - st) / 2, y0 + h / 2, z, m);
        this.box(parent, w - 2 * st, st, t, cx, y0 + st / 2, z, m); this.box(parent, w - 2 * st, st, t, cx, y0 + h - st / 2, z, m);
      };
      if (look === 'glass') { rim(frame); this.box(parent, w - 2 * st, h - 2 * st, 0.012, cx, y0 + h / 2, z, this.glassMat, false); }
      else if (look === 'screen') { rim(frame, 0.03); this.box(parent, w - 2 * st, h - 2 * st, 0.006, cx, y0 + h / 2, z, this.screenMat ??= new THREE.MeshStandardMaterial({ color: '#4a4f55', transparent: true, opacity: 0.35, side: THREE.DoubleSide }), false); this.box(parent, w - 2 * st, 0.05, 0.03, cx, y0 + h * 0.42, z, frame); }
      else if (look === 'grille' || look === 'gate') {
        const m = look === 'gate' ? frame : dark, t = look === 'gate' ? 0.025 : 0.03, n = Math.max(3, Math.round(w / (look === 'gate' ? 0.075 : 0.12)));
        this.box(parent, t * 1.4, h, t * 1.4, cx - w / 2 + t, y0 + h / 2, z, m); this.box(parent, t * 1.4, h, t * 1.4, cx + w / 2 - t, y0 + h / 2, z, m);
        for (const y of look === 'gate' ? [0.06, h - 0.03] : [0.1, h * 0.5, h - 0.1]) this.box(parent, w, t * 1.4, t, cx, y0 + y, z, m);
        for (let i = 1; i < n; i++) this.box(parent, t * 0.6, h, t * 0.6, cx - w / 2 + (w * i) / n, y0 + h / 2, z, m);
      } else if (look === 'sections') {
        // A sectional garage door: horizontal panels with a shadow line between them.
        const n = Math.max(3, Math.round(h / 0.53));
        this.box(parent, w, h, 0.03, cx, y0 + h / 2, z, frame);   // backing, so no light shows between sections
        for (let i = 0; i < n; i++) this.box(parent, w - 0.02, h / n - 0.02, 0.05, cx, y0 + (h * (i + 0.5)) / n, z, leafMat);
      } else if (look === 'plank') {
        const n = Math.max(3, Math.round(w / 0.16));
        for (let i = 0; i < n; i++) this.box(parent, w / n - 0.006, h, 0.035, cx - w / 2 + (w * (i + 0.5)) / n, y0 + h / 2, z, leafMat);
        for (const y of [0.12, h - 0.12]) this.box(parent, w, 0.1, 0.02, cx, y0 + y, z + 0.027, frame);
      } else if (look === 'louvre') {
        rim(leafMat, 0.035);
        const n = Math.max(6, Math.round((h - 2 * st) / 0.09));
        for (let i = 0; i < n; i++) this.box(parent, w - 2 * st, 0.05, 0.012, cx, y0 + st + ((h - 2 * st) * (i + 0.5)) / n, z, leafMat);
      } else {
        this.box(parent, w, h, 0.04, cx, y0 + h / 2, z, leafMat);
        // Raised panels, so a door does not read as a blank slab.
        if (look !== 'none' && w > 0.4 && h > 1.2) for (const [py, ph] of look === 'entry' ? [[0.16, h * 0.28], [h * 0.42, h * 0.5]] : [[0.16, h * 0.36], [h * 0.5, h * 0.42]]) for (const zz of [-0.022, 0.022]) this.box(parent, w - 0.26, ph, 0.006, cx, y0 + py + ph / 2, z + zz, frame);
        if (look === 'entry') this.box(parent, w - 0.34, h * 0.2, 0.05, cx, y0 + h * 0.8, z, this.glassMat, false);
      }
    };
    const handle = (parent, x, z = 0) => { for (const side of [-1, 1]) { this.box(parent, 0.12, 0.02, 0.02, x, 1.0, z + side * 0.05, steel); this.box(parent, 0.02, 0.02, 0.05, x + Math.sign(x || 1) * 0.05, 1.0, z + side * 0.035, steel); } };
    // A hinged leaf: a pivot at the jamb, turned by the door's open angle.
    const hinged = (hx, d, w, h, y0 = 0.005, turn = (o.open ?? 0)) => {
      const pivot = new THREE.Group();
      pivot.position.set(hx, 0, s * (T / 2 - 0.02));
      pivot.rotation.y = (-s * d * turn * Math.PI) / 180; pivot.userData.ajar = true;
      g.add(pivot);
      leaf(pivot, (d * w) / 2, w, h, y0);
      return pivot;
    };
    if (op === 'none') return;
    if (op === 'swing') {
      const hx = o.flip ? x1 - FRAME : x0 + FRAME;
      if (look === 'dutch') {
        // Two halves on the same hinges; the top stands further open.
        const low = Math.min(lh * 0.5, 1.02);
        handle(hinged(hx, dir, lw, low, 0.005), dir * (lw - 0.1));
        hinged(hx, dir, lw, lh - low - 0.012, low + 0.012, Math.min(120, (o.open ?? 0) + 40));
        return;
      }
      if (look === 'gate') { hinged(hx, dir, lw, Math.min(0.76, lh)); return; }
      handle(hinged(hx, dir, lw, lh), dir * (lw - 0.1));
    } else if (op === 'double') {
      handle(hinged(x0 + FRAME, 1, lw / 2, lh), lw / 2 - 0.1);
      handle(hinged(x1 - FRAME, -1, lw / 2, lh), -(lw / 2 - 0.1));
    } else if (op === 'slide' || op === 'bypass') {
      // Panels on two tracks; the moving ones slide across the fixed one as the door opens.
      const n = op === 'bypass' && lw > 2.1 ? 3 : 2, pw = lw / n + 0.03;
      for (let i = 0; i < n; i++) {
        const home = x0 + FRAME + (lw * (i + 0.5)) / n, moves = op === 'bypass' ? i > 0 : i === (o.flip ? 0 : n - 1);
        leaf(g, home + (moves ? (o.flip ? 1 : -1) * Math.min(1, open) * (lw / n - 0.06) * (op === 'bypass' ? (i === 2 ? 0.5 : 1) : 1) : 0), pw, lh, 0.005, (i % 2 ? 1 : -1) * 0.03);
      }
    } else if (op === 'pocket') {
      // Slides into the wall on the hinge side; what is left in the opening is all that shows.
      const shown = lw * (1 - Math.min(0.95, open));
      if (shown > 0.03) leaf(g, (o.flip ? x0 + FRAME + shown / 2 : x1 - FRAME - shown / 2), shown, lh);
    } else if (op === 'barn') {
      const z = s * (T / 2 + 0.035), w = lw + 0.12, cx = (x0 + x1) / 2 - dir * Math.min(1, open) * (w - 0.04);
      leaf(g, cx, w, lh + 0.06, 0.02, z);
      this.box(g, w * 2 + 0.1, 0.045, 0.02, (x0 + x1) / 2 - dir * (w / 2), top + 0.1, s * (T / 2 + 0.02), dark);   // the rail it hangs from
      for (const k of [-1, 1]) this.box(g, 0.04, 0.16, 0.012, cx + k * (w / 2 - 0.12), top + 0.05, z + s * 0.02, dark);
    } else if (op === 'bifold') {
      // Pairs of narrow panels: the first hinged at the jamb, the second folding back on it.
      const sides = lw > 1.1 ? [[x0 + FRAME, 1, lw / 2], [x1 - FRAME, -1, lw / 2]] : [[o.flip ? x1 - FRAME : x0 + FRAME, dir, lw]];
      const a = (Math.min(1, open) * 80 * Math.PI) / 180;
      for (const [hx, d, w] of sides) {
        const p1 = new THREE.Group();
        p1.position.set(hx, 0, 0); p1.rotation.y = -s * d * a; p1.userData.ajar = true;
        g.add(p1);
        leaf(p1, (d * w) / 4, w / 2 - 0.004, lh);
        const p2 = new THREE.Group();
        p2.position.set((d * w) / 2, 0, 0); p2.rotation.y = s * d * 2 * a; p2.userData.ajar = true;
        p1.add(p2);
        leaf(p2, (d * w) / 4, w / 2 - 0.004, lh);
      }
    } else if (op === 'overhead') {
      leaf(g, (x0 + x1) / 2, lw, lh, 0.005, -s * (T / 2 - 0.03));
    }
  }

  buildWindow(g, x0, x1, bottom, top, T, o, out = 1) {
    const color = o.color, style = o.style;
    const frame = this.mat(color ?? '#fafafa');
    const depth = Math.min(T, 0.1);
    const w = x1 - x0, h = top - bottom, cx = (x0 + x1) / 2;
    // A sash: its own frame round a pane, optionally divided by glazing bars. z sets it in or out.
    const sash = (parent, sx, sy, sw, sh, z = 0, rail = 0.04) => {
      this.box(parent, sw, rail, 0.04, sx + sw / 2, sy + rail / 2, z, frame);
      this.box(parent, sw, rail, 0.04, sx + sw / 2, sy + sh - rail / 2, z, frame);
      this.box(parent, rail, sh - 2 * rail, 0.04, sx + rail / 2, sy + sh / 2, z, frame);
      this.box(parent, rail, sh - 2 * rail, 0.04, sx + sw - rail / 2, sy + sh / 2, z, frame);
      this.box(parent, sw - 2 * rail, sh - 2 * rail, 0.012, sx + sw / 2, sy + sh / 2, z, this.glassMat, false);
      if (o.grille) {
        const gw = sw - 2 * rail, gh = sh - 2 * rail, nx = Math.max(1, Math.round(gw / 0.3)), ny = Math.max(1, Math.round(gh / 0.36));
        for (let i = 1; i < nx; i++) this.box(parent, 0.016, gh, 0.02, sx + rail + (gw * i) / nx, sy + sh / 2, z, frame);
        for (let i = 1; i < ny; i++) this.box(parent, gw, 0.016, 0.02, sx + sw / 2, sy + rail + (gh * i) / ny, z, frame);
      }
    };
    if (style === 'bay') return this.buildBay(g, x0, x1, bottom, top, T, frame, sash, out);
    if (style) {
      const ix = x0 + FRAME, iy = bottom + FRAME, iw = w - 2 * FRAME, ih = h - 2 * FRAME, s = 0.018 * out;
      this.box(g, w, FRAME, depth, cx, bottom + FRAME / 2, 0, frame);
      this.box(g, w, FRAME, depth, cx, top - FRAME / 2, 0, frame);
      this.box(g, FRAME, ih, depth, x0 + FRAME / 2, bottom + h / 2, 0, frame);
      this.box(g, FRAME, ih, depth, x1 - FRAME / 2, bottom + h / 2, 0, frame);
      if (style === 'twin') {
        // Two double-hung windows side by side with a post between them.
        const half = (iw - FRAME) / 2;
        this.box(g, FRAME, ih, depth, cx, bottom + h / 2, 0, frame);
        for (const sx of [ix, ix + half + FRAME]) { sash(g, sx, iy, half, ih / 2 + 0.02, -s); sash(g, sx, iy + ih / 2 - 0.02, half, ih / 2 + 0.02, s); }
      } else if (style === 'double' || style === 'single') {
        // Two sashes one above the other; the upper sits outside the lower.
        sash(g, ix, iy, iw, ih / 2 + 0.02, -s);
        // A single-hung's upper light is fixed glass in the frame, with only a slim bead round it.
        sash(g, ix, iy + ih / 2 - 0.02, iw, ih / 2 + 0.02, s, style === 'single' ? 0.014 : 0.04);
      } else if (style === 'slider') {
        const n = iw > 2.4 ? 3 : 2;
        for (let i = 0; i < n; i++) sash(g, ix + (iw * i) / n - (i ? 0.02 : 0), iy, iw / n + (i ? 0.02 : 0), ih, i % 2 ? -s : s);
      } else if (style === 'picture' || style === 'transom') sash(g, ix, iy, iw, ih, 0, 0.012);
      else if (style === 'garden') { sash(g, ix, iy, iw / 4, ih, s, 0.05); sash(g, ix + iw / 4, iy, iw / 2, ih, 0, 0.012); sash(g, ix + (iw * 3) / 4, iy, iw / 4, ih, s, 0.05); }
      else {
        // Casement, awning, hopper: hinged sashes side by side, a little proud of the frame.
        const n = Math.max(1, Math.round(iw / (style === 'casement' || style === 'egress' ? 0.8 : 1.1)));
        for (let i = 0; i < n; i++) sash(g, ix + (iw * i) / n, iy, iw / n, ih, s, 0.05);
      }
      if (bottom > 0.2) this.box(g, w + 0.08, 0.03, T + 0.08, cx, bottom - 0.015, 0, frame); // sill board
      return;
    }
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

  /** A bay window: a centre light parallel to the wall and two angled side lights, on a seat with a small roof. */
  buildBay(g, x0, x1, bottom, top, T, frame, sash, out) {
    const w = x1 - x0, h = top - bottom, i = Math.min(BAY, w / 4), zw = (T / 2) * out, zo = zw + BAY * out;
    // Seat and head, the shape of the bay on plan.
    const slab = (y, th, grow) => {
      const s = new THREE.Shape([[x0 - grow, zw], [x1 + grow, zw], [x1 - i + grow, zo + grow * out], [x0 + i - grow, zo + grow * out]].map(([x, z]) => new THREE.Vector2(x, z)));
      const m = new THREE.Mesh(new THREE.ExtrudeGeometry(s, { depth: th, bevelEnabled: false }).rotateX(Math.PI / 2), frame);
      m.position.y = y + th;
      m.userData.layer = this.layer; m.castShadow = true; m.receiveShadow = true;
      g.add(m);
    };
    slab(bottom - 0.07, 0.07, 0.03); slab(top, 0.1, 0.06);
    // Lining through the wall, so the opening reads as part of the bay.
    this.box(g, FRAME, h, T, x0 + FRAME / 2, bottom + h / 2, 0, frame);
    this.box(g, FRAME, h, T, x1 - FRAME / 2, bottom + h / 2, 0, frame);
    const light = (px, pz, ang, len) => {
      const p = new THREE.Group();
      p.position.set(px, 0, pz);
      p.rotation.y = ang;
      g.add(p);
      this.box(p, 0.05, h, 0.06, 0, bottom + h / 2, 0, frame);
      this.box(p, 0.05, h, 0.06, len, bottom + h / 2, 0, frame);
      sash(p, 0.025, bottom, len - 0.05, h, 0, 0.045);
    };
    const side = Math.hypot(i, BAY);
    light(x0, zw, -Math.atan2(BAY * out, i), side);                 // left light, running out from the wall
    light(x0 + i, zo, 0, w - 2 * i);                                // centre light
    light(x1 - i, zo, Math.atan2(BAY * out, i), side);              // right light, running back to the wall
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

  /**
   * Light the scene for a time of day (a key of LIGHTS), or put the usual daylight back with null.
   * The sun stands to one side of the camera so that the faces it looks at are lit at a slant.
   */
  setLight(time) {
    const l = LIGHTS[time] ?? null, d = l ?? DAY;
    const dx = this.camera.position.x - this.controls.target.x, dz = this.camera.position.z - this.controls.target.z;
    this.light = l ? { alt: (l.alt * Math.PI) / 180, az: Math.atan2(dx, dz) + 0.95 } : null;
    this.sun.color.set(d.sun); this.sun.intensity = d.power;
    this.hemi.intensity = d.fill; this.hemi.color.set(d.tint ?? '#ffffff');
    this.paintSky(...d.sky);
    this.updateSun();
    this.draw();
  }

  updateSun() {
    const b = this.bounds();
    const c = b.getCenter(new THREE.Vector3());
    const r = Math.max(8, b.getSize(new THREE.Vector3()).length() * 0.6);
    const L = this.light;
    if (L) this.sun.position.set(c.x + Math.cos(L.alt) * Math.sin(L.az) * r * 2, Math.sin(L.alt) * r * 2, c.z + Math.cos(L.alt) * Math.cos(L.az) * r * 2);
    else this.sun.position.set(c.x - r * 0.7, r * 1.5, c.z + r * 0.9);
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
