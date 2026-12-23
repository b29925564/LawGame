/**
 * 全部走訪：從起點把每一個走得到的狀態都走過一遍。
 *
 * 狀態數有限、而且真的走完（沒碰到 limit）時，對每個狀態檢查一次性質，就是那個性質在這份劇本上的證明，
 * 不是抽樣。碰到 limit 會丟錯，不會默默變成「測了一部分」。
 *
 * key 決定哪些狀態算同一個：只能丟掉「不影響接下來能做什麼、也不影響要檢查的性質」的欄位（例如筆錄文字）。
 * 每一處丟了什麼、為什麼可以丟，寫在呼叫的地方。
 */
export interface Edge<S> {
  label: string;
  to: S;
}

export function reach<S>(
  starts: S[],
  next: (s: S) => Edge<S>[],
  key: (s: S) => string,
  check: (s: S, edges: Edge<S>[], trace: () => string[]) => void,
  limit = 400_000,
): { states: S[]; edges: Map<string, string[]> } {
  const seen = new Map<string, { state: S; from: string | null; label: string }>();
  const edges = new Map<string, string[]>();
  const queue: string[] = [];
  const push = (s: S, from: string | null, label: string) => {
    const k = key(s);
    if (!seen.has(k)) {
      if (seen.size >= limit) throw new Error(`狀態超過 ${limit} 個，沒有走完，不能當成證明`);
      seen.set(k, { state: s, from, label });
      queue.push(k);
    }
    return k;
  };
  for (const s of starts) push(s, null, '起點');
  for (let i = 0; i < queue.length; i++) {
    const k = queue[i];
    const { state } = seen.get(k)!;
    const out = next(state);
    edges.set(
      k,
      out.map((e) => push(e.to, k, e.label)),
    );
    const trace = () => {
      const path: string[] = [];
      for (let at: string | null = k; at !== null; at = seen.get(at)!.from)
        path.unshift(seen.get(at)!.label);
      return path;
    };
    try {
      check(state, out, trace);
    } catch (e) {
      throw new Error(
        `${e instanceof Error ? e.message : String(e)}\n走法：${trace().join(' → ')}`,
        {
          cause: e,
        },
      );
    }
  }
  return { states: [...seen.values()].map((x) => x.state), edges };
}

/** 從哪些狀態走不到任何一個 goal（倒著走一遍圖）。空陣列＝任何狀態都走得完，不會卡關。 */
export function stuck<S>(
  graph: { states: S[]; edges: Map<string, string[]> },
  key: (s: S) => string,
  goal: (s: S) => boolean,
): S[] {
  const back = new Map<string, string[]>();
  for (const [from, tos] of graph.edges)
    for (const to of tos) back.set(to, [...(back.get(to) ?? []), from]);
  const ok = new Set(graph.states.filter(goal).map(key));
  const queue = [...ok];
  for (let i = 0; i < queue.length; i++)
    for (const b of back.get(queue[i]) ?? [])
      if (!ok.has(b)) {
        ok.add(b);
        queue.push(b);
      }
  return graph.states.filter((s) => !ok.has(key(s)));
}

/** 所有子集合。 */
export function subsets<T>(xs: readonly T[]): T[][] {
  return xs.reduce<T[][]>((acc, x) => [...acc, ...acc.map((a) => [...a, x])], [[]]);
}
