import { defineConfig, loadEnv } from 'vite';
import { createGeminiMiddleware } from './server/gemini.js';
import { createShortsMiddleware } from './server/shorts-media.js';
import { createAttachmentsMiddleware } from './server/attachments.js';
import { createBackendsMiddleware } from './server/backends.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), ['GEMINI_', 'PYTHON_PATH', 'FFMPEG_PATH', 'KOKORO_MODEL_DIR']);
  // Local tool paths can live in .env.local like the Gemini key, so the Run
  // button and video renderer find the interpreter and FFmpeg without shell
  // environment setup. Real shell environment variables still win.
  for (const key of ['PYTHON_PATH', 'FFMPEG_PATH', 'KOKORO_MODEL_DIR']) {
    if (process.env[key] === undefined && env[key]?.trim()) process.env[key] = env[key].trim();
  }
  const middleware = createGeminiMiddleware(process.env.GEMINI_API_KEY ?? env.GEMINI_API_KEY);
  const shorts = createShortsMiddleware(undefined, middleware.getApiKey);
  const attachments = createAttachmentsMiddleware();
  const backends = createBackendsMiddleware(undefined, { getApiKey: middleware.getApiKey });
  const mount = (server) => {
    server.middlewares.use(attachments);
    server.middlewares.use(backends);
    server.middlewares.use(shorts);
    server.middlewares.use(middleware);
  };
  return {
    plugins: [{ name: 'office-gemini', configureServer: mount, configurePreviewServer: mount }],
  };
});
