import { type ReactNode, useEffect, useLayoutEffect, useState } from 'react';
import { episodeMeta, isEpisodeId, loadEpisode } from '../content';
import { batesAt, ownBates, totalPages } from '../engine/bates';
import {
  END_TITLE,
  atEpisodeEnd,
  branchContext,
  caseClosed,
  episodeOf,
  followingEpisode,
  sceneOf,
  useEpisode,
} from '../engine/game';
import { matches } from '../engine/episode/branch';
import type { DialogueScene, Scene } from '../engine/episode/schema';
import { useSettings } from '../engine/settings';
import { speakerCam } from './court/speakerCam';
import { Dialogue } from './Dialogue';
import { GameMenu } from './GameMenu';
import {
  Closing,
  Courtroom,
  Defense,
  Deposition,
  Desk,
  Interview,
  Negotiation,
  Opening,
  preloadScenes,
  Theory,
  VoirDire,
} from './lazyScenes';
import { ActCard, PlaceBeat, Recap, splitHeadline, splitSlate } from './ActCard';
import { introOn, TitleIntro } from './TitleIntro';
import { Announcer } from './Marks';
import { Phone } from './Phone';
import { ScenePhotos } from './ScenePhotos';
import { PlateHost, useScenePlate, useShown } from './scenePlate';
import { useT } from '../i18n';
import { SceneScope } from './lang';
import { useUiScale } from './stageScale';
import { prose } from './prose';
import { useShallow } from 'zustand/react/shallow';

/** 不畫東西：審判前一場演著時，把審判第一個機位的圖預熱。 */
function WarmCourt({ id, patience }: { id: string; patience: number }) {
  useEffect(() => {
    // 法庭的程式也是延遲載入：先把它載進來，再照原本的規則預熱圖（也順便讓下一場不用等程式）。
    let live = true;
    void import('./court/CourtCamera').then((m) => live && m.warmCourt(id, patience));
    return () => {
      live = false;
    };
  }, [id, patience]);
  return null;
}

/** 不畫東西：地點字卡演著時，把這一場（用法庭機位演的對話）要切的機位先解碼好，開頭那幾句的排前面。 */
function WarmCams({ scene }: { scene: DialogueScene }) {
  useEffect(() => {
    const { court } = scene;
    if (!court) return;
    let live = true;
    const cams = scene.steps.flatMap((s) =>
      s.do === 'say' ? [speakerCam(s.who, court.witness, s.cam)] : [],
    );
    void import('./court/CourtCamera').then((m) => live && m.warmCams(court.slot, cams));
    return () => {
      live = false;
    };
  }, [scene]);
  return null;
}

/** 不畫東西：後面幾場有底圖時，趁現在把圖載好解碼，進場不等。 */
function WarmPlate({ episode, scene }: { episode: string; scene: Scene }) {
  useShown(useScenePlate(episode, scene));
  return null;
}

/**
 * 一局遊戲的畫面：照進度挑這一場的元件。和標題畫面分開打包（lazyScenes.tsx 的 Play），
 * 第一次打開網頁只載標題要的程式；標題畫完就在背景把這一包載好（Title.tsx）。
 */
export function Play() {
  useUiScale();
  const { progress, loadId, advance, toTitle, nextEpisode } = useEpisode(
    useShallow((s) => ({
      progress: s.progress,
      loadId: s.loadId,
      advance: s.advance,
      toTitle: s.toTitle,
      nextEpisode: s.nextEpisode,
    })),
  );
  const t = useT();
  // 定場演過的那一場（換地點的場景先放一格場記，再掛介面）。
  const [framed, setFramed] = useState<string>();
  // 後面的場景趁閒下來先載（Issue #388 P3）。
  useEffect(preloadScenes, []);
  // 下一集的劇本在這一集進行中就先載（#388），集尾按「繼續第 n 集」時不必等。
  const following = followingEpisode(progress);
  useEffect(() => {
    if (isEpisodeId(following)) loadEpisode(following).catch(() => undefined);
  }, [following]);
  // 走到集尾就記下這一集打完了：下一集才會出現在新遊戲清單裡（#442）。
  const ended = atEpisodeEnd(progress);
  useEffect(() => {
    if (!ended) return;
    const { cleared, set } = useSettings.getState();
    if (!cleared[progress.episode]) set({ cleared: { ...cleared, [progress.episode]: true } });
  }, [ended, progress.episode]);

  const scene = sceneOf(progress);
  const ep = episodeOf(progress);
  // 集尾卡（這一集最後一場是卡）：跑完進場、停 2.5 秒後不切場，選項出現在卡下。
  const last = scene?.type === 'card' && progress.scene === ep.scenes.length - 1;
  const next = scene && !last ? null : followingEpisode(progress);
  // 幕卡（設定集 11.3）：片頭卡的集名寫在第一行；同一幕的第二張卡是日卡；集尾也是同一個版型。
  const card = scene?.type === 'card' ? scene : null;
  const opening = card?.act === '片頭';
  const prevCard = ep.scenes
    .slice(0, progress.scene)
    .reverse()
    .find((x) => x.type === 'card');
  const day = !!card && prevCard?.type === 'card' && prevCard.act === card.act;
  // 集尾（最後一場的卡、或是演完最後一場）：幕序＝第 n 集、標題＝待續，兩集同一個版型（設計師 #225）。
  const ending = !scene || last;
  const headline = ending
    ? {
        kicker: t('第 {n} 集', { n: ep.number }),
        title: card ? t(card.title, card.id) : t(END_TITLE),
      }
    : card
      ? splitHeadline(
          opening ? t(card.lines[0], card.id) : t(card.title, card.id),
          day ? 'day' : 'act',
        )
      : { kicker: '', title: '' };
  // 場記：這張卡之後第一個有地點的場景；後面沒有就用前面最後一個。
  const placed = (list: typeof ep.scenes) =>
    list.find((x): x is typeof x & { place: string; rig?: string } => 'place' in x && !!x.place);
  const at = progress.scene;
  const where = card
    ? (placed(ep.scenes.slice(at + 1)) ?? placed(ep.scenes.slice(0, at).reverse()))
    : !scene
      ? // 集尾：場記只讀最後一場自己的地點與時間；最後一場沒寫地點就空著，不去借前一場的（錯的時間比沒有更糟）。
        placed(ep.scenes.slice(-1))
      : placed(ep.scenes.slice().reverse());
  // 燈組：法庭的日卡寫了當天那一組就讀卡的（下一場可能是另一天），否則讀那一場自己的。
  // 下一場是辦公桌：寫桌子在哪裡（回報那一格的地點，不寫時刻），不跳去寫桌子之後的那一場（Issue 772）。
  const coming = card ? ep.scenes[at + 1] : undefined;
  const desk = coming?.type === 'desk' && coming.goalAt ? coming : undefined;
  const slate = desk?.goalAt
    ? { raw: desk.goalAt.place, text: splitSlate(t(desk.goalAt.place, desk.id))[0] }
    : where && {
        raw: where.place,
        text: t(where.place, where.id),
        rig: card?.rig ?? where.rig,
      };
  // 下一場確定是審判（緊接著、沒有 when、案子沒結）：現在這一場演著的時候就把審判第一個機位的圖解碼好，進場零等待。
  const upcoming = ep.scenes[at + 1];
  const warmFor =
    !!scene &&
    upcoming?.type === 'trial' &&
    !('when' in upcoming && upcoming.when) &&
    !caseClosed(progress)
      ? upcoming
      : null;
  // 後面三場裡有底圖、而且現在的分支會走到的：先載。
  const ahead = ep.scenes
    .slice(at + 1, at + 4)
    .filter((x) => !('when' in x && x.when) || matches(x.when, branchContext(progress)));
  // 地點字卡：換了地點、前一場又不是幕卡（幕卡自己有場記）時，左下一行場記。
  const here = scene && 'place' in scene && scene.place ? scene.place : '';
  const hereRig = scene && 'rig' in scene ? scene.rig : undefined;
  // 前一場只算這條分支真的會走過的（量刑庭四種結局排在一起：第二種以後的前一場是別的結局，地點一樣，字卡就不出來）。
  const walked = ep.scenes
    .slice(0, at)
    .filter((x) => !('when' in x && x.when) || matches(x.when, branchContext(progress)));
  const before = walked[walked.length - 1];
  const moved = !!here && before?.type !== 'card' && placed(walked.reverse())?.place !== here;
  // 集尾那一頁就是這集的最後一頁，「本集共製作 N 頁」讀同一個數字。
  // 換了地點：場記先占一格鏡頭，演完才掛這一場的介面（只在場景開頭；讀檔回到中途不重演）。
  // 監獄來電自己有一秒全黑，場記寫在來電那一格上（CallScreen.tsx）。
  const call = scene?.type === 'dialogue' && !!scene.call;
  // 開庭的畫面（和法院裡的對話）用原本的黑體，其他地方用設計系統的字體（styles.css 的 [data-court]）。
  useCourtFont(atCourt(scene));
  const beat = !!scene && !call && moved && progress.step === 0 && framed !== scene.id;
  const page = ending ? ownBates(ep.number, totalPages(ep)) : batesAt(ep, at);

  return (
    <SceneScope.Provider value={scene?.id}>
      <Announcer />
      <PlateHost />
      {ahead.map((x) => (
        <WarmPlate key={x.id} episode={progress.episode} scene={x} />
      ))}
      {warmFor && <WarmCourt key={warmFor.id} id={warmFor.id} patience={warmFor.patience} />}
      {beat && scene.type === 'dialogue' && scene.court && <WarmCams scene={scene} />}
      <GameMenu />
      {beat && scene && (
        <PlaceBeat
          key={scene.id}
          id={scene.id}
          episode={progress.episode}
          place={{ raw: here, text: t(here, scene.id), rig: hereRig }}
          onDone={() => setFramed(scene.id)}
        />
      )}
      {!beat && scene?.type === 'phone' && <Phone key={`${loadId}:${scene.id}`} scene={scene} />}
      {!beat &&
        scene?.type === 'dialogue' &&
        (scene.photos && progress.step >= scene.steps.length ? (
          <ScenePhotos key={`${loadId}:${scene.id}`} photos={scene.photos} onNext={advance} />
        ) : (
          <Dialogue key={`${loadId}:${scene.id}`} scene={scene} />
        ))}
      {!beat && scene?.type === 'interview' && (
        <Interview key={`${loadId}:${scene.id}`} scene={scene} />
      )}
      {!beat && scene?.type === 'desk' && <Desk key={`${loadId}:${scene.id}`} scene={scene} />}
      {!beat && scene?.type === 'trial' && (
        <Courtroom key={`${loadId}:${scene.id}`} scene={scene} />
      )}
      {!beat && scene?.type === 'deposition' && (
        <Deposition key={`${loadId}:${scene.id}`} scene={scene} />
      )}
      {!beat && scene?.type === 'negotiation' && (
        <Negotiation key={`${loadId}:${scene.id}`} scene={scene} />
      )}
      {!beat && scene?.type === 'voirdire' && (
        <VoirDire key={`${loadId}:${scene.id}`} scene={scene} />
      )}
      {!beat && scene?.type === 'defense' && (
        <Defense key={`${loadId}:${scene.id}`} scene={scene} />
      )}
      {!beat && scene?.type === 'theory' && <Theory key={`${loadId}:${scene.id}`} scene={scene} />}
      {!beat && scene?.type === 'opening' && (
        <Opening key={`${loadId}:${scene.id}`} scene={scene} />
      )}
      {!beat && scene?.type === 'closing' && (
        <Closing key={`${loadId}:${scene.id}`} scene={scene} />
      )}
      {scene?.type === 'card' && !last && progress.step === 0 && (
        <IntroThen key={scene.id} episode={opening ? progress.episode : null}>
          <ActCard headline={headline} place={slate} bates={page} onDone={advance} />
        </IntroThen>
      )}
      {(!scene || last) && (
        <ActCard
          key={scene?.id ?? 'end'}
          headline={headline}
          place={slate}
          bates={page}
          total={totalPages(ep)}
          lines={!last && <Recap />}
        >
          {/* 集尾卡的那一句（「第 1 集到此結束。」）沒有下一場可以放，和選項一起出現在卡下。 */}
          {last &&
            card?.lines.map((l) => (
              <p key={l} className="narration">
                {prose(t(l, card?.id))}
              </p>
            ))}
          <div className="stack">
            {next && (
              <button
                className="primary"
                onClick={() => {
                  if (last) advance();
                  nextEpisode();
                }}
              >
                {t('繼續第 {n} 集', { n: isEpisodeId(next) ? episodeMeta[next].number : next })}
              </button>
            )}
            <button
              className={next ? '' : 'primary'}
              onClick={() => {
                if (last) advance();
                toTitle();
              }}
            >
              {t('回標題')}
            </button>
          </div>
        </ActCard>
      )}
    </SceneScope.Provider>
  );
}

/**
 * 片頭（設定集 11.1）：「片頭」那張卡先播 38 秒的片頭，播完（或跳過）才是集名卡。
 * 跟著卡掛載：離開這張卡再回來（新遊戲從頭開始）就再播一次。
 */
function IntroThen({ episode, children }: { episode: string | null; children: ReactNode }) {
  // 開關預設關（佔位圖不進玩家版）：關的時候和 main 一樣，直接是幕卡。
  const [played, setPlayed] = useState(() => !introOn());
  if (episode && !played) return <TitleIntro episode={episode} onDone={() => setPlayed(true)} />;
  return children;
}

const COURT = ['voirdire', 'opening', 'trial', 'defense', 'closing'];
const atCourt = (scene?: Scene | null) =>
  !!scene &&
  (COURT.includes(scene.type) || ('place' in scene && /法院|法庭/.test(String(scene.place ?? ''))));

function useCourtFont(on: boolean) {
  useLayoutEffect(() => {
    document.documentElement.toggleAttribute('data-court', on);
    return () => document.documentElement.removeAttribute('data-court');
  }, [on]);
}
