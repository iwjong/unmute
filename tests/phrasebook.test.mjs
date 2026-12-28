import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { phrasebook } from '../server/phrasebook.mjs';

function computers(t) {
  const dir = mkdtempSync(join(tmpdir(), 'unmute-devices-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const path = join(dir, 'unmute');
  const pc = name => input => phrasebook(input, join(dir, name), { path, enabled: true });
  return { a: pc('a'), b: pc('b'), path, dir };
}
const term = { phrase: 'touch base', meaning: '잠깐 연락하다', similar: [], example: '' };
const list = pc => pc({ action: 'list' }).rows;
const edit = (pc, row, original) => pc({ action: 'manual', row, original });

test('two local databases exchange manual edits, prevent overwrites and propagate removals', t => {
  const { a, b, path } = computers(t);
  assert.equal(edit(a, { ...term, transcript: 'private details' }).dropbox, 'folder');
  const original = list(b)[0];
  assert.equal(original.meaning, term.meaning);
  assert.equal(edit(b, { ...term, phrase: 'TOUCH  BASE' }).conflict, 'duplicate');
  assert.equal(edit(b, { ...term, meaning: '교신하다' }, original).saved, true);
  assert.equal(edit(a, { ...term, meaning: 'stale' }, original).conflict, 'changed');
  a({ action: 'save', rows: [{ ...term, meaning: '자동 분석', similar: ['check in', 'catch up'],
    example: 'Can we touch base?', contextual: true, updated: Date.now() + 1000 }] });
  assert.equal(list(a)[0].meaning, '교신하다');
  assert.equal(edit(a, { ...term, phrase: 'catch up' }, list(a)[0]).saved, true);
  assert.deepEqual(list(b).map(row => row.phrase), ['catch up']);
  assert.equal(b({ action: 'remove', phrase: 'catch up' }).saved, true);
  assert.deepEqual(list(a), []);
  assert.equal(edit(a, { ...term, phrase: 'catch up' }).saved, true);
  assert.equal(list(b).length, 1);
  const files = readdirSync(path);
  assert.equal(files.length, 2);
  for (const file of files) {
    assert.match(file, /^phrasebook-.*\.json$/);
    assert.doesNotMatch(readFileSync(join(path, file), 'utf8'), /private details/);
  }
});

test('independent changes merge on reconnect and local edits survive unavailable Dropbox', t => {
  const { a, b, dir } = computers(t);
  a({ action: 'configure', enabled: false });
  edit(a, term);
  edit(b, { ...term, phrase: 'look into' });
  assert.equal(list(a).length, 1);
  assert.equal(list(b).length, 1);
  a({ action: 'configure', enabled: true });
  assert.equal(list(b).length, 2);
  const result = phrasebook({ action: 'manual', row: { ...term, phrase: 'work out' } }, join(dir, 'a'),
    { path: join(dir, 'absent', 'unmute'), enabled: true });
  assert.equal(result.dropbox, 'error');
  assert.equal(result.saved, true);
  assert.equal(list(a).length, 3);
  assert.equal(list(b).length, 3);
});
