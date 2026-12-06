#!/bin/sh
# Push a built site zip to GitHub Pages (replaces the repo's main branch).
# usage: deploy.sh <zip> <repo-name> [token-file]
#   e.g. deploy.sh /downloads/deploy-kit/out/hello-school-all3.zip english-grade-1 /home/sandbox/.vault/.../password
# Token: get it from the vault with
#   tools vault write-file --name "GitHub publish token - Hello School" --key password --return-channel whatsapp
# and pass the path it prints. If the vault refuses (sandbox_not_allowed) report the approval_url to main.
set -e
Z=$1; R=${2:-english-grade-1}; TF=${3:-/downloads/.github-token}
[ -f "$Z" ] || { echo "no zip $Z" >&2; exit 1; }
[ -f "$TF" ] || { echo "no token file $TF" >&2; exit 1; }
# make both paths absolute before we cd away
case "$Z" in /*) ;; *) Z=$(cd "$(dirname "$Z")" && pwd)/$(basename "$Z") ;; esac
case "$TF" in /*) ;; *) TF=$(cd "$(dirname "$TF")" && pwd)/$(basename "$TF") ;; esac
T=$(cat "$TF"); D=/tmp/ghdeploy; rm -rf $D; mkdir -p $D; cd $D
unzip -q "$Z"; touch .nojekyll
git init -q -b main
git config user.name reda-hello-school
git config user.email reda.mohamed.teacher@gmail.com
git add -A; git commit -qm "deploy $(date +%F-%H%M)"
git -c http.extraHeader="Authorization: Basic $(printf 'reda-hello-school:%s' "$T" | base64 -w0)" push -q -f https://github.com/reda-hello-school/$R.git main
echo "pushed $R"
