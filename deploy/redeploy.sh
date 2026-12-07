#!/usr/bin/env bash
set -euo pipefail

cd -- "$(dirname -- "$0")/.."
exec 9>.git/flight-radar-deploy.lock
flock -n 9 || exit 0

git diff --quiet HEAD -- || { echo "Deployment checkout has tracked changes." >&2; exit 1; }
git fetch --no-tags origin refs/heads/main
target=$(git rev-parse FETCH_HEAD)
previous=$(git rev-parse HEAD)
stamp=.git/flight-radar-deployed
previous_release=
if [[ -f "$stamp" ]]; then previous_release=$(cat "$stamp"); fi
if [[ "$target" == "$previous_release" && "$target" == "$previous" ]]; then exit 0; fi
git merge-base --is-ancestor "${previous_release:-$previous}" "$target"

# Ask about this exact main-branch push so deployments cannot outrun CI.
passed=$(curl -fsS --max-time 20 --get \
    --data-urlencode "head_sha=$target" \
    --data 'branch=main&event=push&status=success' \
    https://api.github.com/repos/apertso/flight-radar/actions/workflows/ci.yml/runs |
  python3 -c 'import json,sys; print(any(r["head_sha"] == sys.argv[1] and r["conclusion"] == "success" for r in json.load(sys.stdin)["workflow_runs"]))' "$target")
if [[ "$passed" != True ]]; then
  echo "Waiting for successful Flight Radar CI on $target"
  exit 0
fi

export FLIGHT_RADAR_RELEASE="$target"
if [[ "${1:-}" == --prebuild ]]; then
  [[ "$target" == "$previous" ]] || { echo "Check out $target before prebuilding." >&2; exit 1; }
  docker compose build
  exit 0
fi

restart_attempted=false
restore() {
  local result=$?
  if (( result == 0 )); then return; fi
  trap - EXIT
  echo "Deploy of $target failed" >&2
  git switch --detach "${previous_release:-$previous}" || exit "$result"
  if [[ "$restart_attempted" == true && -n "$previous_release" ]]; then
    echo "Restoring $previous_release" >&2
    FLIGHT_RADAR_RELEASE="$previous_release" docker compose up -d --no-build --wait --wait-timeout 60 || true
  fi
  exit "$result"
}
trap restore EXIT
git switch --detach "$target"
docker compose build
restart_attempted=true
docker compose up -d --no-build --wait --wait-timeout 60
curl -fsS --noproxy '*' --resolve flight-radar.apertso.com:443:127.0.0.1 \
  --retry 4 --retry-all-errors --retry-delay 2 --max-time 10 \
  -o /dev/null https://flight-radar.apertso.com/
printf '%s\n' "$target" > "$stamp.tmp"
mv -f -- "$stamp.tmp" "$stamp"
trap - EXIT
echo "Deployed Flight Radar $target"

# Retain the current and previous reviewed release images for rollback.
for image in flight-radar-frontend flight-radar-backend; do
  for tag in $(docker image ls "$image" --format '{{.Tag}}'); do
    if [[ "$tag" =~ ^[0-9a-f]{40}$ && "$tag" != "$target" && "$tag" != "$previous_release" ]]; then
      docker image rm "$image:$tag" || true
    fi
  done
done
