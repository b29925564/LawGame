import { play } from '../engine/sound';
import { Fragment, useEffect, useState } from 'react';
import type { VoirDireScene } from '../engine/episode/schema';
import * as vd from '../engine/episode/voirdire';
import { useEpisode, voirDireState } from '../engine/game';
import { useT } from '../i18n';
import { CommitBar, CommitButton } from './Commit';
import { CardSheet } from './Desk';
import { IdPhoto } from './IdPhoto';
import { lookOf } from './jury/JuryBox';
import { useScope } from './lang';
import { Stamp } from './Marks';
import { JuryCam } from './court/JuryCam';
import { StageShell } from './Shell';
import { useNarrow } from './useQuery';
import { CourtIntro } from './court/CourtIntro';
import { Shell, Tabs } from './Shell';
import { CourtCast } from './jury/CourtFace';
import { FitLine, fitLine } from './prose';
import { useTaught } from './taught';
import { useShallow } from 'zustand/react/shallow';

type Filter = 'all' | 'seated' | 'unasked';

/** 1100 寬以上名單與陪審席並排（視覺規格 §18）；以下疊成一欄、人物卡開底部抽屜。 */
const WIDE_VD = '(min-width: 1100px)';
function useMedia(q: string) {
  const [on, setOn] = useState(() => window.matchMedia(q).matches);
  useEffect(() => {
    const m = window.matchMedia(q);
    const f = () => setOn(m.matches);
    m.addEventListener('change', f);
    return () => m.removeEventListener('change', f);
  }, [q]);
  return on;
}

/**
 * 陪審團遴選（企劃書 6.9.1）：18 取 12，六次提問、三次無因迴避。
 *
 * 21 位候選人全部展開會是一頁捲不完的表格，而「就用這 12 位」
 * 又躺在最底下。這裡收成一行一位，點開才看名單細節，
 * 額度釘在上面、決定按鈕釘在下面。
 */
/** 法庭畫面：說話者頭像是剪影替身（P4-2）。 */
/** 譯名的每一段（「葛蘿莉亞・」「桑契斯」）各是一個不拆的單位，放不下時斷在「・」後面；英文照 fitLine。 */
const nameUnits = (name: string) =>
  name.includes('・')
    ? name.split(/(?<=・)/).map((p, i) => (
        <span key={i} className="fl">
          {p}
        </span>
      ))
    : fitLine(name);

export function VoirDire({ scene }: { scene: VoirDireScene }) {
  return (
    <CourtCast>
      <VoirDireScreen scene={scene} />
    </CourtCast>
  );
}

function VoirDireScreen({ scene }: { scene: VoirDireScene }) {
  const { progress, askJuror, challengeJuror, strikeJuror, seatJury, advance } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      askJuror: s.askJuror,
      challengeJuror: s.challengeJuror,
      strikeJuror: s.strikeJuror,
      seatJury: s.seatJury,
      advance: s.advance,
    })),
  );
  const episode = progress.episode;
  const st = voirDireState(progress, scene);
  const t = useT();
  const scope = useScope();
  const [intro, setIntro] = useState(st.asked.length === 0 && st.struck.length === 0);
  const [filter, setFilter] = useState<Filter>('all');
  const [open, setOpen] = useState<string | null>(null);
  // 「點名單看資料」只陪第一次（taught.ts）：點開過一個人以後，空的資料欄就是空的。
  const teachList = useTaught('voirdire', open !== null);
  // 無因迴避用定案樣式：點了先看帳，按定案鈕才刪人。按了又去看別人，這一位就掛著等決定，
  // 還有人掛著的時候不能選定 12 位（Issue #737：兩個人以為已經刪掉了）。
  const [striking, setStriking] = useState<string[]>([]);
  const wide = useMedia(WIDE_VD);
  const narrow = useNarrow();
  // 定案列一出現就捲進畫面，手機上才不會被底部列擋住。
  useEffect(() => {
    if (striking.length)
      document.querySelector('.prof .commit-bar')?.scrollIntoView({ block: 'nearest' });
  }, [striking]);

  const enter = () => {
    play('gavel');
    setIntro(false);
  };
  if (intro)
    return (
      <CourtIntro
        scene={scene.id}
        text={t(scene.place, scope)}
        lines={scene.intro}
        done="開庭"
        onDone={enter}
      />
    );
  if (vd.done(st)) {
    const panel = vd.panel(scene, st);
    const list = (jurors: typeof panel) => (
      <ul className="jury-final-list">
        {jurors.map((j) => (
          <li key={j.id} className="panel">
            {narrow ? (
              <JurorName label={t(j.label, scope)} />
            ) : (
              <strong>{seatLabel(t(j.label, scope))}</strong>
            )}
            {j.foreperson && (
              <span className={narrow ? 'muted small' : 'muted'}>{t('陪審長')}</span>
            )}
          </li>
        ))}
      </ul>
    );
    const notes = (
      <>
        {(st.theirCause ?? []).length > 0 && (
          <p className="muted">
            {t('對方以有因迴避剔除：{names}', {
              names: (st.theirCause ?? [])
                .map((id) => scene.candidates.find((c) => c.id === id)!)
                .map((c) =>
                  t('{name}（{why}）', {
                    name: t(c.name, scope),
                    why: t(c.hidden ?? c.sheet, scope),
                  }),
                )
                .join(t('、')),
            })}
          </p>
        )}
        {st.wrong > 0 && (
          <p className="muted">
            {t('沒有根據的聲請有 {n} 次。開庭第一天的法官耐心會少 {n} 點。', { n: st.wrong })}
          </p>
        )}
      </>
    );
    const eyebrow = <p className="eyebrow">{t('陪審團已選定')}</p>;
    const next = (
      <button className="primary next" onClick={advance}>
        {t('繼續')}
      </button>
    );
    // 桌機：陪審席鋪滿，名單在下緣，照畫面裡的座位排：上列後排、下列前排，各從左到右
    // （入座順序是前排 0–5、後排 6–11，都從右邊坐起）。
    if (!narrow)
      return (
        <StageShell
          wide
          screen="jury-final"
          camera={<JuryCam full scene={scene.id} seated={st.seated ?? NONE} />}
          top={eyebrow}
          dock={
            <div className="panel jury-final">
              {list([...panel.slice(6, 12).reverse(), ...panel.slice(0, 6).reverse()])}
              <div className="jury-final-foot">
                <div>{notes}</div>
                {next}
              </div>
            </div>
          }
        />
      );
    return (
      <Shell
        screen="jury-final"
        // 選定的 12 人照入座順序坐進陪審席。
        plate={<JuryCam scene={scene.id} seated={st.seated ?? NONE} />}
        head={<header className="panel-head bench">{eyebrow}</header>}
        foot={next}
      >
        {list(panel)}
        {notes}
      </Shell>
    );
  }

  const pool = vd.pool(scene, st);
  const seated = pool.slice(0, scene.seats);
  // 剔除的人留在名單原位，劃掉並寫是誰剔的，入座線自動往下補（視覺規格 §18）。
  const goneBy = (id: string) =>
    st.struck.includes(id)
      ? t('剔除')
      : st.theirs.includes(id)
        ? t('對方剔除')
        : st.excused.includes(id)
          ? t('有因剔除')
          : null;
  // 剔除的人沉到最底，排在候補下面，入座線才會在第一屏（視覺設計師）。
  const everyone = [...pool, ...scene.candidates.filter((c) => !pool.includes(c))];
  const rows =
    filter === 'seated'
      ? seated
      : filter === 'unasked'
        ? pool.filter((c) => !st.asked.includes(c.id))
        : everyone;
  const sel = open ?? (wide ? (pool[0]?.id ?? null) : null);
  const picked = scene.candidates.find((c) => c.id === sel);
  const pick = (id: string) => {
    setOpen(wide || open !== id ? id : null);
  };
  const leftStrikes = scene.peremptories - st.struck.length;
  const pending = striking.filter((id) => vd.canStrike(scene, st, id));
  const settle = (id: string) => setStriking((all) => all.filter((x) => x !== id));
  const nameOf = (id: string) => t(scene.candidates.find((c) => c.id === id)!.name, scope);

  const list = (
    <ul className="cands" aria-label={t('候選人')}>
      {rows.map((c) => {
        const i = pool.indexOf(c);
        const by = goneBy(c.id);
        const asked = st.asked.includes(c.id);
        const cls = ['cand', by ? 'struck' : i >= scene.seats ? 'bench' : 'seat'];
        if (sel === c.id) cls.push('on');
        return (
          <li key={c.id} className="cand-li">
            <button
              className={cls.join(' ')}
              data-id={c.id}
              aria-pressed={sel === c.id}
              onClick={() => pick(c.id)}
            >
              <span className="no">{by ? '–' : i + 1}</span>
              <IdPhoto who={c.name} size={40} look={lookOf(episode, c.id)} />
              <span className="txt">
                <strong>
                  {/* 名字放不下時斷在「・」（「茱蒂絲・柯｜恩」不行）。 */}
                  {nameUnits(t(c.name, scope))}
                  <FitLine as="span" strictShort className="job" text={t(c.job, scope)} />
                </strong>
                {/* 介紹和黑底字卡一樣排行：詞不拆、每一行至少 3 個字、量詞不留在行尾（設計師 關卡 72a9003：「安全檢｜查。」）。 */}
                <FitLine as="span" strictShort className="line" text={t(c.sheet, scope)} />
              </span>
              <span className="st">
                {by ? (
                  <span className="gone">{by}</span>
                ) : (
                  i < scene.seats && <span className="seatno">{t('席 {n}', { n: i + 1 })}</span>
                )}
                {pending.includes(c.id) ? (
                  <span className="pending">{t('未決定')}</span>
                ) : (
                  asked && <span>{t('已問')}</span>
                )}
              </span>
            </button>
            {filter === 'all' && i === scene.seats - 1 && pool.length > scene.seats && (
              <p className="cutline">
                <span>{fitLine(t('以上 {n} 位入座・以下候補', { n: scene.seats }))}</span>
              </p>
            )}
          </li>
        );
      })}
      {rows.length === 0 && <li className="muted">{t('這個篩選沒有人。')}</li>}
    </ul>
  );

  const profile = picked && (
    <section className="panel prof" aria-label={t(picked.name, scope)}>
      <IdPhoto who={picked.name} size={96} look={lookOf(episode, picked.id)} />
      <div>
        {/* 有因迴避剛被駁回：名字那一行右邊蓋聲請被駁回時用的同一個章，問過他之後拿掉（設計師 #393）。 */}
        <div className="prof-name">
          <h3>{t(picked.name, scope)}</h3>
          {vd.deniedNow(st, picked.id) && <Stamp text="駁回" sm still />}
        </div>
        <p className="sub">
          {fitLine(`${t(picked.job, scope)}${t('・')}${t(picked.sheet, scope)}`)}
        </p>
        {/* 剩幾題、剩幾次只寫在頂列和按鈕上；人物卡只在人已經不在名單上時說明（設計師 關卡 2 第 18 條）。 */}
        {goneBy(picked.id) && <p className="sub">{goneBy(picked.id)}</p>}
      </div>
      <div className="qa">
        {st.asked.includes(picked.id) ? (
          <>
            <span className="jq">{t('你問・{q}', { q: t(picked.question.q, scope) })}</span>
            <p className="ja">{t(picked.question.a, scope)}</p>
            {picked.hidden && <p className="jh">{t(picked.hidden, scope)}</p>}
          </>
        ) : (
          <p className="jh">{t('還沒問過。問一題，才看得出他偏向哪邊。')}</p>
        )}
        {vd.deniedNow(st, picked.id) && (
          <p className="ja denial">
            {t('法官：「{line}」', { line: t(vd.denial(st, picked.id)) })}
          </p>
        )}
      </div>
      {!goneBy(picked.id) &&
        (pending.includes(picked.id) ? (
          <CommitBar
            what={t('無因迴避：{name}', { name: t(picked.name, scope) })}
            cost={t('用掉 1 次，剩 {n} 次；對方也會刪掉你想留的人。', { n: leftStrikes - 1 })}
            action={t('刪掉{name}', { name: t(picked.name, scope) })}
            onCommit={() => {
              settle(picked.id);
              strikeJuror(picked.id);
            }}
            keep={{ label: t('留下'), onKeep: () => settle(picked.id) }}
          />
        ) : (
          <div className="acts">
            <button
              className="secondary"
              disabled={!vd.canAsk(st, picked.id)}
              onClick={() => askJuror(picked.id)}
            >
              {t('提問')} <span className="cost">{t('剩 {n}', { n: st.left })}</span>
            </button>
            <button
              className="secondary"
              disabled={!vd.canStrike(scene, st, picked.id)}
              onClick={() => setStriking([...pending, picked.id])}
            >
              {t('無因迴避', 'voirdire')}{' '}
              <span className="cost">{t('剩 {n}', { n: leftStrikes })}</span>
            </button>
            <button
              className="secondary"
              disabled={!vd.canChallenge(st, picked.id)}
              onClick={() => challengeJuror(picked.id)}
            >
              {t('聲請有因迴避')}
            </button>
          </div>
        ))}
    </section>
  );

  // 陪審席：12 席分兩排，後排（7–12）在上、右移半格。
  const seatCell = (k: number) => {
    const c = seated[k];
    if (!c)
      return (
        <span key={k} className="seatc empty">
          <span className="slot0">{k + 1}</span>
          <span className="n">{t('席 {n}', { n: k + 1 })}</span>
        </span>
      );
    const name = t(c.name, scope);
    return (
      <button
        key={k}
        className={sel === c.id ? 'seatc on' : 'seatc'}
        aria-label={t('席 {n}', { n: k + 1 }) + t('・') + name}
        onClick={() => pick(c.id)}
      >
        <IdPhoto who={c.name} size={72} look={lookOf(episode, c.id)} />
        <span className="n">{t('席 {n}', { n: k + 1 })}</span>
        <span className="nm2">{surname(name)}</span>
      </button>
    );
  };
  const seatsIdx = Array.from({ length: scene.seats }, (_, k) => k);
  const box = (
    <section className="box" aria-label={t('陪審席')}>
      <div className="k">
        <span>{t('陪審席・{n} 席', { n: scene.seats })}</span>
        <span>{t('由名單上往下入座')}</span>
      </div>
      {scene.seats > 6 ? (
        <div className="seat-rows">
          <div className="seats back">{seatsIdx.slice(6).map(seatCell)}</div>
          <div className="seats">{seatsIdx.slice(0, 6).map(seatCell)}</div>
        </div>
      ) : (
        <div className="seats">{seatsIdx.map(seatCell)}</div>
      )}
    </section>
  );

  const tally = (
    <div className="tb-tally">
      <span>
        {t('提問', 'voirdire')}
        <b className={st.left <= 1 ? 'low' : undefined}>{st.left}</b>
        <small>/{scene.questions}</small>
      </span>
      <span>
        {t('無因迴避', 'voirdire')}
        <b className={leftStrikes <= 1 ? 'low' : undefined}>{leftStrikes}</b>
        <small>/{scene.peremptories}</small>
      </span>
      <span>
        {t('候選')}
        <b>{pool.length}</b>
      </span>
    </div>
  );
  const tabs = (
    <Tabs
      label={t('候選人')}
      value={filter}
      onPick={setFilter}
      items={[
        { id: 'all', label: t('全部 {n}', { n: scene.candidates.length }) },
        { id: 'seated', label: t('會入座的 {n}', { n: seated.length }) },
        {
          id: 'unasked',
          label: t('還沒問過 {n}', { n: pool.filter((c) => !st.asked.includes(c.id)).length }),
        },
      ]}
    />
  );
  // 有人還掛著：這裡先不是定案鈕，寫出是誰，按了回到他那張卡。
  // 他那張卡已經開著時，要按的「留下／刪掉」就在眼前：不出這顆，按了畫面不會變（#813）。
  const undecided = pending.find((id) => id !== picked?.id);
  const seatButton = undecided ? (
    <button
      className={wide ? 'secondary' : 'secondary wide undecided'}
      onClick={() => {
        setOpen(undecided);
        document
          .querySelector(`.cand[data-id="${undecided}"]`)
          ?.scrollIntoView({ block: 'nearest' });
      }}
    >
      {t('先決定{name}', { name: nameOf(undecided) })}
    </button>
  ) : (
    <CommitButton
      why={pending.length > 0 && t('先決定這一位的去留')}
      disabled={pending.length > 0 || !vd.canSeat(scene, st)}
      onClick={seatJury}
    >
      {t('就用這 {n} 位', { n: scene.seats })}
    </CommitButton>
  );

  if (wide)
    return (
      <main className="vd-screen" data-night="">
        <header className="trialbar">
          <span className="eb">
            {t(scene.act, scope)}
            {t('・')}
            {t(scene.place, scope)}
            <b>{t('陪審團遴選')}</b>
          </span>
          {tally}
        </header>
        <div className="vd">
          <div className="panel cand-list">
            <div className="panel-head">{tabs}</div>
            <div className="cand-scroll">{list}</div>
          </div>
          <div className="vd-right">
            {box}
            {profile ?? (
              <section className="panel prof empty">
                {/* 教過以後字隱藏但留著位置：空欄高度和有字時一樣，commitbar 不跳（設計師 #336）。 */}
                <span
                  className={teachList ? undefined : 'ghost'}
                  aria-hidden={!teachList || undefined}
                >
                  {t('點名單上的人看他的資料。')}
                </span>
              </section>
            )}
            <div className="commitbar">
              <p className="who">
                {t('入座：')}
                <b>
                  {/* 姓和頓號一組，不拆字；逗號後面的空格留在外面，英文照樣能換行。 */}
                  {seated.map((c, i) => (
                    <Fragment key={c.id}>
                      {i > 0 && t('、').slice(1)}
                      <span className="kw">
                        {surname(t(c.name, scope))}
                        {i < seated.length - 1 && t('、').trimEnd()}
                      </span>
                    </Fragment>
                  ))}
                </b>
                {t('　剔除的人不會回來。')}
              </p>
              {seatButton}
            </div>
          </div>
        </div>
      </main>
    );

  return (
    <Shell
      resetKey={filter}
      screen="voirdire"
      plate={<JuryCam scene={scene.id} seated={seated.map((c) => c.id)} />}
      head={
        <header className="panel-head bench">
          <p className="eyebrow">{t('陪審團遴選')}</p>
          <div className="patience">{tally}</div>
        </header>
      }
      tabs={tabs}
      foot={seatButton}
    >
      {list}
      {picked && (
        <CardSheet
          title={t('候選人 {n}／{total}', {
            n: everyone.indexOf(picked) + 1,
            total: scene.candidates.length,
          })}
          onClose={() => setOpen(null)}
        >
          {profile}
        </CardSheet>
      )}
    </Shell>
  );
}

/** 手機一排兩人：名字一行、職業一行（label 是「名・姓・職業」，職業在最後一段）。 */
/** 桌機的「姓名・職業」：短的職業整組換行，不剩最後一個字自己一行（「郵局櫃｜檯」；Issue 823）。 */
function seatLabel(label: string) {
  const [, name, job] = /^(.*・)([^・]{2,8})$/.exec(label) ?? [];
  if (!job) return nameUnits(label);
  return (
    <>
      {nameUnits(name)}
      <span className="kw">{job}</span>
    </>
  );
}

function JurorName({ label }: { label: string }) {
  const [, name, job] = /^(.*?)\s*[・·]\s*([^・·]*)$/.exec(label) ?? ['', label, ''];
  return (
    <>
      <strong>{name}</strong>
      {job && <span className="muted small">{job}</span>}
    </>
  );
}

const NONE: readonly string[] = [];

/** 「茱蒂絲・柯恩」→「柯恩」；英文取最後一個字。 */
const surname = (name: string) =>
  name
    .split(/[・·\s]+/)
    .filter(Boolean)
    .pop() ?? name;
