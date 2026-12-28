import assert from 'node:assert/strict';
import test from 'node:test';
import { EventEmitter, once } from 'node:events';
import { mkdtempSync, rmSync, rmdirSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import { phrasebook } from '../server/phrasebook.mjs';
import { localRequest } from '../server/bridge.mjs';
import { cleanGuide, transcribe } from '../server/google.mjs';
import { quickGuide, timestamp } from '../src/ui/live/guide.ts';

test('loopback requests require matching port, host and origin', () => {
  const check = (host, origin) => localRequest({ headers: { host, origin } }, 1420);
  assert.equal(check('127.0.0.1:1420', 'http://127.0.0.1:1420'), true);
  assert.equal(check('localhost:1420', 'https://example.org'), false);
  assert.equal(check('localhost:1420', undefined), false);
  assert.equal(check('other:1420', 'http://other:1420'), false);
});
test('file storage rejects incomplete batches and preserves contextual definitions on duplicate imports', t => {
  const dir = mkdtempSync(join(tmpdir(), 'unmute-study-'));
  t.after(() => {
    rmSync(join(dir, 'phrasebook.sqlite'), { force: true });
    // This directory was created above and is now empty.
    rmdirSync(dir);
  });
  const save = (...rows) => phrasebook({ action: 'save', rows }, dir);
  const list = () => phrasebook({ action: 'list' }, dir).rows;
  const entry = { phrase: 'go over', meaning: '검토하다', similar: ['review', 'check'], example: 'Can we go over this?', updated: 15 };
  assert.equal(save(entry, { ...entry, similar: [] }), null);
  assert.deepEqual(list(), []);
  assert.deepEqual(save({ ...entry, transcript: 'private' }), { saved: true });
  save({ ...entry, phrase: 'GO  OVER', meaning: '살펴보다', updated: 24, contextual: false });
  save({ ...entry, meaning: '이전 뜻', updated: 10 });
  assert.deepEqual({ ...list()[0] }, { ...entry, key: 'go over' });
  assert.equal(list().length, 1);
  phrasebook({ action: 'remove', phrase: 'Go over' }, dir);
  assert.deepEqual(list(), []);
});

test('study entries use the latest caption and exclude copied examples or extra fields', () => {
  const context = ['We should wait.', 'Can we defer the launch?'];
  const entry = { phrase: 'defer', meaning: '연기하다', similar: ['postpone', 'put off'], example: 'Let’s defer the decision.' };
  const terms = [{ ...entry, phrase: 'wait' }, { ...entry, example: context[1] },
    { ...entry, similar: ['delay', 42] }, { ...entry, transcript: context }];
  assert.deepEqual(cleanGuide({ terms, questions: [] }, context).terms, [entry]);
});

test('quick guide preserves wording, avoids fragments and handles small talk', () => {
  const guide = quickGuide('We PUSHED BACK the launch to iron out issues.');
  assert.deepEqual(guide.terms.map(t => t.phrase), ['PUSHED BACK', 'iron out']);
  assert.match(guide.questions[0].en, /timeline/);
  assert.deepEqual(quickGuide('Good morning.'), { terms: [], questions: [] });
  assert.equal(quickGuide('deadlines').terms.length, 0);
  assert.equal(timestamp(3610), '60:10');
});

test('speech v2 config, partial replacement, final, rotation and cleanup', async () => {
  const ws = new EventEmitter();
  const received = [], streams = [];
  ws.send = message => received.push(JSON.parse(message));
  ws.close = code => { ws.code = code; ws.emit('close'); };
  const speech = { _streamingRecognize() {
    const stream = new EventEmitter();
    stream.messages = [];
    stream.write = message => stream.messages.push(message);
    stream.end = () => stream.emit('end');
    stream.destroy = () => { stream.closed = true; };
    streams.push(stream);
    ws.emit('rotated');
    return stream;
  } };
  transcribe(ws, speech, 'project', 30);
  try {
    const first = streams[0];
    assert.equal(first.messages[0].recognizer, 'projects/project/locations/global/recognizers/_');
    assert.equal(first.messages[0].streamingConfig.config.explicitDecodingConfig.sampleRateHertz, 16000);
    ws.emit('message', Buffer.alloc(3200), true);
    assert.equal(first.messages[1].audio.length, 3200);
    const result = (transcript, isFinal = false) => ({ isFinal, alternatives: [{ transcript }] });
    first.emit('data', { results: [result('we'), result('can')] });
    first.emit('data', { results: [result('We can.', true)] });
    assert.deepEqual(received, [{ ready: true }, { text: 'we can', final: false }, { text: 'We can.', final: true }]);
    await once(ws, 'rotated');
    assert.equal(streams.length, 2);
    ws.emit('message', Buffer.alloc(3200), true);
    assert.equal(streams[1].messages[1].audio.length, 3200);
    ws.emit('message', Buffer.alloc(24002), true);
    assert.equal(ws.code, 1011);
    assert.equal(streams[1].closed, true);
  } finally { ws.emit('close'); }
});
