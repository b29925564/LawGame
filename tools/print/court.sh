#!/usr/bin/env bash
# 法庭各機位、判決光一次印完。同一鏡位的各種狀態共用最亮那張的曝光（--like），換圖時才不會忽明忽暗。
# 用法：bash tools/print/court.sh [bench|cams|vlight|closing|intro …]，不給就全部。
set -euo pipefail
cd "$(dirname "$0")/../.."
cam=src/ui/court/cam vl=src/ui/court/vlight cl=src/ui/court/closing in=src/ui/intro
print() { python3 tools/print/print.py --jobs "${JOBS:-4}" "$@"; }

bench() {
  local slot lang
  for slot in $(git ls-tree --name-only HEAD "$cam/" | sed -nE 's#.*/bench-(.*)-p5\.(webp|avif)$#\1#p' | sort -u); do
    for lang in '' -en; do
      print --tidy .698,.486,.832,.534 --words .36,.385,.65,.462 --like "$cam/bench-$slot-p5$lang.webp" "$cam/bench-$slot-p[0-5]$lang.webp"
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

closing() {
  print "$cl/closing-c[123].avif" "$cl/closing-rebut.avif"
  print --person 110 $cl/closing-c1-people.webp
  print --person 300 $cl/closing-{c2,c3,rebut}-people.webp
  print --person 220 $cam/prosecution-prelim-gallery.webp
}

# 片頭會推近、橫移，圖不能放大超過原解析度（e2e/intro-scale.spec.ts）：照原圖的寬印，網點同比例放大。
intro() {
  print --zoom 1.25 $in/court-0017wD.avif $in/court-0023D.avif
  print --zoom 1.333 $in/court-0023P.avif
  print --zoom 1.667 $in/court-0017wP.avif "$in/blind-ep[12]-base-*.avif"
  python3 tools/print/intro.py
}

for part in "${@:-all}"; do
  if [ "$part" = all ]; then bench; cams; vlight; closing; intro; else "$part"; fi
done
