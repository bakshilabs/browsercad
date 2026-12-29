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
    // Front: corner bays step forward 1.2 m, the centre carries the entrance frame.
    X(0, 11, 0, 12.2); const bayL = X(0, 12.2, 6, 12.2); X(6, 12.2, 6, 11);
    const front = X(6, 11, 14, 11);
    X(14, 11, 14, 12.2); const bayR = X(14, 12.2, 20, 12.2); X(20, 12.2, 20, 11);
    pier(B);
    for (const x of [6.8, 13.2]) B.I('block', x, 11.17, 0, { w: 1.1, d: 0.05, h: 0.4, z: 2.8, color: TIMBER });
    for (const x of [8.75, 11.25]) B.I('block', x, 11.17, 0, { w: 0.7, d: 0.05, h: 0.3, z: 2.9, color: TIMBER });
    B.I('block', 10, 11.17, 0, { w: 1.8, d: 0.05, h: 0.3, z: 2.9, color: TIMBER });

    const hallL = W(7.5, 0, 7.5, 11), hallR = W(12.5, 0, 12.5, 11);
    const midL = W(0, 6, 7.5, 6), midR = W(12.5, 6, 20, 6);
    const pass = W(14, 0, 14, 6); W(14, 2.6, 16, 2.6); const snugW = W(16, 0, 16, 6);
    const util = W(0, -7.2, 7, -7.2); const pan = W(2, 0, 2, -2); W(0, -2, 2, -2);
    const gl = W(13, -3.6, 20, -3.6), ge = W(16, -3.6, 16, 0);

    // Front openings
    win(bayL, 3, 3.4, 2.7); win(bayR, 17, 3.4, 2.7);
    win(front, 6.8, 1.1, 2.7); win(front, 13.2, 1.1, 2.7);
    door(front, 10, 1.7, { height: 2.9, color: DARK, swing: true });
    win(front, 8.8, 0.6, 2.9, 0); win(front, 11.2, 0.6, 2.9, 0);
    // Sides and court
    win(s.west, 8.5, 1.6, 2.7); win(s.west, 3, 2.6, 2.7);
    win(s.east, 8.5, 1.6, 2.7); win(s.east, 3, 2.2, 2.7);
    win(s.court, 10, 2.4, 1.0, 2.05);
    // Kitchen wing
    win(s.lwW, -4.6, 3.2, 1.5, 1.05); glazed(s.lwE, -3.6, 3.2); win(s.lwN, 4.6, 1.2, 1.2, 1.0);
    door(s.lwW, -8.35, 0.95, { color: DARK });
    // Guest wing
    glazed(s.rwW, -6.5, 2.4); win(s.rwW, -1.8, 1.0, 2.6); win(s.rwN, 16.5, 2.6, 2.4, 0.3);
    win(s.rwE, -6.5, 1.6, 2.4, 0.3); win(s.rwE, -1.8, 0.8, 1.0, 1.4);

    // Inside doors
    door(hallL, 8.5, 1.6, { height: 2.6 }); door(hallL, 5.1, 1.1, { height: 2.6 });
    door(hallR, 8.5, 1.6, { height: 2.6 }); door(hallR, 5.1, 1.1, { height: 2.6 });
    door(midL, 5.4, 1.6, { height: 2.6 }); door(midR, 18.2, 1.0);
    door(pass, 4.3, 0.8); door(pass, 1.3, 0.8);
    door(s.k0, 4.6, 2.4, { height: 2.6, open: 0 }); door(pan, -1, 0.8); door(util, 5.9, 0.9);
    door(s.g0, 13.5, 0.9); door(gl, 14.3, 0.9); door(ge, -1.8, 0.8);
    void snugW;

    // Stair: two flights round a half landing against the court wall
    I('stair', 8.4, 2.9, 0, { w: 1.5, d: 2.8, h: RISE });
    I('block', 10, 0.83, 0, { w: 4.7, d: 1.35, h: 0.15, z: RISE - 0.15, color: TIMBER });
    I('stair', 11.6, 2.9, 180, { w: 1.5, d: 2.8, h: RISE, z: RISE });
    I('block', 9.2, 2.9, 0, { w: 0.08, d: 2.8, h: 2.7, color: DARK });   // balustrade to the lower flight
    // Hall
    I('rug', 10, 8.3, 0, { w: 3.2, d: 4.2 });
    I('roundTable', 10, 8.3, 0, { w: 1.2, d: 1.2 }); I('m_potted_plant_02', 10, 8.3, 0, { w: 0.5, d: 0.5, h: 0.6, z: 0.75 });
    I('m_ClassicConsole_01', 7.95, 10.2, 270); I('m_ornate_mirror_01', 7.62, 10.2, 270, { w: 0.9, d: 0.05, h: 1.3, z: 1.2 });
    I('m_s_cc0_bench', 12.2, 10.0, 90); I('m_Chandelier_02', 10, 8.3, 0, { w: 1.3, d: 1.2, h: 1.6, z: 4.6 });
    I('m_potted_plant_01', 7.95, 6.7); I('m_potted_plant_01', 12.05, 6.7);

    // Drawing room (with the bay)
    I('m_s_scopia_fireplace2', 2.2, 6.4, 0); I('block', 2.2, 6.3, 0, { w: 2.0, d: 0.45, h: H, color: STONE });
    I('rug', 3.2, 9.0, 0, { w: 4.4, d: 3.2 });
    I('m_sofa_03', 3.2, 10.6, 180); I('m_sofa_03', 0.95, 9.0, 270, { w: 2.2 }); I('armchair', 5.3, 8.4, 90); I('armchair', 5.3, 9.7, 90);
    I('coffeeTable', 3.2, 9.0, 0, { w: 1.4, d: 0.8 });
    I('m_s_cc0_pianoAQueue', 6.3, 6.95, 0); I('m_s_cc0_pianoBench', 6.3, 8.05, 180);
    I('floorLamp', 0.5, 10.6); I('m_potted_plant_01', 0.6, 6.6);
    // Dining room
    I('rug', 3.4, 3.0, 0, { w: 5.2, d: 3.4 });
    I('m_dining_table', 3.4, 3.0, 0, { w: 3.4, d: 1.3 });
    for (const x of [2.2, 3.0, 3.8, 4.6]) { I('m_dining_chair_02', x, 2.0, 0); I('m_dining_chair_02', x, 4.0, 180); }
    I('m_dining_chair_02', 1.3, 3.0, 270); I('m_dining_chair_02', 5.5, 3.0, 90);
    I('m_modern_wooden_cabinet', 0.55, 5.2, 270); I('m_Chandelier_02', 3.4, 3.0, 0, { w: 1.0, d: 0.95, h: 1.1, z: 2.0 });
    I('m_potted_plant_01', 7.0, 0.6);
    // Kitchen and family room
    for (const y of [-6.5, -5.3, -2.9]) I('counter', 0.47, y, 270);
    I('sinkCounter', 0.47, -4.1, 270); I('stove', 0.47, -2.35, 270, { d: 0.62 });
    I('m_s_ccby_hood', 0.45, -2.35, 270, { z: 1.7 });
    for (const x of [0.75, 1.95]) I('counter', x, -6.73, 0);
    I('fridge', 3.0, -6.7, 0, { w: 0.9 }); I('fridge', 3.95, -6.7, 0, { w: 0.9 });
    I('m_s_fal_kitchenIsland', 2.9, -4.5, 90, { w: 2.8 });
    for (const y of [-5.3, -4.5, -3.7]) I('m_bar_chair_round_01', 3.85, y, 90);
    I('roundTable', 5.2, -6.0, 0, { w: 1.3, d: 1.3 });
    for (const [x, y, r] of [[5.2, -6.95, 0], [5.2, -5.05, 180], [4.25, -6.0, 270], [6.15, -6.0, 90]]) I('chair', x, y, r);
    I('m_s_cc0_L_shaped_sofa', 5.4, -1.15, 180, { w: 2.6 }); I('m_s_fal_curvedWallOLEDTV', 2.25, -1.0, 270, { z: 1.0 });
    I('coffeeTable', 4.4, -1.3, 90, { w: 0.9, d: 0.5 });
    // Pantry and utility
    I('bookshelf', 0.4, -1.0, 270, { w: 1.5 }); I('m_s_kator_fridge', 1.4, -0.5, 0);
    I('m_s_ccby_washing_machine', 0.6, -9.05, 0); I('m_s_scopia_dryer_machine', 1.35, -9.05, 0);
    I('sinkCounter', 2.4, -9.03, 0); I('counter', 3.6, -9.03, 0); I('wardrobe', 3.0, -7.65, 180, { w: 2.4 }); I('m_painted_wooden_bench', 6.5, -8.4, 90);
    // Library
    for (const x of [13.5, 15.35, 17.2]) I('m_s_fal_bookcase', x, 6.3, 0, { h: 2.6 });
    I('m_s_fal_bookcase', 19.65, 6.95, 90, { w: 1.5, h: 2.6 }); I('m_s_fal_bookcase', 19.65, 10.1, 90, { w: 1.5, h: 2.6 });
    I('m_s_cc0_lbDesk', 17, 10.9, 0, { w: 1.9 }); I('m_s_fal_officeChair2', 17, 11.6, 0);
    I('rug', 16.2, 8.6, 0, { w: 4.2, d: 2.8 }); I('m_sofa_03', 16.2, 9.6, 180, { w: 2.3 });
    I('armchair', 14.4, 8.0, 270); I('armchair', 18.2, 8.0, 90); I('coffeeTable', 16.2, 8.2);
    I('floorLamp', 13.0, 10.5); I('m_potted_plant_01', 19.4, 8.5);
    // Passage, cloaks, WC and snug
    I('wardrobe', 15.0, 5.55, 180, { w: 1.7 }); I('m_painted_wooden_bench', 15.55, 3.2, 90, { w: 1.0, d: 0.4 });
    I('toilet', 15.0, 0.5, 0); I('washbasin', 15.6, 1.9, 90, { w: 0.6, d: 0.42 });
    I('m_s_ccby_cornerSofa', 18.55, 1.25, 0, { w: 2.6, d: 2.0 }); I('m_s_ccby_tvStand', 18.0, 5.6, 180); I('m_s_fal_curvedWallOLEDTV', 18.0, 5.85, 180, { z: 1.1 });
    I('rug', 18.0, 3.4, 0, { w: 3.0, d: 2.0 }); I('coffeeTable', 18.0, 3.3); I('floorLamp', 16.5, 0.5);
    // Guest suite (bedroom 6)
    I('bedDouble', 16.5, -8.25, 0, { w: 1.8 }); I('nightstand', 15.25, -9.1); I('nightstand', 17.75, -9.1);
    I('rug', 16.5, -6.6, 0, { w: 3.2, d: 2.2 }); I('armchair', 19.2, -4.5, 90); I('m_s_cc0_lbDesk', 16.4, -4.05, 180, { w: 1.4, d: 0.6 }); I('chair', 16.4, -4.7, 0);
    I('wardrobe', 14.6, -0.5, 180, { w: 1.6 }); I('m_painted_wooden_bench', 15.6, -2.9, 90, { w: 1.0, d: 0.4 });
    I('m_s_fal_shower_cabin', 19.3, -3.0, 0); I('toilet', 19.45, -0.5, 180); I('m_s_fal_bathroom_sink', 17.3, -0.42, 180);

    // Entrance: stone platform, shallow steps and the path on the axis
    I('paving', 10, 13.6, 0, { w: 6.4, d: 1.6, h: 0.12, color: STONE });
    I('paving', 10, 14.7, 0, { w: 7.2, d: 0.6, h: 0.08, color: STONE }); I('paving', 10, 15.3, 0, { w: 8.0, d: 0.6, h: 0.04, color: STONE });
    I('paving', 10, 20.3, 0, { w: 4.4, d: 9.4, h: 0.02, color: '#d9d2c2' });
    for (const x of [8.0, 12.0]) I('m_potted_plant_01', x, 13.55, 0, { w: 0.9, d: 0.9, h: 2.2, z: 0.12 });
    for (const x of [0.8, 1.9, 3.0, 4.1, 5.2]) { I('m_s_scopia_bush', x, 13.0, 0, { w: 1.0, d: 0.9, h: 0.8 }); I('m_s_scopia_bush', 20 - x, 13.0, 0, { w: 1.0, d: 0.9, h: 0.8 }); }
    for (const x of [6.7, 13.3]) I('m_s_scopia_lavender_bush', x, 11.9);
    for (const y of [16.5, 19, 21.5, 24]) { I('m_s_scopia_bush', 7.2, y, 0, { w: 0.9, d: 0.9, h: 0.7 }); I('m_s_scopia_bush', 12.8, y, 0, { w: 0.9, d: 0.9, h: 0.7 }); }
    // Grounds
    I('lawn', 11, 0.5, 0, { w: 54, d: 53 });
    I('gravel', 27, 9.5, 0, { w: 6, d: 31 }); I('gravel', 18.4, 26.5, 0, { w: 23.2, d: 3 }); I('paving', 22, -1.2, 0, { w: 4, d: 1.4, h: 0.03, color: '#d9d2c2' });
    for (let x = -14.5; x <= 36.5; x += 3) { I('m_s_scopia_hedgeTextured', x, -25.4, 0, { w: 3, h: 1.6 }); if (x < 6 || x > 30.5) I('m_s_scopia_hedgeTextured', x, 26.4, 0, { w: 3, h: 1.2 }); }
    for (let y = -24; y <= 25; y += 3) { I('m_s_scopia_hedgeTextured', -15.6, y, 90, { w: 3, h: 1.6 }); I('m_s_scopia_hedgeTextured', 37.6, y, 90, { w: 3, h: 1.6 }); }
    for (const [x, y] of [[-10, 20], [-11, 6], [-10, -8], [33, -20], [-11, -21], [2, 21], [18.5, 21]]) I('m_s_trees_tree', x, y);
    for (const [x, y] of [[-11, 14], [33.5, 4], [-6, -16], [33.5, 18]]) I('m_s_trees_quakingAspen', x, y);
    // Court, terrace and pool
    I('paving', 10, -4.9, 0, { w: 5.7, d: 9.5, h: 0.04, color: '#d9d2c2' });
    I('paving', 10, -11.6, 0, { w: 24, d: 4.2, h: 0.04, color: '#d9d2c2' });
    I('m_s_ccby_fountain', 10, -4.6, 0, { w: 1.8, d: 1.8, h: 1.3 });
    I('m_s_kator_cafe_table', 8.6, -1.6); I('m_s_kator_cafe_chair', 7.95, -1.6, 270); I('m_s_kator_cafe_chair', 9.25, -1.6, 90);
    for (const x of [7.6, 12.4]) I('m_potted_plant_01', x, -8.9, 0, { w: 0.8, d: 0.8, h: 1.8 });
    I('m_s_fal_pergola', 3.5, -11.7, 0, { w: 5.2, d: 3.4 }); I('m_dining_table', 3.5, -11.7, 0, { w: 2.8, d: 1.1 });
    for (const x of [2.5, 3.5, 4.5]) { I('m_dining_chair_02', x, -12.55, 0); I('m_dining_chair_02', x, -10.85, 180); }
    I('m_s_fal_barbecue', -1.0, -10.6, 270, { w: 0.6, d: 0.7, h: 0.9 });
    I('m_s_fal_canapeJardin', 16.5, -12.6, 0, { w: 2.6, h: 0.9 }); I('m_s_fal_canapeJardin', 14.4, -11.4, 270, { w: 2.2, h: 0.9 }); I('coffeeTable', 16.5, -11.3);
    I('paving', 10, -18.6, 0, { w: 18, d: 9.8, h: 0.04, color: '#d9d2c2' });
    I('pool', 10, -19, 0, { w: 13, d: 4.8 });
    for (const x of [5.4, 7.2, 12.8, 14.6]) I('m_s_ccby_poolLounge', x, -14.9, 0);
    for (const x of [6.3, 13.7]) I('m_s_cc0_umbrella', x, -14.4, 0, { w: 2.6, d: 2.6, h: 2.4 });
    // Garage court: a detached double garage reached by the side drive
    {
      const o = { height: 2.8 };
      const gs = X(24, -3.5, 30.5, -3.5, o); X(30.5, -3.5, 30.5, -10.5, o); X(30.5, -10.5, 24, -10.5, o); const gw = X(24, -10.5, 24, -3.5, o);
      door(gs, 27.25, 5.0, { height: 2.3, color: TIMBER, open: 0 }); door(gw, -8, 0.9, { color: DARK });
      I('m_s_fal_etabli', 29.9, -8.5, 90); I('bookshelf', 26, -10.2, 0, { w: 2.4 });
      I('gravel', 27.25, -1.2, 0, { w: 6.5, d: 4.6 });
    }

    note(10, 6.9, 'Hall'); note(3.2, 7.6, 'Drawing room'); note(3.4, 1.0, 'Dining room'); note(4.6, -3.0, 'Kitchen & family');
    note(1.0, -1.7, 'Pantry', 0.2); note(4.8, -8.4, 'Utility'); note(16.3, 7.3, 'Library'); note(18, 4.6, 'Snug');
    note(13.25, 2.6, 'Passage', 0.2); note(15, 4.3, 'Cloaks', 0.2); note(15, 1.3, 'WC', 0.2);
    note(15.6, -5.2, 'Bedroom 6 (guest)'); note(18, -1.9, 'Shower', 0.2); note(14.5, -2.1, 'Lobby', 0.2);
    note(10, -6.6, 'Garden court'); note(10, -16.0, 'Pool terrace'); note(27.25, -7, 'Garage'); note(27, 12, 'Drive'); note(10, 22.5, 'Entrance path');
    dim(0, 12.2, 20, 12.2, 2.4); dim(0, 12.2, 6, 12.2, 1.3); dim(6, 11, 14, 11, 2.5); dim(14, 12.2, 20, 12.2, 1.3);
    dim(0, -9.5, 0, 0, -1.6); dim(0, 0, 0, 11, -1.6); dim(7, -9.5, 13, -9.5, -1.2);
    p.levels = [L];
  }

  // ---- First floor
  {
    const B = build('First floor');
    const { L, X, W, win, door, glazed, I, note } = B;
    const s = shell(B);
    const f1 = X(0, 11, 6, 11), f2 = X(6, 11, 14, 11), f3 = X(14, 11, 20, 11);
    pier(B);
    // Balconies: stone parapets over the bays, a metal rail in the entrance frame
    const low = { height: 0.8, thickness: 0.25 };
    X(0, 11, 0, 12.2, low); X(0, 12.2, 6, 12.2, low); X(6, 12.2, 6, 11, low);
    X(14, 11, 14, 12.2, low); X(14, 12.2, 20, 12.2, low); X(20, 12.2, 20, 11, low);
    X(8, 12.75, 12, 12.75, { height: 0.3, thickness: 0.2 });
    I('block', 10, 12.75, 0, { w: 3.2, d: 0.05, h: 0.05, z: 1.02, color: DARK });
    for (const x of [8.9, 10, 11.1]) I('block', x, 12.75, 0, { w: 0.05, d: 0.05, h: 0.74, z: 0.3, color: DARK });
    for (const x of [3, 17]) I('block', x, 12.2, 0, { w: 6.2, d: 0.06, h: 0.06, z: 1.02, color: DARK });
    // Timber panels between the link windows of the two floors, and beside the balcony doors
    for (const x of [6.8, 13.2]) I('block', x, 11.17, 0, { w: 1.1, d: 0.05, h: 0.2, color: TIMBER });
    for (const x of [0.6, 5.4, 14.6, 19.4]) I('block', x, 11.17, 0, { w: 1.0, d: 0.05, h: 2.8, color: TIMBER });
    for (const x of [0.2, 1.6, 3, 4.4, 5.8]) for (const m of [x, 14 + x]) I('block', m, 12.2, 0, { w: 0.05, d: 0.05, h: 0.24, z: 0.8, color: DARK });

    const hallL = W(7.5, 0, 7.5, 11), hallR = W(12.5, 0, 12.5, 11);
    W(7.5, 4.4, 10.75, 4.4, { height: 1.0, thickness: 0.08, color: DARK });   // balustrades of the bridge
    W(7.5, 6.1, 12.5, 6.1, { height: 1.0, thickness: 0.08, color: DARK });
    I('void', 10, 2.25, 0, { w: 4.8, d: 4.2 }); I('void', 10, 8.55, 0, { w: 4.8, d: 4.7 });
    // West side: the principal suite
    const mw = W(5.3, 0, 5.3, 6), m6 = W(0, 6, 7.5, 6), m34 = W(0, 3.4, 5.3, 3.4);
    // East side: two bedrooms off a corridor
    const me = W(14.7, 0, 14.7, 4.5), e6 = W(12.5, 6, 20, 6), e2 = W(14.7, 6, 14.7, 11), e45 = W(14.7, 4.5, 20, 4.5);
    W(17.8, 0, 17.8, 2.4); const e3 = W(17.8, 2.4, 20, 2.4);
    // Wings
    const b4 = W(0, -4, 7, -4), b4e = W(3.6, -4, 3.6, 0), b5 = W(13, -4, 20, -4), b5e = W(16.4, -4, 16.4, 0);
    void mw; void me;

    // Front: glazed doors onto the balconies, link windows above those below
    glazed(f1, 3, 3.6); glazed(f3, 17, 3.6); glazed(f2, 10, 3.0);
    win(f2, 6.8, 1.1, 2.7); win(f2, 13.2, 1.1, 2.7);
    win(s.west, 8.5, 1.6, 2.6); win(s.west, 4.7, 1.0, 1.6, 1.0); win(s.west, 1.7, 1.0, 1.2, 1.3);
    win(s.east, 8.5, 1.6, 2.6); win(s.east, 5.25, 0.8, 2.4); win(s.east, 3.4, 1.4, 2.4, 0.3); win(s.east, 1.2, 0.7, 1.0, 1.4);
    win(s.court, 10, 2.4, 2.7);
    win(s.lwW, -6.8, 1.6, 2.4, 0.3); win(s.lwW, -2, 0.8, 1.0, 1.4); win(s.lwN, 3.5, 2.6, 2.4, 0.3); win(s.lwE, -6.8, 1.6, 2.4, 0.3); win(s.lwE, -2, 1.0, 2.4, 0.3);
    win(s.rwE, -6.8, 1.6, 2.4, 0.3); win(s.rwE, -2, 0.8, 1.0, 1.4); win(s.rwN, 16.5, 2.6, 2.4, 0.3); win(s.rwW, -6.8, 1.6, 2.4, 0.3); win(s.rwW, -2, 1.0, 2.4, 0.3);

    door(hallL, 5.25, 1.3, { open: 90 }); door(hallR, 5.25, 1.3, { open: 90 });
    door(m6, 6.4, 0.95); door(m6, 4.4, 0.9); door(m34, 4.4, 0.9);
    door(e6, 15.7, 0.95); door(e2, 8.5, 0.8); door(e45, 15.7, 0.95); door(e3, 18.9, 0.8);
    door(s.k0, 6.2, 0.95); door(b4, 5.6, 0.95); door(b4e, -2, 0.8);
    door(s.g0, 13.8, 0.95); door(b5, 14.4, 0.95); door(b5e, -2, 0.8);

    // Principal bedroom
    I('block', 2.2, 6.3, 0, { w: 2.0, d: 0.45, h: H, color: STONE });
    I('m_s_cc0_bed3', 6.2, 8.6, 90); I('nightstand', 7.15, 7.25, 90); I('nightstand', 7.15, 9.95, 90);
    I('rug', 4.6, 8.6, 0, { w: 3.0, d: 3.6 }); I('m_vintage_day_bed', 2.2, 7.0, 0);
    I('armchair', 1.0, 9.6, 270); I('roundTable', 1.1, 10.55, 0, { w: 0.6, d: 0.6, h: 0.55 }); I('floorLamp', 0.5, 8.6);
    // Dressing room and bathroom
    I('wardrobe', 1.4, 3.8, 0, { w: 2.6, h: 2.4 }); I('wardrobe', 1.9, 5.6, 180, { w: 3.4, h: 2.4 }); I('m_painted_wooden_bench', 4.2, 4.2, 0);
    I('bathtub', 1.3, 1.7, 90, { w: 1.8, d: 0.85 }); I('m_s_fal_bathroom_sink', 3.2, 0.42, 0); I('m_s_fal_bathroom_sink', 4.5, 0.42, 0);
    I('m_s_fal_shower_cabin', 0.65, 2.85, 0, { w: 1.0, d: 1.0 }); I('toilet', 4.95, 2.4, 90);
    // West landing
    I('m_ClassicConsole_01', 5.75, 2.6, 270); I('m_potted_plant_01', 7.0, 0.6); I('armchair', 6.9, 3.6, 90, { w: 0.8, d: 0.8 });
    // Bedroom 2 with its shower room
    I('bedDouble', 17.4, 7.2, 0, { w: 1.8 }); I('nightstand', 16.15, 6.4); I('nightstand', 18.65, 6.4);
    I('rug', 17.4, 9.2, 0, { w: 3.0, d: 2.0 }); I('wardrobe', 15.15, 9.6, 270, { w: 2.2 }); I('armchair', 19.3, 10.2, 90);
    I('m_s_fal_shower_cabin', 13.1, 6.65, 0); I('toilet', 14.25, 7.3, 90); I('m_s_fal_bathroom_sink', 13.0, 9.9, 270);
    // Bedroom 3
    I('bedDouble', 16.2, 3.0, 270, { w: 1.6 }); I('nightstand', 15.0, 4.1, 270); I('nightstand', 15.0, 1.9, 270);
    I('wardrobe', 16.3, 0.42, 0, { w: 2.2 }); I('m_s_cc0_lbDesk', 19.5, 3.4, 90, { w: 1.3, d: 0.6 }); I('chair', 18.9, 3.4, 270);
    I('m_s_fal_shower_cabin', 18.4, 0.6, 0); I('toilet', 19.55, 0.6, 0); I('washbasin', 19.6, 1.8, 90, { w: 0.6, d: 0.42 });
    // East landing and corridor
    I('m_s_cc0_bookcase', 12.85, 2.6, 270, { w: 1.8 }); I('m_potted_plant_01', 13.0, 0.6);
    // Bedrooms 4 and 5 in the wings (mirror images)
    for (const k of [0, 1]) {
      const mx = (x) => (k ? 20 - x : x), r = (a) => (k ? (360 - a) % 360 : a);
      I('bedDouble', mx(3.5), -8.25, 0, { w: 1.8 }); I('nightstand', mx(2.25), -9.1); I('nightstand', mx(4.75), -9.1);
      I('rug', mx(3.5), -6.4, 0, { w: 3.2, d: 2.2 }); I('m_s_cc0_lbDesk', mx(2.6), -4.45, 180, { w: 1.4, d: 0.6 }); I('chair', mx(2.6), -5.1, 0);
      I('armchair', mx(0.75), -5.6, r(270)); I('floorLamp', mx(0.5), -4.5);
      I('wardrobe', mx(5.0), -0.5, 180, { w: 2.2 }); I('m_painted_wooden_bench', mx(4.0), -3.0, r(270), { w: 1.0, d: 0.4 });
      I('bathtub', mx(0.6), -2.0, r(270), { w: 1.7 }); I('toilet', mx(2.9), -3.55, 180); I('m_s_fal_bathroom_sink', mx(2.6), -0.42, 180);
    }
    // Balconies
    for (const x of [3, 17]) { I('armchair', x - 1.6, 11.75, 180, { w: 0.8, d: 0.7 }); I('armchair', x + 1.6, 11.75, 180, { w: 0.8, d: 0.7 }); I('m_potted_plant_02', x - 2.6, 11.75); I('m_potted_plant_02', x + 2.6, 11.75); }
    I('roofHip', 27.25, -7, 0, { w: 7.1, d: 7.6, pitch: 20, color: TILE, soffit: SOFFIT });

    note(3.4, 9.9, 'Principal bedroom'); note(2.4, 4.7, 'Dressing', 0.22); note(2.9, 2.0, 'Bathroom', 0.22); note(6.4, 1.6, 'Landing', 0.2);
    note(10, 5.25, 'Bridge', 0.2); note(10, 8.9, 'Open to hall', 0.22); note(17.4, 10.3, 'Bedroom 2'); note(13.6, 8.4, 'Shower', 0.2);
    note(18.3, 4.0, 'Bedroom 3', 0.22); note(13.6, 4.2, 'Landing', 0.2); note(3.5, -4.9, 'Bedroom 4'); note(16.5, -4.9, 'Bedroom 5');
    note(1.9, -2.6, 'Bath', 0.2); note(18.1, -2.6, 'Bath', 0.2); note(3, 11.25, 'Balcony', 0.2); note(17, 11.25, 'Balcony', 0.2);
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
    I('chimney', 2.2, 6.0, 0, { h: 3.6 });
    p.levels.push(L);
  }

  p.sections.push({ id: uid(), name: 'B', a: { x: 8.4, y: -24 }, b: { x: 8.4, y: 17 } });
  p.sections.push({ id: uid(), name: 'A', a: { x: -3, y: 9.9 }, b: { x: 23, y: 9.9 } });
  return p;
}
