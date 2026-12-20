#!/usr/bin/env bash
set -euo pipefail

root=$(cd "$(dirname "$0")/../.." && pwd)
backend=${CONVEX_LOCAL_BACKEND:-$HOME/.cache/convex/binaries/precompiled-2026-10-10-72ce13c/convex-local-backend}
[[ -x "$backend" ]] || { echo 'Set CONVEX_LOCAL_BACKEND to the pinned local backend executable.' >&2; exit 1; }
umask 077
scratch=$(mktemp -d)
cleanup() {
  local status=$?
  if [[ -n ${backend_pid:-} ]]; then kill "$backend_pid" 2>/dev/null || :; wait "$backend_pid" 2>/dev/null || :; fi
  if ((status != 0)) && [[ ${phase:-} == deploy ]]; then cat "$scratch/deploy.log" >&2 || :; fi
  if ((status != 0)) && [[ -s "$scratch/backend.log" ]]; then
    tail -n 40 "$scratch/backend.log" | INSTANCE_SECRET="$secret" ADMIN_KEY="$key" node -e '
      let log = require("node:fs").readFileSync(0, "utf8");
      for (const credential of [process.env.ADMIN_KEY, process.env.INSTANCE_SECRET]) {
        if (credential) log = log.replaceAll(credential, "[redacted]");
      }
      process.stderr.write(log.slice(-8192));' || :
  fi
  rm -rf "$scratch"
  return "$status"
}
trap cleanup EXIT
trap 'exit 1' INT TERM
cd "$scratch"
mkdir project
cd project
rsync -a --exclude __tests__ "$root/convex" "$root/lib" .
cp "$root/package.json" .
# convex/equipmentFixture.ts reads the E2E host list from here
mkdir -p scripts/verify
cp "$root/scripts/verify/targets.mjs" scripts/verify/
cp "$root/scripts/progression/fixture.js" convex/progressionFixture.js
ln -s "$root/node_modules" node_modules
free_port() { node -e "const server = require('node:net').createServer(); server.listen(0, '127.0.0.1', () => {console.log(server.address().port); server.close()})"; }
port=$(free_port)
site_port=$(free_port)
while [[ $site_port == "$port" ]]; do site_port=$(free_port); done
secret=$(openssl rand -hex 32)
key=$("$backend" keygen admin-key --instance-name progression --instance-secret "$secret")
url="http://127.0.0.1:$port"
printf 'CONVEX_SELF_HOSTED_URL=%s\nCONVEX_SELF_HOSTED_ADMIN_KEY=%s\n' "$url" "$key" > "$scratch/env"
"$backend" -i 127.0.0.1 -p "$port" --site-proxy-port "$site_port" --local-storage "$scratch/storage" --instance-name progression --instance-secret "$secret" --disable-beacon "$scratch/db.sqlite3" >"$scratch/backend.log" 2>&1 &
backend_pid=$!
for ((attempt=0; attempt<100; attempt++)); do
  kill -0 "$backend_pid" || { echo 'Local backend exited during startup.' >&2; exit 1; }
  if curl -fsS --max-time 1 "$url/version" >/dev/null 2>&1; then break; fi
  sleep 0.2
done
curl -fsS --max-time 1 "$url/version" >/dev/null
# Both checks need the same isolated backend and synthetic training fixture.
if [[ ${1:-} == --cutover ]]; then
  env -i HOME="$scratch" PATH="$PATH" CI=1 SITE_PORT="$site_port" node --env-file="$scratch/env" "$root/scripts/cutover/check.mjs"
  exit 0
fi
phase=deploy
for setting in CLERK_JWT_ISSUER_DOMAIN=https://model.invalid IDENTITY_CUTOVER_PAUSED=0 IDENTITY_CUTOVER_ACCESS=open; do
  env -i HOME="$scratch" PATH="$PATH" CI=1 ./node_modules/.bin/convex env set --env-file "$scratch/env" "${setting%%=*}" "${setting#*=}" >>"$scratch/deploy.log" 2>&1
done
env -i HOME="$scratch" PATH="$PATH" CI=1 ./node_modules/.bin/convex dev --once --env-file "$scratch/env" --typecheck disable --codegen disable >>"$scratch/deploy.log" 2>&1
phase=replay
echo "Deployed convex/ to a disposable local backend on 127.0.0.1:$port"
env -i HOME="$scratch" PATH="$PATH" node --env-file="$scratch/env" "$root/scripts/progression/check.mjs"
env -i HOME="$scratch" PATH="$PATH" node --env-file="$scratch/env" "$root/scripts/progression/sessions.mjs"
