import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import { authority, clientId, productionOrigin } from '../src/lib/oidc-config.js';

const ownerEmail = 'leonj1@gmail.com';

function isOwner(claims) {
  return claims.email === ownerEmail && claims.email_verified === true;
}

export function createAuthHandler(origin = productionOrigin, request = fetch) {
  const keys = createRemoteJWKSet(new URL('/.well-known/jwks.json', authority), {
    [customFetch]: request,
  });

  async function authorize(idToken, accessToken) {
    const { payload } = await jwtVerify(idToken, keys, {
      issuer: authority,
      audience: clientId,
      algorithms: ['RS256'],
      requiredClaims: ['sub', 'exp', 'iat'],
    });
    if (payload.token_use !== 'id' || typeof payload.sub !== 'string' || !payload.sub) return null;
    if (payload.aud !== clientId || (payload.azp !== undefined && payload.azp !== clientId)) return null;

    // The email scope can supply claims through UserInfo instead of the ID token.
    if (!isOwner(payload)) {
      // Missing claims can be resolved, but never override a conflicting claim.
      if (payload.email !== undefined && payload.email !== ownerEmail) return null;
      if (payload.email_verified !== undefined && payload.email_verified !== true) return null;
      const response = await request(authority + '/userinfo', {
        headers: { Authorization: 'Bearer ' + accessToken },
        redirect: 'error',
        signal: AbortSignal.timeout(5000),
      });
      if (!response.ok) return null;
      const info = await response.json();
      if (info.sub !== payload.sub || !isOwner(info)) return null;
    }
    return { sub: payload.sub, name: payload.name, email: ownerEmail };
  }

  async function exchangeCode(form) {
    const code = form.get('code');
    const verifier = form.get('code_verifier');
    const redirect = origin + '/callback';
    if (!code || !verifier || form.get('grant_type') !== 'authorization_code' ||
        form.get('client_id') !== clientId || form.get('redirect_uri') !== redirect) {
      return null;
    }
    return request(authority + '/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code', client_id: clientId, redirect_uri: redirect,
        code, code_verifier: verifier,
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
  }

  return async function auth(req, res, next) {
    const exchange = req.url === '/oidc/token';
    if (!exchange && req.url !== '/oidc/session') return next();
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') return send(405, { error: 'invalid_request' });
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16384) return send(413, { error: 'invalid_request' });
      }
      const form = new URLSearchParams(body);
      let tokens;
      if (exchange) {
        const response = await exchangeCode(form);
        if (!response) return send(400, { error: 'invalid_request' });
        if (!response.ok) return send(400, { error: 'invalid_grant' });
        tokens = await response.json();
      } else {
        tokens = { id_token: form.get('id_token'), access_token: form.get('access_token') };
      }
      if (!tokens.id_token || !tokens.access_token) return send(401, { error: 'invalid_token' });

      const profile = await authorize(tokens.id_token, tokens.access_token);
      if (!profile) return send(403, { error: 'access_denied' });
      return send(200, exchange ? tokens : profile);
    } catch {
      // Never echo provider responses, credentials or validation details.
      return send(401, { error: 'invalid_token' });
    }
  };
}
