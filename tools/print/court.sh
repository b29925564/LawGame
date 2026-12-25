#!/usr/bin/env bash
# 法庭各機位、判決光一次印完。同一鏡位的各種狀態共用最亮那張的曝光（--like），換圖時才不會忽明忽暗。
# 用法：bash tools/print/court.sh [bench|cams|vlight …]，不給就全部。
set -euo pipefail
cd "$(dirname "$0")/../.."
cam=src/ui/court/cam vl=src/ui/court/vlight
print() { python3 tools/print/print.py --jobs "${JOBS:-4}" "$@"; }

bench() {
  local slot lang
  for slot in $(git ls-tree --name-only HEAD "$cam/" | sed -nE 's#.*/bench-(.*)-p5\.(webp|avif)$#\1#p' | sort -u); do
    for lang in '' -en; do
      print --words .36,.385,.65,.462 --like "$cam/bench-$slot-p5$lang.webp" "$cam/bench-$slot-p[0-5]$lang.webp"
    done
  done
}
cams() {
  print --like $cam/witness-default.webp $cam/witness-{default,lock,build,confront,fifth}.webp
  print $cam/witness-{d1-am,d3-ov,prelim}-default.webp $cam/{defense,jury}-*-default.webp $cam/prosecution-prelim-default.webp
}
vlight() {
  print --like $vl/vl-e1-1640.webp "$vl/vl-e1-*.webp"
  print --like $vl/vl-e2-1610.webp "$vl/vl-e2-*.webp"
}

for part in "${@:-all}"; do
  if [ "$part" = all ]; then bench; cams; vlight; else "$part"; fi
done
