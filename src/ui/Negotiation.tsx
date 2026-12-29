import { useCaseTerms } from './terms';
import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as nego from '../engine/episode/negotiation';
import type { NegotiationScene } from '../engine/episode/schema';
import { closingArgs, negoState, trialRisk, useEpisode } from '../engine/game';
import { useMoney, useT } from '../i18n';
import { CommitBar, Why } from './Commit';
import { CardPick, DOCK, EvidenceDrawer, useWide } from './Evidence';
import { EyebrowFit } from './EyebrowFit';
import { useScope } from './lang';
import { Speech } from './Portrait';
import { Shell, Tabs, Transcript } from './Shell';
import { Recap } from './ActCard';
import { fitDots, fitLine } from './prose';
import { useShallow } from 'zustand/react/shallow';
import { useTaught } from './taught';
import { ReportPlate } from './ReportPlate';
import { usePlateTop, useScenePlate, useShown } from './scenePlate';
import { PlateStage, useSaid } from './PlateStage';
import { useNarrow, useQuery } from './useQuery';

/** 認罪協商（企劃書 6.8）：攤牌會洩底，虛張聲勢看證據清單，決定權在委託人手上。 */
/**
 * 條件階梯：價錢不斷行（「$2.5 ⏎ million」把數字和單位拆開，設計師 #339）。哪一列放不下「價錢＋超過授權」，
 * 整張階梯的標記都換到價錢下面另起一行、同樣靠右，每一列的價錢還是對在同一條右緣。
 * 量的是字本身的寬度（不折行），和現在是哪一種排法無關，不會來回跳。
 */
function useLadderStack() {
  const [el, setEl] = useState<HTMLOListElement | null>(null);
  const [stack, setStack] = useState(false);
  useLayoutEffect(() => {
    if (!el) return;
    const fit = () => {
      let tight = false;
      for (const li of el.children) {
        // 第 1 集的條件是一整句（不是價錢），本來就可以換行，不算。
        const v = li.querySelector('.v.money');
        const tag = li.querySelector('.tg em');
        if (!v || !tag) continue;
        const r = document.createRange();
        r.selectNodeContents(v);
        const cs = getComputedStyle(li);
        const room =
          li.clientWidth -
          parseFloat(cs.paddingLeft) -
          parseFloat(cs.paddingRight) -
          (parseFloat(cs.columnGap) || 0);
        if (r.getBoundingClientRect().width + tag.getBoundingClientRect().width > room + 0.5)
          tight = true;
      }
      setStack(tight);
    };
    fit();
    const ro = new ResizeObserver(fit);
    ro.observe(el);
    // 換語言、換檔：字變了但框不一定變大小。
    const mo = new MutationObserver(fit);
    mo.observe(el, { subtree: true, childList: true, characterData: true });
    void document.fonts?.ready.then(fit);
    return () => {
      ro.disconnect();
      mo.disconnect();
    };
  }, [el]);
  return [setEl, stack] as const;
}

export function Negotiation({ scene }: { scene: NegotiationScene }) {
  const { progress, revealArg, bluff, advise, walkOut, advance, callClient } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      revealArg: s.revealArg,
      bluff: s.bluff,
      advise: s.advise,
      walkOut: s.walkOut,
      advance: s.advance,
      callClient: s.callClient,
    })),
  );
  const st = negoState(progress, scene);
  const terms = useCaseTerms();
  const t = useT();
  const [ladderRef, ladderStack] = useLadderStack();
  const scope = useScope();
  const [intro, setIntro] = useState(st.log.length <= scene.intro.length);
  // 桌機整場都在這張底圖上（PlateStage）；手機開場也是，坐下之後畫面收到最上面一條（Shell 的 plate，Issue #733）。
  const narrow = useNarrow();
  const plate = useShown(useScenePlate(progress.episode, intro || !narrow ? scene : undefined));
  const top = usePlateTop(progress.episode, narrow && !intro ? scene : undefined);
  const [tab, setTab] = useState<'offer' | 'reveal' | 'bluff'>('offer');
  const args = closingArgs(progress);
  // 攤牌會洩底（企劃書 6.8）：第一次打開攤牌分頁時角色講一句，亮過一張就不再講（評測 v97 第 6 點）。
  const teachReveal = useTaught('nego-reveal', st.played.length > 0);
  const offer = nego.offerOf(scene, st);
  const ok = nego.authorized(scene, st, offer);
  const over = nego.done(st);
  const { said, token } = useSaid(st.log, {
    key: over ? 'over' : offer.id,
    lines: over ? [] : offer.lines,
  });
  // 攤牌要對照手上的證據：視窗夠寬時那一頁預設開著，其他頁收成一顆按鈕；換頁回到預設。
  const docked = useQuery(DOCK);
  const [evPick, setEvPick] = useState<{ tab: string; open: boolean } | null>(null);
  const evOpen = evPick?.tab === tab ? evPick.open : tab === 'reveal' && docked;
  const money = useMoney();
  const risk = trialRisk(progress);
  // 定案樣式（UX 規格 decision-cost 三）：接受與離席都是選了就不能改，先選再看帳。
  const [choice, setChoice] = useState<'take' | 'walk' | null>(null);
  // 按「離席」以後定案列要在眼前：不在畫面裡就捲過去。
  const walkRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (choice === 'walk') walkRef.current?.scrollIntoView({ block: 'nearest' });
  }, [choice]);
  const client = t(scene.client.name, scope);
  const wide = useWide();
  const opp = t(scene.opponent.name, scope);
  // 攤牌、虛張聲勢之前記下信心和條件，出手後才講得出「有沒有用」（體驗評測 v88：攤牌後開價沒動時毫無回饋）。
  // 打電話也記：電話換到了什麼（上限、附帶條款）要留在畫面上，手機上授權那列常在畫面外（體驗評測 v89）。
  const [last, setLast] = useState<{
    conf: number;
    offer: string;
    credit: number;
    cap: number;
    terms: boolean;
    call?: boolean;
  } | null>(null);
  const cap = st.cap ?? scene.authority?.cap ?? 0;
  const snap = (call?: boolean) =>
    setLast({
      conf: st.confidence,
      offer: offer.id,
      credit: st.credit,
      cap,
      terms: !!st.termsOk,
      call,
    });
  const ladder = [...scene.offers].sort((a, b) => b.min - a.min);
  const tooMuch = (o: (typeof ladder)[number]) =>
    !!scene.authority && !nego.authorized(scene, st, o);
  // 條件鬆動了但仍超過授權：不能讀起來像談成了（體驗評測 v89）。
  const stillOver = ok
    ? ''
    : nego.canCall(scene, st)
      ? t('但仍超過授權，要先打電話請示{name}。', { name: client })
      : t('但仍超過授權上限。');
  // 條件依信心分檔：信心低於目前這一檔的門檻，就換下一檔（engine offerOf）。
  // 下一檔門檻不寫出來（使用者 11-13：教學以外不教機制，隱藏數值不報給玩家）；條件有沒有鬆動看結果就知道。
  // 定案列一出現就捲進畫面，手機上才不會被底部列擋住。
  useEffect(() => {
    if (choice) document.querySelector('.commit-bar')?.scrollIntoView({ block: 'nearest' });
  }, [choice]);
  // 出手後把回饋捲進畫面：手機上剛按的卡片常在可捲區邊緣。
  useEffect(() => {
    if (last) document.querySelector('.nego-move')?.scrollIntoView({ block: 'nearest' });
  }, [last, st.log.length]);
  const trial = risk
    ? t('開庭：約 {low}到 {high}', { low: money(risk.low), high: money(risk.high) }) +
      (risk.punitive ? t('，懲罰性賠償另計') : '')
    : t('開庭：結果由陪審團決定');
  const takeCost =
    offer.amount !== undefined
      ? t('接受：確定賠 {amount}', { amount: money(offer.amount) })
      : t('接受：{name}認罪，{label}', { name: client, label: t(offer.label, scope) });

  // 出手後的回饋放在剛按的按鈕旁邊（條件分頁在按鈕上方，攤牌、虛張在卡片下方）：
  // 放在頂端時，手機上會被捲到畫面外（體驗評測 v89）。
  const moveNote = last && (
    <p className="panel nego-move" role="status">
      {last.call ? (
        <>
          <b>
            {t('{name}同意了：授權上限 {a} → {b}', {
              name: client,
              a: money(last.cap),
              b: money(cap),
            })}
          </b>
          {!last.terms && st.termsOk && t('附帶條款也同意了。')}
          {ok ? t('這個條件現在在授權內，可以建議接受。') : t('還是不夠，條件仍超過授權。')}
        </>
      ) : st.credit > last.credit ? (
        <>
          <b>{t('被識破了。')}</b>
          {t('{name}的信心沒動；之後攤牌的效果少兩成。', { name: opp })}
        </>
      ) : (
        <>
          <b>{t('{name}的信心 {a} → {b}', { name: opp, a: last.conf, b: st.confidence })}</b>
          {offer.id !== last.offer
            ? `${t('條件鬆動了：{label}', { label: t(offer.label, scope) })}${stillOver && t('。')}${stillOver}`
            : t('條件沒變。')}
        </>
      )}
    </p>
  );

  // 談判開場有底圖（檢察署 15:30，#508）：跟回報同一套字幕模式，講完才「坐下」。
  if (intro && plate)
    return (
      <ReportPlate
        id={scene.id}
        place={scene.place}
        lines={scene.intro}
        shown={plate}
        onDone={() => setIntro(false)}
        done="坐下"
        slate={false}
      />
    );

  if (intro)
    return (
      <main className="scene" data-night={narrow ? '' : undefined}>
        <p className="eyebrow">
          <span>
            {fitLine(t('{a}・{b}', { a: t(scene.act, scope), b: t(scene.place, scope) }))}
          </span>
        </p>
        <div className="lines">
          <Recap />
          {scene.intro.map((l, i) => (
            <Speech key={i} line={l} wrap />
          ))}
        </div>
        <button className="primary next" onClick={() => setIntro(false)}>
          {t('坐下')}
        </button>
      </main>
    );

  const stats = (
    <dl className="stats">
      <dt>{t('{name}的信心', { name: t(scene.opponent.name, scope) })}</dt>
      <dd>{st.confidence}</dd>
      <dt>{t('最後的條件')}</dt>
      <dd>{t(st.deal ?? offer.label, scope)}</dd>
      <dt>{t('{name}的信任', { name: t(scene.client.name, scope) })}</dt>
      <dd>{st.trust} / 5</dd>
    </dl>
  );
  if (over && plate)
    return (
      <PlateStage
        screen="nego-end"
        shown={plate}
        said={said}
        token={token}
        log={st.log}
        top={<p className="eyebrow">{st.outcome === 'deal' ? t(terms.deal) : t('談判結束')}</p>}
        action={
          <button className="primary" onClick={advance}>
            {t('繼續')}
          </button>
        }
      >
        <section className="panel">{stats}</section>
      </PlateStage>
    );

  if (over) {
    const title = (
      <p className="eyebrow">{st.outcome === 'deal' ? t(terms.deal) : t('談判結束')}</p>
    );
    const last = (
      <div className="lines">
        {st.log.slice(-4).map((l, i) => (
          <Speech key={i} line={l} wrap />
        ))}
      </div>
    );
    const go = (
      <button className="primary next" onClick={advance}>
        {t('繼續')}
      </button>
    );
    if (narrow)
      return (
        <Shell
          screen="nego-end"
          plate={top}
          night
          head={<header className="panel-head bench">{title}</header>}
          foot={go}
        >
          {last}
          <section className="panel">{stats}</section>
        </Shell>
      );
    return (
      <main className="scene">
        {title}
        {last}
        {stats}
        {go}
      </main>
    );
  }

  // 「打電話請示」：這一頁唯一的主按鈕。
  // 桌機直接放在框裡：框比畫面長時黏在框底，永遠看得到（設計師第三輪）。
  // 手機的內容區只有三百多 px 高，黏在框底會蓋住條件階梯（第二道關卡 7075839 舊問題 8）：改放到底部的行動列，
  // 內容區的底就在按鈕上緣，捲到哪裡都不蓋住內容（設計師 v93 裁定 一之 4）。
  const pin = tab === 'offer' && !ok && nego.canCall(scene, st) && (
    <div className="nego-pin">
      <button
        className="wide primary"
        onClick={() => {
          snap(true);
          callClient();
        }}
      >
        {t('打電話請示 {name}', { name: t(scene.client.name, scope) })}
        <span className="cost">{t('−1 回合')}</span>
      </button>
    </div>
  );

  const title = t('{a}・{b}', { a: opp, b: t(scene.opponent.role, scope) });
  // 包成一段：eyebrow 是 flex，fitLine 的每個詞會各自變成一格。
  const full = fitDots([opp, ...t(scene.opponent.role, scope).split('・')], title);
  const who = narrow ? (
    <EyebrowFit text={title} short={opp}>
      {full}
    </EyebrowFit>
  ) : (
    <p className="eyebrow">
      <span>{full}</span>
    </p>
  );
  const confidence = (
    <p className="patience conf">
      <span className="nowrap">
        {/* 手機：名字就在標頭，這一列只寫信心，才排得成一行。 */}
        {narrow ? t('信心') : t('{name}的信心', { name: opp })} <strong>{st.confidence}</strong>
      </span>
      {/* 不畫門檻刻度（使用者 11-13 選「拿掉門檻」：隱藏數值不報給玩家）。 */}
      <span className="confbar" aria-hidden>
        <i style={{ width: `${st.confidence}%` }} />
      </span>
      <span className="nowrap" aria-label={`${t('剩餘回合')} ${st.rounds}`}>
        {t('剩餘回合')} <strong>{st.rounds}</strong>
      </span>
    </p>
  );
  const tabs = (
    <Tabs
      label={t('談判')}
      value={tab}
      onPick={setTab}
      items={[
        { id: 'offer', label: t('對方開的條件') },
        { id: 'reveal', label: t('攤牌') },
        { id: 'bluff', label: t('虛張聲勢') },
      ]}
    />
  );
  const leave = (
    <button
      className="wide"
      aria-pressed={choice === 'walk'}
      onClick={() => {
        setTab('offer');
        setChoice('walk');
      }}
    >
      {t('離席')}
    </button>
  );
  // 桌機的「離席」在左欄最底下：定案列接在它正上方，按了就在眼前；放在條件面板裡會隔半個畫面（Issue 737）。
  const leaveBelow = !!plate && !narrow;
  const walk = choice === 'walk' && tab === 'offer' && (
    <div ref={walkRef} className="walk-bar">
      <CommitBar
        what={t('離席')}
        cost={`${t('不談了，這個條件作廢。')}${trial}${t('。')}`}
        action={t('離席，上法庭')}
        onCommit={walkOut}
      />
    </div>
  );
  const body = (
    <>
      {tab === 'offer' && (
        <section className="panel">
          <h2>{t('對方現在開的條件')}</h2>
          {/* 條件階梯：只列每一檔的價和授權標記，不列信心門檻（使用者 11-13：隱藏數值不報給玩家）；
              對方鬆到哪一檔，看反白的那一列。 */}
          <ol
            ref={ladderRef}
            className="nego-ladder"
            data-stack={ladderStack ? '' : undefined}
            aria-label={t('條件階梯')}
          >
            {ladder.map((o) => (
              <li key={o.id} className={o.id === offer.id ? 'on' : undefined}>
                <span className={o.amount !== undefined ? 'v money' : 'v'}>
                  {o.amount !== undefined ? money(o.amount) : t(o.label, scope)}
                </span>
                <span className="tg">
                  {/* 目前這一檔本身也可能超過授權：兩個標記要能同時出現（體驗評測 v89）。 */}
                  {/* 目前這一檔看底色和左緣就知道；字只給讀屏，窄螢幕英文才不會把價擠成兩行（體驗評測 v89）。 */}
                  {o.id === offer.id && <b className="sr-only">{t('現在')}</b>}
                  {tooMuch(o) && <em>{t('超過授權')}</em>}
                </span>
              </li>
            ))}
          </ol>
          {scene.authority && (
            <dl className="stats authority">
              <dt>{t('授權上限')}</dt>
              <dd className={ok ? undefined : 'over'}>
                {fitLine(money(st.cap ?? scene.authority.cap))}
              </dd>
              {offer.terms && (
                <>
                  <dt>{t('附帶條款')}</dt>
                  <dd className={st.termsOk ? undefined : 'over'}>
                    {fitLine(st.termsOk ? t('已同意') : t('未同意'))}
                  </dd>
                </>
              )}
              {/* 和解金額旁邊直接放開庭的風險，兩個數字放在一起比。 */}
              {risk && (
                <>
                  <dt className="risk">{fitLine(t('開庭若判有責'))}</dt>
                  <dd className="risk">
                    {fitLine(
                      t('約 {low}到 {high}', { low: money(risk.low), high: money(risk.high) }),
                    )}
                    {risk.punitive && <small>{t('懲罰性賠償另計')}</small>}
                  </dd>
                </>
              )}
            </dl>
          )}
          {/* 全螢幕時對方的話是字幕，不在面板裡再寫一次。 */}
          {(!plate || narrow) && offer.lines.map((l, i) => <Speech key={i} line={l} wrap />)}
          {moveNote}
          {wide && !plate && pin}
          <div className="stack nego-actions">
            <button
              className="wide"
              aria-pressed={ok ? choice === 'take' : undefined}
              onClick={() => (ok ? setChoice('take') : advise(true))}
            >
              {fitLine(t(ok ? '建議{name}接受' : '建議{name}接受（超過授權）', { name: client }))}
            </button>
            <button
              className="wide"
              onClick={() => {
                // 回合用完還撐，引擎會直接離席上法庭：先走離席的定案列，讓玩家看到後果（體驗評測 v89）。
                if (st.rounds <= 0) return setChoice('walk');
                setChoice(null);
                setLast(null);
                advise(false);
              }}
            >
              {st.rounds <= 0 ? t('建議撐下去（回合用完，等於離席上法庭）') : t('建議撐下去')}
            </button>
          </div>
          {choice === 'take' && ok && (
            <CommitBar
              what={t('建議{name}接受', { name: client })}
              cost={`${takeCost}${t('。')}${trial}${t('。')}`}
              action={t('建議{name}接受', { name: client })}
              onCommit={() => advise(true)}
            />
          )}
          {!leaveBelow && walk}
        </section>
      )}

      {tab === 'reveal' && (
        <section className="panel reveal">
          <h2>{t('攤牌')}</h2>
          {scene.teachReveal && teachReveal && (
            <div className="lines desk-teach">
              <Speech line={scene.teachReveal} wrap />
            </div>
          )}
          {st.credit > 0 && (
            <p className="muted small">
              {t('被識破過 {n} 次：攤牌的效果只剩 {p}%。', {
                n: st.credit,
                p: Math.round(Math.max(0.2, 1 - 0.2 * st.credit) * 100),
              })}
            </p>
          )}
          <div className="stack">
            {args.map((a) => (
              <CardPick
                key={a.id}
                item={a}
                verb={t('亮出')}
                disabled={st.played.includes(a.id) || !nego.canAct(st)}
                tag={st.played.includes(a.id) ? t('（已亮出）') : undefined}
                onPick={() => {
                  snap();
                  revealArg(a.id, a.strength, a.name);
                }}
              />
            ))}
            {args.length === 0 && <span className="muted">{t('手上沒有確認過的論點。')}</span>}
          </div>
          {moveNote}
        </section>
      )}

      {tab === 'bluff' && (
        <section className="panel">
          <h2>{t('虛張聲勢')}</h2>
          <div className="stack">
            {scene.bluffs.map((b) => (
              <button
                key={b.id}
                className="wide"
                disabled={st.bluffed.includes(b.id) || !nego.canAct(st)}
                onClick={() => {
                  snap();
                  bluff(b.id);
                }}
              >
                {t(b.label, scope)}
                {st.bluffed.includes(b.id) && <Why>{t('已經用過')}</Why>}
              </button>
            ))}
          </div>
          {moveNote}
        </section>
      )}
    </>
  );

  if (plate && !narrow)
    return (
      <PlateStage
        screen="nego"
        shown={plate}
        said={said}
        token={token}
        log={[...st.log, ...offer.lines]}
        resetKey={tab}
        sideOpen={evOpen}
        top={
          <>
            {who}
            {confidence}
          </>
        }
        tabs={tabs}
        action={pin}
        base={
          <>
            {walk}
            {leave}
          </>
        }
        side={
          <EvidenceDrawer fold={{ open: evOpen, onOpen: (open) => setEvPick({ tab, open }) }} />
        }
      >
        {body}
      </PlateStage>
    );

  return (
    <Shell
      screen="nego"
      resetKey={tab}
      plate={top}
      night={narrow}
      head={
        <header className="panel-head bench">
          {who}
          {confidence}
        </header>
      }
      tabs={
        <>
          <Transcript count={st.log.length}>
            {st.log.map((l, i) => (
              <Speech key={i} line={l} wrap />
            ))}
          </Transcript>
          {tabs}
        </>
      }
      foot={
        <>
          {!wide && pin}
          <EvidenceDrawer />
          {leave}
        </>
      }
    >
      {body}
    </Shell>
  );
}
