import { createServer } from 'node:http';
import { createAuthHandler } from './auth.js';

const auth = createAuthHandler();
createServer((req, res) => {
  auth(req, res, () => res.writeHead(404).end());
}).listen('/run/site-auth/http.sock');
