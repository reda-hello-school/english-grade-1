#!/bin/sh
# Build the Hello School site from a source zip's src/ tree.
# usage: build.sh <dir-containing-src> <cache-name> [out-zip]
#   e.g. build.sh /tmp/v50src/bookall-src hello-school-v50
# Produces <out-zip> (default /downloads/deploy-kit/out/hello-school-all3.zip) = the whole site.
set -e
K=$(cd "$(dirname "$0")" && pwd)
SRC=$1; CACHE=$2
OUT=${3:-$K/out/hello-school-all3.zip}
[ -d "$SRC/src" ] || { echo "no src/ in $SRC" >&2; exit 1; }
rm -rf "$K/proj" && mkdir -p "$K/proj" && cd "$K/proj"
cp -r "$SRC/src" .
cp "$K/proj_old/index.html" "$K/proj_old/package.json" "$K/proj_old/vite.config.ts" "$K/proj_old/tsconfig.json" .
if [ -d "$K/proj_old/node_modules" ]; then
  cp -r "$K/proj_old/node_modules" .
else
  echo "installing build deps (npm ci)..."
  npm ci --no-audit --no-fund >/dev/null 2>&1 || npm install --no-audit --no-fund
fi
cp "$K/proj_old/package-lock.json" . 2>/dev/null || true
cat > src/main.tsx <<'EOF'
import React from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(<App />);
EOF
# Unit 7 is not part of this book
rm -f src/units/u7.*
# Move the base64 voice data in sounds/clips/u1-u6 out to real files
python3 - <<'EOF'
import re,base64,hashlib,os
os.makedirs('public/audio',exist_ok=True)
files=['src/book/sounds.ts','src/book/clips.ts']+['src/units/u%d.voice.ts'%i for i in range(1,7)]
pat=re.compile(r"data:audio/mpeg;base64,([A-Za-z0-9+/=]+)")
n=0
for f in files:
    s=open(f).read()
    def r(m):
        global n
        b=base64.b64decode(m.group(1));h=hashlib.sha1(b).hexdigest()[:10]
        p='public/audio/%s.mp3'%h
        if not os.path.exists(p): open(p,'wb').write(b);n+=1
        return 'audio/%s.mp3'%h
    open(f,'w').write(pat.sub(r,s))
print('clips',n)
e=open('src/book/engine.ts').read()
assert "function toBlobUrl(dataUri) {\n" in e
e=e.replace("function toBlobUrl(dataUri) {\n","function toBlobUrl(dataUri) {\n    if (!dataUri || dataUri.slice(0, 5) !== 'data:') return dataUri;\n",1)
open('src/book/engine.ts','w').write(e)
EOF
npx vite build 2>&1 | grep -E "index-|built|rror"
if [ -d "$SRC/icons" ]; then
  cp -r "$SRC/icons" dist/
else
  cp -r "$K/icons" dist/
fi
mkdir -p dist/.well-known && cp "$K/assetlinks.json" dist/.well-known/assetlinks.json
mkdir -p dist/download && cp "$K/download"/* dist/download/
mkdir -p dist/archive
for a in "$K"/archive[0-9]*; do
  [ -d "$a" ] || continue
  v=$(basename "$a" | sed 's/^archive//')
  rm -rf "dist/archive/v$v"
  cp -r "$a" "dist/archive/v$v"
done
python3 "$K/gen_sw.py" "$CACHE" "$SRC"
mkdir -p "$(dirname "$OUT")" && cd dist && rm -f "$OUT" && zip -qr "$OUT" .
echo "built $OUT"; ls -l "$OUT"; du -sh .
