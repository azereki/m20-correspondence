// Uploads a Chrome package to the Chrome Web Store (API v2) and submits it for review.
// Authenticates as a Google Cloud service account added to the store's Developer Dashboard.
//
// Environment:
//   CWS_SERVICE_ACCOUNT  the service account's JSON key (the whole file's contents)
//   CWS_PUBLISHER_ID     Developer Dashboard → Account → Publisher ID
//   CWS_EXTENSION_ID     the item's ID (32 letters, shown on its dashboard page)
// Usage: node scripts/cws-publish.mjs <package.zip>
import { readFileSync } from 'node:fs';
import { createSign } from 'node:crypto';

const API = 'https://chromewebstore.googleapis.com';
const SCOPE = 'https://www.googleapis.com/auth/chromewebstore';
const zip = process.argv[2];
const { CWS_SERVICE_ACCOUNT, CWS_PUBLISHER_ID, CWS_EXTENSION_ID } = process.env;
if (!zip) throw new Error('Pass the path to the Chrome package (.zip)');
for (const [k, v] of Object.entries({ CWS_SERVICE_ACCOUNT, CWS_PUBLISHER_ID, CWS_EXTENSION_ID })) {
  if (!v) throw new Error(`Missing ${k}`);
}

const b64url = (b) => Buffer.from(b).toString('base64url');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function accessToken() {
  const key = JSON.parse(CWS_SERVICE_ACCOUNT);
  const now = Math.floor(Date.now() / 1000);
  const head = b64url(JSON.stringify({ alg: 'RS256', typ: 'JWT' }));
  const claims = b64url(JSON.stringify({ iss: key.client_email, scope: SCOPE, aud: key.token_uri || 'https://oauth2.googleapis.com/token', iat: now, exp: now + 3600 }));
  const sig = createSign('RSA-SHA256').update(`${head}.${claims}`).sign(key.private_key);
  const res = await fetch(key.token_uri || 'https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'content-type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ grant_type: 'urn:ietf:params:oauth:grant-type:jwt-bearer', assertion: `${head}.${claims}.${b64url(sig)}` })
  });
  const body = await res.json();
  if (!res.ok) throw new Error(`Token request failed (${res.status}): ${JSON.stringify(body)}`);
  return body.access_token;
}

async function call(method, path, token, body, headers = {}) {
  const res = await fetch(API + path, { method, headers: { authorization: `Bearer ${token}`, ...headers }, body });
  const text = await res.text();
  let json; try { json = JSON.parse(text); } catch { json = { raw: text }; }
  if (!res.ok) throw new Error(`${method} ${path} failed (${res.status}): ${text}`);
  return json;
}

const item = `/publishers/${CWS_PUBLISHER_ID}/items/${CWS_EXTENSION_ID}`;
const token = await accessToken();

const up = await call('POST', `/upload/v2${item}:upload`, token, readFileSync(zip), { 'content-type': 'application/zip' });
console.log('upload:', up.uploadState, up.crxVersion || '');
let state = up.uploadState || '';
for (let i = 0; /IN_PROGRESS/.test(state) && i < 30; i++) {
  await sleep(10000);
  const st = await call('GET', `/v2${item}:fetchStatus`, token);
  state = st.lastAsyncUploadState || '';
  console.log('status:', state);
}
if (state !== 'SUCCEEDED') throw new Error(`Upload did not succeed (state ${state || 'unknown'}). Check the item in the Developer Dashboard.`);

const pub = await call('POST', `/v2${item}:publish`, token, JSON.stringify({ publishType: 'DEFAULT_PUBLISH' }), { 'content-type': 'application/json' });
console.log('submitted for review:', pub.state);
for (const w of pub.warningInfo?.warnings || []) console.log('warning:', w.reason, w.description);
