// تقييمات قوقل: تطبيق OAuth واحد للمنصة، وكل نشاط يربط حسابه بضغطة زر
const crypto = require('crypto');
const S = require('../settings');
const inbox = require('../inbox');
const tenants = require('../tenants');
const { db } = require('../db');

const SCOPE = 'https://www.googleapis.com/auth/business.manage';
const POLL_MS = (+process.env.GOOGLE_POLL_MINUTES || 10) * 60 * 1000;
const STARS = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };
const state = new Map();   // tid -> {lastError,lastCheck,running}
const tokens = new Map();  // tid -> {token,exp}
const st = tid => state.get(tid) || state.set(tid, {}).get(tid);
const pendingStates = new Map(); // oauth state -> {tid, exp}

const available = () => !!(S.platform('GOOGLE_CLIENT_ID') && S.platform('GOOGLE_CLIENT_SECRET'));
const redirectUri = () => (process.env.PUBLIC_URL || `http://localhost:${process.env.PORT || 3000}`).replace(/\/$/, '') + '/oauth/google/callback';

function authUrl(tid) {
  const s = crypto.randomBytes(16).toString('hex');
  pendingStates.set(s, { tid, exp: Date.now() + 10 * 60 * 1000 });
  return 'https://accounts.google.com/o/oauth2/v2/auth?' + new URLSearchParams({
    client_id: S.platform('GOOGLE_CLIENT_ID'), redirect_uri: redirectUri(), response_type: 'code',
    scope: SCOPE, access_type: 'offline', prompt: 'consent', state: s,
  });
}
function consumeState(s) {
  const v = pendingStates.get(s); pendingStates.delete(s);
  return v && v.exp > Date.now() ? v.tid : null;
}

async function tokenRequest(params) {
  const r = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST', headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({ client_id: S.platform('GOOGLE_CLIENT_ID'), client_secret: S.platform('GOOGLE_CLIENT_SECRET'), ...params }),
  });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error_description || d.error || `خطأ OAuth (${r.status})`);
  return d;
}

async function handleCallback(tid, code) {
  const d = await tokenRequest({ code, grant_type: 'authorization_code', redirect_uri: redirectUri() });
  if (!d.refresh_token) throw new Error('ما وصل refresh_token. احذف صلاحية التطبيق من حساب قوقل وأعد الربط');
  S.set(tid, 'google_refresh_token', d.refresh_token);
  tokens.set(tid, { token: d.access_token, exp: Date.now() + (d.expires_in - 60) * 1000 });
  await discoverLocations(tid);
}

async function token(tid) {
  const c = tokens.get(tid);
  if (c && Date.now() < c.exp) return c.token;
  const rt = S.get(tid, 'google_refresh_token');
  if (!rt) throw new Error('حساب قوقل غير مربوط');
  const d = await tokenRequest({ refresh_token: rt, grant_type: 'refresh_token' });
  tokens.set(tid, { token: d.access_token, exp: Date.now() + (d.expires_in - 60) * 1000 });
  return d.access_token;
}

async function api(tid, url, opts = {}) {
  const r = await fetch(url, { ...opts, headers: { Authorization: `Bearer ${await token(tid)}`, 'Content-Type': 'application/json' } });
  const d = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(d.error?.message || `خطأ من قوقل (${r.status})`);
  return d;
}

async function discoverLocations(tid) {
  const accs = await api(tid, 'https://mybusinessaccountmanagement.googleapis.com/v1/accounts');
  const locations = [];
  for (const a of accs.accounts || []) {
    let pageToken = '';
    do {
      const d = await api(tid, `https://mybusinessbusinessinformation.googleapis.com/v1/${a.name}/locations?readMask=name,title,storefrontAddress&pageSize=100${pageToken ? '&pageToken=' + pageToken : ''}`);
      for (const l of d.locations || []) locations.push({ account: a.name, name: l.name, title: l.title, city: l.storefrontAddress?.locality || '' });
      pageToken = d.nextPageToken || '';
    } while (pageToken);
  }
  S.set(tid, 'google_locations', JSON.stringify(locations));
  return locations;
}

const toTs = s => (s ? new Date(s).toISOString().replace('T', ' ').slice(0, 19) : undefined);

async function syncLocation(tid, loc) {
  const base = `https://mybusiness.googleapis.com/v4/${loc.account}/${loc.name}/reviews`;
  let pageToken = '', pages = 0;
  do {
    const d = await api(tid, `${base}?pageSize=50&orderBy=updateTime%20desc${pageToken ? '&pageToken=' + pageToken : ''}`);
    let anyNew = false;
    for (const rv of d.reviews || []) {
      const label = loc.title + (loc.city ? '، ' + loc.city : '');
      const conv = inbox.upsertConversation(tid, 'gmb', rv.name, {
        name: rv.reviewer?.isAnonymous ? 'مستخدم قوقل' : (rv.reviewer?.displayName || 'مستخدم قوقل'),
        handle: label, location: label, rating: STARS[rv.starRating] || null,
      });
      if (inbox.addInbound(conv, { body: rv.comment || '(تقييم بالنجوم بدون تعليق)', externalId: `${rv.name}@${rv.updateTime}`, at: toTs(rv.createTime) })) anyNew = true;
      if (rv.reviewReply?.comment) {
        const replyId = `${rv.name}/reply@${rv.reviewReply.updateTime}`;
        const exists = db.prepare(`SELECT 1 FROM messages WHERE conversation_id=? AND direction='out' AND (external_id=? OR body=?)`).get(conv.id, replyId, rv.reviewReply.comment);
        if (!exists) inbox.addOutbound(conv, { body: rv.reviewReply.comment, status: 'sent', externalId: replyId, at: toTs(rv.reviewReply.updateTime) });
        db.prepare(`UPDATE conversations SET status='done', unread=0 WHERE id=? AND last_inbound_at <= ?`).run(conv.id, toTs(rv.reviewReply.updateTime));
      }
    }
    pageToken = d.nextPageToken || ''; pages++;
    if (!anyNew) break;
  } while (pageToken && pages < 10);
}

async function pollTenant(tid) {
  const s = st(tid);
  if (s.running || !S.get(tid, 'google_refresh_token')) return;
  s.running = true;
  try {
    let locs = JSON.parse(S.get(tid, 'google_locations') || '[]');
    if (!locs.length) locs = await discoverLocations(tid);
    const max = tenants.limits(tenants.get(tid)).locations;   // حد الفروع حسب الباقة
    for (const l of locs.slice(0, max)) await syncLocation(tid, l);
    s.lastError = null;
  } catch (e) { s.lastError = e.message; }
  finally { s.running = false; s.lastCheck = new Date().toISOString(); }
}

async function pollAll() {
  if (!available()) return;
  const active = new Set(tenants.activeTenantIds());
  for (const tid of S.tenantsWith('google_refresh_token').filter(t => active.has(t))) await pollTenant(tid);
}

async function send(conv, text) {
  await api(conv.tenant_id, `https://mybusiness.googleapis.com/v4/${conv.external_id}/reply`, { method: 'PUT', body: JSON.stringify({ comment: text }) });
  return { externalId: `${conv.external_id}/reply@${new Date().toISOString()}` };
}

async function test(tid) {
  const locs = await discoverLocations(tid);
  return `متصل. عدد الفروع: ${locs.length}${locs.length ? ' (' + locs.map(l => l.title).join('، ') + ')' : ''}`;
}

function disconnect(tid) { S.setMany(tid, { google_refresh_token: '', google_locations: '' }); tokens.delete(tid); }
function start() { setTimeout(pollAll, 5000); setInterval(pollAll, POLL_MS); }
function status(tid) {
  return {
    available: available(), connected: !!S.get(tid, 'google_refresh_token'),
    locations: JSON.parse(S.get(tid, 'google_locations') || '[]'),
    lastError: st(tid).lastError || null, lastCheck: st(tid).lastCheck || null,
  };
}

module.exports = { authUrl, consumeState, handleCallback, pollTenant, send, test, start, status, disconnect, redirectUri };
