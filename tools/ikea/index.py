# Build the catalogue index from the manifest and the measured sizes: rows of [no, name, cat, sub, w, d, h].
import json, sys, os
d = os.path.dirname(os.path.abspath(__file__))
man = json.load(open(d + '/manifest.json')); done = json.load(open(d + '/done.json'))
turned = json.load(open(d + '/turned.json')) if os.path.exists(d + '/turned.json') else {}
rows = []
for m in man:
    no = ''.join(c for c in m['itemNo'] if c.isdigit()); r = done.get(no)
    if not r or 'err' in r or max(r['w'], r['d'], r['h']) <= 0: continue
    t = turned.get(no)
    if t: r = t
    if max(r['w'], r['d'], r['h']) > 5: continue   # stored at the wrong scale
    name = 'IKEA %s %s' % (m['name'], m['type'][:1].lower() + m['type'][1:])
    if m.get('design'): name += ', ' + m['design']
    cp = m['categoryPath']
    rows.append([no, name[:90], cp[0], cp[1] if len(cp) > 1 else '', max(r['w'], 0.02), max(r['d'], 0.02), max(r['h'], 0.02)] + ([t['turn']] if t else []))
json.dump(rows, open(sys.argv[1], 'w'), ensure_ascii=False, separators=(',', ':'))
print(len(rows), 'rows', os.path.getsize(sys.argv[1]) // 1000, 'kB', 'errors', sum(1 for r in done.values() if 'err' in r))
