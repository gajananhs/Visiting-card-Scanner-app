#!/usr/bin/env node
// Live security test for Tessera's Clerk + Supabase setup. Runs against a real
// Supabase project and Clerk instance with throwaway Clerk test users — no
// security setting is relaxed. Every user and row it creates is removed at the
// end through the real delete-account function (which is itself under test).
//
//   SUPABASE_URL=https://<ref>.supabase.co SUPABASE_ANON_KEY=<publishable/anon key> \
//   CLERK_SECRET_KEY=<sk_…> node supabase/tests/live/clerk_e2e.mjs
//
// The Clerk secret key is read from the environment only to create/delete test
// users and mint their session tokens (Clerk Backend API). Never commit it.
// Optional: E2E_SKIP_EXPIRY=1 skips the 70-second token-expiry check.

const SUPABASE_URL = need('SUPABASE_URL').replace(/\/+$/, '');
const ANON = need('SUPABASE_ANON_KEY');
const CLERK_SECRET = need('CLERK_SECRET_KEY');
const CLERK_API = 'https://api.clerk.com/v1';
const RUN = `e2e${Date.now().toString(36)}`;

function need(name) {
  const v = process.env[name];
  if (!v) {
    console.error(`Missing ${name}`);
    process.exit(2);
  }
  return v;
}

let passed = 0;
const failures = [];
function check(name, ok, detail = '') {
  if (ok) {
    passed++;
    console.log(`  ✓ ${name}`);
  } else {
    failures.push(name);
    console.log(`  ✗ ${name}${detail ? ` — ${String(detail).slice(0, 300)}` : ''}`);
  }
}
const section = (t) => console.log(`\n=== ${t}`);

// ---------------------------------------------------------------- Clerk ----
async function clerk(path, init = {}) {
  const res = await fetch(`${CLERK_API}${path}`, {
    ...init,
    headers: { Authorization: `Bearer ${CLERK_SECRET}`, 'Content-Type': 'application/json', ...(init.headers ?? {}) },
  });
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch {
    body = text;
  }
  return { status: res.status, body };
}

/** A Clerk test user with an active session; `token()` mints a fresh 60-second session token. */
async function createTestUser(label) {
  const email = `tessera-${RUN}-${label}+clerk_test@example.com`;
  let r = await clerk('/users', {
    method: 'POST',
    body: JSON.stringify({ email_address: [email], first_name: 'Test', last_name: label.toUpperCase(), skip_password_requirement: true }),
  });
  if (r.status >= 400) {
    // Instances with only Google enabled may refuse email identifiers; external_id is always accepted.
    r = await clerk('/users', {
      method: 'POST',
      body: JSON.stringify({ external_id: `${RUN}-${label}`, first_name: 'Test', last_name: label.toUpperCase(), skip_password_requirement: true }),
    });
  }
  if (r.status >= 400) throw new Error(`could not create Clerk test user: ${r.status} ${JSON.stringify(r.body)}`);
  const id = r.body.id;
  const s = await clerk('/sessions', { method: 'POST', body: JSON.stringify({ user_id: id }) });
  if (s.status >= 400) throw new Error(`could not create a session (development instances only?): ${s.status} ${JSON.stringify(s.body)}`);
  const sessionId = s.body.id;
  return {
    id,
    label,
    sessionId,
    async token() {
      const t = await clerk(`/sessions/${sessionId}/tokens`, { method: 'POST' });
      if (t.status >= 400) throw new Error(`token mint failed: ${t.status}`);
      return t.body.jwt;
    },
  };
}

// ------------------------------------------------------------- Supabase ----
async function rest(path, { token, method = 'GET', body, prefer } = {}) {
  const headers = { apikey: ANON, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (prefer) headers.Prefer = prefer;
  const res = await fetch(`${SUPABASE_URL}/rest/v1/${path}`, { method, headers, body: body ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function storage(path, { token, method = 'GET', body, contentType, upsert } = {}) {
  const headers = { apikey: ANON };
  if (token) headers.Authorization = `Bearer ${token}`;
  if (contentType) headers['Content-Type'] = contentType;
  if (upsert) headers['x-upsert'] = 'true';
  const res = await fetch(`${SUPABASE_URL}/storage/v1/${path}`, { method, headers, body });
  const text = await res.text();
  let data = null;
  try {
    data = text ? JSON.parse(text) : null;
  } catch {
    data = text;
  }
  return { status: res.status, data };
}

async function fn(name, { token, body = {} } = {}) {
  const headers = { apikey: ANON, 'Content-Type': 'application/json' };
  if (token) headers.Authorization = `Bearer ${token}`;
  const res = await fetch(`${SUPABASE_URL}/functions/v1/${name}`, { method: 'POST', headers, body: JSON.stringify(body) });
  let data = null;
  try {
    data = await res.json();
  } catch {
    // non-JSON
  }
  return { status: res.status, data };
}

const uuid = () => crypto.randomUUID();
const now = () => new Date().toISOString();
const TABLES = [
  'contacts', 'tags', 'networking_events', 'digital_cards', 'contact_tags', 'contact_card_images', 'contact_notes',
  'contact_interactions', 'follow_up_reminders', 'event_contacts', 'message_templates', 'documents', 'document_links', 'profiles',
];

// ------------------------------------------------------------------ run ----
const users = [];
try {
  section('Setup: Clerk test users A, B and C (C is deleted during the run)');
  const A = await createTestUser('a');
  const B = await createTestUser('b');
  const C = await createTestUser('c');
  users.push(A, B, C);
  check('three Clerk users with active sessions', Boolean(A.id && B.id && C.id));

  section('1. Clerk session tokens are accepted by Supabase');
  {
    const tA = await A.token();
    const payload = JSON.parse(Buffer.from(tA.split('.')[1], 'base64url').toString());
    check('token carries role=authenticated (Clerk Supabase integration on)', payload.role === 'authenticated', JSON.stringify(payload));
    check('token subject is the Clerk user id', payload.sub === A.id);
    const r = await rest('contacts?select=id', { token: tA });
    check('Supabase accepts the Clerk token', r.status === 200, `${r.status} ${JSON.stringify(r.data)}`);
  }

  section('2. New user: profile and first rows (owner taken from the token)');
  const contactA = uuid();
  {
    const tA = await A.token();
    const p = await rest('profiles', { token: tA, method: 'POST', body: { full_name: 'Test A' }, prefer: 'return=representation' });
    check('A creates their profile; id comes from the token', p.status === 201 && p.data?.[0]?.id === A.id, JSON.stringify(p));
    const c = await rest('contacts', {
      token: tA, method: 'POST', prefer: 'return=representation',
      body: { id: contactA, full_name: 'Test Contact', created_at: now(), updated_at: now() },
    });
    check('A inserts a contact without sending user_id', c.status === 201 && c.data?.[0]?.user_id === A.id, JSON.stringify(c));
    const tag = await rest('tags', { token: tA, method: 'POST', body: { id: uuid(), name: 'vip', created_at: now(), updated_at: now() } });
    check('A inserts a tag', tag.status === 201, JSON.stringify(tag));
    const doc = await rest('documents', {
      token: tA, method: 'POST',
      body: { id: uuid(), title: 'Brochure', file_name: 'b.pdf', mime_type: 'application/pdf', size_bytes: 10, created_at: now(), updated_at: now() },
    });
    check('A inserts a document row', doc.status === 201, JSON.stringify(doc));
  }

  section('3. Returning user: a new session sees the same data');
  {
    const s2 = await clerk('/sessions', { method: 'POST', body: JSON.stringify({ user_id: A.id }) });
    const t2 = (await clerk(`/sessions/${s2.body.id}/tokens`, { method: 'POST' })).body.jwt;
    const r = await rest(`contacts?id=eq.${contactA}&select=full_name`, { token: t2 });
    check('second session of A reads A’s contact', r.data?.[0]?.full_name === 'Test Contact', JSON.stringify(r));
    await clerk(`/sessions/${s2.body.id}/revoke`, { method: 'POST' });
  }

  section('4. Row level security: B and anonymous see nothing of A');
  {
    const tB = await B.token();
    for (const t of TABLES) {
      const r = await rest(`${t}?select=*`, { token: tB });
      check(`B reads no rows of A in ${t}`, r.status === 200 && Array.isArray(r.data) && r.data.length === 0, JSON.stringify(r));
    }
    const upd = await rest(`contacts?id=eq.${contactA}`, { token: tB, method: 'PATCH', body: { full_name: 'hacked' }, prefer: 'return=representation' });
    check('B cannot update A’s contact', upd.status === 200 && upd.data.length === 0, JSON.stringify(upd));
    const del = await rest(`contacts?id=eq.${contactA}`, { token: tB, method: 'DELETE', prefer: 'return=representation' });
    check('B cannot delete A’s contact', del.status >= 400 || (Array.isArray(del.data) && del.data.length === 0), JSON.stringify(del));
    const spoof = await rest('contacts', { token: tB, method: 'POST', body: { id: uuid(), user_id: A.id, full_name: 'spoof', created_at: now(), updated_at: now() } });
    check('B cannot insert a row owned by A', spoof.status >= 400, JSON.stringify(spoof));
    const spoofProfile = await rest('profiles', { token: tB, method: 'POST', body: { id: A.id, full_name: 'spoof' } });
    check('B cannot create a profile for A', spoofProfile.status >= 400, JSON.stringify(spoofProfile));
    const tA = await A.token();
    const own = await rest(`contacts?id=eq.${contactA}`, { token: tA, method: 'PATCH', body: { user_id: B.id }, prefer: 'return=representation' });
    check('A cannot give a row away (owner is immutable)', own.status >= 400, JSON.stringify(own));
    const still = await rest(`contacts?id=eq.${contactA}&select=full_name,user_id`, { token: tA });
    check('A’s contact unchanged after all attempts', still.data?.[0]?.full_name === 'Test Contact' && still.data?.[0]?.user_id === A.id, JSON.stringify(still));
    for (const t of TABLES) {
      const r = await rest(`${t}?select=*`);
      check(`anonymous reads nothing from ${t}`, r.status >= 400 || (Array.isArray(r.data) && r.data.length === 0), JSON.stringify(r).slice(0, 120));
    }
  }

  section('5. Forged, tampered and expired tokens');
  {
    const tA = await A.token();
    const [h, p] = tA.split('.');
    const forgedPayload = Buffer.from(JSON.stringify({ ...JSON.parse(Buffer.from(p, 'base64url').toString()), sub: B.id })).toString('base64url');
    const r1 = await rest('contacts?select=id', { token: `${h}.${forgedPayload}.${tA.split('.')[2]}` });
    check('token with a modified subject is rejected', r1.status === 401, JSON.stringify(r1));
    const r2 = await rest('contacts?select=id', { token: `${h}.${p}.AAAA` });
    check('token with a bad signature is rejected', r2.status === 401, JSON.stringify(r2));
    const r3 = await rest('contacts?select=id', { token: 'garbage' });
    check('garbage token is rejected', r3.status === 401, JSON.stringify(r3));
    if (!process.env.E2E_SKIP_EXPIRY) {
      console.log('  … waiting 70 s for a session token to expire');
      await new Promise((r) => setTimeout(r, 70_000));
      const r4 = await rest('contacts?select=id', { token: tA });
      check('expired session token is rejected', r4.status === 401, JSON.stringify(r4));
      const fresh = await rest('contacts?select=id', { token: await A.token() });
      check('a refreshed token works again', fresh.status === 200 && fresh.data.length === 1, JSON.stringify(fresh));
    }
    await clerk(`/sessions/${B.sessionId}/revoke`, { method: 'POST' });
    const revoked = await clerk(`/sessions/${B.sessionId}/tokens`, { method: 'POST' });
    check('revoked (signed-out) session cannot mint new tokens', revoked.status >= 400, JSON.stringify(revoked));
    const sB = await clerk('/sessions', { method: 'POST', body: JSON.stringify({ user_id: B.id }) });
    B.sessionId = sB.body.id;
  }

  section('6. Storage isolation (all four buckets)');
  {
    const tA = await A.token();
    const tB = await B.token();
    const pathA = `${A.id}/${contactA}/front.jpg`;
    const up = await storage(`object/card-images/${pathA}`, { token: tA, method: 'POST', body: new Uint8Array([0xff, 0xd8, 0xff, 0xd9]), contentType: 'image/jpeg' });
    check('A uploads into their own folder', up.status === 200, JSON.stringify(up));
    const docPath = `${A.id}/d1/brochure.pdf`;
    const upd = await storage(`object/documents/${docPath}`, { token: tA, method: 'POST', body: new TextEncoder().encode('%PDF-1.4\n'), contentType: 'application/pdf' });
    check('A uploads a document', upd.status === 200, JSON.stringify(upd));
    const own = await storage(`object/authenticated/card-images/${pathA}`, { token: tA });
    check('A downloads their own file', own.status === 200);
    const steal = await storage(`object/authenticated/card-images/${pathA}`, { token: tB });
    check('B cannot download A’s file', steal.status >= 400, String(steal.status));
    const stealDoc = await storage(`object/authenticated/documents/${docPath}`, { token: tB });
    check('B cannot download A’s document', stealDoc.status >= 400, String(stealDoc.status));
    const sign = await storage(`object/sign/card-images/${pathA}`, { token: tB, method: 'POST', body: JSON.stringify({ expiresIn: 60 }), contentType: 'application/json' });
    check('B cannot create a signed URL for A’s file', sign.status >= 400, JSON.stringify(sign));
    for (const bucket of ['card-images', 'voice-notes', 'card-assets', 'documents']) {
      const bad = await storage(`object/${bucket}/${A.id}/x/evil.jpg`, { token: tB, method: 'POST', body: new Uint8Array([1]), contentType: 'image/jpeg' });
      check(`B cannot upload into A’s folder in ${bucket}`, bad.status >= 400, JSON.stringify(bad));
    }
    const list = await storage('object/list/card-images', { token: tB, method: 'POST', body: JSON.stringify({ prefix: `${A.id}/`, limit: 100 }), contentType: 'application/json' });
    check('B cannot list A’s folder', list.status === 200 && Array.isArray(list.data) && list.data.length === 0, JSON.stringify(list));
    const rm = await storage(`object/card-images`, { token: tB, method: 'DELETE', body: JSON.stringify({ prefixes: [pathA] }), contentType: 'application/json' });
    const after = await storage(`object/authenticated/card-images/${pathA}`, { token: tA });
    check('B cannot delete A’s file', after.status === 200, `${rm.status} then ${after.status}`);
    const anonDl = await storage(`object/authenticated/card-images/${pathA}`);
    check('anonymous cannot download A’s file', anonDl.status >= 400, String(anonDl.status));
  }

  section('7. Edge Functions');
  {
    for (const name of ['delete-account', 'ai-assistant']) {
      const none = await fn(name);
      check(`${name}: no token -> 401`, none.status === 401, JSON.stringify(none));
      const bad = await fn(name, { token: 'garbage' });
      check(`${name}: garbage token -> 401`, bad.status === 401, JSON.stringify(bad));
      const tA = await A.token();
      const [h, p] = tA.split('.');
      const forged = await fn(name, { token: `${h}.${p}.AAAA` });
      check(`${name}: forged signature -> 401`, forged.status === 401, JSON.stringify(forged));
    }
    const ai = await fn('ai-assistant', { token: await A.token(), body: { task: 'ping' } });
    check('ai-assistant: valid Clerk token passes authentication', ai.status !== 401 && ai.status !== 500, JSON.stringify(ai));
  }

  section('8. Account deletion removes only the caller (C)');
  {
    const tC = await C.token();
    await rest('profiles', { token: tC, method: 'POST', body: { full_name: 'Test C' } });
    const cId = uuid();
    await rest('contacts', { token: tC, method: 'POST', body: { id: cId, full_name: 'C contact', created_at: now(), updated_at: now() } });
    await storage(`object/voice-notes/${C.id}/${cId}/n1.m4a`, { token: tC, method: 'POST', body: new Uint8Array([0, 0, 0, 0x18]), contentType: 'audio/mp4' });
    const del = await fn('delete-account', { token: tC });
    check('delete-account succeeds for C', del.status === 200 && del.data?.deleted === true, JSON.stringify(del));
    check('C’s files were removed', del.data?.filesRemoved === 1, JSON.stringify(del.data));
    const gone = await clerk(`/users/${C.id}`);
    check('C’s Clerk user is deleted', gone.status === 404, String(gone.status));
    users.splice(users.indexOf(C), 1);
    const tA = await A.token();
    const aStill = await rest(`contacts?id=eq.${contactA}&select=id`, { token: tA });
    check('A’s data is untouched by C’s deletion', aStill.data?.length === 1, JSON.stringify(aStill));
    const aFile = await storage(`object/authenticated/card-images/${A.id}/${contactA}/front.jpg`, { token: tA });
    check('A’s files are untouched by C’s deletion', aFile.status === 200, String(aFile.status));
  }
} catch (e) {
  failures.push(`harness error: ${e instanceof Error ? e.message : e}`);
  console.error(e);
} finally {
  section('Cleanup (through delete-account, then Clerk)');
  for (const u of users) {
    try {
      const r = await fn('delete-account', { token: await u.token() });
      console.log(`  ${u.label}: delete-account ${r.status}`);
    } catch (e) {
      console.log(`  ${u.label}: delete-account failed (${e instanceof Error ? e.message : e})`);
    }
    const g = await clerk(`/users/${u.id}`);
    if (g.status !== 404) await clerk(`/users/${u.id}`, { method: 'DELETE' });
  }
  console.log(`\n${passed} passed, ${failures.length} failed`);
  if (failures.length) {
    for (const f of failures) console.log(`  FAILED: ${f}`);
    process.exitCode = 1;
  }
}
