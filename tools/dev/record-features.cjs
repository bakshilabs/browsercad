// Records the "newer features" help video: units, wall finishes, window types, floors, roofs over
// parts of the plan (merged, with hip and gable ends) and the Site tool.
//   node tools/dev/record-features.cjs <output dir> [url]
// then  python3 tools/dev/narrate.py <output dir> <voice.onnx> models/lib/features.mp4   to add the voice and encode.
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

  await cap('BrowserCAD — the newer tools', 2400);
  await clickSel('#project-menu .menu-toggle', 800); await clickSel('#project-menu [data-action="new"]', 1100);
  await clickSel('#view-modes [data-mode="2d"]', 700);
  await frame(-5, -5, 17, 14);

  await cap('1. Units: switch between metres and feet-and-inches at any time');
  await clickSel('#btn-units', 1500); await clickSel('#btn-units', 900);

  await cap('2. Walls: choose a wall type, thickness and an outside finish');
  await tool('wall');
  await choose('Wall type', '3'); await choose('Outside finish', 'brick');
  for (const [x, y] of [[0, 0], [12, 0], [12, 6], [8, 6], [8, 11], [3, 11], [3, 6], [0, 6], [0, 0]]) await plan(x, y, 380);
  await plan(3, 6); await plan(8, 6, 400);
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await wait(300);

  await cap('3. Windows: pick a type — double-hung, casement, sliding, picture, bay…');
  await tool('window');
  await kind('Casement'); await plan(2, 0); await plan(0, 3);
  await kind('Picture'); await plan(6, 0);
  await kind('Sliding'); await plan(10, 0); await plan(12, 3);
  await kind('Bay'); await plan(5.5, 11, 700);
  await kind('Double-hung'); await plan(3, 8.5); await plan(8, 8.5);
  await tool('door'); await plan(1.5, 6); await plan(5.5, 6, 500);
  await p.keyboard.press('Escape');

  await cap('4. Floors: pick a finish, then click a room');
  await tool('floor');
  await kind('Oak planks'); await plan(6, 3, 800);
  await kind('Slate tile'); await plan(5.5, 8.5, 1000);
  await cap('The Floors tool also lists the storeys: switch, add, rename, set heights', 2600);

  await cap('5. Roofs: drag a rectangle over each part of the house');
  await tool('roof');
  await kind('Hip'); await drag(0, 0, 12, 6, 1300);
  await kind('Gable'); await drag(3, 3, 8, 11, 1500);
  await cap('Overlapping roofs merge: each is trimmed and the valleys are drawn', 2600);
  await clickSel('#levels button:text-is("Roof")', 1600);
  await cap('Click a roof with another shape chosen to change it', 1500);
  await kind('Gable'); await plan(1.5, 1.5, 1600);
  await cap('Each end of a roof can be a hip or a gable', 1200);
  await choose('Right end', 'hip', 1500); await choose('Left end', 'hip', 1500); await choose('Left end', 'gable', 1300);
  await p.keyboard.press('Escape');

  await cap('6. Site: lawns and driveways are dragged out as rectangles');
  await clickSel('#levels button:text-is("Ground floor")', 900);
  await tool('site');
  await kind('Lawn'); await drag(-4, -4, 16, 13.5, 900);
  await kind('Driveway'); await drag(12.6, 6.6, 15.6, 13.5, 900);
  await kind('Patio'); await drag(8.6, 6.6, 12, 10, 900);
  await cap('Hedges and fences are dragged along a line; trees are clicked into place');
  await kind('Hedge'); await drag(-3.5, -3.5, 15.5, -3.5, 900);
  await kind('Maple'); await plan(-2, 9.5); await plan(-1.5, -1.5);
  await kind('Birch'); await plan(14, 1); await kind('Bush'); await plan(1, 7.2); await plan(2, 7.2, 700);
  await p.keyboard.press('Escape');

  await cap('7. All of it shows in 3D');
  await clickSel('#view-modes [data-mode="3d"]', 5500);
  const r = await p.locator('#pane-3d').boundingBox(); const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  await move(cx - 160, cy); await p.mouse.down();
  for (let i = 0; i <= 44; i++) { await p.mouse.move(cx - 160 + i * 8, cy + Math.sin(i / 7) * 22); await wait(95); }
  await p.mouse.up(); cur = [cx + 190, cy]; await wait(1800);
  await cap('In 3D, picking a storey opens the building down to it', 1400);
  await clickSel('#levels button:text-is("Ground floor")', 4200);
  await clickSel('#view-presets [data-view="top"]', 3800);
  await clickSel('#view-presets [data-view="iso"]', 2600);
  await clickSel('#levels button:text-is("Roof")', 3600);
  await cap('', 600);
  console.log('errors', errs, 'state', await p.evaluate(() => JSON.stringify(app.model.data.levels.map((l) => [l.name, l.walls.length, l.openings.length, l.items.length, (l.floors || []).length]))));
  const v = p.video(); await ctx.close(); require('fs').writeFileSync(process.argv[2] + '/marks.json', JSON.stringify(marks)); console.log(await v.path()); await b.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 500)); process.exit(1); });
