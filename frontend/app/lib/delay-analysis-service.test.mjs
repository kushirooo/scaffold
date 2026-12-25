import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { PROJECT_ID, analysis, indicators } from './delay-analysis.fixture.mjs';

const require = createRequire(new URL('../package.json', import.meta.url));
const Module = require('node:module');
const ts = require('typescript');

// Loads a TypeScript file as CommonJS, mapping the `@/` imports that node cannot resolve.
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

const path = (relative) => fileURLToPath(new URL(relative, import.meta.url));
const ai = loadTsModule(path('../types/ai.ts'));
const api = loadTsModule(path('./api.ts'));
const helpers = loadTsModule(path('./delay-analysis.ts'), {
  '../types/ai.ts': ai,
});
const service = loadTsModule(path('../services/delayAnalysisService.ts'), {
  '@/lib/api': api,
  '@/lib/delay-analysis': helpers,
});

const json = (status, body) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });

/** Replaces fetch for one test and records each call. */
async function withFetch(reply, run) {
  const original = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url, init) => {
    calls.push({ url: String(url), init });
    return reply(url, init);
  };
  try {
    await run(calls);
  } finally {
    globalThis.fetch = original;
  }
}

const base = `${api.API_BASE_URL}/projects/${PROJECT_ID}`;

test('analyseNow POSTs {} with the CSRF header and credentials', async () => {
  await withFetch(
    () => json(201, { message: 'Delay analysis created.', data: analysis }),
    async (calls) => {
      const result = await service.analyseNow(PROJECT_ID);
      assert.equal(result.id, analysis.id);
      assert.equal(calls.length, 1);
      const { url, init } = calls[0];
      assert.equal(url, `${base}/delay-analyses`);
      assert.equal(init.method, 'POST');
      assert.equal(init.body, '{}');
      assert.equal(init.credentials, 'include');
      assert.equal(new Headers(init.headers).get('X-MARS-CSRF'), '1');
      assert.equal(
        new Headers(init.headers).get('Content-Type'),
        'application/json',
      );
    },
  );
});

test('a 429 shows the backend message', async () => {
  const message = 'You have reached the limit of 10 analyses today.';
  await withFetch(
    () =>
      json(429, {
        statusCode: 429,
        error: 'Too Many Requests',
        message,
        code: 'AI_RATE_LIMITED',
      }),
    async () => {
      await assert.rejects(service.analyseNow(PROJECT_ID), (error) => {
        assert.equal(error.message, message);
        assert.equal(error.status, 429);
        assert.equal(error.code, 'AI_RATE_LIMITED');
        return true;
      });
    },
  );
});

test('a 404 is an error with the backend message, not an empty list', async () => {
  await withFetch(
    () =>
      json(404, {
        statusCode: 404,
        error: 'Not Found',
        message: 'Project not found.',
        code: 'NOT_FOUND',
      }),
    async () => {
      await assert.rejects(
        service.listDelayAnalyses(PROJECT_ID),
        /Project not found\./,
      );
      await assert.rejects(
        service.getDelayIndicators(PROJECT_ID),
        /Project not found\./,
      );
    },
  );
});

test('a malformed reply is rejected', async () => {
  const oldShape = { projectId: PROJECT_ID, severityLevel: 'HIGH' };
  await withFetch(
    () => json(201, { message: 'Delay analysis created.', data: oldShape }),
    async () => {
      await assert.rejects(
        service.analyseNow(PROJECT_ID),
        /unexpected|format/i,
      );
    },
  );
  await withFetch(
    () => json(200, { data: [analysis, oldShape] }),
    async () => {
      await assert.rejects(
        service.listDelayAnalyses(PROJECT_ID),
        /unexpected|format/i,
      );
    },
  );
  await withFetch(
    () => json(200, { data: null }),
    async () => {
      await assert.rejects(
        service.getDelayIndicators(PROJECT_ID),
        /unexpected|format/i,
      );
    },
  );
});

test('the GET routes read with cookies and no CSRF header', async () => {
  await withFetch(
    (url) =>
      String(url).endsWith('/delay-indicators')
        ? json(200, { data: indicators })
        : json(200, { data: [analysis] }),
    async (calls) => {
      assert.equal(
        (await service.getDelayIndicators(PROJECT_ID)).hasDelay,
        true,
      );
      assert.equal((await service.listDelayAnalyses(PROJECT_ID)).length, 1);
      assert.equal(calls[0].url, `${base}/delay-indicators`);
      assert.equal(calls[1].url, `${base}/delay-analyses`);
      for (const { init } of calls) {
        assert.equal(init.method, 'GET');
        assert.equal(init.credentials, 'include');
        assert.equal(new Headers(init.headers).has('X-MARS-CSRF'), false);
      }
    },
  );
});
