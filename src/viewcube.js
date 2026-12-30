// A small cube in the corner of the 3D view that turns with the camera. Click a face for that
// elevation (or the top), an edge for a view between two faces, a corner for an isometric view.

// Each face: its CSS placement, the way it faces in the model (x right, y up, z towards the front),
// and which model directions run right (u) and down (v) across it.
const FACES = [
  ['Front', 'translateZ(VAR)', [0, 0, 1], [1, 0, 0], [0, -1, 0]],
  ['Back', 'rotateY(180deg) translateZ(VAR)', [0, 0, -1], [-1, 0, 0], [0, -1, 0]],
  ['Right', 'rotateY(90deg) translateZ(VAR)', [1, 0, 0], [0, 0, -1], [0, -1, 0]],
  ['Left', 'rotateY(-90deg) translateZ(VAR)', [-1, 0, 0], [0, 0, 1], [0, -1, 0]],
  ['Top', 'rotateX(90deg) translateZ(VAR)', [0, 1, 0], [1, 0, 0], [0, 0, 1]],
  ['', 'rotateX(-90deg) translateZ(VAR)', [0, -1, 0], [1, 0, 0], [0, 0, -1]],
];

export function initViewCube(view, host) {
  const half = 'calc(var(--cube) / 2)';
  const cube = document.createElement('div');
  cube.className = 'cube';
  const go = (dir) => {
    const d = [...dir];
    if (d[1] < 0) d[1] = 0;                           // never from below the ground
    if (d[0] || d[1] || d[2]) view.lookFrom(d);
  };
  // Every face is nine targets: the face itself, four edges and four corners. An edge or corner
  // belongs to two or three faces, and lights up on all of them at once.
  const lit = (key, on) => cube.querySelectorAll(`[data-dir="${key}"]`).forEach((c) => c.classList.toggle('hot', on));
  for (const [label, place, n, u, v] of FACES) {
    const f = document.createElement('div');
    f.className = 'face' + (label === 'Top' ? ' top' : label === 'Right' || label === 'Left' ? ' side' : '');
    f.style.transform = place.replace('VAR', half);
    for (const zv of [-1, 0, 1]) for (const zu of [-1, 0, 1]) {
      const dir = [0, 1, 2].map((k) => n[k] + zu * u[k] + zv * v[k]);
      const c = document.createElement('button');
      const kind = zu && zv ? 'corner' : zu || zv ? 'edge' : 'centre';
      c.className = kind;
      c.dataset.dir = dir.join(',');
      c.tabIndex = kind === 'centre' && label ? 0 : -1;
      if (kind === 'centre') { c.textContent = label; if (label) c.setAttribute('aria-label', label === 'Top' ? 'Look straight down' : `${label} elevation`); }
      else c.setAttribute('aria-hidden', 'true');
      c.addEventListener('pointerenter', () => lit(c.dataset.dir, true));
      c.addEventListener('pointerleave', () => lit(c.dataset.dir, false));
      c.addEventListener('click', () => { lit(c.dataset.dir, false); go(dir); });
      f.appendChild(c);
    }
    cube.appendChild(f);
  }
  // Compass ring on the ground under the cube: north is the back of the plan.
  const ring = document.createElement('div');
  ring.className = 'ring';
  for (const [letter, dir, name] of [['N', [0, 0, -1], 'north'], ['E', [1, 0, 0], 'east'], ['S', [0, 0, 1], 'south'], ['W', [-1, 0, 0], 'west']]) {
    const b = document.createElement('button');
    b.className = 'pt ' + letter;
    b.textContent = letter;
    b.setAttribute('aria-label', `View from the ${name}`);
    b.addEventListener('click', () => go(dir));
    ring.appendChild(b);
  }
  cube.appendChild(ring);
  host.appendChild(cube);
  const home = document.createElement('button');
  home.className = 'home';
  home.title = 'Home view';
  home.setAttribute('aria-label', 'Home view');
  home.innerHTML = '<svg viewBox="0 0 24 24" width="16" height="16" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M4 11l8-7 8 7"/><path d="M6.5 9.5V19h11V9.5"/></svg>';
  home.addEventListener('click', () => { view.frameView('iso'); view.needsRender = true; });
  host.appendChild(home);

  // Turn the cube with the camera: the camera's rotation, with y flipped for CSS.
  view.onDraw = () => {
    const e = view.camera.matrixWorldInverse.elements;
    cube.style.transform = `matrix3d(${e[0]},${-e[1]},${e[2]},0,${-e[4]},${e[5]},${-e[6]},0,${e[8]},${-e[9]},${e[10]},0,0,0,0,1)`;
  };
  view.onDraw();
}
