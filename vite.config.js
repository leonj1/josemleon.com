import { defineConfig, loadEnv } from 'vite';
import { createAuthHandler } from './server/auth.js';
import { isPublicationPath, publicationRedirectHref } from './src/lib/publication-redirect.js';

function publicationRedirect(req, res, next) {
  const url = new URL(req.url || '/', 'http://localhost');
  if (!isPublicationPath(url.pathname)) {
    next();
    return;
  }
  res.statusCode = 301;
  res.setHeader('Location', publicationRedirectHref(url.search));
  res.end();
}

export default defineConfig(({ mode }) => {
  const { VITE_OIDC_ORIGIN } = loadEnv(mode, process.cwd());
  function installAuth(server) {
    server.middlewares.use(publicationRedirect);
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
