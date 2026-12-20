import { defineConfig, loadEnv } from 'vite';
import { createAuthHandler } from './server/auth.js';

export default defineConfig(({ mode }) => {
  const { VITE_OIDC_ORIGIN } = loadEnv(mode, process.cwd());
  function installAuth(server) {
    server.middlewares.use(createAuthHandler(VITE_OIDC_ORIGIN));
  }

  return {
    logLevel: 'error',
    plugins: [{
      name: 'site-auth',
      configureServer: installAuth,
      configurePreviewServer: installAuth,
    }],
    server: {
      proxy: {
        '/metrics': { target: 'http://127.0.0.1:9091' },
      },
    },
    preview: {
      allowedHosts: ['amd.tail6f8ba5.ts.net', '.ts.net'],
    },
  };
});
