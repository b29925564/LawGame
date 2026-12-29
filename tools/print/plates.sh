#!/bin/bash
# 對話場景整批重印。同鏡位一組，用最亮那張當參考；夜戲的 --dim 整組相同。印完重排圖裡的字。
# 修過的原圖在 fixed/，怎麼修的寫在專案資料夾 art/print-style/scenes/。
set -e
cd "$(dirname "$0")/../.."
P=src/ui/plates
g() { # g 壓暗倍數 參考 場景…
  local dim=$1 ref=$2 k n a
  shift 2
  for k in desktop phone; do
    a=()
    for n in "$@"; do a+=("$P/$n-$k.jpg"); done
    python3 tools/print/print.py --dim "$dim" --like "$P/$ref-$k.jpg" "${a[@]}"
  done
}
g 1 shelter-2314a shelter-2314{a,b}
g 1 31f-2249 31f-2249{,-b}
g 1 lobby-0800 lobby-0800{,-en}
g 1 holding-door holding-door{,-zh}
g 1 s6-steps s6-steps{,-en}
g 1 sentencing-1000 sentencing-1000{,-en}
g 2.6 lucas-apartment-2352-call lucas-apartment-2352{,-call}
g 1 lucas-office-0940 lucas-office-{0940,0940-ring,0830,1030,e2-1020,letter,smear}
g 2 lucas-office-2130 lucas-office-{2130,2215,envelope,envelope-hale,envelope-jade}
g 1 s1-a1 s1-a1{,-left}
g 1 court3-corridor-0920 court3-corridor-0920{,-hale}
g 1 court3-corridor-def-brooks court3-corridor-def-{brooks,omar,priya}
g 1.2 jail-video-am jail-video-am
for n in apt-2233 da-office-1530 hale-office-1520 lucas-office-1610 corr-1900 corr-e2-1730 s2-corr-am \
  s2-copy-devin s2-copy-ethics s1-an meeting-b-1000 holding-cell-def jail-visit-1630; do g 1 $n $n; done
python3 tools/print/letter.py
