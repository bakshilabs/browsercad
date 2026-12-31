const { chromium } = require('playwright'); const fs = require('fs');
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const ctx = await b.newContext({ viewport: { width: 1280, height: 720 }, recordVideo: { dir: process.argv[2], size: { width: 1280, height: 720 } } });
  const t0 = Date.now(), marks = [];   // when each caption appears, for the narration (tools/dev/narrate.py)
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto(process.argv[3] || 'http://localhost:4173/'); await p.waitForTimeout(2500);
  await p.addStyleTag({ content: `#demo-cur{position:fixed;z-index:99999;width:22px;height:22px;margin:-11px 0 0 -11px;border-radius:50%;background:rgba(0,160,209,.35);border:2px solid #00a0d1;pointer-events:none;transition:transform .1s}#demo-cur.down{transform:scale(.6);background:rgba(0,160,209,.8)}
  #demo-cap{position:fixed;z-index:99998;left:50%;bottom:54px;transform:translateX(-50%);background:rgba(20,26,34,.92);color:#fff;font:600 19px/1.35 Inter,system-ui,sans-serif;padding:12px 22px;border-radius:12px;pointer-events:none;max-width:820px;text-align:center;box-shadow:0 6px 24px rgba(0,0,0,.25)}` });
  await p.evaluate(() => {
    const c = Object.assign(document.createElement('div'), { id: 'demo-cur' }), cap = Object.assign(document.createElement('div'), { id: 'demo-cap' });
    document.body.append(c, cap); cap.style.display = 'none';
    addEventListener('mousemove', (e) => { c.style.left = e.clientX + 'px'; c.style.top = e.clientY + 'px'; }, true);
    addEventListener('mousedown', () => c.classList.add('down'), true); addEventListener('mouseup', () => c.classList.remove('down'), true);
    window.cap = (t) => { cap.textContent = t; cap.style.display = t ? '' : 'none'; };
  });
  const wait = (ms) => p.waitForTimeout(ms);
  // A caption stays long enough to be read aloud.
  const cap = async (t, ms = 1800) => { await p.evaluate((t) => cap(t), t); if (t) marks.push({ t: (Date.now() - t0) / 1000, text: t }); await wait(t ? Math.max(ms, 75 * t.length + 600) : ms); };
  let cur = [640, 360];
  const move = async (x, y) => { const d = Math.hypot(x - cur[0], y - cur[1]); await p.mouse.move(x, y, { steps: Math.max(8, Math.round(d / 14)) }); cur = [x, y]; await wait(180); };
  const clickAt = async (x, y, pause = 350) => { await move(x, y); await p.mouse.down(); await wait(90); await p.mouse.up(); await wait(pause); };
  const clickSel = async (sel, pause = 500) => { const r = await p.locator(sel).first().boundingBox(); if (!r) throw new Error("not found: " + sel); await clickAt(r.x + r.width / 2, r.y + r.height / 2, pause); };
  const W = (x, y) => p.evaluate(([x, y]) => { const pl = app.plan, r = pl.canvas.getBoundingClientRect(); return [r.left + pl.ox + x * pl.scale, r.top + pl.oy + y * pl.scale]; }, [x, y]);
  const plan = async (x, y, pause = 350) => { const [sx, sy] = await W(x, y); await clickAt(sx, sy, pause); };
  const tool = (t) => clickSel(`[data-tool="${t}"]`);
  const place = async (query, name, spots) => {
    await clickSel('#lib-search', 200); await p.keyboard.press('Control+A'); await p.keyboard.type(query, { delay: 70 }); await wait(900);
    await clickSel(name ? `#library button[data-type]:has-text("${name}")` : '#library button[data-type]', 400);
    for (const [x, y] of spots) await plan(x, y, 450);
    await p.keyboard.press('Escape'); await wait(250);
  };
  const name = async (x, y, text) => { await tool('note'); await plan(x, y, 300); await p.keyboard.press('Control+A'); await p.keyboard.type(text, { delay: 55 }); await p.keyboard.press('Enter'); await wait(350); };

  await cap('BrowserCAD — building a house from an empty project', 2600);
  await cap('1. Start a new project: Project menu → New project');
  await clickSel('#project-menu .menu-toggle', 900); await clickSel('#project-menu [data-action="new"]', 1200);
  await clickSel('#view-modes [data-mode="2d"]', 800);
  await cap('Zoom out a little to make room for a 10 × 8 m house');
  for (let i = 0; i < 12; i++) {
    const ok = await p.evaluate(() => { const pl = app.plan, r = pl.canvas.getBoundingClientRect(); const f = (x, y) => [pl.ox + x * pl.scale, pl.oy + y * pl.scale]; const [a, b2] = [f(-1, -1), f(11, 9)]; return a[0] > 150 && a[1] > 20 && b2[0] < r.width - 20 && b2[1] < r.height - 110; });
    if (ok) break;
    if (i < 3) await clickSel('#zoom-out', 500);
    else { // drag empty paper with the middle button to centre the drawing area
      const d = await p.evaluate(() => { const pl = app.plan, r = pl.canvas.getBoundingClientRect(); return [(r.width + 150) / 2 - (pl.ox + 5 * pl.scale), (r.height - 90) / 2 - (pl.oy + 4 * pl.scale), r.left + r.width / 2, r.top + r.height / 2]; });
      await move(d[2], d[3]); await p.mouse.down({ button: 'middle' }); await p.mouse.move(d[2] + d[0], d[3] + d[1], { steps: 12 }); await p.mouse.up({ button: 'middle' }); cur = [d[2] + d[0], d[3] + d[1]]; await wait(400);
    }
    if (i === 11) throw new Error('could not frame the plan');
  }
  await cap('2. Pick the Wall tool and click each corner of the house');
  await tool('wall');
  for (const [x, y] of [[0, 0], [10, 0], [10, 8], [0, 8], [0, 0]]) await plan(x, y, 450);
  await cap('The loop closes into a room with its floor area');
  await cap('3. Add inside walls — each run ends when it lands on a wall');
  for (const [a, c] of [[[0, 4.5], [10, 4.5]], [[6, 0], [6, 4.5]], [[3.5, 4.5], [3.5, 8]], [[6.5, 4.5], [6.5, 8]]]) { await plan(...a); await plan(...c, 500); }
  await p.keyboard.press('Escape'); await p.keyboard.press('Escape'); await wait(400);
  await cap('4. Doors: pick Door and click on a wall');
  await tool('door'); for (const s of [[5, 8], [4.6, 4.5], [8, 4.5], [1.8, 4.5], [6.5, 6.6]]) await plan(...s, 450);
  await cap('5. Windows work the same way');
  await tool('window'); for (const s of [[2, 0], [8, 0], [0, 2.2], [10, 2.2], [1.8, 8], [8.3, 8], [0, 6.3], [10, 6.3]]) await plan(...s, 380);
  await cap('6. Name the rooms with the Text tool');
  await name(3, 1.3, 'Living room'); await name(8, 1.3, 'Kitchen'); await name(1.7, 5.3, 'Bedroom'); await name(5, 5.3, 'Hall'); await name(8.3, 5.3, 'Bathroom');
  await cap('7. Furnish from the library — search, pick, click on the plan');
  await place('klippan', 'KLIPPAN', [[2.2, 0.75]]);
  await place('lisabo dining table', 'dining table', [[3.2, 3.2]]);
  await place('double bed', null, [[1.7, 7.0]]);
  await place('fridge', null, [[9.5, 0.6]]);
  await place('lower cabinet', null, [[7.0, 0.45], [7.8, 0.45]]);
  await place('bathtub', null, [[8.4, 7.5]]);
  await place('toilet', null, [[9.5, 5.4]]);
  await cap('Objects snap to nearby walls and turn to face the room', 2200);
  await clickSel('#lib-search', 150); await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
  await cap('8. Stairs tool: choose a shape, then click on the plan');
  await clickSel('[data-tool="stairs"]', 1100);
  await clickSel('.stair-kinds button:has-text("U-")', 900); await clickSel('.stair-kinds button:has-text("Spiral")', 900); await clickSel('.stair-kinds button:has-text("Straight")', 900);
  await plan(5.6, 6.3, 1400);
  await clickSel('#lib-search', 150); await p.keyboard.press('Control+A'); await p.keyboard.press('Backspace');
  await cap('9. Add a storey — and copy the outside walls up');
  await clickSel('#levels button:has-text("Storey")', 1400);
  await clickSel('#toasts button:has-text("Copy outside walls")', 1200);
  await cap('The stair below shows dashed, so the stairwell can be planned around', 2400);
  await tool('wall'); await plan(0, 4.5); await plan(10, 4.5, 500); await plan(4.5, 0); await plan(4.5, 4.5, 500); await p.keyboard.press('Escape'); await p.keyboard.press('Escape');
  await tool('door'); await plan(2.5, 4.5); await plan(8, 4.5);
  await tool('window'); for (const s of [[2, 0], [8, 0], [2, 8], [8, 8]]) await plan(...s, 350);
  await p.keyboard.press('Escape');
  await cap('10. Roof tool: choose a shape, then click on the house');
  await clickSel('[data-tool="roof"]', 1200);
  await clickSel('.roof-kinds button:has-text("Gable")', 900); await clickSel('.roof-kinds button:has-text("Mansard")', 900); await clickSel('.roof-kinds button:has-text("Hip")', 900);
  await plan(5, 4, 900);
  await cap('It lands on a new Roof storey, sized to the walls', 2600);
  await cap('Pitch, overhang, covering and shape can be changed in the panel', 2600);
  await cap('11. Open the 3D view — drag to orbit');
  await clickSel('#view-modes [data-mode="3d"]', 5000);
  const r = await p.locator('#pane-3d').boundingBox(); const cx = r.x + r.width / 2, cy = r.y + r.height / 2;
  await move(cx - 120, cy); await p.mouse.down();
  for (let i = 0; i <= 40; i++) { await p.mouse.move(cx - 120 + i * 8, cy + Math.sin(i / 6) * 25); await wait(90); }
  await p.mouse.up(); cur = [cx + 200, cy]; await wait(1500);
  await cap('See inside: show only up to the storey being edited');
  await clickSel('#levels button:text-is("Ground floor")', 2500); await clickSel('#btn-above', 3500);
  await clickSel('#view-presets [data-view="top"]', 3500); await clickSel('#view-presets [data-view="iso"]', 2500); await clickSel('#btn-above', 3000);
  await cap('12. Split shows plan and 3D side by side');
  await clickSel('#view-modes [data-mode="split"]', 4000);
  await cap('13. Export drawings as PDF or DXF, the 3D model, or an image');
  await clickSel('#btn-export', 3500); await p.keyboard.press('Escape');
  await cap('Work is saved automatically as you go', 3000);
  console.log('errors', errs, 'state', await p.evaluate(() => JSON.stringify(app.model.data.levels.map((l) => [l.name, l.walls.length, l.openings.length, l.items.length, l.notes.length]))));
  const v = p.video(); await ctx.close(); fs.writeFileSync(process.argv[2] + '/marks.json', JSON.stringify(marks)); console.log(await v.path()); await b.close();
})().catch((e) => { console.error('FAILED', e.message.slice(0, 400)); process.exit(1); });
