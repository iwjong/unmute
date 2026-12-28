import type { ComponentChildren } from 'preact';
import { useLayoutEffect, useRef, useState } from 'preact/hooks';

const clamp = (n: number, min: number, max: number) => Math.max(min, Math.min(n, max));

function read(key: string, defaults: number[]): number[] {
  try {
    const saved = JSON.parse(localStorage.getItem(key) || 'null');
    if (Array.isArray(saved) && saved.length === defaults.length &&
        saved.every((x, i) => Number.isFinite(x) && x > (saved[i - 1] ?? 0) && x < 1)) return saved;
  } catch { /* Storage can be disabled. */ }
  return defaults;
}

// Store divider positions as fractions. Fit them to the current window without overwriting preferences.
export function useColumns<T extends HTMLElement>(name: string, defaults: number[], minimum: number[]) {
  const key = 'unmute:columns:' + name;
  const ref = useRef<T>(null);
  const [width, setWidth] = useState(0);
  const [saved, setSaved] = useState(() => read(key, defaults));
  const [preview, setPreview] = useState<number[] | null>(null);
  const drag = useRef<{ id: number; start: number; position: number } | null>(null);
  useLayoutEffect(() => {
    const el = ref.current!;
    const measure = () => setWidth(el.clientWidth);
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(el);
    return () => observer.disconnect();
  }, []);

  const total = minimum.reduce((a, b) => a + b);
  const min = minimum.map(n => n / Math.max(width, total));
  const edges = [0];
  let remaining = min.reduce((a, b) => a + b);
  for (const [i, position] of (preview ?? saved).entries()) {
    remaining -= min[i];
    edges.push(clamp(position, edges[i] + min[i], 1 - remaining));
  }
  edges.push(1);
  const sizes = minimum.map((_, i) => (edges[i + 1] - edges[i]) * 100);

  function commit(next: number[]) {
    setSaved(next);
    setPreview(null);
    try {
      if (next === defaults) localStorage.removeItem(key);
      else localStorage.setItem(key, JSON.stringify(next));
    } catch { /* Keep the layout for this session. */ }
  }

  function divider(i: number, label: string) {
    const left = edges[i] + min[i];
    const right = edges[i + 2] - min[i + 1];
    const position = edges[i + 1];
    const move = (value: number) => {
      const next = edges.slice(1, -1);
      next[i] = clamp(value, left, right);
      return next;
    };
    const title = 'Resize ' + label;
    return <span key={i} className="divider" role="separator" tabIndex={0} aria-orientation="vertical"
      aria-label={title} title={title + ' · Drag or use arrow keys. Double-click to reset widths.'}
      aria-valuemin={Math.round(left * 100)} aria-valuemax={Math.round(right * 100)}
      aria-valuenow={Math.round(position * 100)} style={{ gridColumn: i + 2 }}
      onPointerDown={e => {
        if (e.button !== 0 || !e.isPrimary || drag.current || !width) return;
        e.currentTarget.setPointerCapture(e.pointerId);
        drag.current = { id: e.pointerId, start: e.clientX, position };
      }}
      onPointerMove={e => {
        const d = drag.current;
        if (d?.id === e.pointerId) setPreview(move(d.position + (e.clientX - d.start) / width));
      }}
      onPointerUp={e => {
        const d = drag.current;
        if (d?.id !== e.pointerId) return;
        drag.current = null;
        if (e.clientX !== d.start) commit(move(d.position + (e.clientX - d.start) / width));
        else setPreview(null);
      }}
      onLostPointerCapture={e => {
        if (drag.current?.id !== e.pointerId) return;
        drag.current = null;
        setPreview(null);
      }}
      onDblClick={() => commit(defaults)}
      onKeyDown={e => {
        if (drag.current || e.altKey || e.ctrlKey || e.metaKey) return;
        const step = (e.shiftKey ? 40 : 10) / width;
        switch (e.key) {
          case 'ArrowLeft': commit(move(position - step)); break;
          case 'ArrowRight': commit(move(position + step)); break;
          case 'Home': commit(move(left)); break;
          case 'End': commit(move(right)); break;
          case 'Enter': commit(defaults); break;
          default: return;
        }
        e.preventDefault();
      }}/>;
  }
  return { ref, sizes, divider };
}

export function PaneGrid({ children, mini = false }: { children: ComponentChildren; mini?: boolean }) {
  const name = mini ? 'mini' : 'workspace';
  const defaults = mini ? [1.4 / 3.55, 2.4 / 3.55] : [5 / 12, 8 / 12];
  const { ref, sizes, divider } = useColumns<HTMLDivElement>(name, defaults, [248, 148, 188]);
  return <div className={name} ref={ref} style={{ '--panes': sizes.map(n => n + 'fr').join(' ') }}>
    {children}
    {divider(0, 'Transcript and Key phrases')}
    {divider(1, 'Key phrases and Questions')}
  </div>;
}
