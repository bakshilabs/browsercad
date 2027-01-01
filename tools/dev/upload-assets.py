import json,hashlib,os,subprocess,sys,glob
A='https://api.cloudflare.com/client/v4'; DB='9e0128db-fa75-4580-bb3d-01e0e123f6ff'
import tempfile
S=tempfile.mkdtemp()+'/'   # scratch space for request bodies
def curl(args):
    return json.loads(subprocess.run(['curl','-s','-m','120']+args,capture_output=True,text=True).stdout)
acc=curl([A+'/accounts'])['result'][0]['id']
def q(sql,params=[]):
    json.dump({'sql':sql,'params':params},open(S+'body.json','w'))
    for attempt in range(3):
        try:
            r=curl(['-X','POST',f'{A}/accounts/{acc}/d1/database/{DB}/query','-H','content-type: application/json','--data-binary','@'+S+'body.json'])
            if r.get('success'): return r['result'][0]['results']
            err=r.get('errors')
        except Exception as e: err=e
    raise SystemExit('FAILED '+str(err)[:300])
have={r['path']:r['etag'] for r in q('SELECT path, etag FROM assets')}
files=[(f,os.path.basename(f),'model/gltf-binary') for f in sorted(glob.glob('models/glb/*.glb'))]+[(f,'lib/'+os.path.basename(f),'image/webp') for f in sorted(glob.glob('models/lib/*.webp'))]+[('models/lib/demo.mp4','lib/demo.mp4','video/mp4'),('models/lib/features.mp4','lib/features.mp4','video/mp4'),('models/lib/latest.mp4','lib/latest.mp4','video/mp4')]
batch=[];size=0;sent=0
def flush():
    global batch,size,sent
    if not batch: return
    q('INSERT OR REPLACE INTO assets (path, type, etag, body) VALUES '+', '.join(['(?, ?, ?, unhex(?))']*len(batch)),[x for b in batch for x in b])
    sent+=len(batch); batch=[]; size=0
for f,path,typ in files:
    b=open(f,'rb').read(); et=hashlib.sha256(b).hexdigest()[:20]
    if have.get(path)==et: continue
    if len(b)>400000:
        # too big for one statement: store the first part, then append the rest piece by piece
        flush(); P=380000
        q('INSERT OR REPLACE INTO assets (path, type, etag, body) VALUES (?, ?, ?, unhex(?))',[path,typ,'partial',b[:P].hex()])
        for i in range(P,len(b),P): q('UPDATE assets SET body = unhex(hex(body) || ?) WHERE path = ?',[b[i:i+P].hex(),path])
        n=q('SELECT length(body) AS n FROM assets WHERE path = ?',[path])[0]['n']
        if n!=len(b): raise SystemExit(f'{path}: stored {n} of {len(b)} bytes')
        q('UPDATE assets SET etag = ? WHERE path = ?',[et,path]); sent+=1; big=globals().get('big',0)+1; globals()['big']=big
        continue
    if len(batch)>=24 or size+len(b)>450000: flush()
    batch.append([path,typ,et,b.hex()]); size+=len(b)
flush()
print(sent,'uploaded of',len(files))
