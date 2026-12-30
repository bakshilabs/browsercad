// For each model in the manifest that is in the bucket: render its plan picture and thumbnail,
// measure it, and put the pictures in the bucket. Results accumulate in done.json. Safe to re-run.
const { chromium } = require('playwright');
const fs = require('fs');
const { execFile } = require('child_process');
const dir = __dirname;
// CF_ACC is the Cloudflare account id; the session's proxy supplies the real token for this header.
const URL0 = `https://api.cloudflare.com/client/v4/accounts/${process.env.CF_ACC}/r2/buckets/ikea-library/objects`;
const curl = (args) => new Promise((ok, bad) => execFile('curl', ['-sS', '--fail', '--max-time', '120', '-H', 'Authorization: Bearer proxy-injected', ...args], { maxBuffer: 1 << 20 }, (e, out) => (e ? bad(e) : ok(out))));
const manifest = JSON.parse(fs.readFileSync(dir + '/manifest.json', 'utf8'));
const doneFile = dir + '/done.json';
const done = fs.existsSync(doneFile) ? JSON.parse(fs.readFileSync(doneFile, 'utf8')) : {};
let i = 0, made = 0, missing = 0, bad = 0;
(async () => {
  const b = await chromium.launch({ args: ['--use-gl=swiftshader', '--enable-unsafe-swiftshader'] });
  const lane = async (k) => {
    let p, n = 0;
    const fresh = async () => { if (p) await p.close().catch(() => {}); p = await b.newPage(); await p.goto('http://localhost:5199/'); await p.waitForTimeout(1500); };
    await fresh();
    while (i < manifest.length) {
      const m = manifest[i++], no = m.itemNo.replace(/\D/g, '');
      if (done[no]) continue;
      const f = `${dir}/tmp-${k}.glb`;
      try { await curl(['-o', f, `${URL0}/glb/${no}.glb`]); } catch { missing++; continue; }
      if (++n % 30 === 0) await fresh();
      try {
        const r = await Promise.race([p.evaluate(async (b64) => {
          const THREE = await import('/node_modules/.vite/deps/three.js').catch(() => import('three'));
          const { pictures } = await import('/src/usermodels.js');
          const { loader } = await import('/src/gltf.js');
          const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
          const gltf = await loader.parseAsync(bin.buffer, '');
          const box = new THREE.Box3().setFromObject(gltf.scene), size = box.getSize(new THREE.Vector3()), c = box.getCenter(new THREE.Vector3());
          gltf.scene.position.sub(new THREE.Vector3(c.x, box.min.y, c.z));
          const holder = new THREE.Group(); holder.add(gltf.scene);
          const { plan, thumb } = await pictures(holder, size);
          const enc = async (blob) => { const a = new Uint8Array(await blob.arrayBuffer()); let s = ''; for (let j = 0; j < a.length; j += 8192) s += String.fromCharCode(...a.subarray(j, j + 8192)); return btoa(s); };
          return { plan: await enc(plan), thumb: await enc(thumb), size: [size.x, size.y, size.z] };
        }, fs.readFileSync(f).toString('base64')), new Promise((_, no2) => setTimeout(() => no2(new Error('timeout')), 90000))]);
        for (const kind of ['plan', 'thumb']) {
          const pf = `${dir}/tmp-${k}.${kind}.webp`;
          fs.writeFileSync(pf, Buffer.from(r[kind], 'base64'));
          await curl(['-X', 'PUT', '-H', 'content-type: image/webp', '--data-binary', '@' + pf, '-o', '/dev/null', `${URL0}/lib/${no}.${kind}.webp`]);
        }
        done[no] = { w: +r.size[0].toFixed(2), h: +r.size[1].toFixed(2), d: +r.size[2].toFixed(2), bytes: fs.statSync(f).size };
        if (++made % 50 === 0) { fs.writeFileSync(doneFile, JSON.stringify(done)); console.log(new Date().toISOString().slice(11, 19), 'made', made, 'total', Object.keys(done).length, 'missing', missing, 'bad', bad); }
      } catch (e) { bad++; done[no] = { err: String(e).slice(0, 120) }; await fresh(); }
    }
    await p.close().catch(() => {});
  };
  await Promise.all([0, 1, 2].map(lane));
  fs.writeFileSync(doneFile, JSON.stringify(done));
  console.log('END made', made, 'total', Object.keys(done).length, 'missing', missing, 'bad', bad);
  await b.close();
})();
