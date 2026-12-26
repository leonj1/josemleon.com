import assert from 'node:assert/strict';
import { test } from 'node:test';
import { accountControlsHTML, navHTML } from '../src/lib/site.js';

test('hides Sign out in the site navigation when signed out', () => {
  const html = navHTML('home', false);
  assert.match(html, /Sign in with Google/);
  assert.equal(html.includes('Sign out'), false);
  assert.equal(html.includes('id="logout"'), false);
  assert.equal(html.includes('id="logout-mobile"'), false);
  assert.equal(accountControlsHTML(false).includes('Sign out'), false);
  assert.equal(accountControlsHTML(false, true).includes('logout-mobile'), false);
});

test('shows Sign out in desktop and mobile navigation when signed in', () => {
  const html = navHTML('home', true);
  assert.match(html, /id="login"[^>]*>Workspace</);
  assert.match(html, /id="logout"[^>]*>Sign out</);
  assert.match(html, /id="login-mobile"[^>]*>Workspace</);
  assert.match(html, /id="logout-mobile"[^>]*>Sign out</);
  assert.equal(html.includes('Sign in with Google'), false);
  assert.match(accountControlsHTML(true), /Sign out/);
  assert.match(accountControlsHTML(true, true), /id="logout-mobile"/);
});
