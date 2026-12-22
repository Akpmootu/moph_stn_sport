// Exercise both handlers with the actual signed cookie; no external requests.
const { test, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const auth = require('../lib/auth.cjs');
const start = require('../api/auth/line');
const callback = require('../api/auth/callback');

const env = {
  SESSION_SECRET: 'session-secret-at-least-32-characters-long',
  LINE_CHANNEL_ID: '123456', LINE_CHANNEL_SECRET: 'test-line-secret',
  APP_BASE_URL: 'https://sports.test',
  GOOGLE_APPS_SCRIPT_URL: 'https://script.google.com/macros/s/test/exec',
  GOOGLE_BRIDGE_SECRET: 'bridge-secret-at-least-32-characters-long',
};
const saved = { ...process.env };
afterEach(() => {
  for (const name of Object.keys(env)) {
    if (saved[name] === undefined) delete process.env[name];
    else process.env[name] = saved[name];
  }
});

function response() {
  return {
    headers: {},
    setHeader(k, v) { this.headers[k] = v; },
    status(n) { this.statusCode = n; return this; },
    end() {}, json(v) { this.body = v; },
  };
}

async function begin(t, query) {
  Object.assign(process.env, env);
  const calls = [];
  const tokenUrl = 'https://api.line.me/oauth2/v2.1/token';
  const verifyUrl = 'https://api.line.me/oauth2/v2.1/verify';
  let nonce;
  t.mock.method(global, 'fetch', async (url, options) => {
    calls.push(url);
    if (url === tokenUrl) return Response.json({ id_token: 'mock-token' });
    if (url === verifyUrl) {
      assert.equal(options.body.get('nonce'), nonce);
      return Response.json({ iss: 'https://access.line.me', aud: env.LINE_CHANNEL_ID,
        sub: 'Umock', nonce, exp: Math.floor(Date.now() / 1000) + 3600 });
    }
    assert.equal(url, env.GOOGLE_APPS_SCRIPT_URL);
    assert.equal(JSON.parse(JSON.parse(options.body).payload).method, 'loginLineUser');
    return Response.json({ ok: true, data: { id: 'Umock' } });
  });
  const res = response();
  await start({ method: 'GET', url: '/api/auth/line' + query }, res);
  assert.equal(res.statusCode, 302);
  const line = new URL(res.headers.Location);
  assert.equal(line.origin, 'https://access.line.me');
  const cookie = res.headers['Set-Cookie'].split(';')[0];
  const token = auth.cookies({ headers: { cookie } }).satun_oauth;
  const pending = auth.verify(token);
  assert.equal(pending.kind, 'oauth');
  nonce = line.searchParams.get('nonce');
  assert.ok(nonce && pending.state);
  assert.equal(pending.nonce, nonce);
  assert.equal(pending.state, line.searchParams.get('state'));
  return { token, pending, calls, expectedCalls: [tokenUrl, verifyUrl, env.GOOGLE_APPS_SCRIPT_URL] };
}

async function finish(token, state, extra = '') {
  const res = response();
  await callback({ method: 'GET', headers: { cookie: 'satun_oauth=' + token },
    url: `/api/auth/callback?code=mock&state=${state}${extra}` }, res);
  assert.equal(res.statusCode, 302);
  return res.headers;
}

for (const [query, route] of [
  ['?return_to=team-reg', 'team-reg'],
  ['', 'manager'],
  ['?return_to=manager', 'manager'],
  ['?return_to=https%3A%2F%2Foutside.test', 'manager'],
  ['?return_to=%23team-reg', 'manager'],
  ['?return_to=team-reg&return_to=team-reg', 'manager'],
  ['?return_to=team-reg&return_to=manager', 'manager'],
  ['?return_to=manager&return_to=team-reg', 'manager'],
]) {
  test(`[AUTH] ${query || 'default'} → signed cookie → #${route}`, async t => {
    const { token, pending, calls, expectedCalls } = await begin(t, query);
    assert.equal(pending.returnTo, route);
    const override = route === 'manager' ? 'team-reg' : 'manager';
    const headers = await finish(token, pending.state, '&return_to=' + override);
    assert.deepEqual(calls, expectedCalls);
    assert.equal(headers.Location, `${env.APP_BASE_URL}/#${route}`);
    const cookies = headers['Set-Cookie'];
    assert.ok(cookies.includes(auth.cookie('satun_oauth', '', 0)));
    const cookie = cookies.map(c => c.split(';')[0]).join('; ');
    assert.equal(auth.session({ headers: { cookie } })?.sub, 'Umock');
  });
}

async function rejected(token, state, calls) {
  const headers = await finish(token, state);
  assert.deepEqual(calls, []);
  assert.equal(headers.Location, '/?line_login=failed#manager');
  assert.equal(headers['Set-Cookie'], auth.cookie('satun_oauth', '', 0));
}

test('[AUTH] modified returnTo with original signature and correct state', async t => {
  const { token, pending, calls } = await begin(t, '');
  const payload = Buffer.from(JSON.stringify({ ...pending, returnTo: 'team-reg' })).toString('base64url');
  const modified = payload + '.' + token.split('.')[1];
  assert.equal(auth.verify(modified), null);
  await rejected(modified, pending.state, calls);
});

test('[AUTH] wrong state with intact signed cookie', async t => {
  const { token, calls } = await begin(t, '?return_to=team-reg');
  await rejected(token, 'wrong-state', calls);
});
