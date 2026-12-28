import { useEffect, useLayoutEffect, useRef, useState } from 'preact/hooks';
import { createPortal } from 'preact/compat';
import { socket } from './capture';
import { PaneGrid } from './Columns';
import type { Guide } from './guide';

type PiP = { requestWindow(size: { width: number; height: number }): Promise<Window> };
export const pip = (window as Window & { documentPictureInPicture?: PiP }).documentPictureInPicture;

export function useOverlay(report: (error: string) => void) {
  const [mini, setMini] = useState<Window | null>(null);
  const [native, setNative] = useState<WebSocket | null>(null);
  const [opacity, setOpacity] = useState(78);
  const [opening, setOpening] = useState(false);
  const connection = useRef<WebSocket | null>(null);
  useEffect(() => () => { mini?.close(); connection.current?.close(); }, [mini]);
  useEffect(() => {
    const close = () => connection.current?.close();
    window.addEventListener('pagehide', close);
    return () => window.removeEventListener('pagehide', close);
  }, []);
  async function toggle(windows: boolean) {
    if (mini) return mini.close();
    if (native) return native.close();
    report('');
    if (windows) {
      setOpening(true);
      const ws = connection.current = socket('/api/overlay');
      const timer = window.setTimeout(() => ws.close(4000), 12000);
      ws.onmessage = () => {
        clearTimeout(timer);
        setOpening(false);
        setNative(ws);
      };
      ws.onclose = event => {
        clearTimeout(timer);
        setOpening(false);
        setNative(null);
        if (event.code !== 1000 && event.code !== 1005) report('Could not open the overlay. Choose Browser PiP in Settings.');
      };
      return;
    }
    try {
      if (!pip) throw new Error();
      const view = await pip.requestWindow({ width: 930, height: 270 });
      // Use the loaded rules immediately. A second stylesheet request can stall in the PiP window.
      for (const sheet of document.styleSheets) {
        if (sheet.href && new URL(sheet.href).origin !== location.origin) continue;
        const style = view.document.createElement('style');
        style.textContent = Array.from(sheet.cssRules, rule => rule.cssText).join('\n');
        view.document.head.append(style);
      }
      view.document.documentElement.lang = 'en';
      view.document.title = 'Unmute';
      view.addEventListener('pagehide', () => setMini(null), { once: true });
      setMini(view);
    } catch { report('Could not open the pop-out. Try desktop Chrome.'); }
  }
  return { mini, native, opacity, setOpacity, opening, toggle, active: !!(mini || native) };
}

export function Overlay({ view, caption, guide }: { view: ReturnType<typeof useOverlay>; caption: string; guide: Guide }) {
  const ref = useRef<HTMLDivElement>(null);
  const terms = guide.terms.map(t => t.phrase + '\n' + t.meaning).join('\n\n');
  const questions = guide.questions.map(q => q.en).join('\n\n');
  const { mini, native, opacity } = view;
  useEffect(() => {
    if (native?.readyState === WebSocket.OPEN) native.send(JSON.stringify({ caption: caption.slice(-1600), terms, questions, opacity }));
  }, [native, caption, terms, questions, opacity]);
  useLayoutEffect(() => { if (ref.current) ref.current.scrollTop = ref.current.scrollHeight; }, [caption, mini]);
  if (!mini) return null;
  return createPortal(<PaneGrid mini>
    <section><b>Transcript</b><div ref={ref} lang="en">{caption}</div></section>
    <section><b>Key phrases</b><div>{guide.terms.map(t => <p key={t.phrase}>{t.phrase} <span lang="ko">{t.meaning}</span></p>)}</div></section>
    <section><b>Questions</b><div lang="en">{questions}</div></section>
  </PaneGrid>, mini.document.body);
}
