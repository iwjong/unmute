import { memo, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ArrowDown, ArrowUp, AudioLines, BookOpen, Captions, Check, ChevronDown, Copy, Download,
  Keyboard, MessageCircleQuestion, Mic, MonitorUp, Pause, PictureInPicture2, Plus, Settings2, X } from 'lucide-react';
import { useMeeting } from './useMeeting';
import { empty, quickGuide, timestamp, type Line, type Term } from './guide';
import { Overlay, pip, useOverlay } from './Overlay';
import type { Source } from './capture';
import './live.css';

function highlight(text: string, terms: Term[]) {
  const parts: ReactNode[] = [];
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
    title="이 문장의 표현과 질문 보기">
    <time>{timestamp(line.time)}</time>
    <span lang="en">{line.unconfirmed && <small lang="ko">[미확정] </small>}{highlight(line.text, line.guide.terms)}</span>
  </button>;
});

function save(lines: Line[]) {
  const text = lines.map(l => [
    timestamp(l.time) + (l.unconfirmed ? '  [미확정] ' : '  ') + l.text,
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
  const m = useMeeting();
  const view = useOverlay(m.setError);
  const [preferPip, setPreferPip] = useState(false);
  const [font, setFont] = useState(21);
  const [copied, setCopied] = useState('');
  const [following, follow] = useState(true);
  const [draft, setDraft] = useState('');
  const rail = useRef<HTMLDivElement>(null);
  const termsPanel = useRef<HTMLDivElement>(null);
  const questionsPanel = useRef<HTMLDivElement>(null);
  const settings = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const { lines, selected, pending, phase, live } = m;
  const idle = phase === 'idle';
  const connecting = m.engine === 'connecting';
  const connectionStatus = connecting ? 'Google Cloud 연결 중…' : 'Google Cloud 연결 실패';
  const focus = selected ?? lines.length - 1;
  const preview = quickGuide(pending);
  const provisional = selected === null && !!(preview.terms.length || preview.questions.length);
  const guide = provisional ? preview : lines[focus]?.guide ?? empty;
  const contextTime = provisional ? m.elapsed : lines[focus]?.time;
  const caption = [...lines.slice(-2).map(l => l.text), pending].filter(Boolean).join('\n') || '영어 자막을 기다리고 있습니다.';
  const native = m.config.windows && !preferPip;
  const SourceIcon = m.source === 'share' ? MonitorUp : m.source === 'mic' ? Mic : Keyboard;
  useLayoutEffect(() => {
    const el = rail.current!;
    const observer = new ResizeObserver(() => {
      if (following) el.scrollTop = el.scrollHeight;
    });
    observer.observe(el);
    return () => observer.disconnect();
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
  return <main style={{ '--size': font + 'px' } as React.CSSProperties}>
    <header>
      <h1><AudioLines aria-hidden="true" size={28} strokeWidth={2.7}/>Unmute</h1>
      <span className="spacer"/>
      <button className="top-button" aria-pressed={view.active} disabled={view.opening}
        onClick={() => void view.toggle(native)} title={native ? 'Windows 반투명 창' : '브라우저 PIP 창'}>
        <PictureInPicture2 size={18}/>{view.opening ? '여는 중' : view.active ? '작은 창 닫기' : '항상 위에'}
      </button>
      <button aria-label="설정" title="설정" onClick={() => settings.current?.showModal()}><Settings2/></button>
    </header>

    <div className="workspace">
      <section className="transcript">
        <div className="heading"><h2><Captions/>영어 자막</h2>
          <span className={'status' + (live ? ' active' : '')}><i/>{live ? '실시간' : idle ? (lines.length ? '일시 정지' : '대기 중') : '연결 중'}</span>
          <time>{timestamp(m.elapsed)}</time>
        </div>
        <div className="scroll transcript-body" ref={rail} onScroll={({currentTarget: el}) =>
          follow(el.scrollHeight - el.scrollTop - el.clientHeight < 28)}>
          {!lines.length && !pending && <p className="empty">{live ? (m.source === 'text' ? '아래에 영어 문장을 입력하세요.' : '영어로 말하면 자막이 여기에 표시됩니다.') : '입력 방식을 선택하고 미팅을 시작하세요.'}</p>}
          {lines.map((line, i) => <Caption key={i} line={line} index={i} current={i === focus && !provisional}
            pinned={selected === i} select={m.select}/>)}
          {pending && <div className={'line partial' + (provisional ? ' current' : '')}><AudioLines size={18}/><span lang="en">{highlight(pending, preview.terms)}</span></div>}
        </div>
        {(!following || selected !== null) && <button className="latest" onClick={() => {
          m.select(null); follow(true); if (rail.current) rail.current.scrollTop = rail.current.scrollHeight;
        }}><ArrowDown size={15}/>최신 자막</button>}
      </section>
      <section className="terms">
        <div className="heading"><h2><BookOpen/>핵심 표현</h2>
          {contextTime != null && <time>{timestamp(contextTime)}</time>}</div>
        <div className="scroll" ref={termsPanel}>
          {!guide.terms.length && <p className="empty">주요 단어와 구동사가 나오면 한국어 뜻을 표시합니다.</p>}
          {guide.terms.map((t, i) => <div className="term" key={i}><strong lang="en">{t.phrase}</strong><span>{t.meaning}</span></div>)}
        </div>
      </section>
      <section className="questions">
        <div className="heading"><h2><MessageCircleQuestion/>추천 질문</h2>
          {contextTime != null && <time>{timestamp(contextTime)}</time>}</div>
        <div className="scroll" ref={questionsPanel}>
          {!guide.questions.length && <p className="empty">확인할 내용이 생기면 영어 질문을 제안합니다.</p>}
          {guide.questions.map(q => <div className="question" key={q.en}>
            <div><strong lang="en">{q.en}</strong><span>{q.ko}</span></div>
            <button title="영어 질문 복사" aria-label={'질문 복사 ' + q.en} onClick={async () => {
              try { await navigator.clipboard.writeText(q.en); setCopied(q.en); }
              catch { m.setError('클립보드 접근이 차단되었습니다. 문장을 선택해 복사하세요.'); }
            }}>{copied === q.en ? <Check className="check"/> : <Copy/>}</button>
          </div>)}
        </div>
      </section>
    </div>
    {m.error && <aside role="alert">{m.error}<button aria-label="알림 닫기" onClick={() => m.setError('')}><X/></button></aside>}
    {m.engine === 'failed' && <aside role="alert" className="connection-error">
      <span>Google Cloud에 연결할 수 없습니다. 인터넷 연결과 Google 로그인을 확인하세요.</span>
      <button onClick={() => m.setCloud(true)}>다시 연결</button>
      <button onClick={() => m.setCloud(false)}>브라우저로 사용</button>
    </aside>}
    {live && m.source === 'text' && <form onSubmit={event => {
      event.preventDefault(); if (draft.trim()) { m.append(draft); setDraft(''); }
    }}><input autoFocus aria-label="영어 문장" placeholder="영어 문장을 입력하고 Enter를 누르세요" value={draft}
      maxLength={1200} onChange={e => setDraft(e.target.value)}/><button aria-label="문장 추가" disabled={!draft.trim()}><ArrowUp/></button></form>}
    <footer>
      <div className="engine" role="status">{!m.ready ? connectionStatus : m.cloud ? m.fallback ? 'Google Cloud · 기본 풀이 사용 중' :
        <span className="status active" title="Google 인증 완료"><i/>Google Cloud · Gemini</span> :
        m.source === 'text' ? '직접 입력 · 기본 풀이' : '브라우저 인식 · 기본 풀이'}</div>
      <div className="controls">
        <label className="source"><SourceIcon size={18}/><select aria-label="입력 방식" disabled={!idle} value={m.source}
          onChange={e => { m.setSource(e.target.value as Source); m.setError(''); }}>
          <option value="share">탭 · 시스템 소리</option><option value="mic">마이크</option><option value="text">직접 입력</option>
        </select><ChevronDown size={16}/></label>
        <button disabled={!m.ready} className={'start' + (!idle ? ' pause' : '')} onClick={() => {
          if (idle) { follow(true); m.start(); } else m.stop();
        }}>{idle ? <AudioLines/> : live ? <Pause fill="currentColor" size={16}/> : <X/>}
          {idle ? (lines.length ? '계속하기' : '미팅 시작') : live ? '일시 정지' : '연결 취소'}
        </button>
      </div>
      <div className="files">
        <button aria-label="회의록 저장" title="회의록 저장 (.txt)" disabled={!lines.length} onClick={() => save(lines)}><Download/></button>
        <button title="새 미팅" aria-label="새 미팅" disabled={!lines.length && idle && !draft && !m.elapsed} onClick={() => confirm.current?.showModal()}><Plus/></button>
      </div>
    </footer>
    <p className="privacy">{!m.ready ? connectionStatus : m.cloud ? (m.source === 'text' ? '입력한 문장을 Gemini로 보냅니다.' : 'Google Cloud에 오디오와 자막을 보냅니다.') :
      m.source === 'text' ? '이 브라우저에서만 처리합니다.' : '브라우저 음성 서비스로 오디오가 전송될 수 있습니다.'} {m.ready && m.source === 'share' && '공유할 때 오디오를 켜세요.'}</p>
    <dialog ref={settings} aria-label="미팅 설정">
      <div className="heading"><h2>미팅 설정</h2><button aria-label="설정 닫기" onClick={() => settings.current?.close()}><X/></button></div>
      <label>음성 인식 및 풀이<select disabled={!idle || connecting} value={m.engine === 'browser' ? 'browser' : 'google'} onChange={e => m.setCloud(e.target.value === 'google')}>
        <option value="browser">브라우저 · 기본 사전</option><option value="google" disabled={!m.config.cloud}>Google Cloud · Gemini</option>
      </select></label>
      <p>{!m.ready ? connectionStatus : !idle ? '일시 정지 후 인식 방식을 변경할 수 있습니다.' : m.config.cloud ? '앱을 열 때 Google Cloud에 자동 연결합니다. 미팅 시작 후 API 요금이 발생할 수 있습니다.' :
        'Google Cloud는 프로젝트와 인증 설정 후 사용할 수 있습니다. README의 연결 방법을 확인하세요.'}</p>
      <label>자막 크기 {font}px<input type="range" min="16" max="32" value={font} onChange={e => setFont(+e.target.value)}/></label>
      {m.config.windows && <label>항상 위에<select disabled={view.active || view.opening} value={preferPip ? 'pip' : 'windows'} onChange={e => setPreferPip(e.target.value === 'pip')}>
        <option value="windows">Windows 반투명 창</option><option disabled={!pip} value="pip">브라우저 PIP 창</option>
      </select></label>}
      {native && <label>작은 창 배경 불투명도 {view.opacity}%<input type="range" min="10" max="100" value={view.opacity} onChange={e => view.setOpacity(+e.target.value)}/></label>}
      <p>참여자 동의를 받은 회의에서 사용하세요. 창을 닫으면 자막이 사라집니다. 필요한 회의록은 먼저 저장하세요.</p>
    </dialog>
    <dialog ref={confirm} aria-label="새 미팅 확인"><h2>새 미팅을 시작할까요?</h2><p>오디오 입력이 중단되고 현재 자막과 질문이 삭제됩니다. 필요한 회의록은 먼저 저장하세요.</p>
      <div className="controls"><button onClick={() => confirm.current?.close()}>취소</button><button className="start" onClick={reset}>새 미팅</button></div>
    </dialog>
    <Overlay view={view} caption={caption} guide={guide}/>
  </main>;
}
