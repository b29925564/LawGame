import { useLang } from '../i18n';

/**
 * 關鍵證物的道具縮圖（場景光影 #4 #551，設定集第 9 章 F1–F3）：檔名是「{卡片 id}[.en]-{寬}.avif」，
 * 每張 400／800 兩種寬度、4:3。中文介面用中文版，英文介面用 .en 版；某語言缺檔就用另一個語言的。
 * 放在證據欄小卡左側 48×48 的格子（視覺規格 §16），照片不裁切。
 */
const urls = import.meta.glob<string>('./props/*.avif', {
  eager: true,
  query: '?url',
  import: 'default',
});

type Lang = 'zh' | 'en';
const props = new Map<string, Partial<Record<Lang, { w: number; url: string }[]>>>();
for (const [path, url] of Object.entries(urls)) {
  const m = /\/([^/.]+)(\.en)?-(\d+)\.avif$/.exec(path);
  if (!m) continue;
  const lang: Lang = m[2] ? 'en' : 'zh';
  const entry = props.get(m[1]) ?? {};
  entry[lang] = [...(entry[lang] ?? []), { w: Number(m[3]), url }].sort((a, b) => a.w - b.w);
  props.set(m[1], entry);
}

export const hasProp = (id: string) => props.has(id);

/** 某張卡在某個語言用哪幾張圖（小到大）；沒有就是 undefined。 */
export function propSources(id: string, lang: Lang) {
  const p = props.get(id);
  return p?.[lang] ?? p?.[lang === 'en' ? 'zh' : 'en'];
}

/** 48×48 格子裡的道具縮圖；這張卡沒有道具圖就不畫。 */
export function PropThumb({ id, sizes = '48px' }: { id: string; sizes?: string }) {
  const lang = useLang((s) => s.lang);
  const list = propSources(id, lang === 'en' ? 'en' : 'zh');
  if (!list) return null;
  return (
    <img
      src={list[0].url}
      srcSet={list.map((p) => `${p.url} ${p.w}w`).join(', ')}
      sizes={sizes}
      alt=""
      decoding="async"
    />
  );
}
