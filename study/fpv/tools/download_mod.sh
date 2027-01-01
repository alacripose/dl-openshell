#!/usr/bin/env bash
# Download the public GameBanana archive into the named study folder, resuming on drop or stall.
# Expected size: 300335227 bytes. Expected md5: faa2063b43f8c75cbfe5036f38570a8a.
set -u
cd "$(dirname "$0")/../mod-762993" || exit 9
OUT=first-person-2026-12-25.zip
URL=https://gamebanana.com/dl/1952865
TARGET=300335227
for i in $(seq 1 200); do
  SZ=$(stat -c %s "$OUT" 2>/dev/null || echo 0)
  if [ "$SZ" -ge "$TARGET" ]; then break; fi
  echo "attempt $i start size=$SZ $(date -u +%H:%M:%S)"
  curl -sS -L --fail --max-time 120 --speed-limit 20000 --speed-time 12 -C - -o "$OUT" "$URL"
  echo "attempt $i rc=$? size=$(stat -c %s "$OUT" 2>/dev/null)"
  sleep 1
done
echo "final size=$(stat -c %s "$OUT")"
md5sum "$OUT"
sha256sum "$OUT"
