import type { Candidate, VoirDireScene } from './schema';

export interface VoirDireState {
  /** 剩下幾次提問。 */
  left: number;
  asked: string[];
  /** 玩家用掉的無因迴避。 */
  struck: string[];
  /** 檢方用掉的無因迴避。 */
  theirs: string[];
  /** 有因迴避剔除的人。 */
  excused: string[];
  /** 入席前對方以有因迴避剔除的人（明確偏向我方的候選人）。舊存檔沒有這個欄位。 */
  theirCause?: string[];
  /** 沒有根據就聲請剔除的次數：開庭第一天法官耐心照這個數字扣。 */
  wrong: number;
  /**
   * 被駁回的有因迴避：候選人 id → 駁回時問過他沒有。沒有新的提問就不能再對同一人聲請，
   * 連點不會一直扣（上線前審查 C8，#386）。舊存檔沒有這個欄位。
   */
  denied?: Record<string, boolean>;
  seated: string[] | null;
}

export function startVoirDire(s: VoirDireScene): VoirDireState {
  return {
    left: s.questions,
    asked: [],
    struck: [],
    theirs: [],
    excused: [],
    wrong: 0,
    seated: null,
  };
}

const gone = (st: VoirDireState) => [
  ...st.struck,
  ...st.theirs,
  ...st.excused,
  ...(st.theirCause ?? []),
];

/**
 * 對方的有因迴避：明確表示偏見、而且偏向我方（起始心證低於 50）的候選人，
 * 對方入席前一定會聲請剔除，不管玩家有沒有問過他。
 */
export function theirCauses(s: VoirDireScene, st: VoirDireState): string[] {
  return pool(s, st)
    .filter((c) => c.cause && c.start < 50)
    .map((c) => c.id);
}

/** 還在候選席上的人。 */
export function pool(s: VoirDireScene, st: VoirDireState): Candidate[] {
  return s.candidates.filter((c) => !gone(st).includes(c.id));
}

export function canAsk(st: VoirDireState, id: string): boolean {
  return st.seated === null && st.left > 0 && !st.asked.includes(id);
}

export function ask(s: VoirDireScene, st: VoirDireState, id: string): VoirDireState {
  if (!canAsk(st, id) || !s.candidates.some((c) => c.id === id)) return st;
  return { ...st, left: st.left - 1, asked: [...st.asked, id] };
}

/**
 * 有因迴避：候選人問過、而且明確表示偏見時才成立。
 * 沒有根據就提出，法官記下來（開庭第一天耐心 −1）。
 */
export function challenge(s: VoirDireScene, st: VoirDireState, id: string): VoirDireState {
  const c = s.candidates.find((x) => x.id === id);
  if (!c || !canChallenge(st, id)) return st;
  if (c.cause && st.asked.includes(id)) return { ...st, excused: [...st.excused, id] };
  return {
    ...st,
    wrong: st.wrong + 1,
    denied: { ...st.denied, [id]: st.asked.includes(id) },
  };
}

/** 這個人的有因迴避剛被駁回、而且之後還沒問過他（人物卡蓋「駁回」章、按鈕停用的那段期間）。 */
export function deniedNow(st: VoirDireState, id: string): boolean {
  const was = st.denied?.[id];
  return st.seated === null && was !== undefined && was === st.asked.includes(id);
}

/** 駁回有因迴避時法官說的理由（#697）：還沒問過這個人，或問到的只是看法、沒有說自己無法公正。 */
export const DENIED = {
  unasked: '駁回。律師，你連一題都還沒問。',
  opinion: '駁回。那是看法，不是偏見。這位候選人沒有說自己無法公正。',
};
export const denial = (st: VoirDireState, id: string): string =>
  st.denied?.[id] ? DENIED.opinion : DENIED.unasked;

/** 還能不能對這個人聲請有因迴避：被駁回過、而且之後沒有新的提問，就不行。 */
export function canChallenge(st: VoirDireState, id: string): boolean {
  return st.seated === null && !gone(st).includes(id) && !deniedNow(st, id);
}

export function canStrike(s: VoirDireScene, st: VoirDireState, id: string): boolean {
  return (
    st.seated === null &&
    st.struck.length < s.peremptories &&
    !gone(st).includes(id) &&
    pool(s, st).length > s.seats
  );
}

/** 無因迴避：不用理由，但只有 3 次，而且檢方會跟著砍掉對你最有利的人。 */
export function strike(s: VoirDireScene, st: VoirDireState, id: string): VoirDireState {
  if (!canStrike(s, st, id)) return st;
  const next = { ...st, struck: [...st.struck, id] };
  // 檢方也不會把候選席砍到坐不滿。
  if (next.theirs.length >= s.peremptories || pool(s, next).length <= s.seats) return next;
  const target = [...pool(s, next)].sort(
    (a, b) => b.value - a.value || a.id.localeCompare(b.id),
  )[0];
  return target ? { ...next, theirs: [...next.theirs, target.id] } : next;
}

export function canSeat(s: VoirDireScene, st: VoirDireState): boolean {
  return st.seated === null && pool(s, st).length >= s.seats;
}

/** 入席：對方先提有因迴避（剔到坐不滿為止），候選名單再由上往下補滿 seats 個位子。 */
export function seat(s: VoirDireScene, st: VoirDireState): VoirDireState {
  if (!canSeat(s, st)) return st;
  const room = pool(s, st).length - s.seats;
  const next = { ...st, theirCause: theirCauses(s, st).slice(0, room) };
  return {
    ...next,
    seated: pool(s, next)
      .slice(0, s.seats)
      .map((c) => c.id),
  };
}

export function done(st: VoirDireState): boolean {
  return st.seated !== null;
}

/** 選定的陪審員，陪審長是領導特質最高的那位（企劃書 6.10）。 */
export function panel(s: VoirDireScene, st: VoirDireState) {
  const seated = (st.seated ?? []).map((id) => s.candidates.find((c) => c.id === id)!);
  const chief = [...seated].sort((a, b) => b.lead - a.lead || a.id.localeCompare(b.id))[0];
  return seated.map((c) => ({
    id: c.id,
    label: `${c.name}・${c.job}`,
    name: c.name,
    leans: c.leans,
    start: c.start,
    foreperson: c.id === chief?.id,
  }));
}
