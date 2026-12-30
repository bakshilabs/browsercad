// Render chosen models with a correction applied: node turn.cjs out.json no:turn no:turn …  (turn 0 none, 1 stand up, 2 flip, 3 stand up other way)
// With --put the pictures are stored in the bucket; otherwise thumbnails are written beside this file as t-<no>-<turn>.webp.
const { chromium } = require('playwright');
const fs = require('fs');
const { execFileSync } = require('child_process');
const acc = process.env.CF_ACC, api = `https://api.cloudflare.com/client/v4/accounts/${acc}/r2/buckets/ikea-library/objects/`;
const H = ['-H', 'Authorization: Bearer proxy-injected'];
const args = process.argv.slice(2), put = args.includes('--put'), out = args[0], jobs = args.slice(1).filter((a) => a !== '--put').map((a) => a.split(':'));
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  let p; const fresh = async () => { if (p) await p.close().catch(() => {}); p = await b.newPage(); await p.goto('http://localhost:5199/'); await p.waitForTimeout(1500); };
  await fresh();
  const res = fs.existsSync(out) ? JSON.parse(fs.readFileSync(out, 'utf8')) : {}; let n = 0;
  for (const [no, turn] of jobs) {
    if (res[no]?.turn === +turn && put) continue;
    const f = `${__dirname}/tmp-t.glb`;
    try {
      execFileSync('curl', ['-sS', '--fail', '--retry', '3', ...H, '-o', f, api + `glb/${no}.glb`]);
      if (++n % 30 === 0) await fresh();
      const r = await p.evaluate(async ([b64, turn]) => {
        const THREE = await import('/node_modules/.vite/deps/three.js').catch(() => import('three'));
        const { pictures } = await import('/src/usermodels.js');
        const { loader } = await import('/src/gltf.js');
        const gltf = await loader.parseAsync(Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)).buffer, '');
        const turned = new THREE.Group(); turned.add(gltf.scene);
        turned.rotation.x = turn === 1 ? Math.PI / 2 : turn === 2 ? Math.PI : turn === 3 ? -Math.PI / 2 : 0;
        turned.updateMatrixWorld(true);
        const box = new THREE.Box3().setFromObject(turned), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
        turned.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
        const holder = new THREE.Group(); holder.add(turned);
        const { plan, thumb } = await pictures(holder, size);
        const enc = async (blob) => { const a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let j = 0; j < a.length; j += 8192) s += String.fromCharCode(...a.subarray(j, j + 8192)); return btoa(s); };
        return { plan: await enc(plan), thumb: await enc(thumb), size: [size.x, size.y, size.z] };
      }, [fs.readFileSync(f).toString('base64'), +turn]);
      if (put) for (const kind of ['plan', 'thumb']) {
        const pf = `${__dirname}/tmp-t.${kind}.webp`; fs.writeFileSync(pf, Buffer.from(r[kind], 'base64'));
        execFileSync('curl', ['-sS', '--fail', '--retry', '3', ...H, '-X', 'PUT', '-H', 'content-type: image/webp', '--data-binary', '@' + pf, '-o', '/dev/null', api + `lib/${no}.${kind}.webp`]);
      } else fs.writeFileSync(`${__dirname}/t-${no}-${turn}.webp`, Buffer.from(r.thumb, 'base64'));
      res[no] = { turn: +turn, w: +r.size[0].toFixed(2), h: +r.size[1].toFixed(2), d: +r.size[2].toFixed(2) };
    } catch (e) { console.log('FAILED', no, String(e).slice(0, 100)); await fresh(); }
    if (n % 25 === 0) fs.writeFileSync(out, JSON.stringify(res));
  }
  fs.writeFileSync(out, JSON.stringify(res)); console.log('done', Object.keys(res).length);
  await b.close();
})();
