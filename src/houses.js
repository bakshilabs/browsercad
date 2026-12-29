// The built-in example house.

import { emptyProject, emptyLevel, uid, makeItem, SLAB, OPENING_DEFAULTS } from './model.js';

const SLATE = '#4b5057';

/**
 * A six-bedroom house in a modern classical manner: a symmetrical two-storey main block
 * (20 x 11 m) between two wings, a four-column portico under a pediment, tall evenly spaced
 * windows and slate hipped roofs at one pitch. Plan: x to the right, y towards the front.
 */
export function sampleProject() {
  const p = emptyProject();
  p.settings.name = 'Classical villa';
  p.settings.wallHeight = 3.0;
  p.settings.wallThickness = 0.3;
  const H = 3.0;
  const build = (name) => {
    const L = emptyLevel(name);
    const wall = (ax, ay, bx, by, thickness) => { const w = { id: uid(), a: { x: ax, y: ay }, b: { x: bx, y: by }, thickness, height: H }; L.walls.push(w); return w.id; };
    return {
      L,
      X: (ax, ay, bx, by) => wall(ax, ay, bx, by, 0.3),   // outside wall
      W: (ax, ay, bx, by) => wall(ax, ay, bx, by, 0.15),  // partition
      door: (w, t, o = {}) => L.openings.push({ id: uid(), type: 'door', wall: w, t, ...OPENING_DEFAULTS.door, swing: false, ...o }),
      win: (w, t, o = {}) => L.openings.push({ id: uid(), type: 'window', wall: w, t, ...OPENING_DEFAULTS.window, width: 1.2, height: 1.9, sill: 0.5, ...o }),
      I: (type, x, y, rot = 0, over) => L.items.push(makeItem(type, x, y, rot, over)),
      note: (x, y, text) => L.notes.push({ id: uid(), x, y, text, size: 0.3 }),
      dim: (ax, ay, bx, by, offset) => L.dims.push({ id: uid(), a: { x: ax, y: ay }, b: { x: bx, y: by }, offset }),
    };
  };
  const small = { width: 0.7, height: 0.8, sill: 1.5 };

  /** The outside walls are the same on both floors; returns them by name. */
  const shell = ({ X }) => ({
    lwTop: X(-7, 1, 0, 1), a: X(0, 1, 0, 0), topL: X(0, 0, 7, 0),
    bayL: X(7, 0, 7, -2.5), bayBack: X(7, -2.5, 13, -2.5), bayR: X(13, -2.5, 13, 0),
    topR: X(13, 0, 20, 0), b: X(20, 0, 20, 1),
    rwTop: X(20, 1, 27, 1), rwRight: X(27, 1, 27, 10), rwFront: X(27, 10, 20, 10), c: X(20, 10, 20, 11),
    front: X(20, 11, 0, 11), d: X(0, 11, 0, 10), lwFront: X(0, 10, -7, 10), lwLeft: X(-7, 10, -7, 1),
  });
  /** Windows on the regular grid shared by both floors. */
  const grid = ({ win }, s) => {
    for (const x of [1.6, 4.0, 6.4, 13.6, 16.0, 18.4]) win(s.front, (20 - x) / 20);
    for (const x of [1.6, 4.0, 6.2]) { win(s.topL, x / 7); win(s.topR, (20 - x - 13) / 7); }
    for (const x of [-5, -2]) { win(s.lwFront, -x / 7); win(s.rwFront, (27 - (20 - x)) / 7); }
    win(s.lwLeft, 0.3); win(s.rwRight, 0.7);
    win(s.bayL, 0.5, { width: 1.0 }); win(s.bayR, 0.5, { width: 1.0 });
    win(s.bayBack, 0.17, { width: 1.0 }); win(s.bayBack, 0.83, { width: 1.0 });
  };

  // ---- Ground floor, with the grounds around the house
  {
    const B = build('Ground floor');
    const { L, W, door, win, I, note, dim } = B;
    const s = shell(B);
    grid(B, s);
    const hallL = W(7.5, 0, 7.5, 11), hallR = W(12.5, 0, 12.5, 11);
    const bayIn = W(7, 0, 13, 0);
    const mid = W(0, 5.5, 7.5, 5.5);
    W(12.5, 5.5, 20, 5.5);
    const L1 = W(0, 1, 0, 10), R1 = W(20, 1, 20, 10);
    const util = W(20, 3.8, 27, 3.8);
    W(10.8, 0, 10.8, 2.2);
    const wc = W(10.8, 2.2, 12.5, 2.2);

    door(s.front, 0.5, { width: 1.3, height: 2.4, swing: true });     // front door
    door(s.bayBack, 0.5, { width: 1.6, height: 2.4, swing: true });   // garden door
    door(bayIn, 0.49, { width: 1.5 });      // hall -> garden room
    door(hallL, 0.655, { width: 1.6 });     // hall -> drawing room
    door(hallL, 0.364, { width: 1.6 });     // hall -> dining
    door(hallR, 0.655, { width: 1.6 });     // hall -> library
    door(hallR, 0.364, { width: 1.6 });     // hall -> games room
    door(mid, 0.5, { width: 1.6 });         // dining <-> drawing room
    door(L1, 0.244, { width: 1.4 });        // dining -> kitchen
    door(L1, 0.911, { width: 1.2 });        // drawing room -> family room
    door(R1, 0.589, { width: 0.9 });        // library -> gym
    door(util, 0.3, { width: 0.9 });        // gym -> laundry
    door(wc, 0.5, { width: 0.75 });
    for (const x of [-5, -2]) win(s.lwTop, (x + 7) / 7, { height: 1.2, sill: 1.1 });
    win(s.lwLeft, 0.75);
    win(s.rwRight, 0.25, small);
    win(s.rwTop, 0.5, small);

    // Portico: four columns the full height of the house, on a stone floor with a step.
    for (const x of [7.35, 9.05, 10.95, 12.65]) I('column', x, 13.15, 0, { h: 2 * (H + SLAB) - SLAB });
    I('paving', 10, 12.45, 0, { w: 6.8, d: 2.6, h: 0.12 });
    I('paving', 10, 14.05, 0, { w: 5.2, d: 0.6, h: 0.06 });

    // Hall
    I('stair', 8.4, 2.3, 180, { w: 1.4, h: H + SLAB });
    I('rug', 10, 7.4, 0, { w: 3.2, d: 2.4 });
    I('roundTable', 10, 7.4);
    I('m_Chandelier_02', 10, 7.4, 0, { w: 1.1, d: 1.0, h: 1.2, z: H - 1.2 });
    I('m_ClassicConsole_01', 12.1, 9.3, 90);
    I('m_ornate_mirror_01', 12.4, 9.3, 90, { w: 0.9, d: 0.05, h: 1.3, z: 1.2 });
    I('m_potted_plant_01', 7.95, 10.4); I('m_potted_plant_01', 12.05, 10.4);
    I('toilet', 11.65, 0.5); I('washbasin', 12.15, 1.6, 90);
    // Garden room
    I('m_vintage_day_bed', 7.65, -1.25, 270);
    I('roundTable', 11.4, -1.3, 0, { w: 1.0, d: 1.0 });
    I('chair', 11.4, -2.0); I('chair', 12.1, -1.3, 90);
    I('m_potted_plant_02', 12.45, -0.5); I('m_potted_plant_02', 9.0, -2.05);
    // Drawing room
    I('m_s_fal_cheminee', 0.47, 7.2, 270);
    I('rug', 3.9, 7.7, 0, { w: 3.6, d: 2.8 });
    I('m_sofa_03', 3.9, 6.05);
    I('sofa', 3.9, 9.35, 180, { w: 2.6 });
    I('coffeeTable', 3.9, 7.7, 0, { w: 1.4, d: 0.8 });
    I('m_s_cc0_pianoAQueue', 6.5, 9.75, 180);
    I('m_s_cc0_pianoBench', 6.5, 8.55);
    I('floorLamp', 0.6, 6.0); I('floorLamp', 7.0, 6.0);
    I('m_Chandelier_02', 3.9, 7.7, 0, { w: 1.0, d: 0.9, h: 1.0, z: H - 1.0 });
    // Dining room
    I('m_dining_table', 3.6, 2.75, 0, { w: 3.6, d: 1.3 });
    for (const x of [2.25, 3.15, 4.05, 4.95]) { I('m_dining_chair_02', x, 1.75); I('m_dining_chair_02', x, 3.75, 180); }
    I('m_dining_chair_02', 1.45, 2.75, 270); I('m_dining_chair_02', 5.75, 2.75, 90);
    I('m_modern_wooden_cabinet', 7.1, 1.6, 90);
    I('m_Chandelier_02', 3.6, 2.75, 0, { w: 1.0, d: 0.9, h: 1.0, z: H - 1.0 });
    I('m_potted_plant_01', 0.6, 0.65);
    // Kitchen and family room (left wing)
    I('fridge', -6.45, 1.52);
    I('counter', -5.3, 1.48, 0, { w: 1.6 });
    I('sinkCounter', -3.9, 1.48);
    I('stove', -3.0, 1.48);
    I('m_s_ccby_hood', -3.0, 1.38, 0, { w: 0.9, z: 1.75 });
    I('counter', -1.5, 1.48, 0, { w: 2.4 });
    I('m_s_fal_kitchenIsland', -3.5, 3.6, 0, { w: 2.8, d: 1.05 });
    for (const x of [-4.4, -3.5, -2.6]) I('m_bar_chair_round_01', x, 4.5, 180);
    I('roundTable', -5.0, 6.5);
    I('m_dining_chair_02', -5.0, 5.65); I('m_dining_chair_02', -5.0, 7.35, 180); I('m_dining_chair_02', -5.85, 6.5, 270); I('m_dining_chair_02', -4.15, 6.5, 90);
    I('m_s_cc0_L_shaped_sofa', -2.4, 9.05, 180);
    I('coffeeTable', -2.4, 7.5);
    I('rug', -2.4, 7.7, 0, { w: 3.0, d: 2.2 });
    I('m_potted_plant_02', -6.4, 9.4);
    // Games room
    I('m_s_cc0_poolTable', 14.6, 2.4, 90);
    I('m_s_ccby_cornerSofa', 17.8, 4.6, 180);
    I('m_s_ccby_tvStand', 17.8, 0.42);
    I('m_s_fal_curvedWallOLEDTV', 17.8, 0.24, 0, { z: 1.15 });
    I('coffeeTable', 17.8, 2.9);
    I('rug', 17.8, 2.8, 0, { w: 3.0, d: 2.0 });
    I('m_s_scopia_bar_table', 13.3, 4.85); I('m_s_scopia_bar_chair', 14.1, 4.85, 90);
    // Library
    for (const x of [13.6, 15.3, 17.0, 18.7]) I('m_s_ccby_bookcase', x, 5.76);
    I('m_s_scopia_fireplace2', 19.68, 8.7, 90);
    I('rug', 17.6, 8.7, 90, { w: 2.6, d: 1.8 });
    I('armchair', 18.0, 7.75, 180); I('armchair', 18.0, 9.7);
    I('m_s_ccby_officeTable', 14.6, 9.0);
    I('chair', 14.6, 9.85, 180);
    I('floorLamp', 13.0, 10.5);
    I('m_potted_plant_01', 19.4, 10.35);
    // Gym and spa, laundry (right wing)
    I('m_s_ccby_treadmill', 25.9, 5.0); I('m_s_ccby_treadmill', 24.7, 5.0);
    I('m_s_ccby_abdominalBench', 22.6, 5.1);
    I('m_s_scopia_round_swimming_pool', 25.2, 8.3, 0, { w: 2.6, d: 2.6, h: 0.8 });
    I('m_s_fal_shower_cabin', 20.65, 9.35, 270);
    I('m_s_cc0_bench', 22.6, 9.55, 180);
    I('m_potted_plant_02', 20.6, 4.4);
    I('m_s_ccby_washing_machine', 26.4, 1.5); I('m_s_scopia_dryer_machine', 25.75, 1.5);
    I('counter', 24.2, 1.48, 0, { w: 2.0 }); I('sinkCounter', 22.4, 1.48);
    I('wardrobe', 20.5, 2.4, 270);

    // Grounds: lawn, forecourt with a fountain, hedged boundary, rear terrace and pool
    I('lawn', 10, 3, 0, { w: 52, d: 44 });
    I('gravel', 10, 18.6, 0, { w: 24, d: 8.6 });
    I('gravel', 10, 23.7, 0, { w: 6, d: 1.6 });
    I('m_s_ccby_fountain', 10, 18.6, 0, { w: 3.4, d: 3.4, h: 2.7 });
    for (let x = -14; x <= 6; x += 3) { I('m_s_scopia_hedgeTextured', x, 24.5, 0, { w: 3, h: 1.2 }); I('m_s_scopia_hedgeTextured', 20 - x, 24.5, 0, { w: 3, h: 1.2 }); }
    for (let y = -17; y <= 23; y += 3) { I('m_s_scopia_hedgeTextured', -15.6, y, 90, { w: 3, h: 1.2 }); I('m_s_scopia_hedgeTextured', 35.6, y, 90, { w: 3, h: 1.2 }); }
    for (const [x, y] of [[-11, 19], [31, 19], [-12, -15], [32, -15], [-12.5, 4], [32.5, 4]]) I('m_s_trees_tree', x, y);
    I('m_s_trees_quakingAspen', 3.5, 22.3); I('m_s_trees_quakingAspen', 16.5, 22.3);
    for (const x of [2.8, 5.2, 14.8, 17.2]) I('m_s_scopia_bush', x, 12.0, 0, { w: 1.1, d: 1.0, h: 0.9 });
    for (const x of [-3.5, 23.5]) I('m_s_scopia_hydrangea', x, 10.7, 0, { w: 1.2, d: 1.0, h: 0.8 });
    for (const x of [6.6, 13.4]) I('m_s_scopia_lavender_bush', x, 13.2);
    I('paving', 10, -6.2, 0, { w: 36, d: 6.6 });
    for (const m of [1, -1]) { I('paving', 10 + m * 6.6, -1.5, 0, { w: 6.6, d: 2.8 }); I('paving', 10 + m * 13.5, -1.0, 0, { w: 7.2, d: 3.8 }); }
    I('paving', 10, -14, 0, { w: 19, d: 9 });
    I('pool', 10, -14.2, 0, { w: 13, d: 4.8 });
    for (const x of [5.2, 7.0, 13.0, 14.8]) I('m_s_ccby_poolLounge', x, -10.55);
    I('m_s_cc0_umbrella', 6.1, -10.3); I('m_s_cc0_umbrella', 13.9, -10.3);
    I('m_s_fal_pergola', -2, -6.2, 0, { w: 5, d: 4.2, h: 2.8 });
    I('m_dining_table', -2, -6.2, 0, { w: 2.6, d: 1.2 });
    for (const x of [-2.8, -2, -1.2]) { I('m_dining_chair_02', x, -7.15); I('m_dining_chair_02', x, -5.25, 180); }
    I('m_s_fal_barbecue', -5.6, -4.2, 0, { w: 0.8, d: 0.9, h: 1.0 });
    I('m_s_fal_canapeJardin', 22.5, -7.6);
    I('m_s_cc0_deckChair', 20.4, -5.6, 270); I('m_s_cc0_deckChair', 24.6, -5.6, 90);
    I('coffeeTable', 22.5, -5.8);
    I('m_potted_plant_01', 6.4, -3.4); I('m_potted_plant_01', 13.6, -3.4);

    dim(-7, 11, 0, 11, 4.4); dim(0, 11, 7, 11, 4.4); dim(7, 11, 13, 11, 4.4); dim(13, 11, 20, 11, 4.4); dim(20, 11, 27, 11, 4.4);
    dim(-7, 11, 27, 11, 5.6);
    dim(-7, 1, -7, 10, 1.4); dim(27, 10, 27, 1, 1.4);
    note(10, 5.4, 'Hall'); note(3.6, 4.7, 'Dining room'); note(1.6, 10.3, 'Drawing room');
    note(-3.5, 5.3, 'Kitchen / Family'); note(15.6, 0.7, 'Games room'); note(16.0, 7.0, 'Library');
    note(23.5, 6.8, 'Gym & spa'); note(23.5, 2.9, 'Laundry'); note(10, 12.3, 'Portico');
    note(10, -0.6, 'Garden room'); note(10, -8.3, 'Terrace'); note(10, -17.4, 'Pool'); note(10, 21.6, 'Forecourt');
    p.levels = [L];
  }

  // ---- First floor: a gallery landing, a corridor to both wings and six bedroom suites
  {
    const B = build('First floor');
    const { L, W, door, win, I, note } = B;
    const s = shell(B);
    grid(B, s);
    win(s.front, 0.5, { width: 1.8 });                       // gallery window over the door
    win(s.bayBack, 0.5, { width: 1.2 });
    win(s.lwLeft, 0.82, small); win(s.rwRight, 0.18, small); // wing bathrooms
    win(s.lwTop, 0.75, small); win(s.rwTop, 0.25, small);    // dressing rooms
    const bayIn = W(7, 0, 13, 0);
    door(bayIn, 0.55, { width: 1.4 });                       // gallery -> study

    const beds = [['m_s_scopia_bed1', 'm_s_fal_litParents'], ['m_s_ccby_lettoCloud', 'm_s_fal_lit']];
    // The left half is drawn once and mirrored about the centre line for the right half.
    for (const m of [0, 1]) {
      const x = (v) => (m ? 20 - v : v);
      const r = (deg) => (m ? (360 - deg) % 360 : deg);
      const Wm = (ax, ay, bx, by) => W(x(ax), ay, x(bx), by);
      const Im = (type, px, py, rot = 0, over) => I(type, x(px), py, r(rot), over);
      Wm(7.5, 0, 7.5, 4.7); Wm(7.5, 6.3, 7.5, 11);
      const corrN = Wm(0, 4.7, 7.5, 4.7), corrS = Wm(0, 6.3, 7.5, 6.3);
      const ensN = Wm(5.3, 0, 5.3, 4.7), ensS = Wm(5.3, 6.3, 5.3, 11);
      const wing = Wm(0, 1, 0, 10);
      const suite = Wm(-7, 4.2, 0, 4.2);
      Wm(-3.4, 1, -3.4, 4.2);
      door(corrN, 0.587); door(corrS, 0.587);            // corridor -> bedrooms
      door(ensN, 0.7, { width: 0.8 }); door(ensS, 0.3, { width: 0.8 });
      door(wing, 0.5, { width: 1.0 });                    // corridor -> wing suite
      door(suite, 0.114, { width: 0.8 }); door(suite, 0.757, { width: 0.8 });

      // Wing suite: bedroom, bathroom and dressing room
      Im(m ? 'm_s_cc0_bed3' : 'm_GothicBed_01', -3.5, 8.75, 180, m ? {} : { w: 1.9, d: 2.15, h: 2.1 });
      Im('nightstand', -5.0, 9.55, 180); Im('nightstand', -2.0, 9.55, 180);
      Im('rug', -3.5, 6.6, 0, { w: 3.4, d: 2.0 });
      Im('armchair', -6.2, 5.7, 270); Im('m_potted_plant_01', -6.4, 4.8);
      Im('m_s_scopia_dressing_table', -0.4, 7.7, 90);
      Im('m_Chandelier_02', -3.5, 6.8, 0, { z: H - 0.85 });
      if (m) Im('m_s_scopia_corner_bathtub', -6.0, 1.95, 270); else Im('m_s_scopia_islandBath', -5.3, 1.85);
      Im('toilet', -3.85, 2.2, 90);
      Im('m_s_scopia_double_vanity', -4.55, 3.78, 180);
      Im('m_s_cc0_wardrobeWithSlidingDoors', -2.2, 1.5);
      Im('m_s_ccby_wardrobe2', -0.42, 3.0, 90);
      // Front and back bedrooms, each with its own shower room
      [[8.65, 1], [2.35, -1]].forEach(([y, dir], k) => {
        Im(beds[m][k], 1.25, y, 270);
        Im('nightstand', 0.4, y - 1.25, 270); Im('nightstand', 0.4, y + 1.25, 270);
        Im('rug', 3.1, y, 90, { w: 2.2, d: 1.5 });
        Im('m_s_scopia_wardrobe1', 4.95, y + dir * 1.2, 90);
        Im('m_s_fal_shower_cabin', 6.95, y - dir * 1.8);
        Im('toilet', 7.05, y + dir * 0.1, 90);
        Im('m_s_cc0_modernVanity', 7.05, y + dir * 1.5, 90);
      });
      note(x(-3.5), 7.4, m ? 'Bedroom 6' : 'Master bedroom');
      note(x(-5.2), 3.0, 'Bath'); note(x(-1.7), 3.7, 'Dressing');
      note(x(3.0), 10.4, m ? 'Bedroom 4' : 'Bedroom 2');
      note(x(3.0), 0.7, m ? 'Bedroom 5' : 'Bedroom 3');
    }
    // Gallery landing and study
    I('rug', 10, 9.2, 0, { w: 2.8, d: 2.0 });
    I('armchair', 8.5, 9.2, 270); I('armchair', 11.5, 9.2, 90);
    I('coffeeTable', 10, 9.2, 90);
    I('m_ClassicConsole_01', 12.1, 2.4, 90);
    I('m_potted_plant_01', 12.0, 0.6);
    I('m_s_ccby_officeTable', 10, -1.75);
    I('chair', 10, -0.95, 180);
    I('m_s_kator_full_bookcase', 12.6, -0.3, 180); I('m_s_kator_full_bookcase', 7.9, -0.3, 180);
    note(10, 7.3, 'Gallery'); note(10, -0.5, 'Study');
    p.levels.push(L);
  }

  // ---- Roof: slate hips at one pitch, so the wings and both pediments die into the main roof
  {
    const { L, I } = build('Roof');
    const slate = { color: SLATE, pitch: 32 };
    I('roofHip', -0.5, 5.5, 0, { w: 13, d: 9, ...slate });
    I('roofHip', 20.5, 5.5, 0, { w: 13, d: 9, ...slate });
    I('roofHip', 10, 5.5, 0, { w: 20, d: 11, ...slate });
    I('roofGable', 10, 9.75, 0, { w: 6, d: 7.5, ...slate });
    I('roofGable', 10, 1.25, 0, { w: 6, d: 7.5, ...slate });
    I('chimney', 2.2, 5.5, 0, { h: 4.4 }); I('chimney', 17.8, 5.5, 0, { h: 4.4 });
    p.levels.push(L);
  }
  p.sections.push({ id: uid(), name: 'B', a: { x: 10, y: -4.5 }, b: { x: 10, y: 15 } });
  p.sections.push({ id: uid(), name: 'A', a: { x: -8.5, y: 8.0 }, b: { x: 28.5, y: 8.0 } });
  return p;
}
