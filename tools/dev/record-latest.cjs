// Records the third help video: the door and window lists, sizes, bathroom and kitchen fixtures, rugs,
// roof thickness and gutters, wall dimensions and the grid.
//   node tools/dev/record-latest.cjs <output dir> [url]
// then  python3 tools/dev/narrate.py <output dir> <kokoro dir> models/lib/latest.mp4   to add the voice and encode.
const { chromium } = require('playwright');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: process.argv[2], size: { width: 1280, height: 720 } } });
  const t0 = Date.now(), marks = [];   // when each caption appears, for the narration (tools/dev/narrate.py)
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.argv[3] || 'http://localhost:4173/'); await p.waitForTimeout(2500);
  await p.addStyleTag({ content: `#demo-cur{position:fixed;z-index:99999;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(0,160,209,.35);border:2px solid #00a0d1;pointer-events:none;transition:transform .08s}#demo-cur.down{transform:scale(.7);background:rgba(0,160,209,.7)}
  #demo-cap{position:fixed;z-index:99998;left:50%;bottom:54px;transform:translateX(-50%);background:rgba(20,26,34,.92);color:#fff;font:600 19px/1.35 Inter,system-ui,sans-serif;padding:12px 22px;border-radius:12px;max-width:820px;text-align:center;pointer-events:none}` });
  await p.evaluate(() => {
    const c = Object.assign(document.createElement('div'), { id: 'demo-cur' }), cap = Object.assign(document.createElement('div'), { id: 'demo-cap' });
    document.body.append(c, cap); cap.style.display = 'none';
    addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => c.classList.add('down'), true); addEventListener('mouseup', () => c.classList.remove('down'), true);
    window.cap = (t) => { cap.textContent = t; cap.style.display = t ? '' : 'none'; };
  });
  const wait = (ms) => p.waitForTimeout(ms);
  // A caption stays long enough to be read aloud.
  const cap = async (t, ms = 1900) => { await p.evaluate((t) => cap(t), t); if (t) marks.push({ t: (Date.now() - t0) / 1000, text: t }); await wait(t ? Math.max(ms, 75 * t.length + 600) : ms); };
  let cur = [640, 360];
  const move = async (x, y) => { const d = Math.hypot(x - cur[0], y - cur[1]); await p.mouse.move(x, y, { steps: Math.max(8, Math.round(d / 14)) }); cur = [x, y]; await wait(180); };
  const clickAt = async (x, y, pause = 350) => { await move(x, y); await p.mouse.down(); await wait(90); await p.mouse.up(); await wait(pause); };
  const box = async (sel) => { const l = p.locator(sel).first(); await l.scrollIntoViewIfNeeded(); const r = await l.boundingBox(); if (!r) throw new Error('not found: ' + sel); return r; };
  const clickSel = async (sel, pause = 500) => { const r = await box(sel); await clickAt(r.x + r.width / 2, r.y + r.height / 2, pause); };
  const W = (x, y) => p.evaluate(([x, y]) => { const pl = app.plan, r = pl.canvas.getBoundingClientRect(); return [r.left + pl.ox + x * pl.scale, r.top + pl.oy + y * pl.scale]; }, [x, y]);
  const plan = async (x, y, pause = 350) => { const [sx, sy] = await W(x, y); await clickAt(sx, sy, pause); };
  const drag = async (x0, y0, x1, y1, pause = 700) => {
    const [ax, ay] = await W(x0, y0), [bx, by] = await W(x1, y1);
    await move(ax, ay); await p.mouse.down(); await wait(120);
    await p.mouse.move(bx, by, { steps: 26 }); cur = [bx, by]; await wait(500); await p.mouse.up(); await wait(pause);
  };
  const tool = (t, pause = 700) => clickSel(`[data-tool="${t}"]`, pause);
  const kind = (text, pause = 600) => clickSel(`#props .roof-kinds button:has(span:text-is("${text}"))`, pause);
  const field = (label) => `#props .field.sel:has(label:text-is("${label}")) select`;
  const choose = async (label, value, pause = 900) => { const r = await box(field(label)); await move(r.x + r.width / 2, r.y + r.height / 2); await p.selectOption(field(label), value); await wait(pause); };
  // Show the plan between two plan points.
  const frame = async (x0, y0, x1, y1) => { await p.evaluate(([x0, y0, x1, y1]) => { const pl = app.plan, r = pl.canvas.getBoundingClientRect(); const w = r.width - 190, h = r.height - 150; pl.scale = Math.min(w / (x1 - x0), h / (y1 - y0)); pl.ox = 150 + (w - (x1 - x0) * pl.scale) / 2 - x0 * pl.scale; pl.oy = 30 + (h - (y1 - y0) * pl.scale) / 2 - y0 * pl.scale; pl.draw(); }, [x0, y0, x1, y1]); await wait(500); };

  const menu = (text, pause = 800) => clickSel(`#tool-menu button:has(span:text-is("${text}"))`, pause);
  const input = (label) => `#props .field:has(label:text-is("${label}")) input`;
  const type = async (label, text, pause = 1100) => { const r = await box(input(label)); await clickAt(r.x + r.width / 2, r.y + r.height / 2, 200); await p.keyboard.press('Control+A'); await p.keyboard.type(text, { delay: 90 }); await p.keyboard.press('Enter'); await wait(pause); };
  const lib = async (q, t, x, y, pause = 700) => { if (await p.evaluate(() => document.body.classList.contains('hide-side') || document.querySelector('#lib-view').hidden)) await clickSel('#btn-library', 900); const r = await box('#lib-search'); await clickAt(r.x + r.width / 2, r.y + r.height / 2, 150); await p.keyboard.press('Control+A'); await p.keyboard.type(q, { delay: 70 }); await wait(700); await clickSel(`.lib button[data-type="${t}"]`, 500); await plan(x, y, pause); };

  await cap('BrowserCAD — the latest tools', 2400);
  await clickSel('#project-menu .menu-toggle', 800); await clickSel('#project-menu [data-action="new"]', 1100);
  await clickSel('#view-modes [data-mode="2d"]', 700);
  await frame(-2.5, -2.5, 14.5, 10.5);

  await cap('Walls now show their length in feet and inches as you draw');
  await tool('wall');
  for (const [x, y] of [[0, 0], [12, 0], [12, 8], [0, 8], [0, 0]]) await plan(x, y, 380);
  await p.keyboard.press('Escape'); await tool('wall', 300);
  await plan(8, 0); await plan(8, 8, 400); await p.keyboard.press('Escape'); await tool('wall', 300);
  await plan(8, 4); await plan(12, 4, 500);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await wait(400);

  await cap('1. Doors: the Door button opens a list of fifteen door types, which stays open');
  await tool('door', 1600);
  await menu('Entry door'); await plan(3, 8.12, 700);
  await menu('Sliding patio door');
  await cap('Pick a common size, or type a width and height, before placing it', 900);
  await choose('Common sizes', '96x80', 1100); await plan(4, 0.1, 800);
  await menu('Pocket door'); await plan(7.9, 6, 700);
  await menu('Double door'); await plan(7.9, 2, 700);
  await menu('Garage door'); await p.keyboard.press('Escape'); await wait(500);

  await cap('2. Windows: twelve types, each with its usual sizes and sill height');
  await tool('window', 1600);
  await menu('Twin double-hung window'); await plan(0, 2.2); await plan(0, 5.8, 600);
  await menu('Kitchen window'); await plan(10, 0, 600);
  await menu('Picture window'); await choose('Common sizes', '72x60', 900); await plan(5.5, 8, 600);
  await menu('Awning window'); await type('Sill height (ft-in)', "5'", 700); await plan(12, 6, 700);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape');

  await cap('3. The Library button: bathtubs, vanities and kitchen sinks in standard sizes');
  await lib('tub', 'tubAlcove', 10, 4.55, 700);
  await lib('vanity', 'vanity36', 10.6, 7.6, 700);
  await lib('kitchen sink', 'ksinkDouble', 10, 0.45, 700);
  await lib('island', 'ksinkIsland', 10, 2.6, 900);
  await cap('4. Rugs: place one, then drag a corner to the size you want');
  await lib('rug', 'rug8x10', 4, 4.2, 700);
  await p.keyboard.press('Escape'); await wait(300);
  await tool('select', 400); await plan(4, 4.2, 700);
  await drag(4 + 1.524, 4.2 + 1.219, 6.6, 6.2, 900);
  await p.keyboard.press('Escape');

  await cap('5. Roofs: set the thickness and overhang, and add gutters');
  await tool('roof');
  await kind('Gable'); await plan(4, 2, 1500);
  await clickSel('#levels button:text-is("Roof")', 1200);
  await tool('select', 400); await plan(2, 2, 900);
  await type('Thickness (ft-in)', "1' 2", 1200);
  await type('Overhang (ft-in)', "2'", 1200);
  await choose('Gutters', 'yes', 1300);
  await p.keyboard.press('Escape');

  await cap('6. The status bar turns wall dimensions, the grid and snapping on or off');
  await clickSel('#levels button:text-is("Ground floor")', 900);
  await clickSel('#btn-dims', 1200); await clickSel('#btn-dims', 1200); await clickSel('#btn-dims', 900);
  await clickSel('#btn-grid', 1200); await clickSel('#btn-grid', 800);

  await cap('7. Every door, window and fixture is built in 3D');
  const look = (pos, tgt) => p.evaluate(([pos, tgt]) => { const v = app.view; v.userMoved = true; v.camera.position.set(...pos); v.controls.target.set(...tgt); v.controls.update(); v.dirty = true; }, [pos, tgt]);
  await clickSel('#view-modes [data-mode="3d"]', 3500); await look([-9, 6.5, 24], [6, 1.2, 4]); await wait(2500);
  const r = await p.locator('#pane-3d').boundingBox(); const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  await move(cx - 160, cy); await p.mouse.down();
  for (let i = 0; i <= 44; i++) { await p.mouse.move(cx - 160 + i * 8, cy + Math.sin(i / 7) * 8); await wait(95); }
  await p.mouse.up(); cur = [cx + 190, cy]; await wait(1500);
  await cap('Pick the ground floor to open the house and look inside', 1400);
  await clickSel('#levels button:text-is("Ground floor")', 2200); await look([17, 15, 21], [6, 0, 4]); await wait(2500);
  await move(cx + 150, cy); await p.mouse.down();
  for (let i = 0; i <= 40; i++) { await p.mouse.move(cx + 150 - i * 6, cy + Math.sin(i / 6) * 6); await wait(95); }
  await p.mouse.up(); cur = [cx - 170, cy]; await wait(2200);
  await cap('', 600);
  console.log('errors', errs, 'state', await p.evaluate(() => JSON.stringify(app.model.data.levels.map((l) => [l.name, l.walls.length, l.openings.length, l.items.length, (l.floors || []).length]))));
  const v = p.video(); await ctx.close(); require('fs').writeFileSync(process.argv[2] + '/marks.json', JSON.stringify(marks)); console.log(await v.path()); await b.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
