import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { createAiStatusController, getAiNotice, isAiStatusResponse } from '../types/ai.ts';

const require = createRequire(new URL('../package.json', import.meta.url));
const Module = require('node:module');
const ts = require('typescript');
const React = require('react');
const ReactDOMServer = require('react-dom/server');

function loadTsModule(filePath, aliasModules = {}) {
  const source = readFileSync(filePath, 'utf8');
  const output = ts.transpileModule(source, { compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2020, esModuleInterop: true } }).outputText;
  const loaded = new Module(filePath);
  loaded.filename = filePath;
  loaded.paths = Module._nodeModulePaths(resolve(filePath, '..'));
  const originalLoad = Module._load;
  Module._load = function (specifier, parent, isMain) {
    if (Object.hasOwn(aliasModules, specifier)) return aliasModules[specifier];
    return originalLoad.call(this, specifier, parent, isMain);
  };
  try { loaded._compile(output, filePath); } finally { Module._load = originalLoad; }
  return loaded.exports;
}

const aiRuntime = loadTsModule(fileURLToPath(new URL('../types/ai.ts', import.meta.url)));
const { AiNotice } = loadTsModule(fileURLToPath(new URL('../components/ai/ai-notice.tsx', import.meta.url)), { '@/types/ai': aiRuntime });

const unavailable = (reason) => ({ enabled: false, state: 'UNAVAILABLE', reason });
const eventsMock = () => {
  const listeners = new Set();
  return { addEventListener: (_type, fn) => listeners.add(fn), removeEventListener: (_type, fn) => listeners.delete(fn), fire: () => [...listeners].forEach((fn) => fn()) };
};

test('AI notices cover features, all Admin unavailable reasons, null reason, null status, and ON', () => {
  const featureTexts = {
    SUMMARY: ['AI is not set up yet. Summaries are made from your project records without AI.', 'AI is not available right now. Summaries are made from your project records without AI.'],
    ANALYSIS: ['AI is not set up yet. Analyses are made from your project records without AI.', 'AI is not available right now. Analyses are made from your project records without AI.'],
    ASSISTANT: ['The assistant is not set up yet. You can still write your question and send it to an admin.', 'The assistant is not available right now. You can still write your question and send it to an admin.'],
  };
  for (const [feature, [notSetUp, notAvailable]] of Object.entries(featureTexts)) {
    assert.equal(getAiNotice({ enabled: false, state: 'NOT_SET_UP', reason: null }, feature).message, notSetUp);
    assert.equal(getAiNotice(unavailable(null), feature).message, notAvailable);
    for (const reason of ['KEY_REJECTED', 'NO_CREDIT', 'DAILY_LIMIT', 'PROVIDER_DOWN', 'TURNED_OFF']) assert.equal(getAiNotice(unavailable(reason), feature).message, notAvailable);
  }
  assert.equal(getAiNotice({ enabled: false, state: 'NOT_SET_UP', reason: null }, 'ADMIN').message, 'AI is not set up. Add the DeepSeek key on the server to turn it on.');
  const adminMessages = {
    KEY_REJECTED: 'AI is off: DeepSeek rejected the key. Check the key on the server.',
    NO_CREDIT: 'AI is off: the DeepSeek account has no credit left. Top it up to turn AI back on.',
    DAILY_LIMIT: "AI is off until midnight: today's AI limit is used up.",
    PROVIDER_DOWN: 'AI is off: DeepSeek is not responding. The system keeps trying.',
    TURNED_OFF: 'AI is off: an admin turned off the AI features.',
  };
  for (const [reason, message] of Object.entries(adminMessages)) assert.equal(getAiNotice(unavailable(reason), 'ADMIN').message, message);
  assert.equal(getAiNotice(unavailable(null), 'ADMIN').message, 'AI is not available right now.');
  assert.equal(getAiNotice(null, 'ADMIN'), null);
  assert.equal(getAiNotice({ enabled: true, state: 'ON', reason: null }, 'SUMMARY'), null);
  assert.equal(getAiNotice(unavailable(null), 'ADMIN').role, 'status');
  assert.ok(getAiNotice(unavailable('NO_CREDIT'), 'ADMIN').message.length > 10);
});

test('AiNotice renders accessible status text and hides its decorative icon', () => {
  const markup = ReactDOMServer.renderToStaticMarkup(React.createElement(AiNotice, { status: unavailable('DAILY_LIMIT'), feature: 'SUMMARY' }));
  assert.match(markup, /role="status"/);
  assert.match(markup, /AI is not available right now\. Summaries are made from your project records without AI\./);
  assert.match(markup, /<svg[^>]*aria-hidden="true"/);
  assert.equal(ReactDOMServer.renderToStaticMarkup(React.createElement(AiNotice, { status: null, feature: 'ADMIN' })), '');
  assert.equal(ReactDOMServer.renderToStaticMarkup(React.createElement(AiNotice, { status: { enabled: true, state: 'ON', reason: null }, feature: 'SUMMARY' })), '');
});

test('AI status response validation rejects malformed envelopes and unknown values', () => {
  assert.equal(isAiStatusResponse({ data: { enabled: false, state: 'UNAVAILABLE', reason: null } }), true);
  assert.equal(isAiStatusResponse({ data: { enabled: true, state: 'UNAVAILABLE', reason: 'TURNED_OFF' } }), true);
  assert.equal(isAiStatusResponse({ data: { enabled: false, state: 'MAYBE', reason: null } }), false);
  assert.equal(isAiStatusResponse({ data: { enabled: false, state: 'UNAVAILABLE', reason: 'OTHER' } }), false);
  assert.equal(isAiStatusResponse({ data: { enabled: true, state: 'ON', reason: 'PROVIDER_DOWN' } }), false);
  assert.equal(isAiStatusResponse({ enabled: true, state: 'ON', reason: null }), false);
});

test('status controller fetches on mount, focus and manual refresh', async () => {
  const target = eventsMock(); const updates = []; let count = 0;
  const controller = createAiStatusController(async () => { count += 1; return { data: { enabled: true, state: 'ON', reason: null } }; }, (value) => updates.push(value), target);
  const cleanup = controller.mount();
  await new Promise((resolve) => setImmediate(resolve));
  assert.equal(count, 1);
  target.fire(); await new Promise((resolve) => setImmediate(resolve)); assert.equal(count, 2);
  await controller.refresh(); assert.equal(count, 3);
  assert.equal(updates.at(-1).state, 'ON'); cleanup();
});

test('failed and invalid status responses leave status null', async () => {
  for (const request of [async () => { throw new Error('offline'); }, async () => ({ data: { enabled: false, state: 'UNKNOWN', reason: null } }), async () => ({ nope: true })]) {
    let status = 'initial';
    const controller = createAiStatusController(request, (value) => { status = value; }, eventsMock());
    await controller.refresh();
    assert.equal(status, null);
  }
});
