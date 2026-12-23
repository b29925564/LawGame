import { useEffect } from 'react';
import { useEpisode } from '../engine/game';
import { useSettings } from '../engine/settings';
import { useT } from '../i18n';
import { fitUnits, watchUnits } from './fitUnits';
import { useDocumentLang } from './lang';
import { Play, Prototype, usePlayReady } from './lazyScenes';
import { clearMenu } from './menuClear';
import { Title } from './Title';

export function App() {
  const mode = useEpisode((s) => s.mode);
  const toTitle = useEpisode((s) => s.toTitle);
  const textScale = useSettings((s) => s.textScale);
  const t = useT();
  useDocumentLang();
  useEffect(() => {
    document.documentElement.style.setProperty('--text-scale', String(textScale));
    clearMenu(fitUnits);
  }, [textScale]);
  useEffect(() => watchUnits(), []);
  const ready = usePlayReady(mode === 'play');

  if (mode === 'title' || (mode === 'play' && !ready)) return <Title />;
  if (mode === 'proto')
    return (
      <>
        <button className="link back" onClick={toTitle}>
          ← {t('回標題')}
        </button>
        <Prototype />
      </>
    );
  return <Play />;
}
