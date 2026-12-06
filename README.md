# Hello School - deploy kit (handover)

Everything needed to rebuild and republish the Grade 1 English book site without rediscovering the pipeline.
No secrets in this file.

## Getting this kit

This folder lives on branch `deploy-kit` of `reda-hello-school/english-grade-1` (the live site itself is built from branch `main`; pushing here does not touch the site).

    git clone -b deploy-kit https://github.com/reda-hello-school/english-grade-1.git deploy-kit
    cd deploy-kit
    bash build.sh /tmp/v50src/bookall-src hello-school-v50
    bash deploy.sh out/hello-school-all3.zip english-grade-1

`node_modules` is not committed. `build.sh` runs `npm ci` the first time (needs network, about a minute); to skip that, copy a `node_modules` from an existing build into `proj_old/`.

Layout: `build.sh`, `deploy.sh`, `gen_sw.py`, `proj_old/` (vite config, package.json, lockfile), `icons/`, `archive44/` (the v44 archive that gets published at /archive/v44/), `download/` (the single-file books and the APK that get published at /download/), `assetlinks.json`, `verify/` (headless Chrome checks), `deploykey.pub` (the public half of the APK repo's deploy key; the private key is only in the vault).

## Where things live

| Thing | Value |
| --- | --- |
| Site repo | `reda-hello-school/english-grade-1` (public), branch `main`, Pages source = branch `main`, folder `/` (legacy build) |
| Live site | https://reda-hello-school.github.io/english-grade-1/ |
| Root repo (assetlinks only) | `reda-hello-school/reda-hello-school.github.io`, branch `main`, folder `/`; serves `/.well-known/assetlinks.json` |
| APK repo | `reda-hello-school/english-grade1-apk`, GitHub Actions builds + signs, release `v1.0` |
| Old redirect repo | `reda-hello-school/hello-school` (kept, do not delete) |

Each deploy force-replaces the whole `main` tree with a freshly built `dist/`. There is no long-lived working copy, so there is never anything uncommitted to worry about: every push is a fresh `git init` + one commit + `push -f`.

## Inputs the parent sends

- Whole site: `/downloads/bookall-src-<hash>.zip` -> unzip, the tree is `<something>/bookall-src/src/`.
- Single-file book: `/downloads/book-single-<hash>.zip` -> contains `book-single.html`; copy it to `download/book-single.html` **before** building, because the build copies `download/` into the site.
- Keep the archived single file `download/book-single-v44.html` untouched forever.

## Build

    bash /downloads/deploy-kit/build.sh <dir-containing-src> <cache-name> [out-zip]
    # e.g. bash /downloads/deploy-kit/build.sh /tmp/v50src/bookall-src hello-school-v50

Default output `/downloads/deploy-kit/out/hello-school-all3.zip`. Takes ~5 s. Expect a line like
`sw: core 13 files, all <N> files, cache hello-school-v50`.

What the script does that a successor must not undo:
- deletes `src/units/u7.*` (Unit 7 is not part of this book);
- moves the base64 voice data in `src/book/sounds.ts`, `src/book/clips.ts` and `u1..u6.voice.ts` out to `public/audio/*.mp3`;
- patches `toBlobUrl` in `src/book/engine.ts` so non-data URLs pass through;
- copies `icons/`, `.well-known/assetlinks.json`, `download/` and `archive/v44/` into `dist/`;
- generates `sw.js` with `gen_sw.py`: CORE = shell + JS + CSS + font + icon-192, ALL = everything except `sw.js`, `download/`, `archive/`, so the archive never enters the live precache.

The cache name **must** change with every build, otherwise returning readers keep the old copy.

## Deploy

    bash /downloads/deploy-kit/deploy.sh <zip> english-grade-1 [token-file]

Token file defaults to `/downloads/.github-token` (mode 0600, this workspace only, never in git).
The token is also in the vault as the login **"GitHub publish token - Hello School"**; to get it as a file:

    tools vault write-file --name "GitHub publish token - Hello School" --key password --return-channel whatsapp

That needs the user to allow sandbox use for the item once; until she does, the vault answers `sandbox_not_allowed` with an `approval_url` - pass it to main verbatim, then retry.

## Verify (do this every time, do not trust the push output)

    curl -s https://reda-hello-school.github.io/english-grade-1/sw.js | grep -m1 "const CACHE"
    curl -s https://reda-hello-school.github.io/english-grade-1/ | grep -o 'index-[A-Za-z0-9_-]*\.js'
    curl -sI https://reda-hello-school.github.io/english-grade-1/download/book-single.html | grep -i content-length

GitHub Pages serves a 10-minute cache header and the CDN takes 30-60 s to show a new push, so check the `const CACHE` string and the bundle name rather than the page body. Wait for the new cache name before running browser checks.

Browser checks: `verify/v49.js` (headless Chrome over CDP, no extra packages) runs two modes:

    node /downloads/deploy-kit/verify/v49.js online
    node /downloads/deploy-kit/verify/v49.js offline

It writes `/tmp/hello-school-verify-<mode>.json`. Copy it per version and edit the constants at the top (`CACHE`, tap list, expected pages). `offline` mode blocks the service worker's own fetches **and** sets the browser offline, then reloads, so "from cache" is real. `verify/v48c.js` is the earlier generic version; `verify/upd.js` measures how many reloads a deploy takes to appear.

Page structure worth knowing: the tests book has 42 pages; tap targets are `.sh-tv-hit[aria-label]` and the picture's own hit is the one carrying `.sh-tv-spk` (a later hit with the same label is the choice/tick row). Typed answers use `.sh-tv-in` plus the button "تمام". The speaker badge is rendered only for pictures in a `.q1.` group whose word has a recording (`App.tsx` around line 680) - that rule is deliberate: q3 tick pages are a reading task, not a listening task.

## Credentials (vault entries, labels only)

| Vault entry | Kind | Holds |
| --- | --- | --- |
| `GitHub - Hello School` | login | github.com account username + password |
| `GitHub publish token - Hello School` | login | the PAT used by `deploy.sh` (stored as the password field) |
| `GitHub SSH deploy key - english-grade1-apk` | login | the SSH private key for the APK repo (password field) - needed only to push workflow files, because the PAT has no `workflow` scope |
| `Hello School APK signing keystore` | login | keystore password |

The vault has no note/api-key kind, so raw secrets are kept in a login's password field.

## APK facts

Package `com.reda.englishgrade1`, version 1, universal APK attached to release `v1.0` and served from `/download/english-grade-1.apk` (2,931,574 bytes). Only permission: INTERNET. `assetlinks.json` fingerprint
`F8:C1:16:64:29:31:9F:A5:B8:35:F9:24:72:DC:4A:AD:4B:A9:54:E2:08:D2:06:4E:E0:CA:0E:1A:9E:1C:13:D7`.
There is no Android emulator here, so the APK has never been seen launching - say so plainly, never imply otherwise.

## Rules the user set

Free plans only, nothing paid. Never put a password in a chat message. Never invent an email or a code. Do not touch her Google account or read her Gmail. No Netlify deploys unless she asks. Do not distribute the APK link. Keep artwork, layout and sounds identical; only delivery changes. Keep old versions available (`/archive/vNN/` with its own cache name).

## App name, icons and archives (v53 onwards)

The source zip may carry `manifest.webmanifest` and `icons/` at the `bookall-src/` root. When it does, `build.sh` copies those icons and `gen_sw.py` uses that manifest verbatim (name, short_name, theme colour, icons) and sets the page `<title>` and the apple-touch-icon/favicon links from it. When it does not, the old "Hello, School!" manifest and `icons/` in this kit are used. v53 renamed the app to **Hello English G1** with the boy-and-girl icon set.

Archives: every directory in this kit named `archive<NN>` is published at `/archive/v<NN>/` on each build, with its own cache name. `archive44/` is v44 (`hello-school-v44-archive`), `archive52/` is v52 (`hello-school-v52-archive`, built from the v52 source with that cache name). They are committed here so a fresh clone keeps republishing them.

The APK in `download/english-grade-1.apk` comes from the `english-grade1-apk` repo's GitHub Actions release (tag `v1.0`); copy the new asset over it before a build so the site serves the current APK. v53's APK is "Hello English G1" version 1.1 (versionCode 2), same signing key, so `assetlinks.json` did not change.
