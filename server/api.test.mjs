import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import test from 'node:test';
import { createApi } from './api.mjs';

async function localServer(t, handle) {
  const server = createServer(handle);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise((resolve) => {
    server.close(resolve);
    server.closeAllConnections();
  }));
  return 'http://127.0.0.1:' + server.address().port;
}

async function fixture(t, responseContent = '{"en":"New paragraph.","zh":"新段落。"}') {
  const calls = [];
  const provider = await localServer(t, async (req, res) => {
    const chunks = [];
    for await (const chunk of req) chunks.push(chunk);
    calls.push({ path: req.url, auth: req.headers.authorization, body: JSON.parse(Buffer.concat(chunks)) });
    res.writeHead(200, { 'Content-Type': 'application/json' });
    res.end(JSON.stringify({ choices: [{ message: { content: responseContent } }] }));
  });
  const middleware = createApi({ env: {} });
  const base = await localServer(t, (req, res) => middleware(req, res, () => res.writeHead(404).end()));
  async function request(path, body, headers) {
    const response = await fetch(base + '/api/' + path, {
      method: body ? 'POST' : 'GET',
      headers: { 'Content-Type': 'application/json', ...headers },
      ...(body && { body: JSON.stringify(body) }),
    });
    return { status: response.status, body: await response.json() };
  }
  const settings = { baseURL: provider + '/v1', model: 'test-model' };
  return { request, calls, settings };
}

test('translation keeps the exact authoritative text in both directions', async (t) => {
  const { request, calls, settings } = await fixture(t);
  assert.equal((await request('settings', settings)).body.configured, true);
  for (const source of ['en', 'zh']) {
    const task = { action: 'translate', source, en: '  Previous finding [2].', zh: '先前的发现 [2]。' };
    const result = await request('assist', task);
    assert.equal(result.status, 200);
    assert.equal(result.body[source], task[source]);
    const target = source === 'en' ? 'zh' : 'en';
    assert.equal(result.body[target], target === 'zh' ? '新段落。' : 'New paragraph.');
    const call = calls.at(-1);
    assert.equal(call.path, '/v1/chat/completions');
    assert.equal(call.auth, undefined);
    assert.equal(call.body.model, 'test-model');
    assert.deepEqual(JSON.parse(call.body.messages[1].content), task);
  }
});

test('revision sends the note and returns a complete aligned pair', async (t) => {
  const revised = { en: 'We observed an association.', zh: '我们观察到相关性。' };
  const { request, calls, settings } = await fixture(t, JSON.stringify(revised));
  await request('settings', { ...settings, apiKey: 'test-only-key' });
  const task = { action: 'revise', en: 'We proved X.', zh: '我们证明了 X。', source: 'zh', instruction: '弱化因果措辞' };
  const result = await request('assist', task);
  assert.equal(result.status, 200);
  assert.deepEqual(result.body, revised);
  assert.equal(calls[0].auth, 'Bearer test-only-key');
  assert.deepEqual(JSON.parse(calls[0].body.messages[1].content), task);
});

test('configuration retains keys for the same provider only and never returns them', async (t) => {
  const { request, settings } = await fixture(t);
  const initial = await request('status');
  assert.equal(initial.body.configured, false);
  const saved = await request('settings', { ...settings, apiKey: 'test-only-key' });
  assert.deepEqual(saved.body, { ...settings, configured: true, hasApiKey: true });
  assert.deepEqual((await request('status')).body, saved.body);
  assert.equal((await request('settings', { ...settings, apiKey: '', model: 'another' })).body.hasApiKey, true);
  assert.equal((await request('settings', { ...settings, baseURL: 'https://example.com/v1' })).status, 400);
  assert.equal((await request('settings', { ...settings, baseURL: 'http://127.0.0.1:1234/v1' })).body.hasApiKey, false);
});

test('incomplete model responses surface an error instead of replacing a paragraph', async (t) => {
  const { request, settings } = await fixture(t, '{"en":"unfinished"}');
  const task = { action: 'revise', source: 'en', en: 'Draft.', zh: '稿件。', instruction: 'Make concise' };
  assert.equal((await request('assist', task)).status, 503);
  await request('settings', settings);
  const result = await request('assist', task);
  assert.equal(result.status, 502);
  assert.equal(typeof result.body.error, 'string');
});

test('only local requests with valid paragraph input reach the model', async (t) => {
  const { request, settings, calls } = await fixture(t);
  assert.equal((await request('settings', settings, { Origin: 'https://example.org' })).status, 403);
  assert.equal((await request('status', undefined, { 'Sec-Fetch-Site': 'cross-site' })).status, 403);
  assert.equal((await request('settings', settings, { 'Content-Type': 'text/plain' })).status, 415);
  await request('settings', settings);
  const task = { action: 'translate', source: 'en', en: '', zh: '暂存。' };
  assert.equal((await request('assist', task)).status, 400);
  assert.equal((await request('assist', { ...task, action: 'revise' })).status, 400);
  assert.equal(calls.length, 0);
});
