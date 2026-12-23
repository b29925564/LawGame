/** 全螢幕版型的介面倍率：1920×1080 以內是 1，視窗更大時照比例放大（2560×1440 是 1.33），最多 2。 */
export const stageScale = (w = innerWidth, h = innerHeight) =>
  Math.min(2, Math.max(1, Math.min(w / 1920, h / 1080)));
