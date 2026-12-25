import { curly, straight } from '../i18n/curly';
import { canCut, type Card } from './court/subtitleSplit';

/**
 * 底圖字幕的英文人工斷點（設計師 #296 字幕模式第二版）：字幕業的做法，不讓程式猜英文句子結構。
 * 凡是在任何寬度、字級下會分成兩張以上的英文句，都在這裡標（單元測試 plateCards.test.ts 擋：沒標就紅）。
 * 記號和法庭的 judgeBreaks.ts（#290）同一套，標記取代原本的空白，字串本身不帶記號：
 *   |  分張點，第一優先（先只用這些；整句每一段都放得進兩行就夠了）
 *   ¦  分張點，第二優先（第一優先用完還有段放不進兩行，才再加這些）
 *   ‖  分張點，第三優先（只給最窄的手機加大字級：前兩級都用上還放不進兩行，才再加這些）
 *   /  只換行（不分張）
 *   ~  勉強的換行點（只有 / 與分張點都放不進才用）
 * 沒有用到的分張點，在合成一張時當換行點用。
 * 設計師表裡的 ▏ ＝ |、▎ ＝ ¦、／ ＝ /。
 * #290 合併以後，這裡的解析器（parseMarked／plainOf／markedFor）和 judgeBreaks.ts 的是同一份：改成共用一個，兩張斷點表各留各的。
 */
export const PLATE_BREAKS: readonly string[] = [
  // ── 第三天辯方證人候場 09:00（defense-*-ep1，法庭外走廊、羈押室）──
  'On the bench/outside the courtroom,|Ellen Brooks/has the autopsy report¦open in her hands,|turning it/page by page.',
  'If she narrows/the window,|the jury/will believe it.',
  'Priya Nair waits/outside the courtroom,|a laptop held/against her chest.',
  'Omar Hassan waits/outside the courtroom|in a shirt ironed/a little too hard,|nodding at everyone/who walks by.',
  "In the courtroom's/holding cell,|Ethan undoes/his collar button,|then does it/up again.",
  // ── 撤回起訴 隔天 09:00（epilogue-dismissal，設計師 PR 746）：這句不在稱呼後面停 ──
  'Ethan sits at/the defense table,|not leaning back.',
  'Your Honor,~the prosecution‖moves to dismiss|the charges against/Ethan Shaw.',
  'Granted.|The case/is dismissed.',
  'In the back row/of the gallery,|two officers/get to their feet.',
  'Rachel Adler/buttons her jacket|before she rises.',
  'She passes/the defense table|without looking/at anyone.',
  // ── 結辯進場（closing，PR 787）──
  'The judge announces:|the defense rests.',
  'Members/of the jury,¦after closing/arguments|you will retire/to deliberate.',
  'The prosecution/must prove its case¦beyond/a reasonable doubt,|and the defendant/has the right‖not to testify.',
  'You may draw/no inference|of guilt/from his silence.',
  'The prosecution/must prove its case|beyond/a reasonable doubt.',
  'The defendant/chose to testify.',
  "Weigh his testimony|like any/other witness's.",
  'Twelve people|are not one/kind of person.',
  'The last thing/you say goes|into the jury room/with them.',
  "I'm not going/to tell them|Ethan/is a good man.",
  "I'm going/to show them|another way/it/could have happened.",
  // ── 尾聲父親來電（epilogue-call）──
  "On Pier Nine,|I wasn't/the only one/who signed.",
  // ── 宣判之後逐句演的結局（closing 的 verdicts／endings，#596）──
  '"On the first/count, we find|the defendant/guilty."',
  '"On the first count,|we find/the defendant/not guilty."',
  '"Your Honor,|we are unable/to reach¦a unanimous/verdict."',
  '"Your Honor,|we are unable/to reach¦the required/number of votes."',
  '"We find|the defendant/liable."',
  '"We find|the defendant/liable.',
  '"We find|the defendant/not liable."',
  'And on punitive/damages,|we find/for the plaintiff."',
  'The deceased/bears a share|of the fault/for his own harm,|in the proportion/set out¦on the verdict/form."',
  'Ethan looks at/the empty chair|beside/the witness stand,|not at Lucas.',
  'Ethan puts/his hands|behind his back/himself.',
  'The judge declares/a mistrial|and sets a date/for retrial.',
  'Ethan is released/on bail|and signs his name/three times|in front of/the clerk.',
  'Prosecutor Morrow/sits looking¦at her file|for a long time/without moving.',
  'Three days later,|prosecutors send/a one-page notice:|the case/will not be retried.',
  '(Phone) The watch,|the chat logs.',
  'Twelve different/people|would see/the same thing.',
  'Rachel Adler drags/the folders¦on her computer|into the trash,/one by one,|then empties it.',
  `The plaintiff's/burden|is "more likely/than not,"|not beyond/a reasonable doubt.`,
  'If you find/the deceased|was also at fault,|write/the percentage¦on the verdict/form.',
  'Okafor read/the screenshot|aloud/in his closing.',
  'In his closing,|Okafor read/the screenshot aloud.',
  '"Nobody gets/kicked offline|in peak season."',
  'He read it twice,|the second time/very slowly.',
  "…Handing it over|was the right thing,/wasn't it?",
  "(On the phone)|You didn't/hide it. Good.",
  'Now go explain/to Arthur|why not hiding it|costs twice/as much.',
  'A former operations/staffer|handed it/to the plaintiff|two days/before trial.',
  '(Phone) Our client|just paid a sum|he never had/to pay.',
  'Your name/will come up|at the next/budget meeting.',
  'On the courthouse/steps,|Marisol Vega stands/on the bottom step|and watches/Lucas come out.',
  'I told you,|we did more/than the law asks.',
  'In the hallway,|Okafor slides/the screenshot|back into/his file.',
  '(Text) You told/a courtroom|our system/was flawed,|and then/you won.',
  "I'm just not sure|which way/I want them to.",
  "It isn't on/the verdict form,|but you said it.",
  'Logan signs/for the verdict|on his behalf.',
  'Marisol puts/the phone¦with the cracked/corner|back in her bag|and follows Okafor/out of the courtroom.',
  'In the hallway,|Okafor hands Lucas/a business card.',
  // ── 檢察署認罪協商 15:30（plea-morrow，#447 底圖）──
  'I have a witness,|a jacket with blood on it,|and two days/of him running.',
  'The surer I am,|the heavier/the terms.',
  'And I know|your disclosure list/by heart.',
  "If it's not on there,|don't bluff me/with it.",
  // ── 看守所視訊會見（meet-ethan 開場）──
  'At the station,|the harder/they pushed,|the less/I could say.',
  "By the end|I couldn't get/a word out.",
  // ── 會議室 B 錄取 10:00（depo-rachel 開場，#447 底圖）──
  'Calder is one of the few states|that let the defense/take depositions¦in a criminal case.',
  'If she changes one word/at trial,|you beat her/with the transcript.',
  "But every question/tells the other side|where you're digging.",
  "Hit a nerve|and they'll have it/patched before trial.",
  'Save the real weapons|for the courtroom.',
  'Twelve questions,|running cover/for the thirteenth.',
  // ── 設計師 #296 字幕模式第二版（83b3c40）的斷點，照無襯線 500（Plex Sans）的實測字寬重排 ──
  // 最窄手機（360 加 150%、320 加 125／150%）：「of the sentencing courtroom」一行放不下，整句兩行也放不下。
  // 不在 the 後面勉強換行（行尾不留虛詞，設計師 v93 第二道關卡 #322 審查），改在 door 後面分張：「The side door」｜「of the sentencing courtroom」。
  // 這一張在最窄手機也放不下一行，只能排成「of the sentencing ⏎ courtroom」：行尾不留虛詞就沒有別的排法
  //（「of the ⏎ sentencing courtroom」行尾是 the）。設計師 #322 審查接受：第二行只剩一個名詞可以，不要再拆成四張。
  // 第三張「leads ⏎ to the holding cells.」同理（「leads to ⏎ the…」「leads to the ⏎ holding…」行尾都是虛詞）。
  'The side door‖of the sentencing courtroom|leads/to the holding cells.',
  'Halfway down he stops|and looks back/at Lucas.',
  "And it has to stand|on the arguments/you've actually got.",
  "His hands are cuffed/in front of him;|he can't offer one.",
  'At the door¦the bailiff/pauses long enough|for Ethan/to look back.',
  "On the courthouse/steps,|Ethan's sister/is waiting for him.",
  'Change the story/halfway|and all they remember¦is that/you changed it.',
  // ── 冷開場 22:49（31 樓）：體驗評測 v93 關卡 2 重標，最窄 320 寬加 150% 也照這裡斷 ──
  // 「Nothing.」接在前一句後面同一個單位（subCards.ts unitsOf），不併進下一句。
  'Voss is on the carpet‖beside his desk.',
  'Ethan kneels and feels for a pulse¦at the neck. Nothing.',
  'When he stands,‖there is blood on his cuff¦and a crystal trophy in his hand.',
  // ── 冷開場 23:14（港邊公車亭）──
  // 一整句：桌機一行、手機兩行就放得下，不分張（設計師 #330 審查 3：一句一張）；只有真的超過兩行才在 ¦ 分。
  // 兩行時在子句 "up," 後面換行，不在 looking 後面（設計師 #330 複審）。
  "He opens the chat,¦looking for Voss's message.",
  // ── 片尾 父親來電 23:52（epilogue-call，Issue 596 接上底圖）──
  'Caller ID: State Prison,|inmate/collect call.',
  'The call timer|on the screen/stops at 00:47.',
  // ── #447 第二集接上底圖：海爾辦公室（hale-civil，民事的舉證門檻）──
  'In a criminal case,|you make the jury doubt.',
  'In a civil case,|the other side only has to/make them think¦it\'s "more likely than not."',
  "And this time|you're the one/standing on the line.",
  // ── #447 第二集影印室（倫理結局三版）──
  'Mr. Grey,/you let him/say it again|in front of the jury.',
  'I was in the gallery,|watching the court reporter type.',
  'He said it steadier/on the stand|than he did/at the deposition.',
  "You went over it|with him,/didn't you?",
  'Logan says you could have had him|say that line again/on the stand.',
  // 第一集尾聲：會議室 A 一的評語（#447）
  'You fought this one|cleaner/than I expected.',
  'The prosecution/folded|on its own.',
  'Guilty.~I told you:|not many lose¦and still/go back to dig.',
  "Twelve people|couldn't agree.",
  'Next month|you fight/it again.',
  "Calder Logistics' general counsel|called this morning.",
  // ── #447 第一集尾聲（一週後抹黑、兩週後的信、牛皮紙信封）──
  "If you can't find any,|it's not your fault.",
  'Someone digs up|her social media accounts.',
  'Someone posts|the address of her rental.',
  "The top story|in the news app/isn't Ethan.",
  'Calder Logistics issues|a statement/two lines long.',
  'On the desk,|a manila envelope/with no sender.',
  '(Letter) Lucas,/lights go out|at ten here.',
  "(Note) What Mr. Voss/was writing that night|wasn't a termination letter.",
  'The last line:|"On Monday/I\'m telling them everything¦about Pier Nine."',
  "(Letter) My sister says|you're still looking/for grounds to appeal.",
  'Garage Records Reveal/Her Movements|the Night of the Murder."',
  'It\'s Sophie:|"Calder Logistics Assistant¦Lied Under Oath?',
  '(Looks up after two pages)|This is a confidential/client file.',
  'Lucas puts/the envelope¦in the bottom drawer|and locks it.',
  '(Text) Sophie asked me|to leave an envelope/on your desk.',
  'Sophie asked me|to leave an envelope/on your desk.',
  'In the pile of mail|there is a letter/from the state prison.',
  'The handwriting on the envelope|presses hard/into the paper.',
  'Hale reads the draft|and says nothing/for a long time.',
  "(Text) That night in her car,|she was handing me/Voss's calendar.",
  'Inside, a photocopy/of an email draft:|from Grant Voss,/to someone¦listed only as V.,/status: unsent.',
  "Lucas slips the letter/into Ethan's file|and adds one word¦to the label/in pencil: Appeal.",
  "They want to know|if you'll dig this deep¦next time too.",
  "This firm is not|the public defender's office.",
  'She leaves the conference room|without waiting¦for Lucas to answer.',
  'They asked me to thank you|for withdrawing that subpoena.',
  'This time,|you remembered that.',
  'You saved him a trial,|and you saved the firm/sixteen hours.',
  'They want to know|whether your subpoena¦is still sitting/on their audit log.',
  // 第二集尾聲：影印室，戴文和那張銷毀令（#447）
  'Devon lays/an old document‖on the scanner|and zooms to four/hundred percent.',
  'The attachment|to the records/retention policy.',
  '"Pier Nine warehouse/maintenance record¦backups: destroyed/per policy."',
  "The approver's signature…|I zoomed in.",
  // 第一集第一幕：港灣大道一號大廳 週一 08:00（#447）
  'The brass plate/behind reception|reads "Whitlock & Hale."',
  'The paint under "Hale"|is newer/than the rest.',
  'Four years/as a public defender,|two hundred-some cases.',
  'I brought you here|because you can/take a loss.',
  'This floor is full of people|who are good/at losing.',
  'The ones who lose|and still go back¦and dig/to the bottom?',
  'Our largest client,/Calder Logistics,|had an incident/over the weekend.',
  'For the time being,|be careful/how you mention them¦outside this office.',
  'Their CFO died|in his office/Friday night.',
  'The police|picked someone up/yesterday.',
  'Your office is‖at the end/of the hall,|the one/next to the copier.',
  "Yes.|It doesn't open.",
  '09:40.|The desk phone/lights up.',
  'Caller ID:|Calder Harbor¦Detention Center.',
  // ── #447 盧卡斯的辦公室 09:40（jail-call，看守所打來的電話）──
  'You have a call|from the Calder‖Harbor/Detention Center.',
  'Four years ago…|you were/my public defender.',
  'Yours is the only number|I know by heart.',
  "Ethan,/what's going on?",
  'I swear,|he told me/to come up.',
  '…A little after ten-thirty,|he messaged me,/told me to—',
  'Wait.|This line is recorded.',
  'In the police car|they kept asking/and asking…|so I said,¦I just wanted/him to stop.',
  // ── #447 海爾的辦公室 15:20（take-case，接案）──
  'You want/Calder Logistics|to sign off/on you defending¦the man/who killed their CFO.',
  'Twenty-four/for investigation,|sixteen/for pretrial.',
  'One hour over,|you explain it/in my office.',
  "He needs to know|the firm defending him/takes Calder's money.",
  'Logan is taking it|to the detention center/this afternoon.',
  "16:05. The DA's office|delivers three boxes/of discovery.",
  "On the side of each,|the prosecutor's name:/Catherine Morrow.",
  'On top:|the police report.',
  'Attachment 2,|scene photographs,/forty-eight of them.',
  // ── #447 看守所會見室 16:30（ethan-testify，要不要作證）──
  "The second/you're up there,|Morrow gets to ask/about four years ago.",
  'Okay. But before/you take the stand,|you hear/the ugliest questions/first.',
  'The jury needs|the evidence,/not you.',
  // ── #447 第三法庭外走廊 隔天 09:20（epilogue-dismissed，撤回起訴）──
  'In the hallway,/Prosecutor Morrow,¦file tucked/under her arm,|stops in front/of the elevator.',
  'Two days/before the murder,|your client reported/a fake account¦on the books.',
  'That Monday,|Voss was going¦to tell/federal prosecutors|all about/those books.',
  'Next time,|call me sooner.',
  'Hale comes/down the hallway|from the other end.',
  // ── #741 羈押室 週一 17:20（offer-refused，伊森拒絕條件）──
  "Negligent homicide,|five years' probation.",
  'Plead guilty/and you|go home tomorrow.',
  "Tomorrow.|…But I'd have/to say I did it.",
  "Okay.|I'll go/tell her.",
  // ── #447 量刑庭 10:00（epilogue-deal-*）：罪名一張、刑期一張；冒號後先分張 ──
  'The judge accepts the plea:|murder/in the second degree,/fifteen years.',
  // 最窄手機（268 px、25.5 px 字）「voluntary manslaughter,」一行放不下，罪名只好跨張；寬一點的螢幕一張兩行。
  'The judge accepts/the plea:/voluntary¦manslaughter,/eight years.',
  'The judge accepts the plea:|negligent homicide,/three years.',
  "The judge accepts the plea:|negligent homicide,/five years' probation.",
  'Sentence is pronounced‖in open court,|and the bailiff/takes him back¦to the detention center‖to await transfer.',
];

/**
 * 勉強的換行點（~）用到的組合：只有最窄的手機（卡內寬 296px 加 150%、268px 加 125／150%），每一個都要設計師確認（#290 同一個規矩）。
 * 單元測試釘住這份清單；多一處都要再給設計師看。
 */
export const WEAK_USED: readonly string[] = [
  // 原本 S6 側門那句在最窄的手機用「of the~sentencing」，行尾留 the，設計師 #322 審查不准；改在 door 後面分張，現在沒有地方用到。
];

/**
 * 行尾不留虛詞（設計師 v93 第二道關卡 #322 審查）：手標的換行點、分張點用上以後，前一行最後一個字是冠詞或介系詞，就不採用這個點，
 * 改找下一個合法的點。只看這張清單；that、and 這類連接詞另有規則（canCut）。
 */
export const LINE_END_BANNED = new Set('a an the of to in on at for with by from'.split(' '));
export const endsBanned = (line: string) => {
  const last = line.trim().split(/\s+/).pop() ?? '';
  // 句號、問號、驚嘆號收尾的是句子的最後一個字（"Ethan doesn't get on."），不是懸在行尾的虛詞。
  if (/[.!?…—]["'”’)]*$/.test(last)) return false;
  return LINE_END_BANNED.has(last.toLowerCase().replace(/[^a-z']/g, ''));
};

export type MarkKind = '1' | '2' | '3' | 'L' | 'W';

export interface Marked {
  words: string[];
  /** kinds[b]：第 b 個字前面的標記（沒有就是空字串）。 */
  kinds: ('' | MarkKind)[];
}

const key = (t: string) => straight(t).replace(/\s+/g, ' ').trim();

export function parseMarked(src: string): Marked {
  const words: string[] = [];
  const kinds: ('' | MarkKind)[] = [];
  let kind: '' | MarkKind = '';
  for (const tok of src.split(/([|¦‖/~ ])/)) {
    if (tok === '|') kind = '1';
    else if (tok === '¦') kind = '2';
    else if (tok === '‖') kind = '3';
    else if (tok === '/') kind = 'L';
    else if (tok === '~') kind = 'W';
    else if (tok === ' ' || tok === '') continue;
    else {
      words.push(tok);
      kinds.push(words.length > 1 ? kind : '');
      kind = '';
    }
  }
  return { words, kinds };
}

export const plainOf = (m: Marked) => m.words.join(' ');

// 畫面上印的是這裡的字，不是傳進來的句子，所以也要換成彎引號（表裡照原始檔寫直的）。
const shown = (m: Marked): Marked => ({ ...m, words: m.words.map(curly) });
const BY_TEXT = new Map(
  PLATE_BREAKS.map(parseMarked).map((m) => [key(plainOf(m)), shown(m)] as const),
);

/** 這一句的標記（比對時不分直彎引號、空白）；沒標回傳 undefined。 */
export const markedFor = (sentence: string) => BY_TEXT.get(key(sentence));

type Measure = ((t: string) => number) | undefined;
export const widthOf = (t: string, measure: Measure) => (measure ? measure(t) : t.length * 0.6);

/**
 * 沒有標換行點的一張卡排成一行或兩行：放得下一行就一行；不然只在合片語規則的地方換行（冠詞、介系詞、稱謂後面不換），
 * 兩半都不比框寬（不放寬），取兩半最勻的，一個字的行排在最後（沒有別的選擇才用）。排不進兩行回傳 null。
 */
const PHRASE_START = new Set(
  'and but or so because when while if which who that in on at to of from for with by into onto beside under over about through between after before'.split(
    ' ',
  ),
);

export function twoLines(ws: string[], em: number, measure: Measure): string[] | null {
  const wd = (a: number, b: number) => widthOf(ws.slice(a, b).join(' '), measure);
  const n = ws.length;
  if (wd(0, n) <= em) return [ws.join(' ')];
  let best = -1;
  let score = Infinity;
  for (let c = 1; c < n; c++) {
    if (!canCut(ws, c)) continue;
    const l = wd(0, c);
    const r = wd(c, n);
    if (l > em || r > em) continue;
    // 切在介系詞、連接詞前面（片語的開頭）優先：差 0.15 行寬以內就選它，不切開「a crystal／trophy」這種名詞片語。
    const lead = PHRASE_START.has(ws[c].toLowerCase().replace(/[^a-z']/g, '')) ? 0.15 * em : 0;
    const sc = Math.abs(l - r) - lead + (c === 1 || n - c === 1 ? 1000 : 0);
    if (sc < score) {
      best = c;
      score = sc;
    }
  }
  return best < 0 ? null : [ws.slice(0, best).join(' '), ws.slice(best).join(' ')];
}

/** 照標的排一句：整句兩行放得下就一張；不然先只用第一優先的分張點，每一段都放得進兩行就夠；不夠才加第二優先。標的放不進回傳 null。 */
export function markedCards(m: Marked, em: number, measure: Measure): Card[] | null {
  const { words, kinds } = m;
  const text = (a: number, b: number) => words.slice(a, b).join(' ');
  const wd = (a: number, b: number) => widthOf(text(a, b), measure);
  // 一張（字範圍 [a,b)）排成一行或兩行：整張一行放得下就不換行；不然在標的位置換行（/ 先，分張點次之，~ 最後），取兩半最勻的；
  // 標的位置都放不進，才用片語規則（lineBreaks）排，而且每一行都不能比框寬。
  const layout = (a: number, b: number, groups = [['L'], ['1', '2', '3'], ['W']], loose = true) => {
    if (wd(a, b) <= em) return [text(a, b)];
    for (const group of groups) {
      let best = -1;
      let gap = Infinity;
      for (let c = a + 1; c < b; c++) {
        if (!kinds[c] || !group.includes(kinds[c])) continue;
        if (endsBanned(words[c - 1])) continue;
        const l = wd(a, c);
        const r = wd(c, b);
        if (l > em || r > em) continue;
        if (Math.abs(l - r) < gap) {
          best = c;
          gap = Math.abs(l - r);
        }
      }
      if (best >= 0) return [text(a, best), text(best, b)];
    }
    return loose ? twoLines(words.slice(a, b), em, measure) : null;
  };
  // 整句兩行放得下就一張放完，不在逗號停下來等玩家按繼續（設計師 PR 659）；換行先挑分張點，那是子句的界線。
  const one = layout(0, words.length, [['1', '2', '3'], ['L']], false);
  if (one) return [{ text: one.join(' '), from: 0, ...(one.length > 1 ? { lines: one } : {}) }];
  for (const cutKinds of [['1'], ['1', '2'], ['1', '2', '3']]) {
    const cuts = [0];
    for (let c = 1; c < words.length; c++)
      if (kinds[c] && cutKinds.includes(kinds[c])) cuts.push(c);
    cuts.push(words.length);
    const cards: Card[] = [];
    let at = 0;
    for (let i = 0; i + 1 < cuts.length; i++) {
      const lines = layout(cuts[i], cuts[i + 1]);
      if (!lines) break;
      const t = lines.join(' ');
      cards.push({ text: t, from: at, ...(lines.length > 1 ? { lines } : {}) });
      at += t.length + 1;
    }
    if (cards.length === cuts.length - 1) return cards;
  }
  return null;
}
