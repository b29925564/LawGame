import { describe, expect, it } from 'vitest';
import { episodes } from '../content';
import type { TrialScene } from './episode/schema';
import { startTrial } from './episode/trial';
import {
  backupKey,
  migrate,
  readSave,
  SAVE_VERSION,
  unreadable,
  writeSave,
  type Progress,
} from './save';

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

const ep1 = episodes.ep1.scenes;
const indexOf = (id: string) => ep1.findIndex((s) => s.id === id);
const phone = ep1.findIndex((s) => s.type === 'phone');
const phoneSteps = (ep1[phone] as { steps: { do: string }[] }).steps;
const choose = phoneSteps.findIndex((s) => s.do === 'choose');

const progress: Progress = {
  episode: 'ep1',
  scene: phone,
  step: choose,
  choices: { [`${ep1[phone].id}:${choose}`]: 0 },
  cards: ['autopsy'],
  flags: ['x'],
  ethics: [],
  scenes: {},
};
const file = (p: object, extra: object = {}) => ({
  version: SAVE_VERSION,
  savedAt: 1,
  label: '第 1 集・片頭',
  progress: { ...progress, ...p },
  ...extra,
});
const read = (raw: unknown) => {
  const s = memory();
  s.setItem('lawgame-ep-auto', JSON.stringify(raw));
  return readSave('auto', s);
};

describe('存檔檢查', () => {
  it('完好的存檔寫入後讀得回來，並記下場景 id', () => {
    const s = memory();
    expect(writeSave('auto', '第 1 集・片頭', progress, s)).toBe(true);
    const f = readSave('auto', s);
    expect(f).toMatchObject({ version: SAVE_VERSION, sceneId: ep1[phone].id, progress });
  });

  it.each([
    ['卡片是 null', { cards: null }],
    ['卡片不是字串', { cards: [1] }],
    ['選擇是 null', { choices: null }],
    ['旗標不是陣列', { flags: 'x' }],
    ['倫理紀錄是 null', { ethics: null }],
    ['場景狀態是字串', { scenes: { 'meet-ethan': 'x' } }],
    ['場景狀態是陣列', { scenes: { 'meet-ethan': [] } }],
    ['場景狀態是 null', { scenes: { 'meet-ethan': null } }],
    ['場景表是 null', { scenes: null }],
    ['陣列欄位不是陣列', { scenes: { [ep1[indexOf('plea-morrow')].id]: { log: 'x' } } }],
    ['場景是負數', { scene: -1 }],
    ['場景不是整數', { scene: 1.5 }],
    ['步數是字串', { step: '0' }],
    ['不認得的集數', { episode: 'ep9' }],
    ['原型鏈上的鍵', { episode: 'constructor' }],
  ])('%s的存檔當作沒有', (_, p) => {
    expect(read(file(p))).toBeNull();
  });

  it('標籤或時間壞掉的存檔當作沒有', () => {
    expect(read(file({}, { label: null }))).toBeNull();
    expect(read(file({}, { savedAt: 'x' }))).toBeNull();
    expect(read(file({}, { sceneId: 3 }))).toBeNull();
  });

  it('舊存檔少了較新的欄位不算壞', () => {
    const id = 'plea-morrow';
    expect(
      read(file({ scene: indexOf(id), step: 0, choices: {}, scenes: { [id]: {} } })),
    ).not.toBeNull();
    expect(read(file({ flags: undefined, ethics: undefined }))?.progress.flags).toEqual([]);
  });

  it('演完的一集（場景＝場景數）照樣讀得回來', () => {
    const f = read(file({ scene: ep1.length, step: 0, choices: {} }));
    expect(f?.progress.scene).toBe(ep1.length);
    // 超過場景數也當演完，原樣讀回。
    expect(read(file({ scene: 999, step: 0, choices: {} }))?.progress.scene).toBe(999);
  });

  it('劇本增刪場景後，靠場景 id 找回原本的場景', () => {
    const at = indexOf('plea-morrow');
    const f = read(file({ scene: at - 2, step: 0, choices: {} }, { sceneId: 'plea-morrow' }));
    expect(f?.progress.scene).toBe(at);
    // id 已經不存在就沿用原索引。
    expect(read(file({ step: 0 }, { sceneId: 'gone' }))?.progress.scene).toBe(phone);
  });

  it('電話場景的步數超出範圍時夾回最後一步', () => {
    const f = read(file({ step: 999, choices: {} }));
    expect(f?.progress.step).toBe(phoneSteps.length - 1);
  });

  it('對話演完後的文件照片頁（步數＝對話步數）不會被夾掉', () => {
    const at = indexOf('take-case');
    const steps = (ep1[at] as { steps: unknown[] }).steps.length;
    const f = read(file({ scene: at, step: steps, choices: {} }));
    expect(f?.progress.step).toBe(steps);
    expect(read(file({ scene: at, step: steps + 5, choices: {} }))?.progress.step).toBe(steps);
  });

  it('超出選項範圍或不是選擇步的選擇丟掉', () => {
    const id = ep1[phone].id;
    const f = read(
      file({
        choices: {
          [`${id}:${choose}`]: 99,
          [`${id}:999`]: 0,
          [`${id}:${choose === 0 ? 1 : 0}`]: 0,
        },
      }),
    );
    expect(f?.progress.choices).toEqual({});
    // 值不是索引的那一筆丟掉，存檔照讀。
    const odd = read(file({ choices: { a: 'x', 'cold-open': { 3: 0 } } }));
    expect(odd?.progress.choices).toEqual({});
    const ok = read(file({}));
    expect(ok?.progress.choices).toEqual(progress.choices);
  });

  it('第 1～4 版的舊存檔遷移後照樣讀得回來', () => {
    const base = { episode: 'ep1', scene: 0, step: 0, choices: {} };
    const v1 = { version: 1, savedAt: 1, label: 'x', progress: base };
    const rest = { ...base, cards: [], scenes: {} };
    for (const old of [
      v1,
      { version: 2, savedAt: 1, label: 'x', progress: rest },
      { version: 3, savedAt: 1, label: 'x', progress: rest },
      { version: 4, savedAt: 1, label: 'x', progress: rest },
    ]) {
      const f = migrate(old);
      expect(f?.version).toBe(SAVE_VERSION);
      expect(f?.progress).toMatchObject({ flags: [], ethics: [], cards: [], scenes: {} });
    }
  });
});

/** 劇本改版（#385）：複製一份第 1 集，在電話那一場動手腳，舊存檔用改過的劇本讀。 */
describe('劇本改版後讀舊檔', () => {
  type S = { do: string; text?: string; options?: { text: string }[] };
  const edited = (f: (steps: S[]) => void) => {
    const copy = structuredClone(episodes);
    f((copy.ep1.scenes[phone] as unknown as { steps: S[] }).steps);
    return copy;
  };
  const id = ep1[phone].id;
  const opts = (phoneSteps[choose] as unknown as S).options!;
  const saved = (p: Partial<Progress> = {}) => {
    const s = memory();
    writeSave('auto', '第 1 集・片頭', { ...progress, ...p }, s);
    return JSON.parse(s.getItem('lawgame-ep-auto')!);
  };

  it('存檔記下選了哪一句和這一步的原文', () => {
    const raw = saved();
    expect(raw.picks).toEqual({ [`${id}:${choose}`]: opts[0].text });
    expect(typeof raw.stepText).toBe('string');
  });

  it('選擇前面插了一句台詞：選擇和目前步數都跟著往後移', () => {
    const eps = edited((st) => st.splice(choose, 0, { do: 'say', text: '新插的一句' }));
    const f = migrate(saved(), eps)!;
    expect(f.progress.choices).toEqual({ [`${id}:${choose + 1}`]: 0 });
    expect(f.progress.step).toBe(choose + 1);
  });

  it('選項前面插了一個新選項：照文字找回原本選的那一個', () => {
    const eps = edited((st) => st[choose].options!.unshift({ text: '新選項' }));
    const f = migrate(saved(), eps)!;
    expect(f.progress.choices).toEqual({ [`${id}:${choose}`]: 1 });
  });

  it('選項文字改了：找不到原文時保留還在範圍內的索引', () => {
    const eps = edited((st) => (st[choose].options![0].text = '改寫過的選項'));
    expect(migrate(saved(), eps)!.progress.choices).toEqual({ [`${id}:${choose}`]: 0 });
  });

  it('那一步不再是選擇、也找不到原文：丟掉這筆選擇', () => {
    const eps = edited((st) => (st[choose] = { do: 'say', text: '改成台詞' }));
    expect(migrate(saved({ step: 0 }), eps)!.progress.choices).toEqual({});
  });

  it('沒有指紋的舊存檔照舊讀得回來', () => {
    const f = read(file({}));
    expect(f?.progress.choices).toEqual(progress.choices);
  });

  it('庭審題號超出直接詰問的長度：夾回最後並關掉異議窗', () => {
    const trial = ep1.findIndex((s) => s.type === 'trial');
    const t = ep1[trial] as TrialScene;
    const n = t.witness.direct.length;
    const f = read(
      file({
        scene: trial,
        step: 0,
        choices: {},
        scenes: { [t.id]: { ...startTrial(t), i: n + 5, window: true } },
      }),
    );
    expect(f?.progress.scenes[t.id]).toMatchObject({ i: n, window: false });
  });
});

describe('讀不到的存檔先備份（#363）', () => {
  it('壞檔被覆寫前，原始字串搬到備份鍵；unreadable 分得出「有資料但讀不出來」', () => {
    const s = memory();
    expect(unreadable('auto', s)).toBe(false);
    s.setItem('lawgame-ep-auto', '{壞掉');
    expect(unreadable('auto', s)).toBe(true);
    expect(writeSave('auto', '第 1 集・片頭', progress, s)).toBe(true);
    expect(s.getItem(backupKey('auto'))).toBe('{壞掉');
    expect(unreadable('auto', s)).toBe(false);
    // 再存一次，備份不被好的存檔蓋掉。
    writeSave('auto', '第 1 集・片頭', progress, s);
    expect(s.getItem(backupKey('auto'))).toBe('{壞掉');
  });

  it('比這一版新的存檔也算讀不出來，會被備份', () => {
    const s = memory();
    const newer = JSON.stringify({ ...file({}), version: SAVE_VERSION + 1 });
    s.setItem('lawgame-ep-1', newer);
    expect(unreadable(1, s)).toBe(true);
    writeSave(1, '第 1 集・片頭', progress, s);
    expect(s.getItem(backupKey(1))).toBe(newer);
  });

  it('正常存檔不產生備份', () => {
    const s = memory();
    writeSave('auto', '第 1 集・片頭', progress, s);
    writeSave('auto', '第 1 集・片頭', progress, s);
    expect(s.getItem(backupKey('auto'))).toBeNull();
  });
});

describe('劇本還沒載入（#388）', () => {
  it('只做結構檢查，不動場景、步數與選擇；不認得的集數仍然拒絕', () => {
    const raw = file({ scene: 999, step: 50, choices: { 'x:3': 9 } });
    expect(migrate(raw, {})?.progress).toMatchObject({
      scene: 999,
      step: 50,
      choices: { 'x:3': 9 },
    });
    expect(migrate(file({ episode: 'ep9' }), {})).toBeNull();
    expect(migrate(file({ cards: null }), {})).toBeNull();
  });
});
