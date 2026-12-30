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
  for (const [label, place, n, u, v] of FACES) {
    const f = document.createElement('button');
    f.className = 'face';
    f.textContent = label;
    f.tabIndex = label ? 0 : -1;
    f.style.transform = place.replace('VAR', half);
    if (label) f.setAttribute('aria-label', label === 'Top' ? 'Look straight down' : `${label} elevation; click near a corner for an isometric view`);
    f.addEventListener('pointermove', (e) => { f.dataset.zone = zone(f, e).join(''); });
    f.addEventListener('pointerleave', () => { delete f.dataset.zone; });
    f.addEventListener('click', (e) => {
      // Near an edge or corner the view leans towards the neighbouring faces.
      const [zu, zv] = e.detail === 0 ? [0, 0] : zone(f, e);
      const dir = [0, 1, 2].map((k) => n[k] + zu * u[k] + zv * v[k]);
      if (dir[1] < 0) dir[1] = 0;                       // never from below the ground
      if (!dir[0] && !dir[2] && dir[1] <= 0) return;
      view.lookFrom(dir);
    });
    cube.appendChild(f);
  }
  host.appendChild(cube);

  const zone = (f, e) => {
    const r = f.getBoundingClientRect();
    // The face is drawn in perspective, so its box on screen is only roughly the face: good enough for thirds.
    const x = (e.clientX - r.left) / r.width, y = (e.clientY - r.top) / r.height;
    return [x < 0.27 ? -1 : x > 0.73 ? 1 : 0, y < 0.27 ? -1 : y > 0.73 ? 1 : 0];
  };

  // Turn the cube with the camera: the camera's rotation, with y flipped for CSS.
  view.onDraw = () => {
    const e = view.camera.matrixWorldInverse.elements;
    cube.style.transform = `matrix3d(${e[0]},${-e[1]},${e[2]},0,${-e[4]},${e[5]},${-e[6]},0,${e[8]},${-e[9]},${e[10]},0,0,0,0,1)`;
  };
  view.onDraw();
}
