import { useCaseTerms } from './terms';
import { lineFor } from '../engine/episode/branch';
import * as closing from '../engine/episode/closing';
import type { ClosingScene, Line } from '../engine/episode/schema';
import {
  branchContext,
  closingArgs,
  closingState,
  argDef,
  endingOf,
  promisesOf,
  exposedArgs,
  juryAfterTrial,
  theorySceneOf,
  useEpisode,
} from '../engine/game';
import { credits, ledger, type LedgerCredit, type LedgerItem } from '../engine/ledger';
import { useSettings } from '../engine/settings';
import { useLang, useMoney, useT } from '../i18n';
import { CardPick, EvidenceDrawer } from './Evidence';
import { useScope } from './lang';
import { IdPhoto } from './IdPhoto';
import { JurorFace, lookOf } from './jury/JuryBox';
import { JuryStart } from './JuryStart';
import { Tally } from './Marks';
import { Speech } from './Portrait';
import { prose, fitLine } from './prose';
import { Lock } from './Lock';
import { Shell, StageShell, Tabs } from './Shell';
import { Fragment, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { inkUnits, pen } from './court/hand';
import { useVerdictRun, VerdictStage } from './court/VerdictStage';
import { VerdictBench } from './court/VerdictBench';
import { CourtIntro } from './court/CourtIntro';
import { ClosingBackdrop, ClosingSpeech, ClosingWide } from './court/ClosingSpeech';
import { useNarrow } from './useQuery';
import type { Verdict as VerdictKind } from './court/verdictBeats';
import { CourtCast } from './jury/CourtFace';
import { useShallow } from 'zustand/react/shallow';

/** 結辯與判決（企劃書 6.9.8、6.10）：挑三個論點排順序、選基調，然後看三輪評議。 */
/** 法庭畫面：說話者頭像是剪影替身（P4-2）。 */
export function Closing({ scene }: { scene: ClosingScene }) {
  return (
    <CourtCast>
      <ClosingScreen scene={scene} />
    </CourtCast>
  );
}

function ClosingScreen({ scene }: { scene: ClosingScene }) {
  const { progress, pickArg, setTone, deliver, advance } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      pickArg: s.pickArg,
      setTone: s.setTone,
      deliver: s.deliver,
      advance: s.advance,
    })),
  );
  const st = closingState(progress, scene);
  // 法官、海爾、盧卡斯先講完，才輪到你選（Issue #738：以前收在「訴求基調」分頁裡，選論點時看不到）。
  const [intro, setIntro] = useState(st.picked.length === 0 && !st.tone && !st.verdict);
  const terms = useCaseTerms();
  const t = useT();
  const scope = useScope();
  const exposed = exposedArgs(progress);
  const args = closingArgs(progress);
  const [tab, setTab] = useState<'args' | 'tone'>('args');
  // 判決頁開頭先是法官席那一格（設計師 11-06），切黑之後才是裁決書；在那一格按略過，四拍一起跳過。
  const [bench, setBench] = useState<'bench' | 'form' | 'done'>('bench');
  // 結辯演出：只在這一次按下「開始結辯」之後演（讀檔回來已經有判決的，直接從判決席開始）。
  const [speech, setSpeech] = useState(false);
  const narrow = useNarrow();
  const [evOpen, setEvOpen] = useState(false);
  const need = closing.needed(scene, args.length);
  const th = promisesOf(progress).theory;
  const cost = th?.jury?.note;
  const rules = juryAfterTrial(progress)?.rules;
  const money = useMoney();

  // 帳上每一筆用玩家做過的事命名（UX 規格 decision-cost §四），不用系統名。
  const short = (id: string) =>
    t(args.find((a) => a.id === id)?.name ?? id, scope).split(/：|: /)[0];
  // 只彈劾掉一部分的證人會同時出現在兩欄：兩邊都說是幾句裡的幾句，不能一邊說有、一邊說沒有。
  const partly = (it: LedgerItem | LedgerCredit) =>
    it.claims && it.claims.impeached > 0 && it.claims.impeached < it.claims.all ? it.claims : null;
  const reason = (it: LedgerItem): string => {
    switch (it.kind) {
      case 'theory': {
        const name = theorySceneOf(progress)?.theories.find((x) => x.id === it.refs[0])?.name;
        return t('案件理論「{name}」讓陪審團一開始就偏向對方', {
          name: name ? t(name, scope) : '',
        });
      }
      case 'broken':
        return t('開場許下的 {n} 個承諾沒兌現，對方證人沒有鬆口', { n: it.refs.length });
      case 'empty':
        return t('結辯有空格，對方的說法沒人反駁');
      case 'noTheory':
        return t('沒有案件理論，論點說服力打了折');
      case 'tone': {
        const tone = scene.tones.find((x) => x.id === it.refs[0]);
        return t('結辯基調「{tone}」不合這群陪審員', {
          tone: tone ? t(tone.label, scope) : '',
        });
      }
      case 'exposed':
        return t('結辯用了對方早有準備的論點：{list}', {
          list: it.refs.map((id) => `◆${short(id)}`).join(t('、')),
        });
      case 'unimpeached': {
        const who = t(it.who ?? '', scope);
        const part = partly(it);
        return part
          ? t('{who}的 {all} 句證詞，有 {n} 句沒有被彈劾', {
              who,
              all: part.all,
              n: part.all - part.impeached,
            })
          : t('{who}的證詞沒有被彈劾', { who });
      }
      case 'concealed':
        return t('開示時硬藏的 {n} 份資料被揭穿', { n: it.refs.length });
      case 'effect':
        return t('審前的選擇讓陪審團一開始就偏向對方');
      case 'punitive':
        return t('懲罰性賠償成立，另加 {money}', { money: money(it.money ?? 0) });
    }
  };

  const credit = (it: LedgerCredit): string => {
    switch (it.kind) {
      case 'impeached': {
        const who = t(it.who ?? '', scope);
        const part = partly(it);
        return part
          ? t('{who}的 {all} 句證詞，有 {n} 句被你彈劾了', {
              who,
              all: part.all,
              n: part.impeached,
            })
          : t('{who}的證詞被你彈劾了', { who });
      }
      case 'witness':
        return t('陪審團聽進了{who}的證詞', { who: t(it.who ?? '', scope) });
      case 'ruling':
        return t('法官准了：{name}', { name: t(it.who ?? '', scope) });
      case 'closing':
        return t('結辯替你拉回幾分');
    }
  };

  if (st.verdict && speech)
    return (
      <ClosingSpeech
        scene={scene}
        onDone={(all) => {
          setSpeech(false);
          if (all) setBench('done');
        }}
      />
    );
  if (st.verdict && bench === 'bench')
    return (
      <VerdictBench
        episode={progress.episode}
        outcome={st.verdict}
        place={scene.place}
        onDone={(skipped) => setBench(skipped ? 'done' : 'form')}
      />
    );
  if (st.verdict)
    return (
      <Verdict
        start={bench === 'done' ? 'done' : 'form'}
        scene={scene}
        st={st}
        rules={rules}
        trial={juryAfterTrial(progress)?.jury}
        items={ledger(progress)}
        good={credits(progress).map((it) => ({ text: credit(it), where: it.where }))}
        ending={endingOf(progress, scene)}
        says={reason}
        onNext={advance}
      />
    );

  if (intro)
    return (
      <CourtIntro
        scene={scene.id}
        text={t(scene.place, scope)}
        lines={scene.intro.map((l) => lineFor(l, branchContext(progress)))}
        done="繼續"
        room={<ClosingWide />}
        onDone={() => setIntro(false)}
      />
    );

  const eyebrow = (
    <p className="eyebrow">
      {/* 包成一段：eyebrow 是 flex，fitLine 的每個詞會各自變成一格。 */}
      <span>{fitLine(`${t(scene.act, scope)}${t('・')}${t(scene.place, scope)}`)}</span>
    </p>
  );
  const patience = (
    <p className="patience">
      {t('論點')}{' '}
      <strong>
        {st.picked.length}/{scene.picks}
      </strong>{' '}
      {t('・ 基調 {state}', { state: st.tone ? t('已選') : t('未選') })}
    </p>
  );
  const notes = (
    <>
      {need < scene.picks && (
        <p className="court-warn small">
          {fitLine(
            t('手上的論點不夠，結辯會空 {n} 格，{other}的說法沒人反駁。', {
              n: scene.picks - need,
              other: t(terms.other, scope),
            }),
          )}
        </p>
      )}
      {!promisesOf(progress).theory && (
        <p className="court-warn small">{fitLine(t('沒有案件理論，論點說服力打七折。'))}</p>
      )}
      {/* 你帶進評議室的東西：理論的代價是選擇，不是失誤，用中性色（UX 規格 decision-cost §二）。 */}
      {th && (
        <div className="carry">
          <span className="carry-key">{t('你帶進評議室的')}</span>
          <strong>{t(th.name, scope)}</strong>
          <JuryStart jury={th.jury} civil={rules?.burden === 'civil'} />
          {/* 手機上這句收進「這代表什麼」，不然這張卡會佔掉半個螢幕（體驗評測）。 */}
          {cost && <p className="small carry-cost">{t(cost, scope)}</p>}
          {cost && (
            <details className="carry-why small">
              <summary>{t('這代表什麼')}</summary>
              {t(cost, scope)}
            </details>
          )}
          {/* 理論撐在哪幾個論點上：結辯挑別的論點，等於自己打自己的理論。 */}
          <p className="small theory-needs">
            <span className="carry-key">{t('理論靠的論點')}</span>
            {th.needs.map((n) => {
              const have = args.some((a) => a.id === n);
              const name = argDef(progress, n)?.name;
              return (
                <span key={n} className={have ? 'need ok' : 'need miss'}>
                  <span className="diamond" aria-hidden>
                    ◆
                  </span>
                  {t(name ?? n, scope).split(/：|: /)[0]} {have ? '✓' : '✗'}
                </span>
              );
            })}
          </p>
        </div>
      )}
      {(st.broken ?? []).length > 0 && (
        <p className="court-warn small">
          {t('開場許下的 {n} 個承諾沒有兌現，對方證人沒有鬆口。陪審員記得你說過的話。', {
            n: st.broken.length,
          })}
        </p>
      )}
    </>
  );
  const tabs = (
    <Tabs
      label={t('結辯')}
      value={tab}
      onPick={setTab}
      items={[
        { id: 'args', label: t('論點'), done: st.picked.length === need },
        { id: 'tone', label: t('訴求基調'), done: !!st.tone },
      ]}
    />
  );
  const deliverButton = (
    <button
      className="commit wide"
      disabled={!closing.canDeliver(scene, st, args.length)}
      onClick={() => {
        setSpeech(true);
        deliver();
      }}
    >
      <Lock />
      {t('開始結辯')}
    </button>
  );
  const content = (
    <>
      {tab === 'args' && (
        <section className="panel">
          <h2>{t('挑 {n} 個論點，順序就是你講的順序', { n: need })}</h2>
          {need === 0 && <p className="muted small">{t('只能靠訴求基調結辯。')}</p>}
          <div className="stack closing-args">
            {args.map((a) => {
              const i = st.picked.indexOf(a.id);
              return (
                <CardPick
                  key={a.id}
                  item={{ ...a, name: t(a.name, scope), text: t(a.text, scope) }}
                  on={i >= 0}
                  verb={i >= 0 ? `${i + 1}.` : undefined}
                  tag={exposed.includes(a.id) ? t('（已洩漏）') : undefined}
                  onPick={() => pickArg(a.id)}
                />
              );
            })}
            {args.length === 0 && <p className="muted">{t('手上沒有確認過的論點。')}</p>}
          </div>
          {(st.picked.length > 0 || need < scene.picks) && (
            <ol className="picked">
              {st.picked.map((id, i) => (
                <li key={id}>
                  <span className="num">{i + 1}.</span>{' '}
                  <span className="what">
                    <span>{t(args.find((a) => a.id === id)?.name ?? '', scope)}</span>
                    {i === st.picked.length - 1 && st.picked.length === need && (
                      <span className="last">{t('最後講，說服力 ×1.3')}</span>
                    )}
                  </span>
                </li>
              ))}
              {/* 論點不夠時，空的那幾格也列出來：看得出總共幾格、少了哪幾格（#697）。 */}
              {Array.from({ length: scene.picks - need }, (_, k) => (
                <li key={`empty-${k}`} className="empty">
                  <span className="num">{need + k + 1}.</span>
                  <span className="what">{t('（空著）')}</span>
                </li>
              ))}
            </ol>
          )}
        </section>
      )}

      {tab === 'tone' && (
        <section className="panel">
          <h2>{t('訴求基調')}</h2>
          <div className="stack closing-tones">
            {scene.tones.map((tone) => (
              <CardPick
                key={tone.id}
                item={{ id: tone.id, name: t(tone.label, scope), text: t(tone.text, scope) }}
                on={st.tone === tone.id}
                onPick={() => setTone(tone.id)}
              />
            ))}
          </div>
        </section>
      )}
    </>
  );

  // 桌機：全螢幕版型，鏡頭是結辯的寬鏡，論點和基調在左欄，畫面裡的人都露出來（設計師 PR 658）。
  if (!narrow)
    return (
      <StageShell
        screen="closing"
        plated
        resetKey={tab}
        camera={<ClosingBackdrop />}
        top={
          <>
            {eyebrow}
            {patience}
          </>
        }
        tabs={tabs}
        action={deliverButton}
        base={notes}
        side={<EvidenceDrawer fold={{ open: evOpen, onOpen: setEvOpen }} />}
        sideOpen={evOpen}
      >
        {content}
      </StageShell>
    );

  return (
    <Shell
      resetKey={tab}
      plate={<ClosingBackdrop />}
      head={
        <header className="panel-head bench closing-head">
          {/* 手機只寫哪一間法庭，一行放得下、不壓到人。 */}
          <p className="eyebrow">
            {t(scene.place, scope)
              .split(/\u3000|, /)
              .pop()}
          </p>
          {patience}
        </header>
      }
      tabs={tabs}
      foot={
        <>
          <EvidenceDrawer />
          {deliverButton}
        </>
      }
    >
      {content}
      {notes}
    </Shell>
  );
}

type Rules = NonNullable<ReturnType<typeof juryAfterTrial>>['rules'];

/** 「845 萬」→ 845 和 萬；「$8.45 million」→ $8.45 和 million。 */
const splitMoney = (m: string) => {
  const [n, ...unit] = m.split(' ');
  return { n, unit: unit.join(' ') };
};

/** 票格：站在你這邊的票實心墨色，另一邊空心。看的是對你有沒有利，不看有責或無罪。 */
function Pips({ ours }: { ours: boolean[] }) {
  return (
    <span className="vpips" aria-hidden>
      {ours.map((y, i) => (
        <i key={i} className={y ? 'y' : undefined} />
      ))}
    </span>
  );
}

/**
 * 判決（視覺規格 §18 圖版 11）：上面一句結論與金額，左邊陪審長簽名的特別判決表，
 * 右邊風向、三輪評議、陪審長宣讀與後續。帳的主因放在結論底下（UX 規格 decision-cost §四）。
 * 玩家兩集都是辯方：心證沒過門檻的陪審員才是「站你這邊」。
 */
function Verdict({
  start,
  scene,
  st,
  rules,
  trial,
  items,
  good,
  ending,
  says,
  onNext,
}: {
  /** 法官席那一格按了略過：四拍不演，直接到結論。 */
  start: 'form' | 'done';
  scene: ClosingScene;
  st: closing.ClosingState;
  rules?: Rules;
  trial?: Record<string, number>;
  items: LedgerItem[];
  /** 帳的另一邊：做對的事。 */
  good: { text: string; where: string }[];
  ending: Line[];
  says: (it: LedgerItem) => string;
  onNext: () => void;
}) {
  const t = useT();
  const scope = useScope();
  const money = useMoney();
  const episode = useEpisode((s) => s.progress.episode);
  const lang = useLang((s) => s.lang);
  const v = st.verdict!;
  const award = st.award;
  // 理論起點對陪審團寫下的過失比例：是遊戲讀數，只在「顯示數值」打開時出現（設計師第二輪）。
  const { showNumbers } = useSettings();
  const claimed = showNumbers && award?.base !== undefined;
  const p = award?.punitive;
  const jurors = rules?.jurors ?? [];
  const n = jurors.length;
  const need = Math.min(n, Math.max(1, rules?.quorum ?? n));
  const ours = (j: Record<string, number>) =>
    jurors.map((x) => (j[x.id] ?? 0) < (rules?.threshold ?? 50));
  const count = (j: Record<string, number>) => ours(j).filter(Boolean).length;
  const now = count(st.jury);
  const won = now >= need;
  const ranked = items.filter((x) => x.kind !== 'punitive');
  const top = ranked.slice(0, 3);
  const where = (it: LedgerItem) => t('（{where}）', { where: t(it.where) });

  const fore = jurors.find((j) => j.foreperson);
  const foreParts = fore ? t(fore.label, scope).split(/\s*[・·]\s*/) : [];
  // 簽名欄是陪審長自己簽的全名（「海倫・杜根」／「Helen Dugan」），不是只有姓。
  const foreSign =
    foreParts.length > 1
      ? foreParts.slice(0, -1).join(lang === 'zh' ? '・' : ' ')
      : (foreParts[0] ?? '');

  const headline =
    v === '陪審團僵局'
      ? t('陪審團無法達成裁決。')
      : p?.found
        ? t('陪審團認定被告有責，懲罰性賠償成立。')
        : t('陪審團認定被告{v}。', { v: t(v).toLowerCase() });
  const owed = award ? award.amount + (p?.found ? p.amount : 0) : null;
  const disposition: Record<string, string> = {
    無罪: t('當庭釋放'),
    有罪: t('還押，擇期量刑'),
    無責: t('被告不必賠償'),
    有責: t('被告應負賠償責任'),
    陪審團僵局: t('審判無效'),
  };

  // 第一句「陪審長站起來。「……」」拆成宣讀卡；其餘照順序當後續（訊息、旁白）。
  const [first, ...rest] = ending;
  const firstText = first && !first.mark && first.who === '旁白' ? t(first.text, scope) : '';
  const q = firstText.search(/[「"“]/);
  const readOut =
    first?.text.startsWith('陪審長站起來') && q > 0
      ? { who: firstText.slice(0, q).replace(/[。.\s]+$/, ''), quote: firstText.slice(q) }
      : null;
  const after = readOut ? rest : ending;

  // 贏的時候帳是空的（帳只記傷害），主要原因改看風向：是在哪一段過門檻的（§18 結論帶一定寫原因）。
  // 「站你這邊 N 位，需要 N 位」只留在風向卡，不在結論帶重複（體驗評測 v88）。
  const atTrial = trial ? count(trial) : 0;
  const atClose = st.spoken ? count(st.spoken) : atTrial;
  const wonWhy = !won
    ? ''
    : trial && atTrial >= need
      ? t('庭審結束時，已經有 {a} 位陪審員站你這邊。', { a: atTrial })
      : st.spoken && atClose >= need
        ? t('結辯把站你這邊的陪審員從 {a} 位拉到 {b} 位。', { a: atTrial, b: atClose })
        : t('評議時又說服了 {k} 位陪審員。', { k: now - atClose });

  const civil = !!award || rules?.burden === 'civil';
  // 民事看票數夠不夠，不是一致與否；字數 4→6，手寫時間由 inkUnits 重算。
  const hungWord = civil ? '未達法定票數' : '未達一致';
  const formTitle = civil ? '特別裁決表' : '裁決書';
  const formEn = civil ? 'SPECIAL VERDICT FORM' : 'VERDICT FORM';

  // 陪審長的筆：裁決書上現場寫的每一筆照畫面順序接下去（設定集第 9 章 <VerdictForm>）。
  // 簽名在評議室就簽好了，帶進法庭時已經在紙上；現場只寫勾（刑事），民事再加金額與比例（設計師 #249）。
  const ink = pen();
  // 判決四拍（設定集 10.5）：裁決書手寫 → 筆錄黑條 → 字卡 → 窗光 → 才出現結論帶與評議欄。
  const root = useRef<HTMLElement>(null);
  const kind: VerdictKind =
    v === '無罪' || v === '無責' ? '無罪' : v === '陪審團僵局' ? '陪審團僵局' : '有罪';
  const run = useVerdictRun(kind, root, start, episode);
  const written = run.phase !== 'form';
  const caption = useCaseTerms();

  const steps = [
    trial && { label: t('庭審結束'), j: trial },
    st.spoken && { label: t('結辯後'), j: st.spoken },
    // 最後一輪的點就是評議後的點：下面三輪表已經畫了，這裡不再畫第二排（設計師 關卡 2 第 18 條：同一個結果只畫一次）。
    !(
      st.rounds.length > 0 &&
      ours(st.rounds[st.rounds.length - 1].jury).join() === ours(st.jury).join()
    ) && {
      label: t('評議後'),
      j: st.jury,
    },
  ].filter((x): x is { label: string; j: Record<string, number> } => !!x);

  const helped = good.length > 0 && (
    <Fragment key="helped">
      <p className="ledger-side">{t('幫到你的')}</p>
      <ol className="ledger-reasons">
        {good.map((it, i) => (
          <li key={i}>
            {it.text}
            <span className="muted">{t('（{where}）', { where: t(it.where) })}</span>
          </li>
        ))}
      </ol>
    </Fragment>
  );
  const hurt = items.length > 0 && (
    <Fragment key="hurt">
      <p className="ledger-side">{t('傷到你的')}</p>
      <ol className="ledger-reasons">
        {items.map((it, i) => (
          <li key={i} className={it.kind === 'punitive' ? 'money' : undefined}>
            {says(it)}
            <span className="muted">{where(it)}</span>
          </li>
        ))}
      </ol>
    </Fragment>
  );

  return (
    <main className="vdict" ref={root} data-stage={run.phase} data-night="">
      {/* 四拍進行時結論還不能先說；螢幕報讀照樣有結論。 */}
      {run.phase !== 'done' && (
        <p className="sr-only" role="status">
          {headline}
        </p>
      )}
      <VerdictStage
        v={kind}
        word={v === '陪審團僵局' ? t(hungWord) : t(v)}
        run={run}
        line={civil ? t('被告是否有過失？') : t('就第一項罪名，被告')}
        defendant={t(caption.defendant)}
      />
      <header className="hero">
        <div>
          <p className="ey">
            {t('判決')}
            {t('・')}
            {t(scene.act, scope)}
            {t('・')}
            {t('陪審團評議後')}
          </p>
          <h1>{headline}</h1>
          {(won ? wonWhy : top[0] && says(top[0])) && (
            <p className="why">
              <b>{t('主要原因：')}</b>
              {won ? wonWhy && prose(wonWhy) : prose(says(top[0]))}
            </p>
          )}
        </div>
        {owed !== null ? (
          <div className="amt">
            <small>{t('被告應付')}</small>
            <b>
              {/* 等寬字的小數點、千分位佔一整格，「$7.93」會讀成「$7 . 93」：標點收窄（設計師 #225 第三輪）。 */}
              {splitMoney(money(owed))
                .n.split(/([.,])/)
                .map((x, i) =>
                  i % 2 ? (
                    <span key={i} className="sep">
                      {x}
                    </span>
                  ) : (
                    x
                  ),
                )}
              <i>{splitMoney(money(owed)).unit}</i>
            </b>
          </div>
        ) : (
          <p className="amt disp">{disposition[v]}</p>
        )}
      </header>

      <div className="vcols">
        <div className="lcol">
          <section
            className={award ? 'vform' : 'vform short'}
            aria-labelledby="verdict-form-title"
            data-written={written || undefined}
          >
            <div className="fh">
              <p className="c">{t('卡爾德郡高等法院')}</p>
              <h2 id="verdict-form-title">{t(formTitle)}</h2>
              {/* 英文介面的抬頭本身就是英文，不再重印一行。 */}
              {formEn !== t(formTitle).toUpperCase() && <p className="en">{formEn}</p>}
            </div>
            {rules?.burden === 'civil' ? (
              <>
                <div className="fq">
                  <span className="qn">1.</span>
                  <span className="ql">{t('被告是否有過失？')}</span>
                  <span className="fboxes">
                    <Box on={v === '有責'} label={t('是')} s={v === '有責' ? ink(1) : undefined} />
                    <Box on={v === '無責'} label={t('否')} s={v === '無責' ? ink(1) : undefined} />
                  </span>
                </div>
                {award && (
                  <>
                    <div className="fq">
                      <span className="qn">2.</span>
                      <span className="ql">{t('損害總額')}</span>
                      <Money v={money(award.total)} s={ink(inkUnits(money(award.total)))} />
                    </div>
                    <div className="fq">
                      <span className="qn">3.</span>
                      <span className="ql">{t('死者過失比例')}</span>
                      <span className="qv">
                        <Hand s={ink(inkUnits(`${award.fault}%`))}>
                          {award.fault}
                          <i>%</i>
                        </Hand>
                      </span>
                    </div>
                    <div className="fq">
                      <span className="qn">4.</span>
                      <span className="ql">
                        {t('判賠金額')}
                        <small>{t('損害總額扣掉死者過失的部分')}</small>
                      </span>
                      <Money v={money(award.amount)} s={ink(inkUnits(money(award.amount)))} />
                    </div>
                    {p && (
                      <div className="fq">
                        <span className="qn">5.</span>
                        <span className="ql">{t('懲罰性賠償')}</span>
                        {p.found ? (
                          <Money v={money(p.amount)} s={ink(inkUnits(money(p.amount)))} />
                        ) : (
                          <span className="qv">
                            <Hand s={ink(inkUnits(t('否')))}>{t('否')}</Hand>
                          </span>
                        )}
                      </div>
                    )}
                    <div className="fq total">
                      <span className="qn" />
                      <span className="ql">{t('被告應付')}</span>
                      <Money v={money(owed ?? 0)} s={ink(inkUnits(money(owed ?? 0)))} />
                    </div>
                  </>
                )}
              </>
            ) : (
              <>
                <div className="fq total">
                  <span className="qn">1.</span>
                  <span className="ql">{prose(t('就第一項罪名，被告'))}</span>
                  {/* 印好的兩個勾選框，陪審長勾一個；僵局兩個都不勾，在下一行手寫（設定集 10.5 ①）。 */}
                  <span className="fboxes">
                    <Box
                      on={v === '無罪'}
                      label={t('無罪')}
                      s={v === '無罪' ? ink(1) : undefined}
                    />
                    <Box
                      on={v === '有罪'}
                      label={t('有罪')}
                      s={v === '有罪' ? ink(1) : undefined}
                    />
                  </span>
                </div>
              </>
            )}
            {/* 僵局兩個框都不勾，刑事民事一樣在下一行手寫（設定集 10.5 ①）。 */}
            {v === '陪審團僵局' && (
              <p className="fnote">
                <Hand s={ink(inkUnits(t(hungWord)))}>{t(hungWord)}</Hand>
              </p>
            )}
            <div className="signs">
              <span>
                {t('陪審長')}
                <b>{foreSign}</b>
              </span>
            </div>
          </section>
          {/* 「下次可以試」拿掉了（使用者 11-13：教學以外不再教機制）。為什麼輸，帳目本身就寫著。 */}
          {(items.length > 0 || good.length > 0 || claimed || award?.why) && (
            <details className="fold ledger">
              <summary>
                {t('完整帳目')} <span className="faint">{t('每一筆怎麼算出來的')}</span>
              </summary>
              {/* 裁決書是世界裡的文件，不印遊戲的設計文字：理論怎麼算過失、起點和陪審團寫下的差多少，都收在帳目裡（設計師第二輪）。 */}
              {award?.why && <p className="ledger-why">{t(award.why, scope)}</p>}
              {claimed && (
                <p className="ledger-claim">
                  {t('理論起點：死者過失 {base}%　陪審團寫下：{fault}%', {
                    base: award?.base ?? 0,
                    fault: award?.fault ?? 0,
                  })}
                </p>
              )}
              {/* 兩邊都列（第二道關卡 95829a6：贏了，帳上卻全是失誤）：贏了先列幫到你的，輸了先列傷到你的。 */}
              {won ? [helped, hurt] : [hurt, helped]}
            </details>
          )}
        </div>

        <div className="delib">
          {n > 0 && (
            <section className="panel trend" aria-label={t('風向')}>
              <span className="k">{t('風向')}</span>
              <ol className="trend-steps">
                {steps.map((x, i) => (
                  <li key={i}>
                    {i > 0 && (
                      <span className="arrow" aria-hidden>
                        →
                      </span>
                    )}
                    <span className="sr-only">
                      {t('{label} {n} 位', { label: x.label, n: count(x.j) })}
                    </span>
                    <span aria-hidden>{x.label}</span>
                    <Pips ours={ours(x.j)} />
                  </li>
                ))}
              </ol>
              <p className="trend-need">
                {/* 寫明是評議後：上面「庭審結束」那排點是庭審結束當下，數字不一樣（設計師 #225 第三輪）。 */}
                {t('評議後：站你這邊 {a} 位，需要 {b} 位', { a: now, b: need })}
                {now < need && <strong>{t('，差 {k} 位', { k: need - now })}</strong>}
              </p>
            </section>
          )}
          {st.rounds.length > 0 && (
            <ol className="panel rounds" aria-label={t('評議')}>
              {st.rounds.map((r, i) => {
                const y = count(r.jury);
                return (
                  <li key={i} className="rnd">
                    <span className="rk">{t('第 {n} 輪', { n: i + 1 })}</span>
                    <span>
                      <Pips ours={ours(r.jury)} />
                      {/* 比數只寫在風向列：這裡只留點和理由，三輪一樣的點就是「沒有人換邊」（設計師 關卡 2 第 18 條）。 */}
                      <span className="sr-only">{t('站你這邊 {a} 位', { a: y })}</span>
                    </span>
                    <p>
                      {r.moves
                        .filter((m) => !m.startsWith('表決'))
                        .map((m) => t(m, scope))
                        .join(' ')}
                      {/* 比數已經寫在票格旁，「表決：…」只留給螢幕報讀（視覺設計師）。 */}
                      {r.moves
                        .filter((m) => m.startsWith('表決'))
                        .map((m, k) => (
                          <span key={k} className="sr-only">
                            {' '}
                            {t(m, scope)}
                          </span>
                        ))}
                    </p>
                  </li>
                );
              })}
            </ol>
          )}
          {readOut && (
            <section className="panel fore">
              {fore ? (
                // 陪審團長是陪審員：剪影替身，姿勢與影子跟著他的心證（設計師 10-09）。
                <JurorFace
                  look={lookOf(episode, fore.id)}
                  v={st.jury[fore.id] ?? 0}
                  seat={t(fore.label, scope)}
                />
              ) : (
                <span />
              )}
              <div>
                {/* 剪影就是定稿、不再有標籤（使用者 11-16）：陪審長的全名寫在這一行上面。 */}
                {fore && <span className="who">{foreSign}</span>}
                <p className="who">{readOut.who}</p>
                <blockquote>
                  {/* 詞不拆開，「無罪。」」也不會斷成兩行（體驗評測 v88）。 */}
                  {prose(readOut.quote)}
                </blockquote>
              </div>
            </section>
          )}
          <div className="epi">
            {after.map((l, i) => {
              if (l.mark?.kind === 'tally')
                return (
                  rules && (
                    <Tally
                      key={i}
                      round={st.rounds.length}
                      burden={rules.burden}
                      guilty={rules.jurors.map((j) => st.jury[j.id] >= rules.threshold)}
                    />
                  )
                );
              if (l.mark || l.voice === 'off' || l.thought) return <Speech key={i} line={l} />;
              const text = t(l.text, scope);
              if (l.who === '旁白') return <p key={i}>{prose(text)}</p>;
              // 「（訊息）漂亮。」→ 寄件人一行寫「亞瑟・卡爾德・訊息」，內文只留話。只有真的頻道（訊息、電話、信、便條）
              // 才算不在場；「（他沒有回頭）」是舞台指示，人還在庭上（設計師第二輪）。
              const via = text.match(CHANNEL);
              return (
                <div key={i} className="msg">
                  {/* 在場、電話、訊息都用同一個 40 的框，名字和話的左緣才對得齊（Issue #699）；對不到外型的不畫，話靠左。 */}
                  <IdPhoto who={l.who} size={40} />
                  <div>
                    <small>
                      {t(l.who)}
                      {via && t('・') + via[1]}
                    </small>
                    {prose(via ? text.slice(via[0].length) : text)}
                  </div>
                </div>
              );
            })}
          </div>
          <button className="primary go" onClick={onNext}>
            {t('繼續')}
          </button>
        </div>
      </div>
    </main>
  );
}

const CHANNEL = /^[（(](訊息|電話|信|便條|Text|Phone|On the phone|Letter|Note)[）)]\s*/;

function Money({ v, s }: { v: string; s: CSSProperties }) {
  const { n, unit } = splitMoney(v);
  return (
    <span className="qv">
      <Hand s={s}>
        {n}
        {unit && <i>{unit}</i>}
      </Hand>
    </span>
  );
}

/** 一筆手寫：由左而右寫進去（時間由 pen() 排好的 CSS 變數決定）。 */
function Hand({ s, children }: { s: CSSProperties; children: ReactNode }) {
  return (
    <span className="hw" style={s}>
      {children}
    </span>
  );
}

/** 裁決書上印好的勾選框；勾是陪審長的筆。 */
function Box({ on, label, s }: { on: boolean; label: string; s?: CSSProperties }) {
  const t = useT();
  return (
    <span className="fbox">
      <span className="sq" aria-hidden>
        {on && (
          <svg viewBox="0 0 20 20" className="hw-chk" style={s}>
            <path pathLength={1} d="M3.5 10.5 8 15.5 17.5 2.5" />
          </svg>
        )}
      </span>
      {label}
      {on && <span className="sr-only">{t('（已勾選）')}</span>}
    </span>
  );
}
