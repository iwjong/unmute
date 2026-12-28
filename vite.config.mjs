import { defineConfig, loadEnv } from 'vite';
import { attachBridge } from './server/bridge.mjs';

export default defineConfig(({ mode }) => {
  const { GOOGLE_CLOUD_PROJECT, UNMUTE_GEMINI_MODEL } = loadEnv(mode, process.cwd(), '');
  const configure = server => {
    attachBridge(server.httpServer, server.middlewares, GOOGLE_CLOUD_PROJECT, UNMUTE_GEMINI_MODEL);
  };
  return {
    // Keep the Google SDK and credentials in Node, out of the renderer bundle.
    plugins: [{ name: 'unmute-loopback', configureServer: configure, configurePreviewServer: configure }],
  };
});
