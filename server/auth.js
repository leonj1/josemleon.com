import { createRemoteJWKSet, customFetch, jwtVerify } from 'jose';
import { authority, clientId, productionOrigin } from '../src/lib/oidc-config.js';

const ownerEmail = 'leonj1@gmail.com';
const jwtLike = /(?:[A-Za-z0-9_-]{8,}\.){2}[A-Za-z0-9_-]{8,}/g;

function isOwner(claims) {
  return claims.email === ownerEmail && claims.email_verified === true;
}

function redact(value) {
  if (value == null) return value;
  return String(value).replace(jwtLike, '[redacted]').slice(0, 240);
}

function logAuthFailure(fields) {
  console.error(JSON.stringify({
    ts: new Date().toISOString(),
    source: 'site-auth',
    ...fields,
  }));
}

function joseFailure(error) {
  return {
    name: error?.name,
    code: error?.code,
    message: redact(error?.message),
    claim: error?.claim,
    claim_reason: error?.reason,
  };
}

async function readOAuthError(response) {
  const text = await response.text();
  if (!text) return {};
  try {
    const json = JSON.parse(text);
    return {
      oauth_error: typeof json.error === 'string' ? json.error : undefined,
      oauth_error_description: redact(json.error_description),
    };
  } catch {
    return { oauth_error_body: 'non_json' };
  }
}

export function createAuthHandler(origin = productionOrigin, request = fetch) {
  const keys = createRemoteJWKSet(new URL('/.well-known/jwks.json', authority), {
    [customFetch]: request,
  });

  async function authorize(route, idToken, accessToken) {
    let payload;
    try {
      ({ payload } = await jwtVerify(idToken, keys, {
        issuer: [authority, authority + '/'],
        audience: clientId,
        algorithms: ['RS256'],
        requiredClaims: ['sub', 'exp', 'iat'],
      }));
    } catch (error) {
      logAuthFailure({ route, reason: 'jwt_verify_failed', ...joseFailure(error) });
      return { status: 401, error: 'invalid_token' };
    }

    if (payload.token_use !== 'id') {
      logAuthFailure({ route, reason: 'claim_check_failed', check: 'token_use' });
      return { status: 403, error: 'access_denied' };
    }
    if (typeof payload.sub !== 'string' || !payload.sub) {
      logAuthFailure({ route, reason: 'claim_check_failed', check: 'sub' });
      return { status: 403, error: 'access_denied' };
    }
    if (payload.aud !== clientId) {
      logAuthFailure({ route, reason: 'claim_check_failed', check: 'aud' });
      return { status: 403, error: 'access_denied' };
    }
    if (payload.azp !== undefined && payload.azp !== clientId) {
      logAuthFailure({ route, reason: 'claim_check_failed', check: 'azp' });
      return { status: 403, error: 'access_denied' };
    }

    // The email scope can supply claims through UserInfo instead of the ID token.
    if (!isOwner(payload)) {
      // Missing claims can be resolved, but never override a conflicting claim.
      if (payload.email !== undefined && payload.email !== ownerEmail) {
        logAuthFailure({ route, reason: 'claim_check_failed', check: 'email' });
        return { status: 403, error: 'access_denied' };
      }
      if (payload.email_verified !== undefined && payload.email_verified !== true) {
        logAuthFailure({
          route,
          reason: 'claim_check_failed',
          check: 'email_verified',
          email_verified_type: typeof payload.email_verified,
        });
        return { status: 403, error: 'access_denied' };
      }

      let response;
      try {
        response = await request(authority + '/userinfo', {
          headers: { Authorization: 'Bearer ' + accessToken },
          redirect: 'error',
          signal: AbortSignal.timeout(5000),
        });
      } catch (error) {
        logAuthFailure({
          route,
          reason: 'userinfo_request_failed',
          name: error?.name,
          message: redact(error?.message),
        });
        return { status: 401, error: 'invalid_token' };
      }
      if (!response.ok) {
        logAuthFailure({
          route,
          reason: 'userinfo_http_error',
          status: response.status,
          ...(await readOAuthError(response)),
        });
        return { status: 403, error: 'access_denied' };
      }

      let info;
      try {
        info = await response.json();
      } catch (error) {
        logAuthFailure({
          route,
          reason: 'userinfo_invalid_json',
          status: response.status,
          name: error?.name,
          message: redact(error?.message),
        });
        return { status: 401, error: 'invalid_token' };
      }
      if (info.sub !== payload.sub) {
        logAuthFailure({ route, reason: 'userinfo_check_failed', check: 'sub' });
        return { status: 403, error: 'access_denied' };
      }
      if (info.email !== ownerEmail) {
        logAuthFailure({ route, reason: 'userinfo_check_failed', check: 'email' });
        return { status: 403, error: 'access_denied' };
      }
      if (info.email_verified !== true) {
        logAuthFailure({
          route,
          reason: 'userinfo_check_failed',
          check: 'email_verified',
          email_verified_type: typeof info.email_verified,
        });
        return { status: 403, error: 'access_denied' };
      }
    }
    return { profile: { sub: payload.sub, name: payload.name, email: ownerEmail } };
  }

  function inspectExchangeParams(form) {
    const redirect = origin + '/callback';
    const missing = ['code', 'code_verifier'].filter(name => !form.get(name));
    const grantTypeOk = form.get('grant_type') === 'authorization_code';
    const clientIdOk = form.get('client_id') === clientId;
    const redirectOk = form.get('redirect_uri') === redirect;
    if (missing.length || !grantTypeOk || !clientIdOk || !redirectOk) {
      return {
        missing,
        grant_type_ok: grantTypeOk,
        client_id_ok: clientIdOk,
        redirect_uri_ok: redirectOk,
      };
    }
    return null;
  }

  async function exchangeCode(form) {
    const redirect = origin + '/callback';
    return request(authority + '/oauth/token', {
      method: 'POST',
      body: new URLSearchParams({
        grant_type: 'authorization_code', client_id: clientId, redirect_uri: redirect,
        code: form.get('code'), code_verifier: form.get('code_verifier'),
      }),
      redirect: 'error',
      signal: AbortSignal.timeout(10000),
    });
  }

  return async function auth(req, res, next) {
    const exchange = req.url === '/oidc/token';
    if (!exchange && req.url !== '/oidc/session') return next();
    const route = exchange ? '/oidc/token' : '/oidc/session';
    const send = (status, body) => {
      res.writeHead(status, { 'Content-Type': 'application/json', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (req.method !== 'POST') {
      logAuthFailure({ route, reason: 'method_not_allowed', method: req.method });
      return send(405, { error: 'invalid_request' });
    }
    try {
      let body = '';
      for await (const chunk of req) {
        body += chunk;
        if (body.length > 16384) {
          logAuthFailure({ route, reason: 'body_too_large' });
          return send(413, { error: 'invalid_request' });
        }
      }
      const form = new URLSearchParams(body);
      let tokens;
      if (exchange) {
        const invalid = inspectExchangeParams(form);
        if (invalid) {
          logAuthFailure({ route, reason: 'invalid_request', ...invalid });
          return send(400, { error: 'invalid_request' });
        }
        const response = await exchangeCode(form);
        if (!response.ok) {
          logAuthFailure({
            route,
            reason: 'token_exchange_failed',
            status: response.status,
            ...(await readOAuthError(response)),
          });
          return send(400, { error: 'invalid_grant' });
        }
        try {
          tokens = await response.json();
        } catch (error) {
          logAuthFailure({
            route,
            reason: 'token_exchange_invalid_json',
            status: response.status,
            name: error?.name,
            message: redact(error?.message),
          });
          return send(401, { error: 'invalid_token' });
        }
      } else {
        tokens = { id_token: form.get('id_token'), access_token: form.get('access_token') };
      }
      if (!tokens.id_token || !tokens.access_token) {
        logAuthFailure({
          route,
          reason: 'missing_tokens',
          has_id_token: Boolean(tokens.id_token),
          has_access_token: Boolean(tokens.access_token),
        });
        return send(401, { error: 'invalid_token' });
      }

      const result = await authorize(route, tokens.id_token, tokens.access_token);
      if (result.error) return send(result.status, { error: result.error });
      return send(200, exchange ? tokens : result.profile);
    } catch (error) {
      // Never echo provider responses, credentials or validation details.
      logAuthFailure({
        route,
        reason: 'unexpected_error',
        name: error?.name,
        code: error?.code,
        message: redact(error?.message),
      });
      return send(401, { error: 'invalid_token' });
    }
  };
}
