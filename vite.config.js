import { defineConfig } from 'vite'

// https://vite.dev/config/
export default defineConfig({
  logLevel: 'error', // Suppress warnings, only show errors
  server: {
    proxy: {
      '^/oidc/token$': {
        target: 'https://identity-provider-rs-production.up.railway.app',
        changeOrigin: true,
        rewrite: () => '/oauth/token',
        configure(proxy) {
          proxy.on('proxyReq', request => {
            request.removeHeader('cookie');
            request.removeHeader('authorization');
          });
        },
      },
      '/metrics': {
        target: 'http://127.0.0.1:9091',
      },
    },
  },
  preview: {
    allowedHosts: ['amd.tail6f8ba5.ts.net', '.ts.net'],
  },
});
