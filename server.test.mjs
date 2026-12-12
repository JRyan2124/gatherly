import assert from 'node:assert/strict';
import { test } from 'node:test';
import { handle, summarize, validateResponse } from './server.mjs';

test('private Going contributes to the count without appearing in the public list', () => {
  const roster = [{ id: 'a', name: 'Private' }, { id: 'b', name: 'Public' }, { id: 'c' }];
  const responses = new Map([
    ['a', { status: 'Going', visibility: 'private' }],
    ['b', { status: 'Going', visibility: 'members' }],
    ['inactive', { status: 'Going', visibility: 'members' }],
  ]);
  assert.deepEqual(summarize(roster, responses), {
    counts: { Going: 2, Undecided: 0, Pass: 0, 'No response': 1 },
    publicGoing: ['Public'],
  });
});

test('Undecided and Pass require reasons and Going clears stale reasons', () => {
  for (const status of ['Undecided', 'Pass']) {
    assert.ok(validateResponse(new URLSearchParams({ status, visibility: 'private', reason: '  ' })).error);
    assert.equal(validateResponse(new URLSearchParams({ status, visibility: 'private', reason: 'May klase ako.' })).reason, 'May klase ako.');
  }
  assert.equal(validateResponse(new URLSearchParams({ status: 'Going', visibility: 'private', reason: 'old' })).reason, '');
});

async function request(method, url, form) {
  const req = {
    method, url,
    headers: form ? { 'content-type': 'application/x-www-form-urlencoded' } : {},
    async *[Symbol.asyncIterator]() {
      if (form) yield new URLSearchParams(form).toString();
    },
  };
  const result = {};
  await handle(req, {
    writeHead(status, headers) { Object.assign(result, { status, headers }); },
    end(body) { result.body = body; },
  });
  return result;
}

test('participant page omits private fixture data while admin demo shows it', async () => {
  const app = await request('GET', '/app');
  const admin = await request('GET', '/admin');
  assert.match(app.body, /Maya Santos/);
  assert.doesNotMatch(app.body, /Nico Reyes|May klase pa ako/);
  assert.match(admin.body, /Nico Reyes/);
  assert.match(admin.body, /May klase pa ako/);
  const submit = await request('POST', '/app/rsvp', { status: 'Going', visibility: 'private' });
  assert.equal(submit.status, 303);
  assert.doesNotMatch((await request('GET', '/app')).body, /Alex Rivera/);
  assert.match((await request('GET', '/admin')).body, /Alex Rivera<\/th><td>Going/);
});

test('regular participant POV hides all admin links while admin POV keeps switcher', async () => {
  const { participant } = await import('./server.mjs');
  const summary = { counts: { Going: 1, Undecided: 0, Pass: 0, 'No response': 0 }, publicGoing: [] };
  const userHtml = participant('', false, null, {
    summary,
    viewer: { id: 'u1', role: 'member' },
    responses: new Map(),
  });
  assert.doesNotMatch(userHtml, /href="\/admin"/);
  assert.doesNotMatch(userHtml, /Admin portal/);

  const adminPreviewHtml = participant('', false, null, {
    summary,
    viewer: { id: 'a1', role: 'admin' },
    responses: new Map(),
  });
  assert.match(adminPreviewHtml, /href="\/admin"/);
});
