import { useEffect, useLayoutEffect, useMemo, useRef, useState } from 'preact/hooks';
import type { Term } from './guide';
import { useColumns } from './Columns';

const prefix = 'unmute:phrase:';
const preference = 'unmute:autoSave';
const normalize = (s: string) => s.trim().toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');
type Entry = Term & { key: string; updated: number };
type Pending = Term & { updated: number; contextual?: boolean };
const restart = 'Restart the local server to enable file storage. Keep your browser data until the import finishes.';

type Dropbox = 'off' | 'folder' | 'error' | 'cloud';
const duplicate = 'This phrase already exists. Edit the existing entry or choose a different phrase.';
const changed = 'This phrase has changed. Reopen Phrasebook to see the latest version.';
async function send(action: string, data: object, status: (value: Dropbox) => void) {
  const response = await fetch('/api/phrasebook', {
    method: 'POST', headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ action, ...data }), keepalive: action !== 'list',
    signal: AbortSignal.timeout(8000),
  });
  if (response.status === 404) throw new Error(restart);
  if (!response.ok) throw new Error();
  const result = await response.json();
  if (result.dropbox) status(result.dropbox);
  if (result.conflict) throw new Error(result.conflict === 'duplicate' ? duplicate : changed);
  if (action === 'list' ? !Array.isArray(result.rows) : result.saved !== true) throw new Error();
  return result.rows as Entry[];
}

export function usePhrasebook() {
  const [dropbox, setDropbox] = useState<Dropbox>('off');
  const request = (action: string, data = {}) => send(action, data, setDropbox);
  const [entries, setEntries] = useState<Entry[] | null>(null);
  const [error, setError] = useState('');
  const [importWarning, warn] = useState('');
  const [saving, setSaving] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const enabledSince = useRef(Infinity);
  const removed = useRef(new Map<string, number>());
  const pending = useRef(new Map<string, Pending>());
  const sequence = useRef(Promise.resolve());
  const visible = useRef(false);
  const channel = useRef<BroadcastChannel | null>(null);

  function configure(value?: boolean) {
    try {
      if (value !== undefined) localStorage.setItem(preference, value ? 'on' : 'off');
      const on = localStorage.getItem(preference) !== 'off';
      enabledSince.current = on ? performance.now() : Infinity;
      setEnabled(on);
    } catch { setError('Could not read or change the auto-save preference. Check browser permissions.'); }
  }

  // The old browser store doubles as a retry queue. Clear only acknowledged, unchanged rows.
  async function flush() {
    while (pending.current.size) {
      const batch = Array.from(pending.current).slice(0, 16);
      await request('save', { rows: batch.map(([, row]) => row) });
      for (const [key, row] of batch) {
        if (pending.current.get(key) !== row) continue;
        pending.current.delete(key);
        if (localStorage.getItem(key) === JSON.stringify(row)) localStorage.removeItem(key);
      }
      channel.current?.postMessage(null);
    }
  }

  function sync(change?: () => Promise<void>) {
    setSaving(true);
    let failure = '';
    const task = sequence.current.then(async () => {
      await flush();
      await change?.();
      if (visible.current) {
        const rows = await request('list');
        if (visible.current) setEntries(rows);
      }
      setError('');
    }).catch(reason => {
      failure = [restart, duplicate, changed].includes(reason.message) ? reason.message :
        'Could not sync the phrasebook. Check your connection and reopen Phrasebook.';
      if (failure !== duplicate) setError(failure);
    }).finally(() => { if (sequence.current === task) setSaving(false); });
    sequence.current = task;
    return task.then(() => failure);
  }

  useLayoutEffect(() => {
    configure();
    try {
      for (const key of Object.keys(localStorage)) {
        if (!key.startsWith(prefix)) continue;
        try {
          const row = JSON.parse(localStorage.getItem(key)!);
          if (row?.phrase && row.meaning && row.example && row.similar?.length === 2 && Number.isSafeInteger(row.updated)) {
            pending.current.set(key, row);
          } else warn('Some browser phrases are incomplete. Their originals remain in this browser.');
        } catch { warn('Some browser phrases could not be read. Their originals remain in this browser.'); }
      }
      if (pending.current.size) sync();
      else sync(async () => { await request('status'); });
    } catch { warn('Could not import all browser phrases. Keep your browser data and check site permissions.'); }
  }, []);
  useEffect(() => {
    function preferenceChanged(event: StorageEvent) {
      if (!event.key || event.key === preference) configure();
    }
    const updates = channel.current = new BroadcastChannel('unmute:phrasebook');
    updates.onmessage = ({ data }) => {
      if (data) removed.current.set(data, performance.now());
      if (visible.current) sync();
    };
    window.addEventListener('storage', preferenceChanged);
    return () => { updates.close(); window.removeEventListener('storage', preferenceChanged); };
  }, []);

  function remember(terms: Term[], requestedAt?: number) {
    if ((requestedAt ?? performance.now()) < enabledSince.current || !terms.length) return;
    for (const { phrase, meaning, similar, example } of terms) {
      const key = normalize(phrase);
      if (requestedAt !== undefined && requestedAt <= (removed.current.get(key) ?? -1)) continue;
      if (requestedAt === undefined && pending.current.has(prefix + key)) continue;
      const row = { phrase, meaning, similar, example, updated: Date.now(), contextual: requestedAt !== undefined };
      pending.current.set(prefix + key, row);
      try { localStorage.setItem(prefix + key, JSON.stringify(row)); }
      catch { /* The local server can still save when the browser quota is full. */ }
    }
    if (pending.current.size) sync();
  }
  function remove(row: Entry) {
    removed.current.set(row.key, performance.now());
    sync(async () => {
      await request('remove', { phrase: row.phrase, updated: row.updated });
      channel.current?.postMessage(row.key);
    });
  }
  function save(row: Term, original: Entry | null) {
    return sync(async () => {
      await request('manual', { row, original: original && { phrase: original.phrase, updated: original.updated } });
      channel.current?.postMessage(original?.key ?? null);
    });
  }
  async function setSync(value: boolean) {
    setDropbox(value ? 'folder' : 'off');
    const failure = await sync(async () => { await request('configure', { enabled: value }); });
    if (failure) setDropbox(dropbox);
  }
  function open() { visible.current = true; setEntries([]); sync(); }
  function close() { visible.current = false; setEntries(null); }
  async function importFile(file: File) {
    try {
      const data = JSON.parse(await file.text());
      if (data.version !== 1 || !Array.isArray(data.rows)) throw new Error();
      const rows = data.rows.filter((r: Term) => r.phrase !== null)
        .map(({ phrase, meaning, similar, example }: Term) => ({ phrase, meaning, similar, example }));
      await sync(async () => {
        for (let i = 0; i < rows.length; i += 16) await request('import', { rows: rows.slice(i, i + 16) });
        channel.current?.postMessage(null);
      });
    } catch { setError('Choose a phrasebook JSON backup.'); }
  }
  const warning = dropbox === 'error' ? 'Dropbox folder unavailable or unreadable. Changes stay on this computer until the next successful sync.' : '';
  return { remember, enabled, configure, error: error || importWarning || warning, saving, entries, open, close, remove, save, dropbox, setSync, importFile };
}

const columns = ['Phrase', 'Meaning', 'Similar phrases', 'Example'];
const fields = (row: Term) => [row.phrase, row.meaning, row.similar?.join(', ') || '', row.example || ''];
function exportCSV(entries: Entry[]) {
  function quote(value: string) {
    const safe = /^\s*[=+\-@]/.test(value) ? "'" + value : value;
    return '"' + safe.replaceAll('"', '""') + '"';
  }
  const csv = [columns, ...entries.map(fields)].map(row => row.map(quote).join(',')).join('\r\n');
  download('Phrasebook.csv', new Blob(['\uFEFF', csv], { type: 'text/csv;charset=utf-8' }));
}
function download(name: string, blob: Blob) {
  const link = document.createElement('a');
  link.download = name;
  link.href = URL.createObjectURL(blob);
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 1000);
}

type Book = ReturnType<typeof usePhrasebook>;

function Editor({ entry, save, finish }: {
  entry: Entry | null; save: Book['save']; finish(saved: boolean): void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [busy, submit] = useState(false);
  const [message, report] = useState('');
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);
  return <dialog ref={dialog} className="phrase-editor" aria-labelledby="edit-title"
    onCancel={e => { if (busy) e.preventDefault(); }}
    onClose={e => { e.stopPropagation(); finish(dialog.current?.returnValue === 'saved'); }}>
    <form onSubmit={async e => {
      e.preventDefault();
      if (busy) return;
      const data = new FormData(e.currentTarget);
      const field = (name: string) => String(data.get(name) ?? '').trim().replace(/\s+/g, ' ');
      const phrase = field('phrase'), meaning = field('meaning');
      const similar = field('similar').split(',').map(s => s.trim()).filter(Boolean);
      if (!phrase || !meaning) return report('Enter a phrase and its meaning.');
      if (similar.length > 8 || similar.some(s => s.length > 80)) return report('Use up to 8 alternatives, each 80 characters or fewer.');
      submit(true);
      const error = await save({ phrase, meaning, similar, example: field('example') }, entry);
      submit(false);
      if (error) report(error);
      else dialog.current?.close('saved');
    }}>
      <h2 id="edit-title">{entry ? 'Edit phrase' : 'Add phrase'}</h2>
      <label>Phrase<input required name="phrase" maxLength={70} defaultValue={entry?.phrase ?? ''}/></label>
      <label>Meaning<input required name="meaning" lang="ko" maxLength={100} defaultValue={entry?.meaning ?? ''}/></label>
      <label>Similar phrases<input name="similar" placeholder="Optional, separated by commas"
        defaultValue={entry?.similar.join(', ') ?? ''}/></label>
      <label>Example<textarea rows={3} name="example" placeholder="Optional" maxLength={240}
        defaultValue={entry?.example ?? ''}/></label>
      {message && <p role="alert">{message}</p>}
      <div className="actions">
        <button type="button" disabled={busy} onClick={() => dialog.current?.close()}>Cancel</button>
        <button className="primary" disabled={busy}>{busy ? 'Saving…' : 'Save'}</button>
      </div>
    </form>
  </dialog>;
}

function BookHead() {
  // Leave the last column flexible to accommodate the fixed Edit and Remove actions.
  const { ref, sizes, divider } = useColumns<HTMLTableRowElement>('phrasebook', [.18, .4, .61], [124, 128, 148, 260]);
  return <thead><tr ref={ref}>
    {columns.map((name, i) => <th scope="col" key={name} style={{ width: i < 3 ? sizes[i] + '%' : undefined }}>
      {i > 0 && divider(i - 1, columns[i - 1] + ' and ' + name)}{name}
    </th>)}
    <th aria-label="Actions"/>
  </tr></thead>;
}

export function Phrasebook({ book }: { book: Book }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const confirm = useRef<HTMLDialogElement>(null);
  const [selected, select] = useState<Entry>();
  const [editing, edit] = useState<Entry | null>();
  const scroll = useRef<HTMLDivElement>(null);
  const backup = useRef<HTMLInputElement>(null);
  const [query, search] = useState('');
  const [limit, show] = useState(50);
  useLayoutEffect(() => { dialog.current?.showModal(); }, []);
  const entries = book.entries!;
  const term = normalize(query);
  const results = useMemo(() => term ? entries.filter(row => fields(row).some(s => normalize(s).includes(term))) : entries,
    [term, entries]);
  return <dialog className="book" ref={dialog} aria-labelledby="book-title" onClose={book.close}>
    <div className="heading">
      <h2 id="book-title">Phrasebook</h2>
      <span aria-live="polite">{book.saving ? 'Syncing…' : results.length + (results.length === 1 ? ' phrase' : ' phrases')}</span>
      <button onClick={() => edit(null)}>Add phrase</button>
      <button disabled={!results.length} onClick={() => exportCSV(results)}>Export CSV</button>
      <button onClick={() => dialog.current?.close()}>Close</button>
    </div>
    <input type="search" placeholder="Search phrasebook" aria-label="Search phrasebook"
      value={query} onInput={e => { search(e.currentTarget.value); show(50); }}/>
    <details className="backup">
      <summary>Backup &amp; import</summary>
      <button disabled={!entries.length} onClick={() => download('Phrasebook.json',
        new Blob([JSON.stringify({ version: 1, rows: entries })], { type: 'application/json' }))}>Export JSON</button>
      <button disabled={book.saving} onClick={() => backup.current?.click()}>Import JSON</button>
      <input hidden type="file" ref={backup} accept=".json" aria-label="Phrasebook backup" onChange={e => {
        const file = e.currentTarget.files?.[0];
        if (file) { search(''); void book.importFile(file); }
        e.currentTarget.value = '';
      }}/>
      <small>Imports new phrases only. Existing edits and deletions are kept.</small>
    </details>
    {book.error && <p role="alert">{book.error}</p>}
    <div className="book-scroll" ref={scroll}>
      {results.length ? <table aria-labelledby="book-title">
        <BookHead/>
        <tbody>{results.slice(0, limit).map(row => <tr key={row.key}>
          <th scope="row">{row.phrase}</th>
          <td lang="ko" data-label="Meaning">{row.meaning}</td>
          <td data-label="Similar phrases">{row.similar?.join(', ') || '—'}</td>
          <td data-label="Example">{row.example || '—'}</td>
          <td><button aria-label={'Edit ' + row.phrase} onClick={() => edit(row)}>Edit</button>
          <button aria-label={'Remove ' + row.phrase} onClick={() => {
            select(row); confirm.current?.showModal();
          }}>Remove</button></td>
        </tr>)}</tbody>
      </table> : !book.saving && !book.error && <p>{term ? 'No matching phrases.' : book.enabled
        ? 'Add a phrase or collect key phrases from confirmed captions.' : 'Add a phrase or enable auto-save in Settings.'}</p>}
      {results.length > limit && <button onClick={() => show(limit + 50)}>Show more</button>}
    </div>
    {editing !== undefined && <Editor entry={editing} save={book.save} finish={saved => {
      edit(undefined);
      if (saved) { search(''); show(50); scroll.current?.scrollTo(0, 0); }
    }}/>}
    <dialog ref={confirm} aria-labelledby="remove-title" onClose={e => e.stopPropagation()}>
      <h2 id="remove-title">Remove “{selected?.phrase}” from your phrasebook?</h2>
      <div className="actions">
        <button onClick={() => confirm.current?.close()}>Cancel</button>
        <button className="primary" onClick={() => { book.remove(selected!); confirm.current?.close(); }}>Remove</button>
      </div>
    </dialog>
  </dialog>;
}
