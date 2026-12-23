import test from 'node:test';
import assert from 'node:assert/strict';
import { createRequire } from 'node:module';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { resolve } from 'node:path';
import { AI_SOURCE_LABELS } from '../types/ai.ts';
import {
  BUDGET_ALERT_LABELS,
  BUDGET_ALERT_LEVEL_LABELS,
  EXPENSE_CATEGORY_LABELS,
  EXPENSE_CATEGORY_OPTIONS,
} from '../types/expenses.ts';
import { HEALTH_STATUS_LABELS } from '../types/milestone.ts';
import { formatCurrency } from './projects.ts';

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

const dashboardModule = loadTsModule(
  fileURLToPath(new URL('../types/dashboard.ts', import.meta.url)),
  { '@/types/milestone': { HEALTH_STATUS_LABELS } },
);

test('shared AI source labels retain the existing US10 and US12 copy', () => {
  assert.deepEqual(AI_SOURCE_LABELS, {
    AI: 'AI-generated',
    RULES: 'Generated without AI',
  });
});

test('shared expense categories and budget alert labels match US08 and US09', () => {
  assert.deepEqual(EXPENSE_CATEGORY_OPTIONS, [
    'MATERIALS',
    'LABOUR',
    'EQUIPMENT',
    'SUBCONTRACTOR',
    'TRANSPORT',
    'PERMITS_FEES',
    'PROFESSIONAL_SERVICES',
    'OTHER',
  ]);
  assert.deepEqual(Object.keys(EXPENSE_CATEGORY_LABELS), [...EXPENSE_CATEGORY_OPTIONS]);
  assert.equal(EXPENSE_CATEGORY_LABELS.MATERIALS, 'Materials');
  assert.equal(EXPENSE_CATEGORY_LABELS.LABOUR, 'Labour');
  assert.equal(EXPENSE_CATEGORY_LABELS.EQUIPMENT, 'Equipment');
  assert.equal(EXPENSE_CATEGORY_LABELS.SUBCONTRACTOR, 'Subcontractor');
  assert.equal(EXPENSE_CATEGORY_LABELS.TRANSPORT, 'Transport');
  assert.equal(EXPENSE_CATEGORY_LABELS.PERMITS_FEES, 'Permits & fees');
  assert.equal(EXPENSE_CATEGORY_LABELS.PROFESSIONAL_SERVICES, 'Professional services');
  assert.equal(EXPENSE_CATEGORY_LABELS.OTHER, 'Other');
  assert.deepEqual(BUDGET_ALERT_LEVEL_LABELS, {
    NONE: 'On budget',
    BELOW_25: 'Under 25% left',
    BELOW_10: 'Under 10% left',
    EXHAUSTED: 'Budget used up',
  });
  assert.equal(BUDGET_ALERT_LABELS, BUDGET_ALERT_LEVEL_LABELS);
});

test('the existing milestone health labels remain the only shared labels', () => {
  assert.equal(dashboardModule.HEALTH_STATUS_LABELS, HEALTH_STATUS_LABELS);
  assert.deepEqual(HEALTH_STATUS_LABELS, {
    RED: 'Urgent',
    YELLOW: 'Attention needed',
    GREEN: 'On track',
  });
});

test('the existing currency formatter places a negative sign before RM', () => {
  assert.equal(formatCurrency(-100), '-RM 100.00');
});
