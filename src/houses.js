// The built-in example house.

import { emptyProject, emptyLevel, uid, makeItem, OPENING_DEFAULTS } from './model.js';

const STONE = '#e7e0d1', TIMBER = '#a8733f', DARK = '#23272c', TILE = '#7c4b37', SOFFIT = '#b98450';

/**
 * A six-bedroom house in a modern classical manner: a symmetrical limestone block (20 x 11 m)
 * with projecting corner bays carrying balconies, a tall flat-topped entrance frame, large
 * dark-framed glazing, timber panels and a low terracotta hipped roof with deep eaves. Two rear
 * wings enclose a garden court. Plan: x to the right, y towards the front.
 */
export function sampleProject() {
  const p = emptyProject();
  p.settings.name = 'Modern classical house';
  p.settings.wallHeight = 3.2;
  p.settings.wallThickness = 0.3;
  const H = 3.2, RISE = (H + 0.3) / 2;

  const build = (name) => {
    const L = emptyLevel(name);
    const wall = (ax, ay, bx, by, thickness, o = {}) => {
      const w = { id: uid(), a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness, height: H, ...o };
      L.walls.push(w);
      return w;
    };
    /** Place an opening by plan coordinate: x along a wall that runs across, y along one that runs up. */
    const at = (w, c) => (Math.abs(w.b.x - w.a.x) > Math.abs(w.b.y - w.a.y) ? (c - w.a.x) / (w.b.x - w.a.x) : (c - w.a.y) / (w.b.y - w.a.y));
    const win = (w, c, width = 1.4, height = 2.6, sill = 0.1, o = {}) => L.openings.push({ id: uid(), type: 'window', wall: w.id, t: at(w, c), width, height, sill, color: DARK, ...o });
    const door = (w, c, width = 0.9, o = {}) => L.openings.push({ id: uid(), type: 'door', wall: w.id, t: at(w, c), ...OPENING_DEFAULTS.door, width, height: 2.3, swing: false, ...o });
    return {
      L, win, door,
      X: (ax, ay, bx, by, o) => wall(ax, ay, bx, by, 0.3, { color: STONE, ...o }), // outside wall, limestone
      W: (ax, ay, bx, by, o) => wall(ax, ay, bx, by, 0.15, o),                     // partition
      glazed: (w, c, width, o = {}) => door(w, c, width, { height: 2.7, glazed: true, color: DARK, open: 0, ...o }),
      I: (type, x, y, rot = 0, over) => L.items.push(makeItem(type, x, y, rot, over)),
      note: (x, y, text, size = 0.3) => L.notes.push({ id: uid(), x, y, text, size }),
      dim: (ax, ay, bx, by, offset) => L.dims.push({ id: uid(), a: { x: ax, y: ay }, b: { x: bx, y: by }, offset }),
    };
  };

  /** Outside walls shared by both floors: sides, rear wings and the wall onto the court. */
  const shell = ({ X }) => ({
    west: X(0, 0, 0, 11), east: X(20, 11, 20, 0),
    court: X(13, 0, 7, 0),
    lwE: X(7, 0, 7, -9.5), lwN: X(7, -9.5, 0, -9.5), lwW: X(0, -9.5, 0, 0),
    rwW: X(13, -9.5, 13, 0), rwN: X(20, -9.5, 13, -9.5), rwE: X(20, 0, 20, -9.5),
    k0: X(0, 0, 7, 0, { thickness: 0.2, color: undefined }), g0: X(13, 0, 20, 0, { thickness: 0.2, color: undefined }),
  });
  const pier = (B, y1 = 12.9, o) => [B.X(8, 11, 8, y1, { thickness: 0.8, ...o }), B.X(12, 11, 12, y1, { thickness: 0.8, ...o })];

  // ---- Ground floor and grounds
  {
    const B = build('Ground floor');
    const { L, X, W, win, door, glazed, I, note, dim } = B;
    const s = shell(B);
    // Front: corner bays step forward 2 m, the centre carries the entrance frame.
    X(0, 11, 0, 13); const bayL = X(0, 13, 6, 13); X(6, 13, 6, 11);
    const front = X(6, 11, 14, 11);
    X(14, 11, 14, 13); const bayR = X(14, 13, 20, 13); X(20, 13, 20, 11);
    pier(B);
    for (const x of [6.8, 13.2]) I('block', x, 11.17, 0, { w: 1.1, d: 0.05, h: 0.8, z: 2.7, color: TIMBER });
    I('block', 10, 11.17, 0, { w: 3.1, d: 0.05, h: 0.5, z: 2.7, color: TIMBER });
    // Bays: corner pilasters, a stone band at balcony level and wall lights
    for (const x of [0.3, 5.7, 14.3, 19.7]) I('block', x, 13.2, 0, { w: 0.9, d: 0.25, h: 4.3, color: STONE });
    for (const x of [3, 17]) I('block', x, 13.2, 0, { w: 6.5, d: 0.14, h: 0.45, z: 3.3, color: STONE });
    for (const x of [0.3, 5.7, 14.3, 19.7]) I('m_s_kator_porch_light', x, 13.42, 180, { z: 2.0 });
    for (const x of [8, 12]) I('m_s_kator_porch_light', x, 13.0, 180, { z: 2.0 });

    const hallL = W(7.5, 0, 7.5, 11), hallR = W(12.5, 0, 12.5, 11);
    const midL = W(0, 6, 7.5, 6), midR = W(12.5, 6, 20, 6);
    const svc = W(5.9, 0, 5.9, 6);                              // service passage behind the dining room
    const pass = W(14.2, 0, 14.2, 6); W(14.2, 2.6, 16, 2.6); W(16, 0, 16, 2.6);
    const ks = W(0, -2.4, 7, -2.4); W(3.2, -2.4, 3.2, 0); const lob = W(5.6, -2.4, 5.6, 0);
    const gl = W(13, -3.6, 20, -3.6), ge = W(16, -3.6, 16, 0);

    // Front openings
    win(bayL, 3, 4.0, 2.6); win(bayR, 17, 4.0, 2.6);
    win(front, 6.8, 1.1, 2.6); win(front, 13.2, 1.1, 2.6);
    door(front, 10, 1.7, { height: 2.7, color: DARK, open: 0 });
    win(front, 8.8, 0.6, 2.7, 0); win(front, 11.2, 0.6, 2.7, 0);
    // Sides and court
    win(s.west, 8.5, 1.6, 2.6); win(s.west, 3.9, 2.4, 2.6);
    win(s.east, 8.5, 1.6, 2.6); win(s.east, 3, 2.2, 2.6);
    glazed(s.court, 11.4, 1.8);
    // Kitchen wing
    win(s.lwW, -5.9, 2.4, 1.65, 1.05); glazed(s.lwE, -6, 3.0); glazed(s.lwN, 3.5, 3.6);
    door(s.lwW, -1.2, 0.95, { color: DARK });
    // Guest wing
    glazed(s.rwW, -6.5, 2.4); win(s.rwW, -1.8, 1.0, 2.6); glazed(s.rwN, 16.5, 3.6);
    win(s.rwE, -6.5, 1.6, 2.4, 0.3); win(s.rwE, -1.8, 0.8, 1.3, 1.4);
    for (const x of [3.5, 16.5]) I('block', x, -9.67, 0, { w: 3.6, d: 0.05, h: 0.8, z: 2.7, color: TIMBER });

    // Inside doors
    door(hallL, 8.5, 1.6, { height: 2.6 }); door(hallL, 5.3, 1.0, { height: 2.6 });
    door(hallR, 8.5, 1.6, { height: 2.6, swing: true }); door(hallR, 5.3, 1.0, { height: 2.6 });
    door(svc, 3.0, 1.0, { height: 2.6 }); door(midL, 5.0, 1.2, { height: 2.6 }); door(midR, 15.2, 0.9);
    door(pass, 4.4, 0.9); door(pass, 1.3, 0.8);
    door(s.k0, 6.4, 0.8); door(ks, 6.3, 0.9); door(ks, 1.6, 0.85); door(lob, -1.2, 0.8);
    door(s.g0, 13.65, 0.9); door(gl, 14.3, 0.9); door(ge, -1.8, 0.8);

    // Stair: a dog-leg in the west half of the hall, its foot towards the front door
    I('stair', 9.5, 2.9, 0, { w: 1.2, d: 2.8, h: RISE });
    I('block', 8.875, 0.8, 0, { w: 2.45, d: 1.3, h: 0.15, z: RISE - 0.15, color: TIMBER });
    I('stair', 8.25, 2.9, 180, { w: 1.2, d: 2.8, h: RISE, z: RISE });
    I('block', 8.25, 2.9, 0, { w: 1.2, d: 2.8, h: RISE, color: TIMBER });   // cupboard under the upper flight
    // Hall
    I('rug', 10, 8.3, 0, { w: 3.2, d: 4.2 });
    I('roundTable', 10, 8.3, 0, { w: 1.2, d: 1.2 }); I('m_potted_plant_02', 10, 8.3, 0, { w: 0.5, d: 0.5, h: 0.6, z: 0.75 });
    I('m_ClassicConsole_01', 7.95, 10.15, 270, { w: 1.3 }); I('m_ornate_mirror_01', 7.62, 10.15, 270, { w: 0.9, d: 0.05, h: 1.3, z: 1.2 });
    I('m_s_cc0_bench', 12.2, 10.1, 90, { w: 1.5 }); I('m_Chandelier_02', 10, 8.3, 0, { w: 1.3, d: 1.2, h: 1.6, z: 4.6 });
    I('m_potted_plant_01', 7.95, 6.7); I('m_potted_plant_01', 12.05, 6.7); I('m_potted_plant_01', 12.05, 3.6);

    // Drawing room, centred on the bay and the fireplace
    I('block', 3, 6.3, 0, { w: 2.0, d: 0.45, h: H, color: STONE }); I('m_s_scopia_fireplace2', 3, 6.78, 0);
    I('rug', 3, 9.25, 0, { w: 4.4, d: 2.9 });
    I('m_sofa_03', 3, 10.4, 180); I('armchair', 1.0, 8.5, 270); I('armchair', 5.0, 8.4, 90); I('armchair', 5.0, 9.6, 90);
    I('coffeeTable', 3, 8.9, 0, { w: 1.4, d: 0.8 });
    I('m_s_cc0_pianoAQueue', 4.5, 12.05, 90); I('m_s_cc0_pianoBench', 3.3, 12.05, 270);
    I('armchair', 1.2, 12.1, 180); I('floorLamp', 0.5, 12.5); I('m_potted_plant_01', 0.6, 6.6); I('m_potted_plant_01', 6.9, 10.4);
    // Dining room
    I('rug', 2.9, 3.0, 0, { w: 4.6, d: 3.4 });
    I('m_dining_table', 2.9, 3.0, 0, { w: 3.0, d: 1.3 });
    for (const x of [1.85, 2.55, 3.25, 3.95]) { I('m_dining_chair_02', x, 2.0, 0); I('m_dining_chair_02', x, 4.0, 180); }
    I('m_dining_chair_02', 1.05, 3.0, 270); I('m_dining_chair_02', 4.75, 3.0, 90);
    I('m_modern_wooden_cabinet', 3.0, 0.45, 0); I('m_Chandelier_02', 2.9, 3.0, 0, { w: 1.0, d: 0.95, h: 1.1, z: 2.0 });
    I('m_ClassicConsole_01', 7.1, 1.2, 90);
    // Kitchen and family room, open to the pergola and the court
    for (const y of [-8.3, -7.1, -4.7]) I('counter', 0.47, y, 270);
    I('sinkCounter', 0.47, -5.9, 270); I('stove', 0.47, -3.8, 270); I('m_s_ccby_hood', 0.45, -3.8, 270, { z: 1.7 });
    I('fridge', 6.5, -8.9, 90, { w: 0.8 }); I('fridge', 6.5, -8.05, 90, { w: 0.8 });
    I('m_s_fal_kitchenIsland', 2.9, -6.6, 90, { w: 2.4 });
    for (const y of [-7.3, -6.6, -5.9]) I('m_bar_chair_round_01', 3.85, y, 90);
    I('roundTable', 5.5, -6.0, 0, { w: 1.3, d: 1.3 });
    for (const [x, y, r] of [[5.5, -6.95, 0], [5.5, -5.05, 180], [4.6, -6.0, 270], [6.4, -6.0, 90]]) I('chair', x, y, r);
    I('m_s_cc0_L_shaped_sofa', 3.9, -3.2, 180, { w: 2.6 }); I('coffeeTable', 3.9, -4.4, 0, { w: 1.0, d: 0.5 });
    I('m_potted_plant_01', 6.55, -4.0);
    // Utility and pantry
    I('m_s_ccby_washing_machine', 1.4, -0.45, 180); I('m_s_scopia_dryer_machine', 2.1, -0.45, 180); I('sinkCounter', 2.7, -1.75, 90, { w: 1.1 });
    I('bookshelf', 4.4, -0.3, 180, { w: 2.0 }); I('m_s_kator_fridge', 3.65, -1.95, 0);
    // Library
    I('m_s_fal_bookcase', 13.5, 6.3, 0, { h: 2.6 }); I('m_s_fal_bookcase', 16.75, 6.3, 0, { h: 2.6 }); I('m_s_fal_bookcase', 18.6, 6.3, 0, { h: 2.6 });
    I('m_s_fal_bookcase', 19.65, 6.95, 90, { w: 1.5, h: 2.6 }); I('m_s_fal_bookcase', 19.65, 10.1, 90, { w: 1.5, h: 2.6 });
    I('m_s_cc0_lbDesk', 17, 11.9, 0, { w: 1.9 }); I('m_s_fal_officeChair2', 17, 12.5, 180);
    I('rug', 16.2, 8.6, 0, { w: 4.2, d: 2.8 }); I('m_sofa_03', 16.2, 9.7, 180, { w: 2.3 });
    I('armchair', 14.4, 8.2, 270); I('armchair', 18.2, 8.2, 90); I('coffeeTable', 16.2, 8.3);
    I('floorLamp', 13.0, 10.5); I('m_potted_plant_01', 19.4, 12.4);
    // Passage, WC and snug
    I('wardrobe', 15.1, 2.98, 0, { w: 1.6 }); I('toilet', 15.1, 0.5, 0); I('washbasin', 15.65, 1.9, 90, { w: 0.6, d: 0.42 });
    I('m_s_ccby_cornerSofa', 18.55, 1.25, 0, { w: 2.6, d: 2.0 }); I('m_s_ccby_tvStand', 18.55, 5.6, 180); I('m_s_fal_curvedWallOLEDTV', 18.55, 5.85, 180, { z: 1.1 });
    I('rug', 18.0, 3.6, 0, { w: 3.0, d: 2.0 }); I('coffeeTable', 18.0, 3.4); I('floorLamp', 16.5, 0.5);
    // Guest suite (bedroom 6)
    I('bedDouble', 17.2, -4.72, 180, { w: 1.8 }); I('nightstand', 15.95, -3.92, 180); I('nightstand', 18.45, -3.92, 180);
    I('rug', 17.0, -6.6, 0, { w: 3.2, d: 2.0 }); I('m_s_cc0_lbDesk', 19.5, -8.5, 90, { w: 1.4, d: 0.6 }); I('chair', 18.9, -8.5, 270); I('armchair', 13.8, -8.8, 270);
    I('wardrobe', 15.1, -0.5, 180, { w: 1.6 }); I('m_painted_wooden_bench', 15.6, -2.9, 90, { w: 1.0, d: 0.4 });
    I('m_s_fal_shower_cabin', 19.3, -3.0, 0); I('toilet', 19.45, -0.5, 180); I('m_s_fal_bathroom_sink', 17.3, -0.42, 180);

    // Entrance: stone porch, shallow steps and the path on the axis
    I('paving', 10, 13.1, 0, { w: 6.4, d: 3.9, h: 0.12, color: STONE });
    I('paving', 10, 15.35, 0, { w: 7.2, d: 0.6, h: 0.08, color: STONE }); I('paving', 10, 15.95, 0, { w: 8.0, d: 0.6, h: 0.04, color: STONE });
    I('paving', 10, 20.6, 0, { w: 4.4, d: 8.8, h: 0.02, color: '#d9d2c2' });
    for (const x of [7.9, 12.1]) I('m_potted_plant_01', x, 14.4, 0, { w: 0.9, d: 0.9, h: 2.2, z: 0.12 });
    for (const x of [0.8, 1.9, 3.0, 4.1, 5.2]) { I('m_s_scopia_bush', x, 13.8, 0, { w: 1.0, d: 0.9, h: 0.8 }); I('m_s_scopia_bush', 20 - x, 13.8, 0, { w: 1.0, d: 0.9, h: 0.8 }); }
    for (const x of [6.8, 13.2]) I('m_s_scopia_lavender_bush', x, 12.0);
    for (const y of [17.2, 19.4, 21.6, 23.8]) { I('m_s_scopia_bush', 7.2, y, 0, { w: 0.9, d: 0.9, h: 0.7 }); I('m_s_scopia_bush', 12.8, y, 0, { w: 0.9, d: 0.9, h: 0.7 }); }
    // Grounds
    I('lawn', 11, 0.5, 0, { w: 54, d: 53 });
    I('gravel', -7.25, 11.75, 0, { w: 6.5, d: 30.5 }); I('paving', -3, -10.5, 0, { w: 2.2, d: 2, h: 0.03, color: '#d9d2c2' }); I('paving', -2, -1.2, 0, { w: 4, d: 1.4, h: 0.03, color: '#d9d2c2' });
    for (let x = -14.5; x <= 36.5; x += 3) { I('m_s_scopia_hedgeTextured', x, -25.4, 0, { w: 3, h: 1.6 }); if ((x < -11 || x > -3.4) && Math.abs(x - 10) > 2.6) I('m_s_scopia_hedgeTextured', x, 26.4, 0, { w: 3, h: 1.2 }); }
    for (let y = -24; y <= 25; y += 3) { I('m_s_scopia_hedgeTextured', -15.6, y, 90, { w: 3, h: 1.6 }); I('m_s_scopia_hedgeTextured', 37.6, y, 90, { w: 3, h: 1.6 }); }
    for (const [x, y] of [[30, 20], [31, 6], [30, -8], [33, -20], [-11.5, -21], [22.5, 22], [-2, 22]]) I('m_s_trees_tree', x, y);
    for (const [x, y] of [[25, 15], [33.5, -4], [-12.5, -15], [25, 0]]) I('m_s_trees_quakingAspen', x, y);
    // Court, terrace and pool
    I('paving', 10, -4.8, 0, { w: 6.0, d: 9.6, h: 0.04, color: '#d9d2c2' });
    I('paving', 10, -11.6, 0, { w: 24, d: 4.2, h: 0.04, color: '#d9d2c2' });
    I('m_s_ccby_fountain', 10, -5.2, 0, { w: 1.8, d: 1.8, h: 1.3 });
    I('m_s_kator_cafe_table', 8.6, -1.6); I('m_s_kator_cafe_chair', 7.95, -1.6, 270); I('m_s_kator_cafe_chair', 9.25, -1.6, 90);
    for (const x of [7.6, 12.4]) I('m_potted_plant_01', x, -8.9, 0, { w: 0.8, d: 0.8, h: 1.8 });
    I('m_s_fal_pergola', 3.5, -11.9, 0, { w: 5.2, d: 3.4 }); I('m_dining_table', 3.5, -11.9, 0, { w: 2.8, d: 1.1 });
    for (const x of [2.5, 3.5, 4.5]) { I('m_dining_chair_02', x, -12.75, 0); I('m_dining_chair_02', x, -11.05, 180); }
    I('m_s_fal_barbecue', -1.0, -11.0, 270, { w: 0.6, d: 0.7, h: 0.9 });
    I('m_s_fal_canapeJardin', 16.5, -12.9, 0, { w: 2.6, h: 0.9 }); I('m_s_fal_canapeJardin', 14.4, -11.7, 270, { w: 2.2, h: 0.9 }); I('coffeeTable', 16.5, -11.6);
    I('paving', 10, -18.6, 0, { w: 18, d: 9.8, h: 0.04, color: '#d9d2c2' });
    I('pool', 10, -19.4, 0, { w: 13, d: 4.8 });
    for (const x of [8.2, 9.4, 10.6, 11.8]) I('m_s_ccby_poolLounge', x, -15.3, 180);
    for (const x of [7.0, 13.0]) I('m_s_cc0_umbrella', x, -15.2, 0, { w: 2.2, d: 2.2, h: 2.4 });
    // Garage court on the service side, reached by the side drive
    {
      const o = {};
      const gs = X(-10.5, -3.5, -4, -3.5, o); const gx = X(-4, -3.5, -4, -10.5, o); X(-4, -10.5, -10.5, -10.5, o); X(-10.5, -10.5, -10.5, -3.5, o);
      door(gs, -7.25, 5.0, { height: 2.4, color: TIMBER, open: 0 }); door(gx, -8, 0.9, { color: DARK });
      I('m_s_fal_etabli', -9.9, -8.5, 270); I('bookshelf', -6, -10.2, 0, { w: 2.4 });
    }

    note(10, 6.9, 'Hall'); note(3, 7.3, 'Drawing room'); note(2.9, 5.15, 'Dining room'); note(4.6, -5.0, 'Kitchen');
    note(4.4, -1.3, 'Pantry', 0.2); note(1.6, -1.4, 'Utility', 0.2); note(16.3, 6.95, 'Library', 0.26); note(17.2, 4.5, 'Snug'); note(6.7, 4.2, 'Passage', 0.18); note(13.35, 3.4, 'Passage', 0.18);
    note(15.1, 1.3, 'WC', 0.2); note(16.5, -7.9, 'Bedroom 6'); note(18, -1.9, 'Shower', 0.2); note(14.5, -2.1, 'Lobby', 0.2);
    note(10, -7.4, 'Garden court'); note(10, -13.0, 'Terrace'); note(-7.25, -7, 'Garage'); note(-7.25, 12, 'Drive'); note(10, 22.5, 'Entrance path');
    dim(0, 13, 20, 13, 2.2); dim(0, 13, 6, 13, 1.2); dim(14, 13, 20, 13, 1.2);
    dim(20, -9.5, 20, 0, -1.6); dim(20, 0, 20, 13, -1.6); dim(7, -9.5, 13, -9.5, -1.2);
    p.levels = [L];
  }

  // ---- First floor
  {
    const B = build('First floor');
    const { L, X, W, win, door, glazed, I, note } = B;
    const s = shell(B);
    const f1 = X(0, 11, 6, 11), f2 = X(6, 11, 14, 11), f3 = X(14, 11, 20, 11);
    pier(B);
    // Balconies: stone parapets over the bays with a metal rail above; a railed ledge in the entrance frame
    const low = { height: 0.8, thickness: 0.25 };
    X(0, 11, 0, 13, low); X(0, 13, 6, 13, low); X(6, 13, 6, 11, low);
    X(14, 11, 14, 13, low); X(14, 13, 20, 13, low); X(20, 13, 20, 11, low);
    X(8, 12.75, 12, 12.75, { height: 0.3, thickness: 0.2 });
    I('block', 10, 12.75, 0, { w: 3.2, d: 0.05, h: 0.05, z: 1.02, color: DARK });
    for (const x of [8.9, 10, 11.1]) I('block', x, 12.75, 0, { w: 0.05, d: 0.05, h: 0.74, z: 0.3, color: DARK });
    for (const x of [3, 17]) I('block', x, 13, 0, { w: 6.2, d: 0.06, h: 0.06, z: 1.02, color: DARK });
    for (const x of [0.2, 1.6, 3, 4.4, 5.8]) for (const m of [x, 14 + x]) I('block', m, 13, 0, { w: 0.05, d: 0.05, h: 0.24, z: 0.8, color: DARK });
    // Timber: spandrels under the link windows, panels beside the balcony doors and on the wing ends
    for (const x of [6.8, 13.2]) I('block', x, 11.17, 0, { w: 1.1, d: 0.05, h: 0.1, color: TIMBER });
    for (const x of [0.6, 5.4, 14.6, 19.4]) I('block', x, 11.17, 0, { w: 0.8, d: 0.05, h: 2.8, color: TIMBER });
    for (const x of [3.5, 16.5]) I('block', x, -9.67, 0, { w: 3.6, d: 0.05, h: 0.3, color: TIMBER });

    const hallL = W(7.5, 0, 7.5, 11), hallR = W(12.5, 0, 12.5, 11);
    const rail = { height: 1.0, thickness: 0.08, color: DARK };
    W(8.85, 4.4, 10.15, 4.4, rail); W(10.15, 0, 10.15, 4.4, rail);    // round the stairwell
    W(7.5, 6.1, 12.5, 6.1, rail);                                    // bridge over the hall
    I('void', 8.9, 2.25, 0, { w: 2.5, d: 4.2 }); I('void', 10, 8.55, 0, { w: 4.8, d: 4.7 });
    // West side: the principal suite
    W(5.3, 0, 5.3, 6); const m6 = W(0, 6, 7.5, 6), m34 = W(0, 3.4, 5.3, 3.4);
    // East side: two bedrooms off a short corridor
    W(14.7, 0, 14.7, 4.5); const e6 = W(12.5, 6, 20, 6), e2 = W(14.7, 6, 14.7, 11), e45 = W(14.7, 4.5, 16.6, 4.5);
    W(16.6, 4.5, 16.6, 6); W(17.8, 0, 17.8, 2.4); const e3 = W(17.8, 2.4, 20, 2.4);
    // Wings
    const b4 = W(0, -4, 7, -4), b4e = W(3.6, -4, 3.6, 0), b5 = W(13, -4, 20, -4), b5e = W(16.4, -4, 16.4, 0);

    // Front: glazed doors onto the balconies, link windows over those below
    glazed(f1, 3, 3.6); glazed(f3, 17, 3.6); win(f2, 10, 3.0, 2.6);
    win(f2, 6.8, 1.1, 2.6); win(f2, 13.2, 1.1, 2.6);
    win(s.west, 8.5, 1.6, 2.6); win(s.west, 4.0, 1.0, 1.7, 1.0); win(s.west, 1.7, 1.0, 1.4, 1.3);
    win(s.east, 8.5, 1.6, 2.6); win(s.east, 5.25, 0.8, 2.6); win(s.east, 3.4, 1.4, 2.4, 0.3); win(s.east, 1.2, 0.7, 1.3, 1.4);
    win(s.court, 8.9, 2.0, 2.6); win(s.court, 11.4, 1.8, 2.6);
    win(s.lwW, -6.8, 1.6, 2.4, 0.3); win(s.lwW, -2, 0.8, 1.3, 1.4); win(s.lwN, 3.5, 3.6, 2.4, 0.3); win(s.lwE, -6.8, 1.6, 2.4, 0.3); win(s.lwE, -2, 1.0, 2.4, 0.3);
    win(s.rwE, -6.8, 1.6, 2.4, 0.3); win(s.rwE, -2, 0.8, 1.3, 1.4); win(s.rwN, 16.5, 3.6, 2.4, 0.3); win(s.rwW, -6.8, 1.6, 2.4, 0.3); win(s.rwW, -2, 1.0, 2.4, 0.3);

    door(hallL, 5.25, 1.3, { open: 90 }); door(hallR, 5.25, 1.3, { open: 90 });
    door(m6, 6.4, 0.95); door(m6, 4.6, 0.9); door(m34, 4.4, 0.9);
    door(e6, 15.3, 0.95); door(e2, 8.5, 0.8); door(e45, 16.0, 0.95); door(e3, 18.9, 0.8);
    door(s.k0, 6.2, 0.95); door(b4, 5.6, 0.95); door(b4e, -2, 0.8);
    door(s.g0, 13.8, 0.95); door(b5, 14.4, 0.95); door(b5e, -2, 0.8);

    // Principal bedroom
    I('block', 3, 6.3, 0, { w: 2.0, d: 0.45, h: H, color: STONE });
    I('m_s_cc0_bed3', 6.2, 8.6, 90); I('nightstand', 7.15, 7.25, 90); I('nightstand', 7.15, 9.95, 90);
    I('rug', 4.6, 8.6, 0, { w: 3.0, d: 3.6 }); I('m_vintage_day_bed', 3, 7.0, 0);
    I('armchair', 1.0, 9.6, 270); I('roundTable', 1.1, 10.55, 0, { w: 0.6, d: 0.6, h: 0.55 }); I('floorLamp', 0.5, 7.2);
    // Dressing room and bathroom
    I('wardrobe', 1.46, 3.8, 0, { w: 2.6, h: 2.4 }); I('wardrobe', 1.9, 5.6, 180, { w: 3.4, h: 2.4 }); I('m_painted_wooden_bench', 4.75, 8.6, 90, { w: 1.1 });
    I('bathtub', 2.4, 1.7, 0, { w: 1.8, d: 0.85 }); I('m_s_fal_bathroom_sink', 3.2, 0.42, 0); I('m_s_fal_bathroom_sink', 4.5, 0.42, 0);
    I('m_s_fal_shower_cabin', 0.65, 2.75, 0, { w: 1.0, d: 1.0 }); I('toilet', 4.87, 2.2, 90);
    // West landing
    I('m_ClassicConsole_01', 5.75, 2.6, 270); I('m_potted_plant_01', 7.0, 0.6); I('armchair', 6.9, 3.6, 90, { w: 0.8, d: 0.8 });
    // Bedroom 2 with its shower room
    I('bedDouble', 17.6, 7.2, 0, { w: 1.8 }); I('nightstand', 16.35, 6.4); I('nightstand', 18.85, 6.4);
    I('rug', 17.6, 9.2, 0, { w: 3.0, d: 2.0 }); I('wardrobe', 15.15, 10.0, 270, { w: 1.6 }); I('armchair', 19.3, 10.2, 90);
    I('m_s_fal_shower_cabin', 13.1, 6.65, 0); I('toilet', 14.25, 7.3, 90); I('m_s_fal_bathroom_sink', 13.0, 9.9, 270);
    // Bedroom 3, with a desk in the window nook
    I('bedDouble', 16.2, 1.12, 0, { w: 1.6 }); I('nightstand', 15.1, 0.32); I('nightstand', 17.3, 0.32);
    I('wardrobe', 15.1, 3.3, 270, { w: 1.6 }); I('m_s_cc0_lbDesk', 19.55, 5.25, 90, { w: 1.2, d: 0.6 }); I('chair', 18.95, 5.25, 270);
    I('rug', 16.6, 3.2, 0, { w: 2.0, d: 1.4 });
    I('m_s_fal_shower_cabin', 18.4, 0.6, 0); I('toilet', 19.55, 0.6, 0); I('washbasin', 19.6, 1.8, 90, { w: 0.6, d: 0.42 });
    // East landing
    I('m_s_cc0_bookcase', 12.85, 2.6, 270, { w: 1.8 }); I('m_potted_plant_01', 13.0, 0.6);
    // Bedrooms 4 and 5 in the wings (mirror images): beds face the garden
    for (const k of [0, 1]) {
      const mx = (x) => (k ? 20 - x : x), r = (a) => (k ? (360 - a) % 360 : a);
      I('bedDouble', mx(3.0), -5.1, 180, { w: 1.8 }); I('nightstand', mx(1.75), -4.3, 180); I('nightstand', mx(4.25), -4.3, 180);
      I('rug', mx(3.0), -7.0, 0, { w: 3.2, d: 2.0 }); I('m_s_cc0_lbDesk', mx(0.45), -8.3, r(270), { w: 1.4, d: 0.6 }); I('chair', mx(1.05), -8.3, r(90));
      I('armchair', mx(6.2), -8.7, r(90)); I('floorLamp', mx(6.6), -7.9);
      I('wardrobe', mx(4.45), -0.5, 180, { w: 1.6 }); I('m_painted_wooden_bench', mx(4.0), -3.0, r(270), { w: 1.0, d: 0.4 });
      I('bathtub', mx(0.6), -2.0, r(270), { w: 1.7 }); I('toilet', mx(2.9), -3.55, 0); I('m_s_fal_bathroom_sink', mx(2.6), -0.42, 180);
    }
    // Balconies, furnished to look out
    for (const x of [3, 17]) { I('armchair', x - 1.6, 11.85, 0, { w: 0.8, d: 0.75 }); I('armchair', x + 1.6, 11.85, 0, { w: 0.8, d: 0.75 }); I('roundTable', x, 12.0, 0, { w: 0.6, d: 0.6, h: 0.5 }); I('m_potted_plant_02', x - 2.45, 12.4); I('m_potted_plant_02', x + 2.45, 12.4); }
    I('roofHip', -7.25, -7, 0, { w: 7.1, d: 7.6, pitch: 20, color: TILE, soffit: SOFFIT });

    note(3.2, 10.4, 'Principal bedroom'); note(2.6, 4.7, 'Dressing', 0.22); note(2.9, 2.6, 'Bathroom', 0.22); note(6.4, 1.6, 'Landing', 0.2);
    note(11.3, 5.0, 'Bridge', 0.2); note(10, 8.9, 'Open to hall', 0.22); note(17.6, 10.3, 'Bedroom 2'); note(13.6, 8.4, 'Shower', 0.2);
    note(18.4, 3.6, 'Bedroom 3', 0.22); note(13.6, 4.2, 'Landing', 0.2); note(3.5, -7.6, 'Bedroom 4'); note(16.5, -7.6, 'Bedroom 5');
    note(1.9, -2.6, 'Bath', 0.2); note(18.1, -2.6, 'Bath', 0.2); note(3, 11.6, 'Balcony', 0.2); note(17, 11.6, 'Balcony', 0.2);
    p.levels.push(L);
  }

  // ---- Roof: one low pitch throughout, deep eaves with timber soffits
  {
    const B = build('Roof');
    const { L, X, I } = B;
    const roof = { pitch: 20, color: TILE, soffit: SOFFIT };
    I('roofHip', 10, 5.5, 0, { w: 21.2, d: 12.2, ...roof });
    I('roofHip', 3.5, -3.55, 0, { w: 8.2, d: 13.1, ...roof });
    I('roofHip', 16.5, -3.55, 0, { w: 8.2, d: 13.1, ...roof });
    // The entrance frame rises above the eaves under its own raised hip
    const top = { height: 0.8 };
    pier(B, 12.9, top); X(8, 9.6, 8, 11, { ...top, thickness: 0.8 }); X(12, 9.6, 12, 11, { ...top, thickness: 0.8 });
    X(8, 12.9, 12, 12.9, { ...top, thickness: 0.5 }); X(8, 9.6, 12, 9.6, top);
    I('roofHip', 10, 9.6, 0, { w: 5.0, d: 7.4, z: 0.8, ...roof });
    I('chimney', 3, 6.0, 0, { h: 3.6 });
    p.levels.push(L);
  }

  p.sections.push({ id: uid(), name: 'B', a: { x: 8.4, y: -24 }, b: { x: 8.4, y: 17 } });
  p.sections.push({ id: uid(), name: 'A', a: { x: -3, y: 9.9 }, b: { x: 23, y: 9.9 } });
  return p;
}
