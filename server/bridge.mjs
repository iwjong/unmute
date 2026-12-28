import { WebSocketServer } from 'ws';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { coach, connectGoogle, speechClient, transcribe } from './google.mjs';
import { phrasebook } from './phrasebook.mjs';

const windows = process.platform === 'win32';
export function localRequest(req, port) {
  const host = req.headers.host;
  return ['127.0.0.1', 'localhost'].some(name => host === name + ':' + port) &&
    req.headers.origin === 'http://' + host;
}

function overlay(ws) {
  const script = fileURLToPath(new URL('./overlay.ps1', import.meta.url));
  const child = spawn('powershell.exe', ['-NoProfile', '-NonInteractive', '-STA', '-File', script],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] });
  const failed = () => ws.close(1011, 'overlay');
  child.on('error', failed);
  child.stdin.on('error', failed);
  child.once('exit', code => code === 0 ? ws.close(1000) : failed());
  child.stdout.once('data', () => ws.send('ready'));
  ws.once('close', () => child.stdin.end());
  ws.on('message', (data, binary) => {
    if (binary || child.stdin.writableLength > 65536) return failed();
    try {
      const { caption, terms, questions, opacity } = JSON.parse(data);
      if (![caption, terms, questions].every(s => typeof s === 'string')) return failed();
      child.stdin.write(JSON.stringify({ caption, terms, questions, opacity: Number(opacity) || 80 }) + '\n');
    } catch { failed(); }
  });
}

export function attachBridge(server, middleware, project, model, dropbox, web) {
  const sockets = new WebSocketServer({ noServer: true, maxPayload: 24000 });
  const allowed = req => web ? req.headers.origin === 'https://' + req.headers.host : localRequest(req, server.address()?.port);
  server.on('upgrade', async (req, socket, head) => {
    if (web && req.url !== '/api/speech') return socket.destroy();
    if (!['/api/speech', '/api/overlay'].includes(req.url)) return;
    if (!allowed(req) || (web && !await web.authorize(req))) return socket.destroy();
    sockets.handleUpgrade(req, socket, head, async ws => {
      ws.on('error', () => ws.terminate());
      if (req.url === '/api/overlay' && windows) return overlay(ws);
      if (req.url !== '/api/speech' || !project) return ws.close(1008);
      try {
        const speech = await speechClient(project);
        if (ws.readyState === ws.OPEN) transcribe(ws, speech, project);
      } catch { ws.close(1011, 'auth'); }
    });
  });
  middleware.use(async (req, res, next) => {
    if (!['/api/config', '/api/coach', '/api/phrasebook'].includes(req.url)) return next();
    res.setHeader('Content-Type', 'application/json');
    res.setHeader('Cache-Control', 'no-store');
    if (req.method !== 'POST' || !allowed(req)) return res.writeHead(403).end('{}');
    if (req.url === '/api/config') {
      const ready = project ? await connectGoogle(project).then(() => true, () => false) : false;
      return res.end(JSON.stringify({ cloud: !!project, ready, windows: !web && windows, hosted: !!web }));
    }
    const study = req.url === '/api/phrasebook';
    if (!study && !project) return res.writeHead(503).end('{}');
    try {
      let body = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        body += chunk;
        if (body.length > (study ? 48000 : 8000)) return res.writeHead(413).end('{}');
      }
      const context = JSON.parse(body);
      if (study) {
        const result = web ? await web.study(context) : phrasebook(context, undefined, dropbox);
        if (!result) return res.writeHead(400).end('{}');
        return res.end(JSON.stringify(result));
      }
      if (!Array.isArray(context) || context.length < 1 || context.length > 6 ||
          context.some(s => typeof s !== 'string' || s.length > 1200)) return res.writeHead(400).end('{}');
      res.end(JSON.stringify(await coach(project, model, context)));
    } catch (error) { res.writeHead(study ? (error instanceof SyntaxError ? 400 : 500) : 502).end('{}'); }
  });
}
