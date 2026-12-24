/**
 * 盧卡斯的頭像：版畫風的灰 fox（使用者 12-25 定案），六種表情。
 * 圖全部用程式畫（tools/lucas），沒有外部素材、沒有 AI 生成圖；4:5，直接鋪滿格子，不用再裁。
 * 場景裡的他仍是人形剪影立牌， fox 只當頭像。
 */
export type Expr = 'plain' | 'tense' | 'warm' | 'hard' | 'panic' | 'silent';

/** 台詞的 mood（中文）對到表情。 */
export const EXPR: Record<string, Expr> = {
  平: 'plain',
  緊: 'tense',
  暖: 'warm',
  硬: 'hard',
  慌: 'panic',
  默: 'silent',
};

const urls = import.meta.glob<string>('./cast/lucas/*.webp', {
  eager: true,
  query: '?url',
  import: 'default',
});

export type Size = 144 | 512;

/** 盧卡斯某個 mood 的圖。 */
export function lucas(mood: string | undefined, size: Size): string {
  return urls[`./cast/lucas/${EXPR[mood ?? '平'] ?? 'plain'}-${size}.webp`];
}

/** 給 <img srcSet>。 */
export function lucasSet(mood?: string): string {
  return `${lucas(mood, 144)} 144w, ${lucas(mood, 512)} 512w`;
}

export const LUCAS = '盧卡斯';
