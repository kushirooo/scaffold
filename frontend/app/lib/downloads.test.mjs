import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';

const require = createRequire(new URL('../package.json', import.meta.url));
const Module = require('node:module');
const ts = require('typescript');

function loadTsModule(filePath, aliasModules = {}) {
  const source = readFileSync(filePath, 'utf8');
  const output = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2020,
      esModuleInterop: true,
    },
  }).outputText;
  const loaded = new Module(filePath);
  loaded.filename = filePath;
  loaded.paths = Module._nodeModulePaths(resolve(filePath, '..'));
  const originalLoad = Module._load;
  Module._load = function (specifier, parent, isMain) {
    if (Object.hasOwn(aliasModules, specifier)) return aliasModules[specifier];
    return originalLoad.call(this, specifier, parent, isMain);
  };
  try {
    loaded._compile(output, filePath);
  } finally {
    Module._load = originalLoad;
  }
  return loaded.exports;
}

const api = loadTsModule(fileURLToPath(new URL('../lib/api.ts', import.meta.url)));
let attachmentFetchImplementation = async () => new Response('attachment');
const originalGlobalFetch = globalThis.fetch;
globalThis.fetch = (...args) => attachmentFetchImplementation(...args);
const attachments = loadTsModule(
  fileURLToPath(new URL('../services/attachmentService.ts', import.meta.url)),
  { '@/lib/api': api },
);
const delays = loadTsModule(
  fileURLToPath(new URL('../services/delayService.ts', import.meta.url)),
  { '@/lib/api': api },
);
globalThis.fetch = originalGlobalFetch;

test('apiRequest keeps cookie credentials, no-store, and the CSRF header on JSON mutations', async () => {
  const originalFetch = globalThis.fetch;
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url, init };
    return Response.json({ data: 'ok' });
  };
  try {
    assert.deepEqual(
      await api.apiRequest('/test', { method: 'POST', body: JSON.stringify({ value: 1 }) }),
      { data: 'ok' },
    );
  } finally {
    globalThis.fetch = originalFetch;
  }
  assert.equal(request.url, `${api.API_BASE_URL}/test`);
  assert.equal(request.init.credentials, 'include');
  assert.equal(request.init.cache, 'no-store');
  assert.equal(new Headers(request.init.headers).get('X-MARS-CSRF'), '1');
});

test('attachment fetch encodes the ID and preserves authenticated binary response handling', async () => {
  const calls = [];
  const fetcher = async (url, init) => {
    calls.push({ url, init });
    return new Response('receipt bytes', {
      headers: { 'Content-Type': 'application/pdf' },
    });
  };
  const fetchAttachment = attachments.createAttachmentFetcher(
    'https://api.example.test///',
    fetcher,
  );

  const blob = await fetchAttachment('receipt/one');

  assert.equal(await blob.text(), 'receipt bytes');
  assert.equal(blob.type, 'application/pdf');
  assert.equal(calls[0].url, 'https://api.example.test/attachments/receipt%2Fone');
  assert.equal(calls[0].init.method, 'GET');
  assert.equal(calls[0].init.credentials, 'include');
  assert.equal(calls[0].init.cache, 'no-store');
});

test('one attachment helper supports both US12 Blob and US08 blob plus MIME type interfaces', async () => {
  attachmentFetchImplementation = async () =>
    new Response('image bytes', { headers: { 'Content-Type': 'image/png' } });

  const us12Blob = await attachments.fetchAttachment('image-id');
  const us08Result = await attachments.fetchAttachmentBlob('receipt-id');

  assert.equal(us12Blob.type, 'image/png');
  assert.equal(await us08Result.blob.text(), 'image bytes');
  assert.equal(us08Result.mimeType, 'image/png');
});

test('body-read failures use the shared ApiError for both attachment interfaces', async () => {
  const bodyReadError = new Error('response body could not be read');
  attachmentFetchImplementation = async () => ({
    ok: true,
    headers: new Headers({ 'Content-Type': 'application/pdf' }),
    blob: async () => { throw bodyReadError; },
  });

  for (const fetchAttachment of [attachments.fetchAttachment, attachments.fetchAttachmentBlob]) {
    await assert.rejects(fetchAttachment('attachment-id'), (failure) => {
      assert.ok(failure instanceof api.ApiError);
      assert.notEqual(failure, bodyReadError);
      assert.equal(failure.status, 0);
      assert.equal(failure.code, 'NETWORK_ERROR');
      assert.equal(failure.message, api.apiNetworkError().message);
      return true;
    });
  }
});

test('blank attachment IDs fail before issuing a request', async () => {
  let requested = false;
  const fetchAttachment = attachments.createAttachmentFetcher('https://api.example.test', async () => {
    requested = true;
    return new Response('unused');
  });

  await assert.rejects(fetchAttachment('   '), /Attachment ID is required\./);
  assert.equal(requested, false);
});

test('binary HTTP failures use the shared ApiError message, code, and details', async () => {
  const fetchAttachment = attachments.createAttachmentFetcher('https://api.example.test', async () =>
    Response.json(
      { message: ['Attachment not found.', 'Check the ID.'], code: 'NOT_FOUND' },
      { status: 404 },
    ),
  );

  await assert.rejects(fetchAttachment('missing'), (failure) => {
    assert.ok(failure instanceof api.ApiError);
    assert.equal(failure.status, 404);
    assert.equal(failure.code, 'NOT_FOUND');
    assert.equal(failure.message, 'Attachment not found. Check the ID.');
    assert.deepEqual(failure.details, ['Attachment not found.', 'Check the ID.']);
    return true;
  });
});

test('binary transport failures use the shared network ApiError', async () => {
  const fetchAttachment = attachments.createAttachmentFetcher('https://api.example.test', async () => {
    throw new Error('network down');
  });

  await assert.rejects(fetchAttachment('attachment-id'), (failure) => {
    assert.ok(failure instanceof api.ApiError);
    assert.equal(failure.status, 0);
    assert.equal(failure.code, 'NETWORK_ERROR');
    assert.match(failure.message, /Unable to connect to the server/);
    return true;
  });
});

test('CSV response body-read failures use the shared network ApiError', async () => {
  const originalFetch = globalThis.fetch;
  const bodyReadError = new Error('CSV response body could not be read');
  let request;
  globalThis.fetch = async (url, init) => {
    request = { url, init };
    return {
      ok: true,
      headers: new Headers({ 'Content-Type': 'text/csv' }),
      blob: async () => { throw bodyReadError; },
    };
  };

  try {
    await assert.rejects(delays.exportProjectDelayHistory('project/one'), (failure) => {
      assert.ok(failure instanceof api.ApiError);
      assert.notEqual(failure, bodyReadError);
      assert.equal(failure.status, 0);
      assert.equal(failure.code, 'NETWORK_ERROR');
      assert.equal(failure.message, api.apiNetworkError().message);
      return true;
    });
  } finally {
    globalThis.fetch = originalFetch;
  }

  assert.equal(
    request.url,
    `${api.API_BASE_URL}/projects/project%2Fone/delays/export`,
  );
  assert.equal(request.init.method, 'GET');
  assert.equal(request.init.credentials, 'include');
  assert.equal(request.init.cache, 'no-store');
  assert.equal(new Headers(request.init.headers).get('Accept'), 'text/csv');
});
