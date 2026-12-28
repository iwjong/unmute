import { DatabaseSync } from 'node:sqlite';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, statSync, unlinkSync, writeFileSync } from 'node:fs';
import { homedir } from 'node:os';
import { dirname, join } from 'node:path';

const folder = process.env.UNMUTE_DATA_DIR || join(homedir(), '.unmute');
const keyOf = phrase => phrase.trim().toLowerCase().replace(/’/g, "'").replace(/\s+/g, ' ');
const text = (s, max) => typeof s === 'string' && s.trim() && s.length <= max && !/[\r\n\0]/.test(s);
const time = value => Number.isSafeInteger(value) && value >= 0 && value < 8640000000000000;
function valid(row, manual = false) {
  return text(row?.phrase, 70) && text(row.meaning, 100) && (text(row.example, 240) || (manual && row.example === '')) &&
    Array.isArray(row.similar) && (manual ? row.similar.length <= 8 : row.similar.length === 2) &&
    row.similar.every(s => text(s, 80));
}

function initialize(db) {
  db.exec('PRAGMA busy_timeout = 2000; BEGIN IMMEDIATE; CREATE TABLE IF NOT EXISTS phrases (' +
    'key TEXT PRIMARY KEY, phrase TEXT, meaning TEXT, similar TEXT, example TEXT, updated INTEGER)');
  if (!db.prepare('PRAGMA user_version').get().user_version) {
    db.exec("ALTER TABLE phrases ADD COLUMN manual INTEGER DEFAULT 0;" +
      "ALTER TABLE phrases ADD COLUMN source TEXT DEFAULT '';" +
      "CREATE TABLE storage (device TEXT, enabled INTEGER); PRAGMA user_version = 1");
    db.prepare('INSERT INTO storage (device) VALUES (?)').run(randomUUID());
  }
  return db.prepare('SELECT * FROM storage').get();
}

const snapshotName = id => 'phrasebook-' + id + '.json';
// Avoid replaying every study entry during each live caption. Only cache committed imports.
const imported = new Map();
function revisionOf(name) {
  const { size, mtimeMs, ctimeMs } = statSync(name);
  return [size, mtimeMs, ctimeMs].join('/');
}
function snapshot(db, device) {
  const rows = db.prepare('SELECT * FROM phrases ORDER BY key').all()
    .map(row => ({ ...row, source: row.source || device, similar: JSON.parse(row.similar) }));
  return { version: 1, rows };
}
function publish(db, path, device) {
  const file = join(path, snapshotName(device));
  const json = JSON.stringify(snapshot(db, device));
  if (existsSync(file) && readFileSync(file, 'utf8') === json) return;
  const temp = file + '.' + randomUUID() + '.tmp';
  try {
    writeFileSync(temp, json, { flag: 'wx', mode: 0o600, flush: true });
    renameSync(temp, file);
    imported.get(device).set(file, revisionOf(file));
  } finally {
    if (existsSync(temp)) unlinkSync(temp);
  }
}

// Each device publishes its own snapshot. Merge at row level, including deletion markers.
function receive(path, device, put) {
  if (!existsSync(dirname(path))) throw new Error('Dropbox folder missing');
  mkdirSync(path, { recursive: true });
  const revisions = new Map();
  for (const file of readdirSync(path, { withFileTypes: true })) {
    if (!file.isFile() || !/^phrasebook-[a-f0-9-]{36}\.json$/.test(file.name)) continue;
    const name = join(path, file.name);
    const revision = revisionOf(name);
    revisions.set(name, revision);
    if (imported.get(device)?.get(name) === revision) continue;
    restore(JSON.parse(readFileSync(name, 'utf8')), put);
  }
  return revisions;
}

function restore(data, put) {
  if (data.version !== 1 || !Array.isArray(data.rows)) throw new Error('Unsupported phrasebook');
  for (const row of data.rows) {
    if (!text(row.key, 100) || !time(row.updated) || !/^[a-f0-9-]{36}$/.test(row.source) ||
        ![0, 1].includes(row.manual) || !(row.manual && row.phrase === null ||
          valid(row, !!row.manual) && keyOf(row.phrase) === row.key)) throw new Error('Invalid phrasebook');
    put(row, row.manual, row.source);
  }
}

export function phrasebook(input, directory = folder, dropbox = null, remote = null) {
  const { action, rows, phrase, row, original, enabled } = input ?? {};
  switch (action) {
    case 'import':
      if (!Array.isArray(rows) || !rows.length || rows.length > 16 || !rows.every(r => valid(r, true))) return null;
      break;
    case 'save':
      if (!Array.isArray(rows) || !rows.length || rows.length > 32 || !rows.every(r => valid(r) && time(r.updated))) return null;
      break;
    case 'manual':
      if (!valid(row, true) || (original && (!text(original.phrase, 70) || !time(original.updated)))) return null;
      break;
    case 'remove': if (!text(phrase, 70)) return null; break;
    case 'configure': if (!dropbox || typeof enabled !== 'boolean') return null; break;
    case 'status': case 'list': break;
    default: return null;
  }

  if (!remote) mkdirSync(directory, { recursive: true, mode: 0o700 });
  const db = new DatabaseSync(remote ? ':memory:' : join(directory, 'phrasebook.sqlite'));
  try {
    const storage = initialize(db);
    const device = storage.device;
    if (action === 'configure') db.prepare('UPDATE storage SET enabled = ?').run(Number(enabled));
    const sync = dropbox && (action === 'configure' ? enabled : storage.enabled ?? dropbox.enabled);
    const write = db.prepare(
      'INSERT INTO phrases (key, phrase, meaning, similar, example, updated, manual, source) VALUES (?, ?, ?, ?, ?, ?, ?, ?) ' +
      'ON CONFLICT(key) DO UPDATE SET phrase=excluded.phrase, meaning=excluded.meaning, similar=excluded.similar, ' +
      'example=excluded.example, updated=excluded.updated, manual=excluded.manual, source=excluded.source ' +
      'WHERE (excluded.manual, excluded.updated, excluded.source) > (phrases.manual, phrases.updated, phrases.source)');
    function put(r, manual, source = device) {
      if (r.phrase === null) write.run(r.key, null, '', '[]', '', r.updated, 1, source);
      else write.run(keyOf(r.phrase), r.phrase.trim(), r.meaning.trim(), JSON.stringify(r.similar),
        r.example.trim(), r.updated, manual, source);
    }
    const find = db.prepare('SELECT * FROM phrases WHERE key = ?');
    if (remote) restore(remote.data, put);
    let warning = false, revisions;
    if (sync) {
      try { revisions = receive(dropbox.path, device, put); }
      catch { warning = true; }
    }
    let result = { saved: true };
    if (action === 'import') {
      for (const r of rows) {
        if (!find.get(keyOf(r.phrase))) put({ ...r, updated: Date.now() }, 1);
      }
    } else if (action === 'save') {
      for (const r of rows) {
        if (r.contextual === false && find.get(keyOf(r.phrase))) continue;
        put(r, 0);
      }
    } else if (action === 'manual' || action === 'remove') {
      const from = action === 'remove' ? phrase : original?.phrase;
      const key = from && keyOf(from);
      const old = key && find.get(key);
      const target = action === 'manual' && find.get(keyOf(row.phrase));
      const expected = action === 'remove' ? input.updated : original?.updated;
      if (key && expected != null && (!old?.phrase || old.updated !== expected)) result = { conflict: 'changed' };
      else if (target?.phrase && target.key !== key) result = { conflict: 'duplicate' };
      else {
        const updated = Math.max(Date.now(), (old?.updated || 0) + 1, (target?.updated || 0) + 1);
        if (key && (action === 'remove' || key !== keyOf(row.phrase))) put({ key, phrase: null, updated }, 1);
        if (action === 'manual') put({ ...row, updated }, 1);
      }
    } else if (action === 'list') {
      result = { rows: db.prepare('SELECT key, phrase, meaning, similar, example, updated FROM phrases ' +
        'WHERE phrase IS NOT NULL ORDER BY updated DESC, rowid DESC').all().map(r => ({ ...r, similar: JSON.parse(r.similar) })) };
    }
    db.exec('COMMIT');
    if (remote && result.saved) remote.next = snapshot(db, device);
    if (sync && !warning) {
      imported.set(device, revisions);
      try { publish(db, dropbox.path, device); }
      catch { warning = true; }
    }
    if (dropbox) result.dropbox = warning ? 'error' : sync ? 'folder' : 'off';
    return result;
  } finally {
    db.close();
  }
}
