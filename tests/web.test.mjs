import assert from 'node:assert/strict';
import test from 'node:test';
import { once } from 'node:events';
import { cloudStudy } from '../server/cloud-study.mjs';
import { iapGuard, webServer } from '../server/web.mjs';

test('IAP verification requires the service audience, trusted issuer and owner email', async () => {
  let email = 'owner@example.com';
  const verify = iapGuard('aud', email, {
    async getIapPublicKeys() { return { pubkeys: {} }; },
    async verifySignedJwtWithCertsAsync(jwt, keys, audience, issuers) {
      assert.equal(audience, 'aud');
      assert.deepEqual(issuers, ['https://cloud.google.com/iap']);
      if (jwt !== 'verified') throw Error();
      return { getPayload: () => ({ email }) };
    },
  });
  const access = jwt => verify({ headers: { 'x-goog-iap-jwt-assertion': jwt } });
  assert.equal(await access(undefined), false);
  assert.equal(await access('invalid'), false);
  assert.equal(await access('verified'), true);
  email = 'different@example.com';
  assert.equal(await access('verified'), false);
});

test('web server checks static files, origin, API and the private file boundary', async t => {
  const server = webServer({ authorize: req => req.headers.authorization === 'test', study: async () => ({ rows: [] }) });
  server.listen(0, '127.0.0.1');
  await once(server, 'listening');
  t.after(() => server.close());
  const host = '127.0.0.1:' + server.address().port;
  const get = (path, options) => fetch('http://' + host + path, options);
  const headers = { authorization: 'test', origin: 'https://' + host };
  assert.equal((await get('/')).status, 403);
  assert.equal((await get('/api/phrasebook', { method: 'POST' })).status, 403);
  assert.equal((await get('/', { headers })).status, 200);
  assert.equal((await get('/.env.local', { headers })).status, 404);
  assert.equal((await get('/server/web.mjs', { headers })).status, 404);
  const post = origin => get('/api/phrasebook', { method: 'POST', headers: { ...headers, origin }, body: '{"action":"list"}' });
  assert.equal((await post('https://example.org')).status, 403);
  assert.deepEqual(await (await post(headers.origin)).json(), { rows: [] });
});

test('cloud storage retries a generation conflict without losing another device’s work', async () => {
  const row = { phrase: 'check in', meaning: '확인하다', similar: [], example: '' };
  let data, generation = 0, attempts = 0;
  const storage = { async request(req) {
    if (req.method !== 'POST') return { status: data ? 200 : 404, data, headers: new Headers({ 'x-goog-generation': String(generation) }) };
    assert.equal(req.params.ifGenerationMatch, String(generation));
    generation++;
    if (!attempts++) {
      data = { version: 1, rows: [{ ...row, phrase: 'review', key: 'review', manual: 1, source: '12345678-1234-1234-1234-123456789abc', updated: 1234 }] };
      return { status: 412 };
    }
    data = JSON.parse(req.data);
    return { status: 200 };
  } };
  const book = cloudStudy('test', storage);
  assert.equal((await book({ action: 'manual', row })).saved, true);
  assert.equal(attempts, 2);
  const next = cloudStudy('test', storage);
  assert.deepEqual((await next({ action: 'list' })).rows.map(r => r.phrase), ['check in', 'review']);
  assert.equal((await next({ action: 'manual', row })).conflict, 'duplicate');
  assert.equal(await next({ action: 'configure', enabled: true }), null);
  assert.equal(attempts, 2);
});
