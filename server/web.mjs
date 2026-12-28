import { createServer } from 'node:http';
import { readdirSync, readFileSync } from 'node:fs';
import { extname } from 'node:path';
import { OAuth2Client } from 'google-auth-library';
import { attachBridge } from './bridge.mjs';
import { cloudStudy } from './cloud-study.mjs';

export function iapGuard(audience, owner, client = new OAuth2Client()) {
  if (!audience || !owner) throw new Error('Missing private access settings');
  let keys, expiry = 0;
  return async req => {
    const jwt = req.headers['x-goog-iap-jwt-assertion'];
    if (typeof jwt !== 'string') return false;
    try {
      if (!keys || Date.now() >= expiry) {
        keys = (await client.getIapPublicKeys()).pubkeys;
        expiry = Date.now() + 300000;
      }
      const ticket = await client.verifySignedJwtWithCertsAsync(jwt, keys, audience, ['https://cloud.google.com/iap']);
      return ticket.getPayload()?.email?.toLowerCase() === owner.toLowerCase();
    } catch { return false; }
  };
}

export function webServer({ authorize, study, project, model }) {
  const mime = { '.js': 'text/javascript', '.css': 'text/css', '.html': 'text/html', '.svg': 'image/svg+xml' };
  const files = new Map(['index.html', 'pcm.js', 'icon.svg', ...readdirSync('dist/assets').map(f => 'assets/' + f)]
    .map(file => ['/' + file, readFileSync('dist/' + file)]));
  let api;
  const server = createServer(async (req, res) => {
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'no-referrer');
    res.setHeader('Content-Security-Policy', "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'");
    if (!await authorize(req)) return res.writeHead(403).end('Access denied');
    return api(req, res, () => {
      const path = req.url.split('?')[0] || '/';
      const file = path === '/' ? '/index.html' : path;
      if (!files.has(file) || !['GET', 'HEAD'].includes(req.method)) return res.writeHead(404).end();
      res.setHeader('Content-Type', mime[extname(file)] + '; charset=utf-8');
      res.end(files.get(file));
    });
  });
  attachBridge(server, { use(handler) { api = handler; } }, project, model, null, { authorize, study });
  return server;
}

export function start(env) {
  if (!env.STUDY_BUCKET || !env.GOOGLE_CLOUD_PROJECT) throw new Error('Missing cloud settings');
  return webServer({
    authorize: iapGuard(env.IAP_AUDIENCE, env.UNMUTE_OWNER),
    study: cloudStudy(env.STUDY_BUCKET), project: env.GOOGLE_CLOUD_PROJECT, model: env.UNMUTE_GEMINI_MODEL,
  }).listen(Number(env.PORT || 8080), '0.0.0.0');
}
