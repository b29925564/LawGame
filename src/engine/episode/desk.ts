import { allAnswered, type Result } from './discovery';
import type { Relation } from '../schema';
import type { DeskScene, Line } from './schema';

export type MotionFault = 'basis' | 'request' | 'support';

export interface MotionAttempt {
  basis: string | null;
  support: string[];
  request: string | null;
  /** 裁定結果；null 代表還沒送出。 */
  ruling: 'granted' | 'denied' | null;
  /** 被駁時法官指出的那一項；同時錯好幾項只說第一項。准了或舊存檔沒有這欄。 */
  fault?: MotionFault;
  /** 被駁過的狀紙（依據、請求、證物）。一模一樣的不能再送，和連線、答案同一條規則（Issue 737）。舊存檔沒有這欄。 */
  refused?: string[];
  /** 對方聲請撤銷後，玩家選了哪一個。 */
  twist: number | null;
}

export interface DeskState {
  hours: number;
  /** 時間線上的卡片，順序就是玩家排的順序。 */
  spent: number;
  marked: string[];
  readDocs: string[];
  jobs: string[];
  /** 已經寄達的郵件（含一開始就在收件匣裡的）。 */
  mail: string[];
  openMail: string[];
  /** 連線區正在拼的那一條（推理第一步）。 */
  link: { cards: string[]; relation: Relation | null };
  /** 已經連成的發現。 */
  found: string[];
  /** 連錯的次數；每次扣 1 工時。 */
  badLinks: number;
  /** 連錯過的組合（排序過的兩張卡 id 加關係）。同一組不能再連一次，和疑問的 tried 一樣。舊存檔沒有這欄。 */
  badTried?: string[];
  linkNote: string | null;
  /** 上一次連錯錯在哪：兩張卡根本沒關係（cards），或卡對了但關係選錯（relation）。 */
  linkMiss?: 'cards' | 'relation' | null;
  /** 各疑問放了哪些發現或論點（推理第二步）。 */
  attempts: Record<string, { cards: string[] }>;
  confirmed: string[];
  submissions: number;
  wrong: number;
  report: Line[];
  feedback: Record<string, string>;
  /** 各疑問提交過、沒通過的組合（排序過的卡片 id）。同樣的組合不能再交一次。舊存檔沒有這欄。 */
  tried?: Record<string, string[][]>;
  motions: Record<string, MotionAttempt>;
  /** 帶到後面幕的旗標，例如動議被駁回會讓開庭第一天的法官耐心 −1。 */
  flags: string[];
  /** 玩家按下結束調查才進下一幕。 */
  wrapped: boolean;
  /** 證據開示：每項請求的結果（見 discovery.ts）。 */
  discovery?: Record<string, Result>;
}

export function startDesk(s: DeskScene): DeskState {
  return {
    hours: s.hours,
    spent: 0,
    marked: [],
    readDocs: [],
    jobs: [],
    mail: s.mail.filter((m) => m.afterHours === 0).map((m) => m.id),
    openMail: [],
    link: { cards: [], relation: null },
    found: [],
    badLinks: 0,
    linkNote: null,
    attempts: {},
    confirmed: [],
    submissions: 0,
    wrong: 0,
    report: [],
    feedback: {},
    motions: {},
    flags: [],
    wrapped: false,
  };
}

/** 手上有的卡片：卷宗附的、標記出來的、委託拿回來的、郵件附的、確認的論點。 */
export function heldCards(s: DeskScene, st: DeskState, carried: string[] = []): string[] {
  const held = s.cards.filter((c) => c.held).map((c) => c.id);
  const fromJobs = s.jobs.filter((j) => st.jobs.includes(j.id)).flatMap((j) => j.gives);
  const fromMail = s.mail.filter((m) => st.mail.includes(m.id)).flatMap((m) => m.gives);
  const args = s.questions.filter((q) => st.confirmed.includes(q.id)).map((q) => q.argument.id);
  const fromMotions = motionCards(s, st);
  return [
    ...new Set([
      ...carried,
      ...held,
      ...st.marked,
      ...fromJobs,
      ...fromMail,
      ...fromMotions,
      ...args,
    ]),
  ];
}

/** 花工時；同時把到時間的郵件放進收件匣（證據開示收件匣，企劃書 6.3）。 */
function spend(s: DeskScene, st: DeskState, hours: number): DeskState {
  const spent = st.spent + hours;
  const arrived = s.mail.filter((m) => m.afterHours > 0 && m.afterHours <= spent).map((m) => m.id);
  return { ...st, hours: st.hours - hours, spent, mail: [...new Set([...st.mail, ...arrived])] };
}

/** 讀文件免費。點到劇本標記為關鍵事實的句子才生成卡片，點錯沒有懲罰。 */
export function mark(s: DeskScene, st: DeskState, fact: string): DeskState {
  const known = s.cards.some((c) => c.id === fact);
  if (!known || st.marked.includes(fact)) return st;
  return { ...st, marked: [...st.marked, fact] };
}

export function openDoc(st: DeskState, docId: string): DeskState {
  return st.readDocs.includes(docId) ? st : { ...st, readDocs: [...st.readDocs, docId] };
}

export function openMail(st: DeskState, mailId: string): DeskState {
  return st.openMail.includes(mailId) ? st : { ...st, openMail: [...st.openMail, mailId] };
}

export function canCommission(
  s: DeskScene,
  st: DeskState,
  jobId: string,
  carried: string[] = [],
): boolean {
  const j = s.jobs.find((x) => x.id === jobId);
  if (!j || st.jobs.includes(j.id) || st.hours < j.cost) return false;
  const held = heldCards(s, st, carried);
  return j.needs.every((n) => held.includes(n));
}

/** 委託：花工時下注，回報以郵件與報告抵達。 */
export function commission(
  s: DeskScene,
  st: DeskState,
  jobId: string,
  carried: string[] = [],
): DeskState {
  if (!canCommission(s, st, jobId, carried)) return st;
  const j = s.jobs.find((x) => x.id === jobId)!;
  return {
    ...spend(s, st, j.cost),
    jobs: [...st.jobs, j.id],
    flags: j.flags.length ? [...new Set([...st.flags, ...j.flags])] : st.flags,
    report: j.report,
  };
}

export function clearReport(st: DeskState): DeskState {
  return { ...st, report: [] };
}

/** 挑卡的共同規則（連線台、答案格、動議支撐都一樣）：再點一次取消；滿了又挑新的，換掉最早挑的那張。 */
function pick(cur: string[], card: string, max: number): string[] {
  if (cur.includes(card)) return cur.filter((x) => x !== card);
  if (max <= 0) return cur;
  return [...(cur.length >= max ? cur.slice(cur.length - max + 1) : cur), card];
}

/** 連線區：挑兩張卡。 */
export function toggleLinkCard(st: DeskState, card: string): DeskState {
  const cur = st.link;
  const cards = pick(cur.cards, card, 2);
  return { ...st, link: { ...cur, cards }, linkNote: null };
}

export function setLinkRelation(st: DeskState, relation: Relation): DeskState {
  return { ...st, link: { ...st.link, relation }, linkNote: null };
}

const linkKey = (cards: string[], relation: Relation) =>
  `${[...cards].sort().join('|')}|${relation}`;

/** 現在擺著的兩張卡和關係，之前已經連錯過。 */
export function triedLink(st: DeskState): boolean {
  const { cards, relation } = st.link;
  return !!relation && cards.length === 2 && !!st.badTried?.includes(linkKey(cards, relation));
}

export function canConnect(st: DeskState): boolean {
  return st.hours >= 1 && st.link.cards.length === 2 && !!st.link.relation && !triedLink(st);
}

/**
 * 推理第一步（企劃書 6.5）：兩張卡加一種關係，當場知道成不成立。
 * 連對不花工時；連錯扣 1 工時，免得逐一亂試。
 */
export function connect(s: DeskScene, st: DeskState, carried: string[] = []): DeskState {
  if (!canConnect(st)) return st;
  const { cards, relation } = st.link;
  const hit = s.links.find(
    (l) =>
      (l.relation === relation || !!(relation && l.also?.includes(relation))) &&
      fits(l.cards, l.accept, cards),
  );
  if (hit && st.found.includes(hit.id))
    return {
      ...st,
      link: { cards: [], relation: null },
      linkMiss: null,
      linkNote: '這條已經連過了。',
    };
  if (hit)
    return {
      ...st,
      found: [...st.found, hit.id],
      link: { cards: [], relation: null },
      linkMiss: null,
      linkNote: `連起來了：${hit.text}`,
    };
  const next = spend(s, st, 1);
  const pair = s.links.some((l) => fits(l.cards, l.accept, cards));
  return {
    ...next,
    badLinks: next.badLinks + 1,
    badTried: [...(next.badTried ?? []), linkKey(cards, relation!)],
    linkMiss: pair ? 'relation' : 'cards',
    // 錯在卡還是關係，當場說清楚（#486）：卡對了只是關係選錯，玩家才不會把整組拆掉重試。
    linkNote: pair ? RELATION_MISS[relation!] : cardsMiss(s, st, heldCards(s, st, carried)),
  };
}

/** 卡對了、關係選錯：說出這種關係為什麼不成立，不說該選哪一種。 */
export const RELATION_MISS: Record<Relation, string> = {
  矛盾: '兩張有關，但可以同時是真的。白花了 1 工時。',
  支持: '兩張有關，但不是互相證明。白花了 1 工時。',
  縮小範圍: '兩張有關，但範圍沒有因此變小。白花了 1 工時。',
  說明動機: '兩張有關，但沒說出誰為什麼這麼做。白花了 1 工時。',
  說明機會: '兩張有關，但還不能說誰當時做得到。白花了 1 工時。',
};

/** 卡選錯：說出差在哪，不點名哪一張。 */
export const CARDS_MISS = {
  missing: '其中一張有用，另一半還沒到手，先去查。白花了 1 工時。',
  half: '其中一張用得上，另一張配錯了。白花了 1 工時。',
  both: '兩張都有用，但講的是兩件事。白花了 1 工時。',
  none: '這兩張放在一起，現在說明不了什麼。白花了 1 工時。',
};

/** 兩張卡連不起來時錯在哪。只看還沒連成的發現：已經用掉的不算用得上。 */
function cardsMiss(s: DeskScene, st: DeskState, held: string[]): string {
  const open = s.links.filter((l) => !st.found.includes(l.id));
  const fill = (l: DeskScene['links'][number], slot: string) => [slot, ...(l.accept[slot] ?? [])];
  // 每張卡用得上的發現，以及那條發現的另一半現在拿不拿得出來。
  const uses = st.link.cards.map((card) =>
    open.flatMap((l) =>
      l.cards
        .filter((slot) => fill(l, slot).includes(card))
        .map((slot) => ({
          id: l.id,
          ready: l.cards
            .filter((other) => other !== slot)
            .every((other) => fill(l, other).some((c) => c !== card && held.includes(c))),
        })),
    ),
  );
  const all = uses.flat();
  if (!all.length) return CARDS_MISS.none;
  if (!all.some((u) => u.ready)) return CARDS_MISS.missing;
  // 兩張是同一格的替代卡（同一件事的兩個出處）時，不能說「講的是兩件事」。
  const shared = uses[0].some((a) => uses[1].some((b) => a.id === b.id));
  return uses.every((u) => u.length) && !shared ? CARDS_MISS.both : CARDS_MISS.half;
}

const DAYS = '一二三四五六日';

/** 卡片時間的先後：同一週，先比星期再比時刻。 */
const timeKey = (c: { date?: string; time?: string }) =>
  `${DAYS.indexOf(c.date?.replace('週', '') || '？')}${c.time}`;

/** 照發生的先後排；同一刻的維持原來的順序。 */
export function byTime<T extends { date?: string; time?: string }>(cards: T[]): T[] {
  return [...cards].sort((a, b) => {
    const [x, y] = [timeKey(a), timeKey(b)];
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/** 時間線的每一行：一張卡一行；寫了 moments 的，每個時間各一行。main 是卡片自己的那個時間，記號標在這一行。 */
export function timelineRows<
  T extends {
    date?: string;
    time?: string;
    text: string;
    moments?: { time: string; text: string }[];
  },
>(cards: T[]): { card: T; date?: string; time: string; text: string; main: boolean }[] {
  return byTime(
    cards.flatMap((card) => {
      if (!card.time) return [];
      const { date, time, text } = card;
      return (card.moments ?? [{ time, text }]).map((m) => ({
        card,
        date,
        time: m.time,
        text: m.text,
        main: m.time === time,
      }));
    }),
  );
}

/**
 * 連錯之後線沒釘住（設計師 P1-8a）：兩張卡退出光圈回原位，關係也一起清掉；
 * 連錯的說明（linkNote、linkMiss）留著，玩家還要讀。
 */
export function releaseLink(st: DeskState): DeskState {
  return { ...st, link: { cards: [], relation: null } };
}

/** 換到另一題疑問：上一題擺著的卡、關係和連錯的說明都收掉，從空的連線台開始。 */
export function clearLink(st: DeskState): DeskState {
  if (!st.link.cards.length && !st.link.relation && !st.linkNote) return st;
  return { ...releaseLink(st), linkNote: null, linkMiss: null };
}

/** 已經連成的發現，照連出來的先後。 */
export function findings(s: DeskScene, st: DeskState) {
  return st.found.flatMap((id) => s.links.filter((l) => l.id === id));
}

/**
 * 疑問看不看得到：unlock 列的卡片、發現、論點全部到手才出現，
 * 免得還沒查到的線索先從疑問的標題漏出來。
 */
export function questionOpen(
  s: DeskScene,
  st: DeskState,
  q: DeskScene['questions'][number],
  carried: string[] = [],
): boolean {
  if (!q.unlock.length) return true;
  const have = new Set([...heldCards(s, st, carried), ...st.found]);
  return q.unlock.every((id) => have.has(id));
}

/** 現在看得到的疑問，照劇本順序。 */
export function openQuestions(s: DeskScene, st: DeskState, carried: string[] = []) {
  return s.questions.filter((q) => questionOpen(s, st, q, carried));
}

/** 推理第二步：替疑問挑發現或論點。 */
export function toggleCard(
  s: DeskScene,
  st: DeskState,
  qid: string,
  card: string,
  carried: string[] = [],
): DeskState {
  const q = s.questions.find((x) => x.id === qid);
  if (!q || st.confirmed.includes(qid) || !questionOpen(s, st, q, carried)) return st;
  const cur = st.attempts[qid] ?? { cards: [] };
  // 格子滿了又挑新的一張：換掉最早挑的那張，不必先取消（還沒提交前隨時可以換）。
  const cards = pick(cur.cards, card, q.answer.length);
  return { ...st, attempts: { ...st.attempts, [qid]: { cards } } };
}

export function canSubmit(
  s: DeskScene,
  st: DeskState,
  qid: string,
  carried: string[] = [],
): boolean {
  const q = s.questions.find((x) => x.id === qid);
  const a = st.attempts[qid];
  return (
    !!q &&
    st.hours >= 1 &&
    !st.confirmed.includes(qid) &&
    questionOpen(s, st, q, carried) &&
    a?.cards.length === q.answer.length &&
    !triedBefore(st, qid)
  );
}

const key = (cards: string[]) => [...cards].sort().join('|');

/** 目前放在答案格的組合，之前已經交過而且沒通過。 */
export function triedBefore(st: DeskState, qid: string): boolean {
  const a = st.attempts[qid];
  if (!a) return false;
  return (st.tried?.[qid] ?? []).some((t) => key(t) === key(a.cards));
}

/** 這個疑問交錯了幾次。 */
export function misses(st: DeskState, qid: string): number {
  return st.tried?.[qid]?.length ?? 0;
}

/** 提交花 1 工時。全對才確認，遊戲不說哪一條放錯（企劃書 6.5）。 */
export function submit(
  s: DeskScene,
  st: DeskState,
  qid: string,
  carried: string[] = [],
): DeskState {
  if (!canSubmit(s, st, qid, carried)) return st;
  const q = s.questions.find((x) => x.id === qid)!;
  const ok = fits(q.answer, q.accept, st.attempts[qid].cards);
  const next = spend(s, st, 1);
  return {
    ...next,
    submissions: next.submissions + 1,
    wrong: next.wrong + (ok ? 0 : 1),
    confirmed: ok ? [...next.confirmed, qid] : next.confirmed,
    tried: ok
      ? next.tried
      : { ...next.tried, [qid]: [...(next.tried?.[qid] ?? []), [...st.attempts[qid].cards]] },
    feedback: {
      ...next.feedback,
      [qid]: ok
        ? '案情會議通過：這條推理成立，產生論點卡。'
        : '案情會議結論：這樣回答站不住。沒有人說得出是哪裡不對。',
    },
  };
}

/**
 * 選的卡能不能一對一填滿答案的每一格。每一格接受正解，或劇本列出的替代卡
 * （同一件事的不同出處，例如伊森的說法與叫車收據）。
 */
export function fits(
  answer: string[],
  accept: Record<string, string[]>,
  picked: string[],
): boolean {
  if (picked.length !== answer.length || new Set(picked).size !== picked.length) return false;
  const ok = (slot: string, card: string) => slot === card || (accept[slot] ?? []).includes(card);
  const go = (i: number, left: string[]): boolean =>
    i === answer.length ||
    left.some(
      (c) =>
        ok(answer[i], c) &&
        go(
          i + 1,
          left.filter((x) => x !== c),
        ),
    );
  return go(0, picked);
}

const attempt = (st: DeskState, id: string): MotionAttempt =>
  st.motions[id] ?? { basis: null, support: [], request: null, ruling: null, twist: null };

export function motionAttempt(st: DeskState, id: string) {
  return attempt(st, id);
}

const setAttempt = (st: DeskState, id: string, a: MotionAttempt): DeskState => ({
  ...st,
  motions: { ...st.motions, [id]: a },
});

/** 准了的聲請就定案，狀紙上的字不能再改；被駁回的可以修正再送。 */
export function pickBasis(st: DeskState, id: string, basis: string): DeskState {
  if (attempt(st, id).ruling === 'granted') return st;
  return setAttempt(st, id, { ...attempt(st, id), basis });
}

export function pickRequest(st: DeskState, id: string, request: string): DeskState {
  if (attempt(st, id).ruling === 'granted') return st;
  return setAttempt(st, id, { ...attempt(st, id), request });
}

/**
 * 證物格能出示哪些卡：正解、說得通的替代卡、作者寫的誘答，再加上手上已經放進格子的。
 * 只列玩家手上有的，順序照 offered（證據欄原本的順序：論點在前，證據照牌庫），
 * 所以正解的位置不固定。論點是金色的，只有正解一張論點會太顯眼：
 * 誘答裡手上沒有別的論點時，從 offered 前面補到兩張。
 * offered 是證據欄原本會列的全部 id；不在這一幕牌庫裡的就是論點。
 */
export function supportPool(s: DeskScene, st: DeskState, id: string, offered: string[]): string[] {
  const m = s.motions.find((x) => x.id === id);
  if (!m) return [];
  const isArg = (x: string) => !s.cards.some((c) => c.id === x);
  const answers = [...m.support, ...Object.values(m.accept).flat()];
  const want = new Set([...answers, ...m.lures, ...attempt(st, id).support]);
  const lureArgs = offered.filter((x) => isArg(x) && m.lures.includes(x));
  for (const x of offered) {
    if (lureArgs.length >= 2) break;
    if (isArg(x) && !want.has(x)) {
      want.add(x);
      lureArgs.push(x);
    }
  }
  return offered.filter((x) => want.has(x));
}

export function toggleSupport(s: DeskScene, st: DeskState, id: string, card: string): DeskState {
  const m = s.motions.find((x) => x.id === id);
  const a = attempt(st, id);
  if (!m || a.ruling === 'granted') return st;
  const support = pick(a.support, card, m.support.length);
  return setAttempt(st, id, { ...a, support });
}

const paper = (a: MotionAttempt) => [a.basis, a.request, ...[...a.support].sort()].join('|');

export function canFile(s: DeskScene, st: DeskState, id: string, carried: string[] = []): boolean {
  const m = s.motions.find((x) => x.id === id);
  const a = attempt(st, id);
  if (!m || a.ruling === 'granted' || st.hours < m.cost) return false;
  const held = heldCards(s, st, carried);
  return (
    m.needs.every((n) => held.includes(n)) &&
    !!a.basis &&
    !!a.request &&
    a.support.length === m.support.length &&
    !a.refused?.includes(paper(a))
  );
}

/**
 * 提出動議（企劃書 6.6）：法律依據、支撐、請求三樣都對才成立。
 * 依據錯了是駁回，並記下旗標，開庭第一天法官耐心 −1（他記得你浪費時間）。
 * 駁回後可以修正再送，工時照扣；一模一樣的不收。旗標已經記下，重送成功也不會抹掉。
 */
export function file(s: DeskScene, st: DeskState, id: string, carried: string[] = []): DeskState {
  if (!canFile(s, st, id, carried)) return st;
  const m = s.motions.find((x) => x.id === id)!;
  const a = attempt(st, id);
  const fault: MotionFault | undefined =
    a.basis !== m.basis
      ? 'basis'
      : a.request !== m.request
        ? 'request'
        : !fits(m.support, m.accept, a.support)
          ? 'support'
          : undefined;
  const ok = !fault;
  const next = spend(s, st, m.cost);
  return {
    ...setAttempt(next, id, {
      ...a,
      ruling: ok ? 'granted' : 'denied',
      fault,
      ...(!ok && { refused: [...(a.refused ?? []), paper(a)] }),
    }),
    report: ok ? m.granted : denial(m, fault),
    flags: [...new Set([...next.flags, ...(ok ? m.flags : ['motion-denied'])])],
  };
}

/** 依據或請求錯了，法官說的話每件聲請都一樣；證物不夠的那句寫在劇本的 denied 裡。 */
export const DENIED = {
  basis: '「狀上引用的規則，管不到這項聲請。聲請駁回。」',
  request: '「狀上的理由，撐不起最後請求的這道命令。聲請駁回。」',
};

/** 駁回時的回報：法官那一句（旁白）換成這一次錯在哪。 */
export function denial(m: DeskScene['motions'][number], fault?: MotionFault): Line[] {
  if (fault !== 'basis' && fault !== 'request') return m.denied;
  return m.denied.map((l) => (l.who === '旁白' ? { ...l, text: DENIED[fault] } : l));
}

/** 對方聲請撤銷之後的抉擇：撤回，或出庭答辯。 */
export function resolveTwist(s: DeskScene, st: DeskState, id: string, option: number): DeskState {
  const m = s.motions.find((x) => x.id === id);
  const a = attempt(st, id);
  if (!m?.twist || a.ruling !== 'granted' || a.twist !== null) return st;
  const o = m.twist.options[option];
  if (!o) return st;
  return {
    ...setAttempt(st, id, { ...a, twist: option }),
    report: o.then,
    flags: [...new Set([...st.flags, ...o.flags])],
  };
}

/** 動議核准、對方也聲請了撤銷，而玩家還沒決定要不要硬扛。 */
export function pendingTwist(s: DeskScene, st: DeskState) {
  return s.motions.find(
    (m) => m.twist && attempt(st, m.id).ruling === 'granted' && attempt(st, m.id).twist === null,
  );
}

/** 動議拿到的卡片：核准就到手，但被撤回的那條路會收走。 */
export function motionCards(s: DeskScene, st: DeskState): string[] {
  return s.motions.flatMap((m) => {
    const a = attempt(st, m.id);
    if (a.ruling !== 'granted') return [];
    if (!m.twist) return m.gives;
    return a.twist === null ? [] : m.twist.options[a.twist].gives;
  });
}

/**
 * 工時用完就直接進下一幕，帶著手上有的東西（企劃書 6.13）。
 * 但開示有期限：看得到的請求要先全部回應（回應不花工時），不能靠把工時花光躲掉代價（#384）；
 * 對方聲請撤銷傳票時也一樣，要先決定撤回還是答辯。
 */
export function done(s: DeskScene, st: DeskState, carried: string[] = []): boolean {
  return st.wrapped || (st.hours <= 0 && allAnswered(s, st, carried) && !pendingTwist(s, st));
}

/** 過關的推理鏈確認之後，才能收工進下一幕（optional 的桌面隨時可以）。 */
export function canWrap(s: DeskScene, st: DeskState, carried: string[] = []): boolean {
  return (
    (s.optional || st.confirmed.includes(s.goal)) &&
    allAnswered(s, st, carried) &&
    !pendingTwist(s, st)
  );
}

/** early 寫的論點一個都沒確認。 */
function foundLittle(s: DeskScene, st: DeskState): boolean {
  return (
    !!s.early &&
    !s.questions.some(
      (q) => s.early!.without.includes(q.argument.id) && st.confirmed.includes(q.id),
    )
  );
}

/** 查得太少就要收工，而且還有工時可以回去查：先演 early 那一段。 */
export function wrapsEarly(s: DeskScene, st: DeskState): boolean {
  return st.hours > 0 && foundLittle(s, st);
}

/** 收工後在辦公室說的那幾句：查得太少（按了就到這裡，或工時用完）有自己的一版。 */
export function partingLines(s: DeskScene, st: DeskState) {
  return (foundLittle(s, st) && s.early?.end) || s.goalLines;
}

export function wrap(st: DeskState): DeskState {
  return { ...st, wrapped: true };
}
