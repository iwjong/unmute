import { useEffect, useRef, useState } from 'preact/hooks';
import { capture, type Source } from './capture';
import { line, type Guide, type Line, type Term } from './guide';

export function useMeeting(remember: (terms: Term[], requestedAt?: number) => void) {
  const [source, setSource] = useState<Source>('share');
  const [engine, setEngine] = useState<'connecting' | 'google' | 'browser' | 'failed'>('connecting');
  const cloud = engine === 'google';
  const ready = cloud || engine === 'browser';
  const [config, setConfig] = useState({ cloud: false, windows: false });
  const [phase, setPhase] = useState<'idle' | 'starting' | 'live'>('idle');
  const [lines, setLines] = useState<Line[]>([]);
  const [pending, setPending] = useState('');
  const interim = useRef('');
  const [selected, select] = useState<number | null>(null);
  const [error, setError] = useState('');
  const [fallback, setFallback] = useState(false);
  const [elapsed, setElapsed] = useState(0);
  const release = useRef<() => void>(() => {});
  const started = useRef(0);
  const base = useRef(0);
  const seconds = () => base.current + Math.floor((performance.now() - started.current) / 1000);
  const live = phase === 'live';

  useEffect(() => {
    if (engine !== 'connecting') return;
    const request = new AbortController();
    const timeout = window.setTimeout(() => request.abort(), 12000);
    let cancelled = false;
    async function connect() {
      try {
        const response = await fetch('/api/config', { method: 'POST', signal: request.signal });
        if (!response.ok) throw new Error();
        const data = await response.json();
        if (cancelled) return;
        setConfig({ cloud: data.cloud === true, windows: data.windows === true });
        setEngine(!data.cloud ? 'browser' : data.ready ? 'google' : 'failed');
      } catch {
        if (!cancelled) setEngine('failed');
      } finally {
        clearTimeout(timeout);
      }
    }
    void connect();
    return () => { cancelled = true; request.abort(); clearTimeout(timeout); };
  }, [engine]);
  useEffect(() => () => release.current(), []);
  useEffect(() => {
    if (!live) return;
    const interval = window.setInterval(() => setElapsed(seconds()), 500);
    return () => clearInterval(interval);
  }, [live]);

  // Only queue the newest request. Never upload text from a previous engine.
  const queue = useRef<Line[]>([]);
  const session = useRef(0);
  const busy = useRef(false);
  const queued = useRef<number | null>(null);
  const controller = useRef<AbortController | null>(null);
  function resetCoach() {
    session.current++;
    queue.current = [];
    queued.current = null;
    busy.current = false;
    controller.current?.abort();
    setFallback(false);
  }
  useEffect(() => () => controller.current?.abort(), []);
  async function analyze() {
    if (busy.current || queued.current === null) return;
    const requestedAt = queued.current;
    const version = session.current;
    const context = queue.current;
    const target = context.at(-1)!;
    busy.current = true;
    queued.current = null;
    const request = controller.current = new AbortController();
    try {
      const response = await fetch('/api/coach', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: request.signal,
        body: JSON.stringify(context.map(l => l.text.slice(-1200))),
      });
      if (!response.ok) throw new Error();
      const guide: Guide = await response.json();
      if (session.current !== version) return;
      remember(guide.terms, requestedAt);
      setLines(previous => previous.map(l => l === target ? { ...l, guide } : l));
      setFallback(false);
    } catch {
      if (session.current === version) setFallback(true);
    } finally {
      if (session.current === version) {
        busy.current = false;
        void analyze();
      }
    }
  }
  function append(text: string) {
    if (!text.trim()) return;
    const next = line(text.trim(), seconds());
    remember(next.guide.terms);
    setLines(previous => [...previous, next]);
    setPending('');
    if (cloud) {
      queue.current = [...queue.current.slice(-5), next];
      queued.current = performance.now();
      void analyze();
    }
  }
  function finishInput() {
    const text = interim.current;
    if (text) {
      const partial = { ...line(text, seconds()), unconfirmed: true };
      setLines(previous => [...previous, partial]);
      interim.current = '';
    }
    setPending('');
  }
  function stop() {
    release.current();
    if (live) setElapsed(seconds());
    setPhase('idle');
    finishInput();
  }
  useEffect(() => {
    const end = () => { stop(); resetCoach(); };
    window.addEventListener('pagehide', end);
    return () => window.removeEventListener('pagehide', end);
  });
  function clear() {
    stop();
    resetCoach();
    setError('');
    setLines([]);
    select(null);
    setElapsed(0);
  }
  function start() {
    if (!ready) return;
    setError('');
    setPhase('starting');
    let startedCapture = false;
    function onReady() {
      if (startedCapture) return;
      startedCapture = true;
      base.current = elapsed;
      started.current = performance.now();
      select(null);
      setPhase('live');
    }
    if (source === 'text') return onReady();
    release.current = capture(source, cloud, {
      ready: onReady,
      result(text, final) {
        interim.current = final ? '' : text;
        if (final) append(text); else setPending(text);
      },
      error(message) {
        if (startedCapture) setElapsed(seconds());
        setError(message);
        finishInput();
        setPhase('idle');
      },
    });
  }
  return {
    phase, live, source, setSource, engine, ready, cloud,
    setCloud(value: boolean) { resetCoach(); setEngine(value ? 'connecting' : 'browser'); },
    config, start, stop, clear, append, lines, selected, select, pending, error, setError, fallback, elapsed,
  };
}
