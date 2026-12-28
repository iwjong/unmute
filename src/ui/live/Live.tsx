import type { ComponentChildren } from 'preact';
import { memo } from 'preact/compat';
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import { useMeeting } from './useMeeting';
import { Phrasebook, usePhrasebook } from './Phrasebook';
import { PaneGrid } from './Columns';
import { empty, quickGuide, timestamp, type Line, type Term } from './guide';
import { Overlay, pip, useOverlay } from './Overlay';
import type { Source } from './capture';
import './live.css';

const compactToolbar = matchMedia('(max-width: 56rem)');

function highlight(text: string, terms: Term[]) {
  const parts: ComponentChildren[] = [];
  let start = 0;
  const matches = terms.map(t => ({ index: text.toLowerCase().indexOf(t.phrase.toLowerCase()), ...t }));
  for (const { index, meaning, phrase } of matches.sort((a,b) => a.index - b.index)) {
    if (index < start) continue;
    parts.push(text.slice(start, index), <mark key={index} title={meaning}>{text.slice(index, index + phrase.length)}</mark>);
    start = index + phrase.length;
  }
  return [...parts, text.slice(start)];
}

const Caption = memo(function Caption({ line, index, current, pinned, select }: {
  line: Line; index: number; current: boolean; pinned: boolean; select(index: number | null): void;
}) {
  return <button className={'line' + (current ? ' current' : '')}
    aria-pressed={pinned} onClick={() => select(pinned ? null : index)}
    title="Show phrases and questions for this caption">
    <time>{timestamp(line.time)}{pinned && <small>Pinned</small>}</time>
    <span lang="en">{line.unconfirmed && <small>Unconfirmed </small>}{highlight(line.text, line.guide.terms)}</span>
  </button>;
});

function save(lines: Line[]) {
  const text = lines.map(l => [
    timestamp(l.time) + (l.unconfirmed ? '  [Unconfirmed] ' : '  ') + l.text,
    ...l.guide.terms.map(t => '  • ' + t.phrase + ' — ' + t.meaning),
    ...l.guide.questions.map(q => '  ? ' + q.en + '  ' + q.ko),
  ].join('\n')).join('\n\n');
  const a = document.createElement('a');
  a.download = 'Unmute-' + new Date().toISOString().slice(0, 10) + '.txt';
  a.href = URL.createObjectURL(new Blob(['\uFEFF', text], { type: 'text/plain;charset=utf-8' }));
  a.click();
  window.setTimeout(() => URL.revokeObjectURL(a.href), 1000);
}

export default function Live() {
  const book = usePhrasebook();
  const m = useMeeting(book.remember);
  const view = useOverlay(m.setError);
  const [preferPip, setPreferPip] = useState(false);
  const [compact, setCompact] = useState(compactToolbar.matches);
  const [font, setFont] = useState(20);
  const [copied, setCopied] = useState('');
  const [following, follow] = useState(true);
  const [draft, setDraft] = useState('');
  const rail = useRef<HTMLDivElement>(null);
  const termsPanel = useRef<HTMLDivElement>(null);
  const questionsPanel = useRef<HTMLDivElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const more = useRef<HTMLButtonElement>(null);
  const { lines, selected, pending, phase, live } = m;
  const idle = phase === 'idle';
  const connecting = m.engine === 'connecting';
  const connectionStatus = connecting ? 'Connecting to Google Cloud…' : 'Google Cloud unavailable';
  const engine = <span className="engine" role="status">{!m.ready ? connectionStatus : m.cloud
    ? m.fallback ? 'Using built-in guidance' : compact && 'Google Cloud + Gemini'
    : m.source === 'text' ? 'Built-in dictionary' : 'Browser speech'}</span>;
  const focus = selected ?? lines.length - 1;
  const preview = useMemo(() => pending ? quickGuide(pending) : empty, [pending]);
  const provisional = selected === null && !!(preview.terms.length || preview.questions.length);
  const guide = provisional ? preview : lines[focus]?.guide ?? empty;
  const contextTime = provisional ? m.elapsed : lines[focus]?.time;
  const caption = [...lines.slice(-2).map(l => l.text), pending].filter(Boolean).join('\n') || 'Waiting for speech…';
  const native = m.config.windows && !preferPip;
  const overlayLabel = view.opening ? 'Opening…' : view.active ? 'Close pop-out' : 'Pop out';
  const waiting = !lines.length && !pending;
  const sourceHint = m.source === 'share' ? 'Press Start, then share your tab’s audio.' :
    m.source === 'mic' ? 'Allow microphone access when prompted.' : 'Press Start to type a caption.';
  const privacy = m.cloud
    ? m.source === 'text' ? 'Text goes to Gemini.' : 'Audio and captions go to Google Cloud.'
    : m.source === 'text' ? 'Captions are analyzed in your browser.' : 'Your browser may send audio to its speech service.';
  const draftInput = useRef<HTMLInputElement>(null);
  useEffect(() => {
    const resize = () => setCompact(compactToolbar.matches);
    compactToolbar.addEventListener('change', resize);
    return () => compactToolbar.removeEventListener('change', resize);
  }, []);
  useLayoutEffect(() => { if (live) draftInput.current?.focus(); }, [live]);
  useLayoutEffect(() => {
    const el = rail.current!;
    let width = el.clientWidth, height = el.clientHeight;
    function track() {
      // A resize can dispatch scroll before ResizeObserver has restored the bottom.
      if (width !== el.clientWidth || height !== el.clientHeight) return;
      follow(el.scrollHeight - el.scrollTop - height < 28);
    }
    const observer = new ResizeObserver(() => {
      width = el.clientWidth;
      height = el.clientHeight;
      if (following) el.scrollTop = el.scrollHeight;
      else track();
    });
    el.addEventListener('scroll', track);
    observer.observe(el);
    return () => { el.removeEventListener('scroll', track); observer.disconnect(); };
  }, [following]);
  useLayoutEffect(() => {
    if (following && rail.current) rail.current.scrollTop = rail.current.scrollHeight;
  }, [lines.length, pending, following, font]);
  useLayoutEffect(() => {
    termsPanel.current?.scrollTo(0, 0);
    questionsPanel.current?.scrollTo(0, 0);
  }, [focus]);
  useEffect(() => {
    if (!copied) return;
    const timer = window.setTimeout(() => setCopied(''), 1600);
    return () => clearTimeout(timer);
  }, [copied]);
  function reset() { m.clear(); follow(true); setDraft(''); confirm.current?.close(); }
  return <main aria-label="Meeting captions" style={{ '--size': font / 16 + 'rem' }}>
    <header>
      <div className="transport">
        <select aria-label="Audio or text input" disabled={!idle} value={m.source}
          onChange={e => { m.setSource(e.currentTarget.value as Source); m.setError(''); }}>
          <option value="share">Tab / system</option>
          <option value="mic">Microphone</option>
          <option value="text">Text input</option>
        </select>
        <button className="primary" disabled={!m.ready} onClick={() => {
          if (idle) { follow(true); m.start(); } else m.stop();
        }}>{idle ? (lines.length ? 'Resume' : 'Start') : live ? 'Pause' : 'Cancel'}</button>
        <div className="session">
          <span aria-live="polite">{live ? 'Live' : !idle ? 'Connecting' : lines.length ? 'Paused' :
            m.ready ? 'Ready' : connecting ? 'Connecting' : 'Offline'}</span>
          <time>{timestamp(m.elapsed)}</time>
        </div>
      </div>
      {!compact && engine}
      {compact && <button className="more" ref={more} popovertarget="tools">More</button>}
      <div className="tools" id="tools" popover={compact ? 'auto' : undefined}
        onClickCapture={e => {
          if (!compact || !(e.target instanceof HTMLButtonElement)) return;
          e.currentTarget.hidePopover();
          more.current?.focus();
        }}>
        <button disabled={!lines.length && idle && !draft && !m.elapsed} onClick={() => confirm.current?.showModal()}>New meeting</button>
        <button title="Save transcript as a text file" disabled={!lines.length} onClick={() => save(lines)}>Save</button>
        <button aria-pressed={view.active} disabled={view.opening} onClick={() => void view.toggle(native)}
          title={native ? 'Windows overlay' : 'Browser picture-in-picture'}>{overlayLabel}</button>
        <button onClick={book.open} aria-haspopup="dialog">Phrasebook</button>
        <button onClick={() => settings.current?.showModal()}>Settings</button>
      </div>
    </header>

    {m.error && <aside role="alert"><span>{m.error}</span><button onClick={() => m.setError('')}>Dismiss</button></aside>}
    {book.error && !book.entries && <aside role="alert"><span>{book.error}</span></aside>}
    {m.engine === 'failed' && <aside role="alert">
      <span>Could not connect to Google Cloud. Check your connection and sign-in.</span>
      <button onClick={() => m.setCloud(true)}>Retry</button>
      <button onClick={() => m.setCloud(false)}>Use browser</button>
    </aside>}

    <PaneGrid>
      <section className="transcript" aria-labelledby="transcript">
        <div className="heading">
          <h2 id="transcript">Transcript</h2>
          {(!following || selected !== null) && <button className="latest" onClick={() => {
            m.select(null); follow(true); if (rail.current) rail.current.scrollTop = rail.current.scrollHeight;
          }}>Latest</button>}
          {compact && engine}
        </div>
        <div className="scroll transcript-body" ref={rail}>
          {waiting && <div className="waiting">
            {m.ready && <p>{live ? (m.source === 'text' ? 'Press Enter to add a caption.' : 'Waiting for speech…') :
              idle ? sourceHint : 'Waiting for audio…'}</p>}
            {m.ready && idle && <p>{privacy}</p>}
          </div>}
          {lines.map((line, i) => <Caption key={i} line={line} index={i} current={i === focus && !provisional}
            pinned={selected === i} select={m.select}/>)}
          {pending && <div className={'line partial' + (provisional ? ' current' : '')}>
            <small>Live</small><span>{highlight(pending, preview.terms)}</span>
          </div>}
        </div>
        {!waiting && idle && m.ready && <p className="privacy">{privacy}</p>}
        {live && m.source === 'text' && <form onSubmit={event => {
          event.preventDefault();
          if (draft.trim()) { m.append(draft); setDraft(''); draftInput.current?.focus(); }
        }}>
          <input ref={draftInput} aria-label="English caption" placeholder="Type a caption" value={draft}
            maxLength={1200} onInput={e => setDraft(e.currentTarget.value)}/>
          <button disabled={!draft.trim()}>Add</button>
        </form>}
      </section>

      <section className="terms" aria-labelledby="phrases">
        <div className="heading"><h2 id="phrases">Key phrases</h2>
          {contextTime != null && <time>{timestamp(contextTime)}</time>}
        </div>
        <div className="scroll" ref={termsPanel}>
          {waiting && idle && !book.error && <p className="empty">{book.enabled
            ? book.saving ? 'Saving phrases…' : book.dropbox === 'folder' ? 'Phrases are saved to your Dropbox folder.'
              : book.dropbox === 'cloud' ? 'Phrases are saved to your private cloud library.'
              : 'Phrases are saved automatically on this computer.' : 'Auto-save is off.'}</p>}
          {!waiting && !guide.terms.length && <p className="empty">No phrases in this caption.</p>}
          {guide.terms.map((t, i) => <div className="term" key={i}>
            <strong>{t.phrase}</strong><span lang="ko">{t.meaning}</span>
          </div>)}
        </div>
      </section>

      <section className="questions" aria-labelledby="questions">
        <div className="heading"><h2 id="questions">Questions</h2>
          {contextTime != null && <time>{timestamp(contextTime)}</time>}
        </div>
        <div className="scroll" ref={questionsPanel}>
          {waiting && idle && <p className="empty">Suggested questions will appear here.</p>}
          {!waiting && !guide.questions.length && <p className="empty">No questions for this caption.</p>}
          {guide.questions.map(q => <div className="question" key={q.en}>
            <div><strong>{q.en}</strong><span lang="ko">{q.ko}</span></div>
            <button aria-label={(copied === q.en ? 'Copied ' : 'Copy question ') + q.en} onClick={async () => {
              try { await navigator.clipboard.writeText(q.en); setCopied(q.en); }
              catch { m.setError('Clipboard access blocked. Select the question and copy it manually.'); }
            }}>{copied === q.en ? 'Copied' : 'Copy'}</button>
          </div>)}
        </div>
      </section>
    </PaneGrid>

    {book.entries && <Phrasebook book={book}/>}
    <dialog ref={settings} aria-labelledby="settings-title">
      <div className="heading"><h2 id="settings-title">Settings</h2>
        <button onClick={() => settings.current?.close()}>Close</button>
      </div>
      <label>Speech and guidance
        <select disabled={!idle || connecting} value={m.engine === 'browser' ? 'browser' : 'google'} onChange={e => m.setCloud(e.currentTarget.value === 'google')}>
          <option value="browser">Browser + dictionary</option>
          <option value="google" disabled={!m.config.cloud}>Google Cloud + Gemini</option>
        </select>
      </label>
      <p>{!m.ready ? connectionStatus : !idle ? 'Pause to change the speech service.' : m.config.cloud
        ? 'Google Cloud connects at launch. API charges may apply when you start.'
        : 'To use Google Cloud, follow the setup steps in the README.'}</p>
      <label>Caption size ({font}px)<input type="range" min="16" max="32" value={font}
        onInput={e => setFont(+e.currentTarget.value)}/></label>
      <label className="auto-save">Auto-save key phrases
        <input type="checkbox" checked={book.enabled} onChange={e => book.configure(e.currentTarget.checked)}/>
      </label>
      {book.dropbox === 'cloud' ? <p>Saved phrases sync across devices. Use Phrasebook to import or back up a JSON file.</p> : <>
      <label className="auto-save">Sync phrasebook with Dropbox
        <input type="checkbox" checked={book.dropbox !== 'off'} disabled={book.saving}
          onChange={e => book.setSync(e.currentTarget.checked)}/>
      </label>
      <p>{book.dropbox === 'error' ? book.error : 'Uses the Dropbox desktop folder on this computer. Only study entries are shared.'}</p></>}
      {m.config.windows && <label>Pop-out window
        <select disabled={view.active || view.opening} value={preferPip ? 'pip' : 'windows'} onChange={e => setPreferPip(e.currentTarget.value === 'pip')}>
          <option value="windows">Windows overlay</option>
          <option disabled={!pip} value="pip">Browser PiP</option>
        </select>
      </label>}
      {native && <label>Background opacity ({view.opacity}%)<input type="range" min="10" max="100" value={view.opacity}
        onInput={e => view.setOpacity(+e.currentTarget.value)}/></label>}
      <p>Get consent before you start. Save the transcript before closing the tab.</p>
    </dialog>
    <dialog ref={confirm} aria-labelledby="new-title">
      <h2 id="new-title">Start a new meeting?</h2>
      <p>This stops audio and clears the transcript and questions. Your phrasebook is kept.</p>
      <div className="actions">
        <button onClick={() => confirm.current?.close()}>Cancel</button>
        <button className="primary" onClick={reset}>New meeting</button>
      </div>
    </dialog>
    <Overlay view={view} caption={caption} guide={guide}/>
  </main>;
}
