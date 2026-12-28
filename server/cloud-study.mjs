import { GoogleAuth } from 'google-auth-library';
import { phrasebook } from './phrasebook.mjs';

const auth = new GoogleAuth({ scopes: ['https://www.googleapis.com/auth/devstorage.read_write'] });

// Cloud Run instances are disposable. Commit only against the object generation we read.
export function cloudStudy(bucket, client = auth) {
  const object = 'phrasebook.json';
  const base = 'https://storage.googleapis.com/';
  return async input => {
    if (input?.action === 'configure') return null;
    for (let attempt = 0; attempt < 5; attempt++) {
      const res = await client.request({
        url: base + 'storage/v1/b/' + bucket + '/o/' + object + '?alt=media',
        validateStatus: status => status === 200 || status === 404,
        responseType: 'json', timeout: 6000,
      });
      const empty = res.status === 404;
      const generation = empty ? '0' : res.headers.get('x-goog-generation');
      if (!generation) throw new Error('Storage generation missing');
      const remote = { data: empty ? { version: 1, rows: [] } : res.data };
      const result = phrasebook(input, undefined, null, remote);
      if (!result) return null;
      result.dropbox = 'cloud';
      if (!remote.next || JSON.stringify(remote.data) === JSON.stringify(remote.next)) return result;
      const write = await client.request({
        method: 'POST', url: base + 'upload/storage/v1/b/' + bucket + '/o',
        params: { uploadType: 'media', name: object, ifGenerationMatch: generation },
        headers: { 'Content-Type': 'application/json' }, data: JSON.stringify(remote.next),
        validateStatus: status => status === 200 || status === 412, timeout: 6000,
      });
      if (write.status === 200) return result;
    }
    throw new Error('Concurrent phrasebook updates');
  };
}
