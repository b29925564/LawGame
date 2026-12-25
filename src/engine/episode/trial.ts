import { applyImpact, shiftAll, startJury, type Jury } from '../jury';
import type { Tag } from '../schema';
import type { TrialScene } from './schema';

export type Lock = 'none' | 'weak' | 'strong';
export type Objection =
  '誘導' | '傳聞' | '推測' | '無關' | '品格證據' | '已問已答' | '缺乏基礎' | '違反裁定';
export const OBJECTIONS: Objection[] = [
  '誘導',
  '傳聞',
  '推測',
  '無關',
  '品格證據',
  '已問已答',
  '缺乏基礎',
];
/** 審前裁定排除的證據被檢方照樣帶出來，法官的預設台詞。 */
export const BARRED =
  '異議成立。本庭已經裁定排除這項證據，不得在陪審團面前提出。陪審團請不要理會。';

/**
 * 可以用的異議：手上有生效的排除裁定時，每一場都多一個「違反裁定」，
 * 不會只在有題目要擋的那一場才出現（不然按鈕本身就洩題）。
 */
export function objectionsFor(
  s: Pick<TrialScene, 'objections'>,
  rulings: readonly string[],
): Objection[] {
  const listed: Objection[] = s.objections ?? OBJECTIONS;
  return rulings.length ? [...listed, '違反裁定'] : listed;
}

/** 異議成立、但理由是題目的次要毛病（also）時法官說的話；沒列的用通用句。 */
const SUSTAINED = '異議成立。陪審團請不要理會這個問題。';
const SUSTAINED_ALSO: Partial<Record<Objection, string>> = {
  誘導: '異議成立。檢察官，請不要把答案放進問題裡。',
};
/** 喊錯理由時法官的裁定：說的是那個理由為什麼不適用，玩家從裁定學到每一種異議在管什麼。 */
export const OVERRULED: Record<Objection, string> = {
  誘導: '異議駁回。問題沒有替證人說出答案。',
  傳聞: '異議駁回。證人不是在轉述別人的話。',
  推測: '異議駁回。這一題沒有要證人猜。',
  無關: '異議駁回。這一題和本案的爭點有關。',
  品格證據: '異議駁回。這一題問的不是過去的品行。',
  已問已答: '異議駁回。這一題之前沒有問過。',
  缺乏基礎: '異議駁回。證人怎麼知道這件事，已經夠清楚。',
  違反裁定: '異議駁回。本庭沒有裁定禁止問這件事。',
};
/** 出示的論點和這句證詞有關，但釘不死它（claims 的 near）：證人閃開，沒有人異議。 */
export const NEAR_MISS = '那是另一件事。我的回答沒有變。';
/** 出示的論點和證人這句話對不上。 */
export const OFF_POINT = '異議。這份資料和證人的這句證詞無關。';
export const OFF_POINT_SUSTAINED = '異議成立。律師，請出示和這句證詞有關的資料。';

export interface LogLine {
  who: string;
  text: string;
  struck?: boolean;
  /** 這一句屬於哪一項證詞的再主詰問；盧卡斯駁回的那一句另外記下用了哪張卡（#763）。舊存檔沒有這欄。 */
  redirect?: { claim: string; card?: string };
  /** 出示論點的那一句：畫面在這一批開播之前已經演過，筆錄照記、不再上一次字幕（#819）。 */
  present?: boolean;
}

export interface ClaimState {
  lock: Lock;
  setup: boolean;
  result: 'none' | 'impeached' | 'softened';
  /** 出示過論點，但被擋下或沒打中。result 仍是 none：休庭頁不能寫成沒有對質（#701）。舊存檔沒有這欄。 */
  tried?: boolean;
}

export interface TrialState {
  stage: 'direct' | 'cross' | 'done';
  /** 直接詰問問到第幾題；window 為真時異議窗開著，證人還沒回答。 */
  i: number;
  window: boolean;
  patience: number;
  jury: Jury;
  deltas: Jury;
  claims: Record<string, ClaimState>;
  asked: number[];
  impeachments: number;
  /** 這場兌現的開場承諾。 */
  kept: string[];
  struck: number;
  rebuked: boolean;
  /** 證人當庭援引緘默權（企劃書 10.9 的 E1）：檢方撤回起訴，這一集就此結束。 */
  pleaded?: boolean;
  /** 證人援引緘默權，但辯方的理論不是指向她：檢方不撤訴，她的證詞整段刪除，審判繼續。 */
  stricken?: boolean;
  /** 開庭時的心證；刪除證詞時退回主詰問造成的影響要用。 */
  opening?: Jury;
  /** 前幾場延續下來、還沒回彈掉的辯方成果（負值＝往無罪）。 */
  credit?: Jury;
  /** 檢方主詰問結束時的心證；交互詰問拆掉多少，就從這裡比。 */
  directEnd?: Jury;
  log: LogLine[];
  /** 開庭以來說過的總句數（log 只留最後幾句）。 */
  said?: number;
  /** 最近一次出示論點帶出的句數：休庭畫面要把這一整段放完，不能只剩最後幾句。 */
  turn?: number;
  /** 檢方記下、要等交互詰問結束才問的再主詰問（連同證人回答與盧卡斯的回應）。 */
  redirect?: LogLine[];
  /** 檢方的再主詰問在庭上演完了：還沒演完就重新整理，回來接著演，不直接跳到休庭頁（#816）。 */
  aired?: boolean;
}

/** 對質時辯方出示論點，筆錄上記一行。 */
export const presented = (name: string) => `辯方出示${name}。`;

/** 交互詰問中途碰到已洩漏的論點，檢方先記下，這一句代替當場插話。 */
export const noted = (examiner: string) => `${examiner}在筆記本上寫了一行字，沒有起身。`;
/** 再主詰問開頭，由檢方說，只在有記下的反擊時出現一次。 */
export const REDIRECT = '庭上，檢方再主詰問。';

/** 交互詰問結束：檢方把記下的再主詰問一次問完。 */
function closeCross(st: TrialState, extra: LogLine[] = []): TrialState {
  // v104 以前的存檔記下的那幾句沒有標是哪一項證詞，庭上那一段會找不到開頭：檢方每問一次算一段（#816）。
  let part = 0;
  const asked = (st.redirect ?? []).map((l, _i, all): LogLine => {
    if (l.redirect) return l;
    if (l.who === all[0].who) part++;
    return { ...l, redirect: { claim: `old-${part}` } };
  });
  const lines = [
    ...(asked.length ? [{ who: asked[0].who, text: REDIRECT }] : []),
    ...asked,
    ...extra,
  ];
  if (!lines.length) return st;
  const from = st.said ?? st.log.length;
  const next = say({ ...st, redirect: [] }, ...lines);
  return { ...next, turn: Math.min(LOG_KEEP, (next.said ?? 0) - from) };
}

/** 再主詰問的一段：檢方問、證人答（有寫才有）、盧卡斯回應。 */
export interface RedirectBeat {
  claim: string;
  /** 這一段在 log 裡的範圍，含頭不含尾；最後一句是盧卡斯的回應。 */
  from: number;
  to: number;
  /** 盧卡斯用來駁回的卡；沒有卡可以駁回時是 null。 */
  card: string | null;
}

/**
 * 庭上要演的再主詰問（#763）：from 是檢方說「再主詰問」的那一句，後面一項證詞一段。
 * 還沒問、沒有洩漏過的論點、或舊存檔，都是 null。
 */
export function redirectOf(
  st: Pick<TrialState, 'log'>,
): { from: number; to: number; beats: RedirectBeat[] } | null {
  const beats: RedirectBeat[] = [];
  st.log.forEach((l, i) => {
    if (!l.redirect) return;
    let b = beats.at(-1);
    if (b?.claim !== l.redirect.claim) {
      b = { claim: l.redirect.claim, from: i, to: i, card: null };
      beats.push(b);
    }
    b.to = i + 1;
    b.card = l.redirect.card ?? b.card;
  });
  if (!beats.length) return null;
  return { from: Math.max(0, beats[0].from - 1), to: beats[beats.length - 1].to, beats };
}

export const JUDGE = '法官';
/** 第一次開庭前，法官還記得的事：每一件都已經先扣了耐心。 */
export const GRUDGE = {
  voirdire: '律師，遴選陪審團時，沒有根據的聲請，本席聽一次就夠了。',
  motion: '你審前有聲請被駁回過，本席還記得。',
  pretrial: '審前的紀錄，本席都讀過了。本席的耐心，不是今天才開始算的。',
};
export const YOU = '盧卡斯';
export const DA = '莫羅檢察官';

/** 隔天開庭，前一場辯方拆掉的懷疑回彈這麼多（記憶淡化）；其餘延續下去。 */
export const CARRY = 0.5;

/**
 * 延續前一場庭審：陪審團記得辯方在交互詰問拆掉了什麼。
 * 只延續交互詰問的成果（主詰問每場都會重新把心證推高，那一段不重複算），
 * 前幾場的成果累加，每過一天回彈一半。前面什麼都沒拆，就從起點開始。
 */
export function creditOf(previous: TrialState, all = false): Jury {
  // 民事：原告一天一天把案子堆起來，陪審團記得整天的印象（主詰問也算），同樣每天回彈一半。
  const from = (all ? previous.opening : previous.directEnd) ?? previous.jury;
  const before = previous.credit ?? {};
  return Object.fromEntries(
    Object.keys(previous.jury).map((id) => [
      id,
      ((before[id] ?? 0) + (previous.jury[id] - (from[id] ?? previous.jury[id]))) * (1 - CARRY),
    ]),
  );
}

export function carryJury(s: TrialScene, previous: TrialState): Jury {
  const credit = creditOf(previous, s.burden === 'civil');
  return Object.fromEntries(
    Object.entries(startJury(s)).map(([id, v]) => [
      id,
      Math.max(0, Math.min(100, Math.round(v + (credit[id] ?? 0)))),
    ]),
  );
}

/** anchored＝證詞錄取時已經在宣誓下講死的說法，開庭時等於鎖定已經完成。 */
export function startTrial(
  s: TrialScene,
  anchored: string[] = [],
  previous?: TrialState,
): TrialState {
  const jury = previous ? carryJury(s, previous) : startJury(s);
  return {
    stage: 'direct',
    i: 0,
    window: false,
    patience: s.patience,
    jury,
    opening: jury,
    credit: previous ? creditOf(previous, s.burden === 'civil') : {},
    deltas: {},
    claims: Object.fromEntries(
      s.witness.claims.map((c) => [
        c.id,
        {
          lock: c.anchor && anchored.includes(c.anchor) ? 'strong' : 'none',
          setup: false,
          result: 'none',
        } as ClaimState,
      ]),
    ),
    asked: [],
    impeachments: 0,
    kept: [],
    struck: 0,
    rebuked: false,
    log: [],
  };
}

/** 筆錄整場都留著：庭上的筆錄有頁行號，前面的話丟掉頁碼就接不上（設定集第 9 章）。400 句只是存檔的上限。 */
export const LOG_KEEP = 400;

const say = (st: TrialState, ...lines: LogLine[]): TrialState => ({
  ...st,
  log: [...st.log, ...lines].slice(-LOG_KEEP),
  said: (st.said ?? st.log.length) + lines.length,
});

/** 扣法官耐心；歸零＝公開訓斥，全體有罪傾向 +5，剩下的詰問取消（企劃書 6.11）。 */
function losePatience(s: TrialScene, st: TrialState, why: string): TrialState {
  let next = say({ ...st, patience: st.patience - 1, deltas: {} }, { who: JUDGE, text: why });
  if (next.patience <= 0) {
    const r = shiftAll(s, next.jury, 5);
    next = say(
      // 異議窗一併關掉：詰問已經被叫停，引擎不該再接受異議或不異議（上線前審查 C10，#386）。
      { ...next, jury: r.jury, deltas: r.deltas, rebuked: true, stage: 'done', window: false },
      { who: JUDGE, text: '律師，我警告過你了。詰問到此為止，本庭不容許這樣浪費陪審團的時間。' },
    );
    // 辯方被叫停，檢方的再主詰問照樣要問。
    next = closeCross(next);
    next = { ...next, turn: Math.min(LOG_KEEP, (next.said ?? 0) - (st.said ?? st.log.length)) };
  }
  return next;
}

/** 檢方問下一題，異議窗打開，證人還沒回答。 */
export function nextQuestion(s: TrialScene, st: TrialState): TrialState {
  if (st.stage !== 'direct' || st.window) return st;
  const q = s.witness.direct[st.i];
  if (!q) return toCross(s, st);
  return say({ ...st, window: true, deltas: {} }, { who: s.examiner ?? DA, text: q.q });
}

/** 不異議：證詞留在陪審團腦中，往有罪方向推。 */
export function letPass(s: TrialScene, st: TrialState): TrialState {
  if (!st.window || st.stage !== 'direct') return st;
  const q = s.witness.direct[st.i];
  if (!q) return { ...st, window: false };
  const r = applyImpact(s, st.jury, -q.impact, q.tags as Tag[]);
  return say(
    { ...st, window: false, i: st.i + 1, jury: r.jury, deltas: r.deltas },
    { who: s.witness.name, text: q.a },
  );
}

/**
 * 異議：理由對了那句證詞從陪審團視角刪除；錯了法官耐心 −1（企劃書 6.9.5）。
 * 成立時證人不回答，被異議的那個問題記成 struck（筆錄上蓋黑條，設定集 10.3）；判定照舊。
 */
export function object(s: TrialScene, st: TrialState, reason: Objection): TrialState {
  if (!st.window || st.stage !== 'direct') return st;
  const q = s.witness.direct[st.i];
  if (!q) return { ...st, window: false };
  if (q.objection === reason || q.also.some((o) => o === reason)) {
    const asked = st.log.at(-1);
    const log = asked ? [...st.log.slice(0, -1), { ...asked, struck: true }] : st.log;
    return say(
      { ...st, log, window: false, i: st.i + 1, struck: st.struck + 1, deltas: {} },
      { who: YOU, text: `異議，${reason}。` },
      {
        who: JUDGE,
        text: (q.objection === reason ? q.sustained : SUSTAINED_ALSO[reason]) ?? SUSTAINED,
      },
    );
  }
  const next = losePatience(
    s,
    say(st, { who: YOU, text: `異議，${reason}。` }),
    q.overruled[reason] ?? OVERRULED[reason],
  );
  if (next.rebuked) return next;
  const r = applyImpact(s, next.jury, -q.impact, q.tags as Tag[]);
  return say(
    { ...next, window: false, i: next.i + 1, jury: r.jury, deltas: r.deltas },
    { who: s.witness.name, text: q.a },
  );
}

export function toCross(s: TrialScene, st: TrialState): TrialState {
  if (st.stage !== 'direct') return st;
  return say(
    { ...st, stage: 'cross', window: false, deltas: {}, directEnd: st.jury },
    { who: JUDGE, text: `辯方可以詰問${s.witness.name}。` },
  );
}

/** 鎖定：措辭精確才鎖得死，含糊的問法會留給他轉圜空間。 */
export function lock(
  s: TrialScene,
  st: TrialState,
  claimId: string,
  how: 'strong' | 'weak',
): TrialState {
  const c = s.witness.claims.find((x) => x.id === claimId);
  const cur = st.claims[claimId];
  if (!c || st.stage !== 'cross' || !cur || cur.lock !== 'none') return st;
  // 預審筆錄已經把話留下來了（courtScene 只在條件成立時留著 prior）：引用筆錄，一定鎖得死。
  const kind = c.prior ? 'strong' : how;
  const q = c.prior ?? c.lock[kind];
  return say(
    { ...st, claims: { ...st.claims, [claimId]: { ...cur, lock: kind } }, deltas: {} },
    { who: YOU, text: q.q },
    { who: s.witness.name, text: q.a },
  );
}

/** 鋪陳：先確立反證的可信度，否則出示時會被異議「缺乏證據基礎」。 */
export function setup(
  s: TrialScene,
  st: TrialState,
  claimId: string,
  /** 手上的卡和論點；沒有能拆這句的論點時，證人反問一句，盧卡斯答不出來（#704）。 */
  held?: string[],
): TrialState {
  const c = s.witness.claims.find((x) => x.id === claimId);
  const cur = st.claims[claimId];
  if (!c || st.stage !== 'cross' || !cur || cur.setup) return st;
  return say(
    { ...st, claims: { ...st.claims, [claimId]: { ...cur, setup: true } }, deltas: {} },
    { who: YOU, text: c.setup.q },
    { who: s.witness.name, text: c.setup.a },
    ...(c.unready && held && !held.includes(c.argument)
      ? [{ who: s.witness.name, text: c.unready }]
      : []),
  );
}

/**
 * 出示論點時盧卡斯說什麼、拿出哪張卡（#819）。鋪陳好了又拿對論點，用這項證詞自己的那一句；
 * 其他情況一律用論點自己的那一句，證人還沒開口之前，聽不出拿對還是拿錯。
 */
export function presentLine(
  s: TrialScene,
  st: TrialState,
  claimId: string,
  arg: { id: string; present?: { card: string; text: string } },
  cards: string[],
): { card: string; text: string } | undefined {
  const c = s.witness.claims.find((x) => x.id === claimId);
  const cur = st.claims[claimId];
  if (c && cur?.setup && cur.lock !== 'none' && arg.id === c.argument && cards.includes(c.needs))
    return { card: c.needs, text: c.confront.q };
  return arg.present;
}

/** 對質：沒鋪陳就被擋下；鎖得夠死才是彈劾成功，衝擊 ×1.5。 */
export function confront(
  s: TrialScene,
  st: TrialState,
  claimId: string,
  strength: number,
  tags: Tag[],
  /** 出示的是哪個論點（name 寫進筆錄）、有沒有洩漏過、手上有哪些卡片可以破解她的反擊。 */
  arg: {
    id?: string;
    name?: string;
    /** 出示時盧卡斯說的那一句（presentLine）。 */
    say?: string;
    exposed?: boolean;
    cards?: string[];
    /** 出示這個論點會兌現的開場承諾 id，以及兌現時全體往辯方移多少。 */
    promise?: { id: string; kept: number };
    /** 玩家選的案件理論；決定緘默權是撤訴還是刪除證詞。 */
    theory?: string | null;
  } = {},
): TrialState {
  const c = s.witness.claims.find((x) => x.id === claimId);
  const cur = st.claims[claimId];
  if (!c || st.stage !== 'cross' || !cur || cur.result !== 'none') return st;
  const before = st;
  st = { ...st, claims: { ...st.claims, [claimId]: { ...cur, tried: true } } };
  // 不管結果如何，先記下辯方出示了什麼：不然筆錄上像證人連答兩次（#587）。
  if (arg.name) st = say(st, { who: '旁白', text: presented(arg.name) });
  if (arg.say) st = say(st, { who: YOU, text: arg.say, present: true });
  if (!cur.setup)
    return losePatience(
      s,
      say(st, { who: s.examiner ?? DA, text: '異議，缺乏證據基礎。這份資料還沒有被本庭採納。' }),
      '異議成立。律師，先建立基礎。',
    );
  if (cur.lock === 'none') return say(st, { who: JUDGE, text: '律師，證人還沒有就這一點作證。' });

  // 有關但釘不死：不罰，這項證詞留著（#584）。
  if (arg.id && c.near.includes(arg.id))
    return say(
      { ...st, deltas: {} },
      {
        who: s.witness.name,
        text: c.dodge[arg.id] ?? NEAR_MISS,
      },
    );
  // 論點不對題：檢方異議，這項證詞留著，換一個論點再來。
  if (arg.id && arg.id !== c.argument)
    return losePatience(
      s,
      say(st, { who: s.examiner ?? DA, text: OFF_POINT }),
      OFF_POINT_SUSTAINED,
    );

  const strong = cur.lock === 'strong';
  // 底牌反擊（企劃書 6.8）：論點洩漏過，檢方早就備好說法，破解不了就衝擊減半。
  const counter = c.counter && arg.exposed && c.counter.argument === arg.id ? c.counter : null;
  const broke = !arg.exposed ? true : counter ? (arg.cards ?? []).includes(counter.needs) : false;
  // 真實程序裡再主詰問在交互詰問全部結束後才輪到檢方：這裡先記下，收尾時一次播。
  const rebuttal: LogLine[] = counter
    ? [
        { who: s.examiner ?? DA, text: counter.text, redirect: { claim: claimId } },
        ...(counter.answer
          ? [{ who: s.witness.name, text: counter.answer, redirect: { claim: claimId } }]
          : []),
        broke
          ? {
              who: YOU,
              text: counter.broken,
              redirect: { claim: claimId, card: counter.needs },
            }
          : { who: YOU, text: counter.failed, redirect: { claim: claimId } },
      ]
    : [];
  const force = (strong ? 1.5 : 0.5) * (broke ? 1 : 0.5) * c.weight * (c.prior?.boost ?? 1);
  const r = applyImpact(s, st.jury, strength, tags, force);
  const impeached = strong && broke;
  let next = say(
    {
      ...st,
      jury: r.jury,
      deltas: r.deltas,
      impeachments: st.impeachments + (impeached ? 1 : 0),
      claims: { ...st.claims, [claimId]: { ...cur, result: impeached ? 'impeached' : 'softened' } },
    },
    { who: s.witness.name, text: impeached ? c.confront.strong : c.confront.weak },
    ...(rebuttal.length ? [{ who: '旁白', text: noted(s.examiner ?? DA) }] : []),
  );
  if (rebuttal.length) next = { ...next, redirect: [...(next.redirect ?? []), ...rebuttal] };
  // 證人崩的那一刻只記一次：筆錄是紀錄，同一個反應印兩次會被讀成發生了兩次（設計師 #225 第三輪）。
  if (impeached && st.impeachments === 0)
    next = say(next, { who: '旁白', text: s.witness.breakdown });
  // 開場承諾兌現（企劃書 6.9.3）：陪審員記得你說過的話，全體往辯方移。
  const p = arg.promise;
  if (impeached && p && !(next.kept ?? []).includes(p.id)) {
    const k = shiftAll(s, next.jury, -p.kept);
    const deltas: Jury = {};
    for (const id of Object.keys(k.jury)) deltas[id] = k.jury[id] - st.jury[id];
    next = say(
      { ...next, jury: k.jury, deltas, kept: [...(next.kept ?? []), p.id] },
      { who: '旁白', text: '開場時你許下的承諾，兌現了。陪審團記得。' },
    );
  }
  // 彈劾夠多次又出示了那個論點，她就當庭援引緘默權，詰問到此為止。
  // 辯方理論指向她，檢方撐不下去、撤回起訴（E1）；否則法官刪除她的證詞，審判繼續。
  const f = s.fifth;
  if (f && arg.id === f.argument && next.impeachments >= f.needs) {
    const lines = f.lines.map((l) => ({ who: l.who, text: l.text }));
    // 她援引緘默權，交互詰問就此結束：檢方記下的再主詰問先問完，緘默權那幾句接在後面。
    const asked = closeCross(next);
    if (!f.theory || arg.theory === f.theory)
      next = say({ ...asked, stage: 'done', pleaded: true }, ...lines);
    else next = strike(s, asked, lines);
  }
  return {
    ...next,
    turn: Math.min(LOG_KEEP, (next.said ?? 0) - (before.said ?? before.log.length)),
  };
}

export const STRUCK_DEFAULT =
  '陪審團請注意：本席裁定，證人的證詞全部刪除。各位評議時不得列入考慮。';

/**
 * 證人當著陪審團援引緘默權，就算證詞刪除，陪審員也忘不掉：
 * 心證退回她上證人席之前，再往無罪多移這麼多。
 */
export const FIFTH_LEAN = 10;

/** 刪除證詞：她這一場造成的心證全部撤銷（退回開庭時），加上緘默權留下的懷疑。 */
function strike(s: TrialScene, st: TrialState, lines: LogLine[]): TrialState {
  const from = st.opening ?? startJury(s);
  const jury = Object.fromEntries(
    Object.entries(st.jury).map(([id, v]) => [
      id,
      Math.max(0, Math.min(v, Math.round((from[id] ?? v) - FIFTH_LEAN))),
    ]),
  );
  const deltas: Jury = {};
  for (const id of Object.keys(jury)) deltas[id] = jury[id] - st.jury[id];
  const judge = s.fifth?.struck?.length
    ? s.fifth.struck.map((l) => ({ who: l.who, text: l.text }))
    : [{ who: JUDGE, text: STRUCK_DEFAULT }];
  const done = say({ ...st, stage: 'done', stricken: true, jury, deltas }, ...lines, ...judge);
  // 休庭畫面的「刪除的證詞」：整份證詞都刪了，就是她在這一場說過的每一句。
  const struck = done.log.filter((l) => l.who === s.witness.name).length;
  return { ...done, struck: Math.max(st.struck, struck) };
}

/** 糾纏：重複問同一件事，法官耐心 −1，重視情感的陪審員反感。 */
export function badger(s: TrialScene, st: TrialState, i: number): TrialState {
  const q = s.witness.irrelevant[i];
  if (!q || st.stage !== 'cross') return st;
  const repeat = st.asked.includes(i);
  const next = say(
    { ...st, asked: [...st.asked, i], deltas: {} },
    { who: YOU, text: q.q },
    {
      who: s.witness.name,
      text: q.a,
    },
  );
  if (!repeat) return next;
  const r = shiftAll(s, next.jury, 2, '情感');
  const after = losePatience(s, next, '異議成立。律師，這個問題證人已經回答過了。');
  return after.rebuked ? after : { ...after, jury: r.jury, deltas: r.deltas };
}

/** 再主詰問在庭上演完了，接著是休庭頁。 */
export const air = (st: TrialState): TrialState => ({ ...st, aired: true });

export function finish(st: TrialState): TrialState {
  return { ...closeCross(st), stage: 'done', deltas: {} };
}
