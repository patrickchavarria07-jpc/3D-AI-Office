import { defineConfig, loadEnv } from 'vite';
import { createGeminiMiddleware } from './server/gemini.js';
import { createShortsMiddleware } from './server/shorts-media.js';
import { createAttachmentsMiddleware } from './server/attachments.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'GEMINI_');
  const middleware = createGeminiMiddleware(process.env.GEMINI_API_KEY ?? env.GEMINI_API_KEY);
  const shorts = createShortsMiddleware(undefined, middleware.getApiKey);
  const attachments = createAttachmentsMiddleware();
  const mount = (server) => {
    server.middlewares.use(attachments);
    server.middlewares.use(shorts);
    server.middlewares.use(middleware);
  };
  return {
    plugins: [{ name: 'office-gemini', configureServer: mount, configurePreviewServer: mount }],
  };
});
