import { defineConfig, loadEnv } from 'vite';
import { createGeminiMiddleware } from './server/gemini.js';

export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), 'GEMINI_');
  const middleware = createGeminiMiddleware(process.env.GEMINI_API_KEY ?? env.GEMINI_API_KEY);
  const mount = (server) => { server.middlewares.use(middleware); };
  return {
    plugins: [{ name: 'office-gemini', configureServer: mount, configurePreviewServer: mount }],
  };
});
