// The "AI render brief": written instructions that go with a saved 3D view, telling an image
// generator which material goes where, what light to use and where to put people. Everything
// that can be is read from the project, so the picture that comes back matches the design.
import { CATALOG, FINISHES, COVERINGS, FLOORS, WINDOWS, SITE } from './catalog.js';
import { findRooms, wallFrame, wallSides, pointInPoly } from './geometry.js';

export const TIMES = {
  sunrise: ['Sunrise', 'Sunrise, a few minutes after the sun clears the horizon. Warm golden light raking low across the building, long soft shadows, cool blue tones in the shade. Sky graded from warm peach at the horizon to pale blue above, with a few thin high clouds catching pink light, and a trace of mist low over the ground in the distance. Outside lamps still on; warm light in two or three rooms.'],
  morning: ['Morning', 'Mid-morning on a clear day. Fresh, clean sunlight from fairly low on one side, crisp but soft-edged shadows, a clear blue sky with a few small white clouds.'],
  midday: ['Midday', 'Midday under a bright sky with scattered clouds. Even, neutral daylight, short shadows directly under eaves and trees, saturated but natural colour.'],
  golden: ['Golden hour', 'Golden hour, about forty minutes before sunset. Low, warm, amber sunlight from one side, long shadows across the ground, a deep blue sky warming toward the horizon. Warm light in the windows.'],
  dusk: ['Dusk', 'Dusk, twenty minutes after sunset. Deep blue sky with a band of orange at the horizon. Every room lit warmly from inside so the glass glows; outside lamps on and pooling light on the walls and paving. Soft, even ambient light on the building, no hard shadows.'],
  night: ['Night', 'Night under a clear sky with a few stars. The building is lit by its own windows, outside wall lamps and low garden lights; gentle moonlight keeps the roof and trees readable. No daylight.'],
  overcast: ['Overcast', 'Bright overcast day. Soft, shadowless light, a pale grey-white sky with texture in the clouds, calm and even colour, surfaces slightly damp as after light rain.'],
};

export const PEOPLE = { none: 'No people', few: 'A few people', lively: 'A lively scene' };

const tone = (hex) => {
  if (!/^#[0-9a-f]{6}$/i.test(hex ?? '')) return '';
  const n = parseInt(hex.slice(1), 16), r = n >> 16, g = (n >> 8) & 255, b = n & 255;
  const max = Math.max(r, g, b), min = Math.min(r, g, b), l = (max + min) / 510, s = max === min ? 0 : (max - min) / (l > 0.5 ? 510 - max - min : max + min);
  let h = 0;
  if (max !== min) { h = max === r ? ((g - b) / (max - min)) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4; h = (h * 60 + 360) % 360; }
  const light = l > 0.9 ? 'white' : l > 0.72 ? 'pale' : l > 0.45 ? 'mid-tone' : l > 0.22 ? 'dark' : 'very dark';
  if (s < 0.1) return l > 0.9 ? 'white' : l < 0.12 ? 'black' : `${light} grey`;
  if (s < 0.28 && l > 0.72) return h < 70 || h > 330 ? 'warm off-white' : 'cool off-white';
  const hue = h < 15 ? 'red' : h < 28 ? (l < 0.5 ? 'reddish brown' : 'terracotta') : h < 45 ? (l < 0.55 ? 'brown' : 'tan') : h < 65 ? (s < 0.4 ? 'beige' : 'yellow') : h < 160 ? 'green' : h < 200 ? 'blue-green' : h < 255 ? 'blue' : h < 300 ? 'purple' : h < 340 ? 'pink' : 'red';
  return /brown|beige|tan|terracotta/.test(hue) ? `${light === 'mid-tone' ? '' : light + ' '}${hue}`.trim() : `${light} ${hue}`;
};
const plural = (n, word) => `${n === 1 ? 'one' : n} ${word}${n === 1 ? '' : /sh$|ch$|s$/.test(word) ? 'es' : 's'}`;
const list = (a) => (a.length < 2 ? a.join('') : a.slice(0, -1).join(', ') + ' and ' + a.at(-1));
const count = (items) => { const m = new Map(); for (const k of items) m.set(k, (m.get(k) ?? 0) + 1); return m; };

/**
 * The brief for a project seen from a camera. `cam` is { pos: [x, y, z], target: [x, y, z] } in the
 * 3D view's coordinates (x and z on plan, y up); `opts` is { time, people, notes }.
 */
export function renderBrief(data, cam, opts = {}) {
  const out = [];
  // Heights in the project's unit: metres, or feet.
  const len = (m, digits) => (opts.feet ? (m / 0.3048).toFixed(digits ? 1 : 0).replace(/\.0$/, '') + ' ft' : m.toFixed(digits) + ' m');
  const fx = cam.target[0] - cam.pos[0], fz = cam.target[2] - cam.pos[2], fl = Math.hypot(fx, fz) || 1, F = [fx / fl, fz / fl], R = [-F[1], F[0]];
  const eye = cam.pos[1], high = eye > 6, inside = false;
  // A storey people live on has rooms and openings (a roof storey may hold a few walls too).
  const storeys = data.levels.filter((l, i) => l.walls.length && (i === 0 || l.openings.length || (Math.max(...l.walls.map((w) => w.height)) >= 1.8 && findRooms(l.walls).length)));

  out.push('Turn the attached image into a photorealistic architectural photograph. The attached image is a plain 3D model view of a building design: treat it as the exact layout to follow.', '');
  out.push('KEEP EXACTLY AS IN THE IMAGE');
  out.push(`- Camera position, height (${high ? 'an elevated view, about ' + len(eye, 0) + ' up' : eye > 2.5 ? 'a raised view, about ' + len(eye, 0) + ' up' : 'eye level, about ' + len(eye, 1)}), framing and perspective.`);
  out.push(`- The shape and proportions of the building${storeys.length ? ` (${plural(storeys.length, 'storey')})` : ''}, its roof lines and overhangs.`);
  out.push('- The number, size and position of every window, door, balcony, railing, lamp, plant, tree, hedge, path and piece of furniture. Do not add, remove or move any of them, and do not add decoration that is not in the image.', '');

  // Outside walls, grouped by finish and by where they are in the picture.
  out.push('MATERIALS, BY LOCATION');
  const groups = new Map();
  for (const l of storeys) {
    const rooms = findRooms(l.walls);
    for (const w of l.walls) {
      const s = wallSides(w, rooms);
      if (!s.plus && !s.minus) continue;   // a wall between two rooms
      const n = wallFrame(w).n, o = [n.x * s.out, n.y * s.out];
      // A face is seen only from in front of it.
      if (o[0] * (cam.pos[0] - (w.a.x + w.b.x) / 2) + o[1] * (cam.pos[2] - (w.a.y + w.b.y) / 2) <= 0.05) continue;
      const toward = -(o[0] * F[0] + o[1] * F[1]), side = o[0] * R[0] + o[1] * R[1];
      const where = toward > 0.5 ? 'facing the camera' : toward < -0.5 ? null : side > 0 ? 'on the right-hand side' : 'on the left-hand side';
      if (!where) continue;   // the far side cannot be seen
      const f = FINISHES[w.finish], key = f ? `${f[0].toLowerCase()}, ${tone(w.outColor ?? f[1])}` : `smooth painted render${tone(w.outColor) ? ', ' + tone(w.outColor) : ', in the colour shown'}`;
      const g = groups.get(key) ?? groups.set(key, new Map()).get(key);
      (g.get(l.name) ?? g.set(l.name, new Set()).get(l.name)).add(where);
    }
  }
  const DETAIL = { stucco: 'fine sand texture, matte, with faint natural weathering', 'vinyl siding': 'horizontal boards with shadow lines', 'fiber cement siding': 'horizontal boards with crisp shadow lines', 'wood clapboard': 'horizontal timber boards with visible grain', 'board and batten': 'vertical boards with raised battens', 'cedar shingles': 'overlapping timber shingles, silvering slightly', brick: 'running bond with slightly recessed mortar joints and natural colour variation', 'painted brick': 'brick texture showing through a matte paint', 'stone veneer': 'irregular coursed natural stone with tight joints', concrete: 'smooth board-marked concrete, matte', 'metal panel': 'flat standing-seam metal panels, satin finish', 'smooth painted render': 'matte, crisp square edges, faint natural weathering' };
  if (groups.size === 1 && [...groups.values()][0].size === storeys.length) {
    const key = [...groups.keys()][0];
    out.push(`- All outside walls: ${key} (${DETAIL[key.split(',')[0]] ?? 'realistic texture'}).`);
  } else {
    for (const [key, byStorey] of groups) out.push(`- Outside walls of ${list([...byStorey].map(([name, where]) => `the ${name.toLowerCase()} ${where.size === 3 ? '(all visible sides)' : list([...where])}`))}: ${key} (${DETAIL[key.split(',')[0]] ?? 'realistic texture'}).`);
  }
  if (!groups.size) out.push('- Outside walls: smooth painted render in the colours shown.');

  // Roofs.
  const roofs = data.levels.flatMap((l) => l.items.filter((i) => CATALOG[i.type]?.roof));
  const ROOF = { shingle: 'small overlapping tabs with a granular surface', tile: 'curved clay tiles with slight colour variation tile to tile and a capped ridge', concrete: 'flat interlocking tiles', slate: 'thin natural slates with a slight sheen and varied tone', shake: 'thick split timber shakes, weathered', metal: 'vertical raised seams, satin finish', corrugated: 'wavy sheets, satin finish', copper: 'vertical seams, warm metal beginning to dull', membrane: 'smooth single-ply sheet with a low parapet edge', green: 'low sedum and grasses planted across the roof' };
  for (const [key, n] of count(roofs.map((r) => `${r.cover ?? 'tile'}|${tone(r.color ?? COVERINGS[r.cover ?? 'tile'][1])}|${CATALOG[r.type].name.toLowerCase()}`))) {
    const [cover, colour, shape] = key.split('|');
    out.push(`- ${n > 1 ? `The ${n} ${shape}s` : `The ${shape}`}: ${COVERINGS[cover][0].toLowerCase()}, ${colour} (${ROOF[cover] ?? 'realistic texture'}). Eaves and soffits as drawn, neatly finished.`);
  }

  // Openings.
  const wins = data.levels.flatMap((l) => l.openings.filter((o) => o.type === 'window'));
  const doors = data.levels.flatMap((l) => l.openings.filter((o) => o.type === 'door'));
  if (wins.length) {
    const kinds = [...count(wins.filter((w) => WINDOWS[w.style]).map((w) => WINDOWS[w.style].name.toLowerCase().replace(' window', '')))].map(([k, n]) => `${k} (${n})`);
    out.push(`- Windows (${kinds.length ? list(kinds) : wins.length + ' in all'}${wins.some((w) => w.grille) ? ', some with glazing bars' : ''}): frames in the colour shown, clear double glazing with soft reflections of the sky and surroundings; rooms inside stay faintly visible.`);
  }
  if (doors.length) out.push('- Doors: as drawn, in the colours shown, with real hardware; glazed doors get the same clear glass as the windows.');

  // Ground and planting.
  const items = data.levels.flatMap((l) => l.items);
  const has = (t) => items.some((i) => i.type === t);
  const GROUND = { lawn: 'healthy, freshly mown grass with real texture and slight tonal variation', driveway: 'large-format pavers or brushed concrete with fine joints', path: 'stone or concrete pavers with fine joints', paving: 'stone paving with fine joints', patio: 'stone or porcelain terrace paving', gravel: 'fine raked gravel', flowerBed: 'planting beds with dark mulch, low shrubs and flowers', pool: 'clear blue pool water with gentle ripples and light caustics, stone coping around the edge' };
  const NAMES = { lawn: 'Lawn', driveway: 'Driveway', path: 'Paths', paving: 'Paved areas', patio: 'Patio', gravel: 'Gravel areas', flowerBed: 'Planting beds', pool: 'Pool' };
  for (const t of Object.keys(GROUND)) if (has(t)) { const c = items.find((i) => i.type === t).color; out.push(`- ${NAMES[t]}: ${GROUND[t]}${tone(c) && t !== 'lawn' && t !== 'pool' ? ', ' + tone(c) : ''}.`); }
  const plants = count(items.filter((i) => SITE.some((s) => s[0] === i.type && s[2] !== 'area')).map((i) => i.type));
  const lines = [...plants].filter(([t]) => SITE.find((s) => s[0] === t)[2] === 'line').map(([t]) => SITE.find((s) => s[0] === t)[1].toLowerCase());
  const points = [...plants].filter(([t]) => SITE.find((s) => s[0] === t)[2] === 'point').map(([t, n]) => plural(n, SITE.find((s) => s[0] === t)[1].toLowerCase()));
  if (lines.length) out.push(`- Boundaries (${list(lines)}): ${lines.some((x) => /hedge/.test(x)) ? 'dense clipped evergreen hedging' : ''}${lines.some((x) => /hedge/.test(x)) && lines.some((x) => /fence/.test(x)) ? '; ' : ''}${lines.some((x) => /fence/.test(x)) ? 'painted or stained timber fencing' : ''}, exactly where drawn.`);
  if (points.length) out.push(`- Trees and plants (${list(points)}): real, mature specimens of those kinds, each exactly where it stands in the image, with natural leaf detail.`);

  // Floors matter when rooms can be seen into.
  const floors = count(data.levels.flatMap((l) => (l.floors ?? []).map((f) => FLOORS[f.finish]?.[0]).filter(Boolean)));
  if (floors.size) out.push(`- Floors seen through the glass or in open rooms: ${list([...floors.keys()].map((n) => n.toLowerCase()))}, as coloured in the image.`);
  if (items.some((i) => !CATALOG[i.type]?.roof && !CATALOG[i.type]?.flat && !SITE.some((s) => s[0] === i.type))) out.push('- Furniture and fittings: keep each piece where it is and make it a real, well-made version of what is shown.');
  out.push('- Beyond the edge of the modelled ground: continue naturally with lawn, trees and sky. No blank or grey ground.', '');

  const T = TIMES[opts.time] ?? TIMES.sunrise;
  out.push('LIGHT AND ATMOSPHERE', '- ' + T[1], '');

  out.push('PEOPLE');
  if ((opts.people ?? 'few') === 'none') out.push('- No people, no animals, no vehicles.');
  else {
    const lively = opts.people === 'lively', spots = [];
    // People go only where the camera can see: in its field of view, and for a door on a wall that faces it.
    const [px, , pz] = cam.pos, vx = cam.target[0] - px, vz = cam.target[2] - pz, vl = Math.hypot(vx, vz) || 1;
    const inView = (x, y) => { const ax = x - px, ay = y - pz, al = Math.hypot(ax, ay) || 1; return (ax * vx + ay * vz) / (al * vl) > Math.cos(0.6); };
    const g0 = data.levels[0], rooms0 = g0 ? findRooms(g0.walls) : [];
    // In view, out of doors, and with no wall of the ground storey between it and the camera.
    const cross = (a, b, c, d) => { const o = (p, q, r) => (q[0] - p[0]) * (r[1] - p[1]) - (q[1] - p[1]) * (r[0] - p[0]); return o(a, b, c) * o(a, b, d) < 0 && o(c, d, a) * o(c, d, b) < 0; };
    const clear = (x, y) => inView(x, y) && !rooms0.some((r) => pointInPoly({ x, y }, r.poly)) && !(g0?.walls ?? []).some((w) => cross([px, pz], [x, y], [w.a.x, w.a.y], [w.b.x, w.b.y]));
    const entry = (g0?.openings ?? []).some((o) => {
      const w = o.type === 'door' && g0.walls.find((x) => x.id === o.wall);
      if (!w) return false;
      const f = wallFrame(w), s = wallSides(w, rooms0);
      if (s.plus === s.minus) return false;   // an inside door, or a wall standing alone
      const k = s.plus ? 1 : -1, x = w.a.x + f.u.x * o.t * f.L + f.n.x * k * (w.thickness / 2 + 0.4), y = w.a.y + f.u.y * o.t * f.L + f.n.y * k * (w.thickness / 2 + 0.4);
      return clear(x, y) && (f.n.x * k * (px - x) + f.n.y * k * (pz - y)) > 0;
    });
    // A flat area counts when some part of it can be seen.
    const has = (t) => (g0?.items ?? []).some((i) => {
      if (i.type !== t) return false;
      const c = Math.cos(((i.rot || 0) * Math.PI) / 180), n = Math.sin(((i.rot || 0) * Math.PI) / 180);
      const at = [-0.45, -0.3, -0.15, 0, 0.15, 0.3, 0.45];
      return at.flatMap((a) => at.map((b) => [a, b])).some(([a, b]) => clear(i.x + a * i.w * c - b * i.d * n, i.y + a * i.w * n + b * i.d * c));
    });
    if (entry) spots.push('One adult standing at the door nearest the camera, relaxed, looking out');
    if (has('path') || has('paving') || has('driveway')) spots.push(`One adult walking along the ${has('path') ? 'path' : has('paving') ? 'paving' : 'driveway'} toward the ${entry ? 'entrance' : 'building'}, seen from behind or from the side`);
    if (data.levels.some((l, i) => i > 0 && l.openings.length)) spots.push('One person at an upper-floor balcony or window, looking out at the view');
    if (lively && (has('patio') || has('pool'))) spots.push(`Two people seated ${has('pool') ? 'beside the pool' : 'on the patio'}, talking`);
    if (lively && has('lawn')) spots.push('A child playing on the lawn, well clear of the building');
    if (!spots.length) spots.push('One or two adults standing near the building, in conversation');
    for (const s of spots.slice(0, lively ? 5 : 3)) out.push(`- ${s}.`);
    out.push(`- Natural, candid and unposed; nobody looks at the camera. Correct scale: an ordinary door is about ${opts.feet ? '7 ft' : '2.1 m'} tall. Place people only on ground, paving or floors that exist in the image, never in front of the main view of the building. No one else${lively ? '' : ', no vehicles, no animals'}.`);
  }
  out.push('');
  out.push('STYLE', '- Looks like a real photograph for an architecture magazine: full-frame camera, ' + (high ? 'aerial drone shot' : eye > 2.5 ? '35 mm lens' : '35 mm lens at standing eye level') + ', everything sharp, natural colour, true vertical lines.', '- No text, labels, watermarks, borders or grid lines.');
  if (opts.notes?.trim()) out.push('', 'ALSO', ...opts.notes.trim().split('\n').map((s) => '- ' + s.trim()).filter((s) => s.length > 2));
  return out.join('\n');
}
