import * as fc from 'fast-check';
import { beforeAll, describe, expect, it } from 'vitest';
import { episodes } from '../../content';
import type { Episode } from '../episode/schema';
import { branchContext, courtScene, evidence, saveLabel, sceneOf, useEpisode } from '../game';
import { ledger } from '../ledger';
import {
  backupKey,
  fingerprint,
  migrate,
  readSave,
  SAVE_VERSION,
  unreadable,
  writeSave,
  type Progress,
  type SaveFile,
} from '../save';
import { cleanSettings, DEFAULTS } from '../settings';
import { actions, rng } from './player';
import { check } from './check';

/** 存檔與設定的性質：真的玩出來的進度當種子，再亂改。 */
const memory = (): Storage => {
  const m = new Map<string, string>();
  return {
    getItem: (k) => m.get(k) ?? null,
    setItem: (k, v) => void m.set(k, v),
    removeItem: (k) => void m.delete(k),
    clear: () => m.clear(),
    key: () => null,
    length: 0,
  };
};

const samples: Progress[] = [];
beforeAll(() => {
  // 兩集各玩幾局，每一場留一份進度當種子。
  for (const [ep, seed] of [
    ['ep1', 1],
    ['ep1', 2],
    ['ep2', 3],
    ['ep2', 4],
  ] as const) {
    const r = rng(seed);
    void useEpisode.getState().newGame(ep);
    let scene = -1;
    for (let n = 0; n < 20_000; n++) {
      const p = useEpisode.getState().progress;
      if (!sceneOf(p)) break;
      if (p.scene !== scene) samples.push(p);
      scene = p.scene;
      const { go, rest } = actions(p);
      const pick = go && (!rest.length || r() < 0.3) ? go : rest[Math.floor(r() * rest.length)];
      pick[1]();
      if (n % 40 === 0) samples.push(useEpisode.getState().progress);
    }
  }
  useEpisode.getState().toTitle();
});

const file = (p: Progress): SaveFile =>
  JSON.parse(
    JSON.stringify({
      version: SAVE_VERSION,
      savedAt: 1,
      label: '第 1 集・x',
      ...fingerprint(p),
      progress: p,
    }),
  );
const pickSample = fc.nat().map((n) => samples[n % samples.length]);
const json = fc.jsonValue({ maxDepth: 2 });

/**
 * 把存檔裡的第 n 個欄位換掉（或刪掉）。最深改到「某一場狀態的某一欄」；
 * 更裡面（例如某一筆聲請裡的證物清單）讀檔不檢查，壞了由畫面的錯誤邊界接住回標題。
 */
function mutate(root: unknown, n: number, value: unknown, drop: boolean): unknown {
  const copy = structuredClone(root) as Record<string, unknown>;
  const spots: [Record<string, unknown>, string][] = [];
  const walk = (o: unknown, depth = 0) => {
    if (!o || typeof o !== 'object' || Array.isArray(o) || depth > 3) return;
    for (const k of Object.keys(o)) {
      spots.push([o as Record<string, unknown>, k]);
      walk((o as Record<string, unknown>)[k], depth + 1);
    }
  };
  walk(copy);
  const [o, k] = spots[n % spots.length];
  if (drop) delete o[k];
  else o[k] = value;
  return copy;
}

describe('存檔', () => {
  it('抽樣（#2、#349）：寫進去再讀回來一模一樣；讀兩次和讀一次一樣', async () => {
    await check(
      fc.property(pickSample, (p) => {
        const s = memory();
        expect(writeSave(1, 'x', p, s)).toBe(true);
        const back = readSave(1, s)!;
        expect(back.progress).toEqual(JSON.parse(JSON.stringify(p)));
        expect(migrate(structuredClone(back))).toEqual(back);
      }),
      200,
    );
  });

  it('證明（Issue 815）：電話和對話場景的每一步都存得了、讀回來停在同一步，包含台詞演完後的照片頁', () => {
    let pages = 0;
    for (const [episode, ep] of Object.entries(episodes))
      ep.scenes.forEach((sc, scene) => {
        if (sc.type !== 'phone' && sc.type !== 'dialogue') return;
        const photos = sc.type === 'dialogue' && !!sc.photos;
        if (photos) pages++;
        for (let step = 0; step < sc.steps.length + (photos ? 1 : 0); step++) {
          const s = memory();
          const p = { ...samples[0], episode, scene, step, choices: {}, scenes: {} };
          expect(writeSave(1, 'x', p, s), `${sc.id} ${step}`).toBe(true);
          expect(readSave(1, s)?.progress, `${sc.id} ${step}`).toMatchObject({ scene, step });
        }
      });
    expect(pages).toBeGreaterThan(0);
  });

  it('抽樣（#349、#364）：任何亂改過的存檔都不會讓讀檔丟錯；讀不出來的格子說得出「讀不出來」', async () => {
    await check(
      fc.property(
        fc.oneof(
          json.map((v) => JSON.stringify(v)),
          fc.string(),
        ),
        (raw) => {
          const s = memory();
          s.setItem('lawgame-ep-auto', raw);
          const f = readSave('auto', s);
          expect(unreadable('auto', s)).toBe(raw !== '' && f === null);
        },
      ),
      500,
    );
  });

  it('抽樣（#349）：改壞一個欄位的存檔，要嘛判成壞檔，要嘛讀進來之後引擎照樣算得動', async () => {
    await check(
      fc.property(pickSample, fc.nat(), json, fc.boolean(), (p, n, value, drop) => {
        const s = memory();
        s.setItem('lawgame-ep-auto', JSON.stringify(mutate(file(p), n, value, drop)));
        const q = readSave('auto', s)?.progress;
        if (!q) return;
        // 每個畫面掛載時都會讀的：現在這場、分支條件、存檔標籤、證據、判決頁的帳、每一場的法庭。
        const cur = sceneOf(q);
        saveLabel(q);
        branchContext(q);
        evidence(q);
        ledger(q);
        if (cur) actions({ ...q });
        for (const x of episodes[q.episode as 'ep1'].scenes)
          if (x.type === 'trial') courtScene(q, x);
      }),
      3000,
    );
  }, 60_000);

  it('抽樣（#363）：讀不出來的存檔被覆寫前，原始字串一定留在備份格；讀得出來的不留備份', async () => {
    await check(
      fc.property(pickSample, fc.string({ minLength: 1 }), fc.boolean(), (p, junk, good) => {
        const s = memory();
        if (good) writeSave('auto', 'x', p, s);
        else s.setItem('lawgame-ep-auto', junk);
        writeSave('auto', 'y', p, s);
        expect(s.getItem(backupKey('auto'))).toBe(good ? null : junk);
        expect(readSave('auto', s)?.label).toBe('y');
      }),
      200,
    );
  });

  it('抽樣（#385、#392）：劇本在任何對話中間插台詞、在選項前插新選項，舊存檔的步數與每個選擇仍指到同一句', async () => {
    const texts = (ep: Episode, p: Progress) => {
      const at = ep.scenes[p.scene];
      const word = (x: unknown) => {
        const o = x as { text?: string; prompt?: string; options?: { text: string }[] };
        return o?.text ?? o?.prompt ?? o?.options?.at(-1)?.text ?? null;
      };
      const step = at && 'steps' in at ? word(at.steps[p.step]) : null;
      const picks = Object.entries(p.choices).map(([k, v]) => {
        const [id, i] = k.split(':');
        const s = ep.scenes.find((x) => x.id === id)!;
        const o = (s as { steps: { options?: { text: string }[] }[] }).steps[Number(i)];
        return `${id}:${o.options?.[v]?.text}`;
      });
      return [at?.id, step, picks.sort()];
    };
    await check(
      fc.property(pickSample, fc.nat(), fc.nat(), fc.boolean(), (p, a, b, option) => {
        const ep = structuredClone(episodes[p.episode as 'ep1']) as Episode;
        const talks = ep.scenes.filter((s) => 'steps' in s);
        const s = talks[a % talks.length] as unknown as { steps: Record<string, unknown>[] };
        const chooses = s.steps.filter((x) => x.do === 'choose');
        if (option && chooses.length) {
          const list = chooses[b % chooses.length].options as Record<string, unknown>[];
          list.splice(b % list.length, 0, { ...list[0], text: '新插的選項' });
        } else {
          const like = s.steps.find((x) => x.do !== 'choose')!;
          s.steps.splice(b % s.steps.length, 0, { ...like, text: '新插的台詞' });
        }
        const back = migrate(file(p), { ...episodes, [p.episode]: ep })!.progress;
        expect(texts(ep, back)).toEqual(texts(episodes[p.episode as 'ep1'], p));
      }),
      500,
    );
  }, 60_000);

  it('抽樣（#385）：劇本在庭審多寫一項證詞，已經開庭的舊存檔只看得到存檔裡有的那幾項', () => {
    for (const p of samples)
      for (const s of episodes[p.episode as 'ep1'].scenes) {
        if (s.type !== 'trial' || !p.scenes[s.id]) continue;
        const st = p.scenes[s.id] as { claims: Record<string, unknown> };
        const more = {
          ...s,
          witness: {
            ...s.witness,
            claims: [...s.witness.claims, { ...s.witness.claims[0], id: '新證詞' }],
          },
        };
        for (const c of courtScene(p, more).witness.claims)
          expect(Object.keys(st.claims), `${s.id} 的 ${c.id}`).toContain(c.id);
      }
  });
});

describe('設定', () => {
  it('抽樣（#381）：任何讀回來的東西都清成合法的設定，清兩次和清一次一樣，合法的值原樣保留', async () => {
    await check(
      fc.property(
        fc.oneof(
          json,
          fc.record(
            Object.fromEntries(Object.keys(DEFAULTS).map((k) => [k, json])) as Record<
              string,
              typeof json
            >,
            { requiredKeys: [] },
          ),
        ),
        (raw) => {
          const c = cleanSettings(raw);
          expect(Object.keys(c).sort()).toEqual(Object.keys(DEFAULTS).sort());
          for (const k of Object.keys(DEFAULTS) as (keyof typeof DEFAULTS)[])
            expect(typeof c[k]).toBe(typeof DEFAULTS[k]);
          for (const k of ['master', 'music', 'sfx', 'ambience'] as const)
            expect(c[k] >= 0 && c[k] <= 1).toBe(true);
          expect(c.textScale >= 0.9 && c.textScale <= 1.5).toBe(true);
          expect(cleanSettings(c)).toEqual(c);
        },
      ),
      1000,
    );
    expect(cleanSettings(DEFAULTS)).toEqual(DEFAULTS);
  });
});
