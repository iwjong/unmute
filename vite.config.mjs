import { defineConfig, loadEnv } from 'vite';
import { attachBridge } from './server/bridge.mjs';
import { join } from 'node:path';
import { homedir } from 'node:os';

export default defineConfig(({ mode }) => {
  const { GOOGLE_CLOUD_PROJECT, UNMUTE_GEMINI_MODEL, UNMUTE_DROPBOX_DIR } = loadEnv(mode, process.cwd(), '');
  const dropbox = process.env.UNMUTE_DATA_DIR ? { path: join(process.env.UNMUTE_DATA_DIR, 'unmute'), enabled: false } : {
    path: UNMUTE_DROPBOX_DIR || join(homedir(), 'Dropbox', 'unmute'),
    enabled: !!UNMUTE_DROPBOX_DIR,
  };
  const configure = server => {
    attachBridge(server.httpServer, server.middlewares, GOOGLE_CLOUD_PROJECT, UNMUTE_GEMINI_MODEL, dropbox);
  };
  return {
    // Keep the Google SDK and credentials in Node, out of the renderer bundle.
    plugins: [{ name: 'unmute-loopback', configureServer: configure, configurePreviewServer: configure }],
  };
});
