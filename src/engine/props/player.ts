/**
 * 隨機玩家用的「此刻畫面上按得到的操作」與固定種子亂數。
 * fuzz.test.ts（走不走得完）和 props/play.prop.test.ts（每一步的不變量）共用同一份，
 * 免得兩邊對「按得到」的定義漂開。只給測試用。
 */
import {
  closingArgs,
  closingState,
  courtScene,
  defenseState,
  depoState,
  deskSceneOf,
  deskState,
  interviewState,
  negoState,
  openingState,
  promisesOf,
  rulingsIn,
  sceneChoices,
  sceneOf,
  theoryState,
  trialState,
  useEpisode,
  voirDireState,
} from '../game';
import * as closing from '../episode/closing';
import * as depo from '../episode/deposition';
import * as desk from '../episode/desk';
import * as discovery from '../episode/discovery';
import * as interview from '../episode/interview';
import * as nego from '../episode/negotiation';
import * as theory from '../episode/theory';
import { objectionsFor } from '../episode/trial';
import * as vd from '../episode/voirdire';
import type { Progress } from '../save';
import type { Relation, Tag } from '../schema';

export const RELATIONS: Relation[] = ['矛盾', '支持', '縮小範圍', '說明動機', '說明機會'];

export function rng(seed: number) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export type Act = [label: string, run: () => void];

/** 此刻畫面上按得到的操作。`go` 是推進到下一個畫面的那一顆。 */
export function actions(p: Progress): { go: Act | null; rest: Act[] } {
  const g = useEpisode.getState();
  const s = sceneOf(p)!;
  const rest: Act[] = [];
  const add = (label: string, run: () => void) => rest.push([label, run]);
  const go = (label = 'advance', run = g.advance): Act => [label, run];

  switch (s.type) {
    case 'card':
      return { go: go(), rest };
    case 'phone':
    case 'dialogue': {
      const step = s.steps[p.step];
      if (step && 'do' in step && step.do === 'choose' && sceneChoices(p)[p.step] === undefined) {
        step.options.forEach((_o, i) => add(`choose ${i}`, () => g.choose(i)));
        return { go: null, rest };
      }
      return { go: go(), rest };
    }
    case 'interview': {
      const st = interviewState(p, s);
      if (!st.over) {
        for (const t of s.topics) add(`ask ${t.id}`, () => g.ask(t.id));
        for (const x of s.press) add(`press ${x.id}`, () => g.press(x.id));
        add('calm', g.calm);
      }
      return { go: st.over || interview.canFinish(s, st) ? go() : null, rest };
    }
    case 'desk': {
      const st = deskState(p, s);
      if (st.report.length) return { go: null, rest: [['clearReport', g.clearReport]] };
      const twist = desk.pendingTwist(s, st);
      if (twist) {
        twist.twist!.options.forEach((_o, i) =>
          add(`twist ${twist.id} ${i}`, () => g.resolveTwist(twist.id, i)),
        );
        return { go: null, rest };
      }
      if (desk.done(s, st, p.cards)) return { go: go(), rest };
      const held = desk.heldCards(s, st, p.cards);
      for (const d of s.docs) {
        add(`open ${d.id}`, () => g.openDoc(d.id));
        for (const l of d.lines) if (l.fact) add(`mark ${l.fact}`, () => g.mark(l.fact!));
      }
      for (const m of s.mail) add(`mail ${m.id}`, () => g.openMail(m.id));
      for (const j of s.jobs) add(`job ${j.id}`, () => g.commission(j.id));
      // 開示 App 的三個回應按鈕（看得到、還沒回應的請求）。
      for (const r of discovery.openRequests(s, st, p.cards))
        if (!discovery.answered(st)[r.id])
          for (const resp of ['produce', 'privilege', 'overbroad'] as const)
            add(`respond ${r.id} ${resp}`, () => g.respondDiscovery(r.id, resp));
      for (const m of s.motions) {
        for (const b of m.bases) add(`basis ${m.id} ${b}`, () => g.pickBasis(m.id, b));
        for (const r of m.requests) add(`request ${m.id} ${r}`, () => g.pickRequest(m.id, r));
        for (const c of held) add(`support ${m.id} ${c}`, () => g.toggleSupport(m.id, c));
        add(`file ${m.id}`, () => g.fileMotion(m.id));
      }
      for (const c of held) add(`link ${c}`, () => g.toggleLinkCard(c));
      for (const c of s.cards)
        if (c.time && held.includes(c.id)) add(`timeline ${c.id}`, () => g.toggleTimeline(c.id));
      for (const r of RELATIONS) add(`relation ${r}`, () => g.setLinkRelation(r));
      add('connect', g.connect);
      for (const q of s.questions) {
        for (const c of [...st.found, ...held])
          add(`answer ${q.id} ${c}`, () => g.toggleCard(q.id, c));
        add(`submit ${q.id}`, () => g.submit(q.id));
      }
      if (desk.canWrap(s, st)) add('wrap', g.wrapDesk);
      return { go: null, rest };
    }
    case 'trial': {
      const sc = courtScene(p, s);
      const st = trialState(p, sc);
      if (st.stage === 'done') return { go: go(), rest };
      if (st.stage === 'direct') {
        if (st.window) {
          add('pass', g.letPass);
          for (const o of objectionsFor(sc, rulingsIn(p))) add(`object ${o}`, () => g.object(o));
        } else {
          add('next question', g.nextQuestion);
          add('to cross', g.toCross);
        }
        return { go: null, rest };
      }
      const first = deskSceneOf(p);
      const args = (first?.questions ?? [])
        .filter((q) => p.cards.includes(q.argument.id))
        .map((q) => q.argument);
      for (const c of sc.witness.claims) {
        add(`lock ${c.id} strong`, () => g.lock(c.id, 'strong'));
        add(`lock ${c.id} weak`, () => g.lock(c.id, 'weak'));
        add(`setup ${c.id}`, () => g.setup(c.id));
        for (const a of args)
          add(`confront ${c.id} ${a.id}`, () =>
            g.confront(c.id, a.strength, a.tags as Tag[], a.id),
          );
      }
      sc.witness.irrelevant.forEach((_q, i) => add(`badger ${i}`, () => g.badger(i)));
      add('finish trial', g.finishTrial);
      return { go: null, rest };
    }
    case 'deposition': {
      const st = depoState(p, s);
      if (depo.done(st)) return { go: go(), rest };
      for (const t of s.topics)
        for (const q of depo.questionsOf(s, t.id)) add(`depo ${q.id}`, () => g.askDepo(q.id));
      // 對方主導的錄取：不異議，或喊一種異議。
      if (depo.current(s, st))
        for (const o of [null, ...depo.DEPO_OBJECTIONS])
          add(`defend ${o ?? '不異議'}`, () => g.defendDepo(o));
      add('finish depo', g.finishDepo);
      return { go: null, rest };
    }
    case 'negotiation': {
      const st = negoState(p, s);
      if (nego.done(st)) return { go: go(), rest };
      const first = deskSceneOf(p);
      for (const q of first?.questions ?? [])
        if (p.cards.includes(q.argument.id)) {
          const a = q.argument;
          add(`reveal ${a.id}`, () => g.revealArg(a.id, a.strength, a.name));
        }
      for (const b of s.bluffs) add(`bluff ${b.id}`, () => g.bluff(b.id));
      add('advise take', () => g.advise(true));
      add('advise hold', () => g.advise(false));
      add('walk out', g.walkOut);
      if (nego.canCall(s, st)) add('call client', g.callClient);
      return { go: null, rest };
    }
    case 'defense': {
      const st = defenseState(p, s);
      if (st.stage === 'done') return { go: go(), rest };
      if (st.stage === 'prep')
        for (const o of s.prep.options) add(`prep ${o.id}`, () => g.prepareWitness(o.id));
      else {
        for (const q of s.questions) add(`witness ${q.id}`, () => g.askWitness(q.id));
        add('finish witness', g.finishWitness);
      }
      return { go: null, rest };
    }
    case 'theory': {
      const st = theoryState(p, s);
      if (theory.done(st)) return { go: go(), rest };
      for (const t of s.theories) add(`theory ${t.id}`, () => g.chooseTheory(t.id));
      if (!s.theories.some((t) => theory.unlocked(t, p.cards))) add('skip theory', g.skipTheory);
      return { go: null, rest };
    }
    case 'opening': {
      const st = openingState(p, s);
      if (st.delivered) return { go: go(), rest };
      for (const x of promisesOf(p).theory?.promises ?? [])
        add(`promise ${x.id}`, () => g.togglePromise(x.id));
      add('deliver opening', g.deliverOpening);
      return { go: null, rest };
    }
    case 'voirdire': {
      const st = voirDireState(p, s);
      if (vd.done(st)) return { go: go(), rest };
      for (const c of s.candidates) {
        add(`juror ask ${c.id}`, () => g.askJuror(c.id));
        add(`juror cause ${c.id}`, () => g.challengeJuror(c.id));
        add(`juror strike ${c.id}`, () => g.strikeJuror(c.id));
      }
      add('seat', g.seatJury);
      return { go: null, rest };
    }
    case 'closing': {
      const st = closingState(p, s);
      if (closing.done(st)) return { go: go(), rest };
      for (const a of closingArgs(p)) add(`pick ${a.id}`, () => g.pickArg(a.id));
      for (const t of s.tones) add(`tone ${t.id}`, () => g.setTone(t.id));
      add('deliver closing', g.deliver);
      return { go: null, rest };
    }
  }
}
