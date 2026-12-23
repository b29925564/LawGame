#!/usr/bin/env bash
# 裝 Playwright 瀏覽器和它要的系統套件，卡住就砍掉重來。
# Ubuntu 鏡像偶爾會停住不動：2026-12-23 main 05c8d63 的 e2e 第 4 份停在 apt 下載 44 分鐘，整份沒跑到（#610）。
# 已經下載完的套件留在 apt 的快取裡，重來會接著抓，慢（不是停住）的時候也走得完。
# 用法：scripts/ci/playwright-install.sh chromium
set -uo pipefail
limit=${INSTALL_LIMIT:-180}
tries=${INSTALL_TRIES:-6}
for i in $(seq "$tries"); do
  timeout -k 10 "$limit" npx playwright install --with-deps "$@" && exit 0
  echo "::warning::裝 Playwright 第 $i 次沒成功（上限 ${limit} 秒）"
  # timeout 只砍得到 npx；apt 是 sudo 開的，要另外停，不然鎖還佔著。
  sudo pkill -x apt-get
  sleep 3
  sudo dpkg --configure -a
done
exit 1
