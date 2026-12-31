"""Adds a spoken narration to a recorded help video and encodes it small enough for one D1 row.

  python3 tools/dev/narrate.py <dir with the .webm and marks.json> <piper voice .onnx> <out.mp4>

Needs `pip install piper-tts`, ffmpeg, and a Piper voice (the ljspeech voice is public domain).
Each caption in marks.json is read aloud from the moment it appears.
"""
import json, re, subprocess, sys, glob, os
d, voice, out = sys.argv[1:4]
video = glob.glob(d + '/*.webm')[0]
marks = json.load(open(d + '/marks.json'))
CUT = 3.5   # the first seconds show the page loading
def say(t):
    t = re.sub(r'^\d+\.\s*', '', t)
    for a, b in [('BrowserCAD', 'Browser CAD'), ('3D', 'three D'), ('\u2014', ','), ('\u2026', ''), ('feet-and-inches', 'feet and inches'), ('\u00b7', ',')]: t = t.replace(a, b)
    return t.strip().rstrip('.') + '.'
args, parts = ['ffmpeg', '-v', 'error', '-y', '-ss', str(CUT), '-i', video], []
for i, m in enumerate(marks):
    wav = f'{d}/say{i}.wav'
    subprocess.run([sys.executable, '-m', 'piper', '-m', voice, '-f', wav], input=say(m['text']).encode(), check=True, capture_output=True)
    args += ['-i', wav]
    parts.append(f'[{i + 1}:a]adelay={max(0, int((m["t"] - CUT) * 1000) + 250)}:all=1[a{i}]')
mix = ';'.join(parts) + ';' + ''.join(f'[a{i}]' for i in range(len(marks))) + f'amix=inputs={len(marks)}:normalize=0,alimiter=limit=0.9[a]'
args += ['-filter_complex', mix + ';[0:v]fps=10,scale=960:540:flags=lanczos[v]', '-map', '[v]', '-map', '[a]',
         '-c:v', 'libx264', '-preset', 'veryslow', '-crf', os.environ.get('CRF', '34'), '-tune', 'animation', '-pix_fmt', 'yuv420p',
         '-c:a', 'aac', '-ac', '1', '-ar', '22050', '-b:a', '24k', '-movflags', '+faststart', out]
subprocess.run(args, check=True)
print(out, os.path.getsize(out), 'bytes;', len(marks), 'spoken captions')
