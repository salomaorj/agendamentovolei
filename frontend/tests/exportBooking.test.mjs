import assert from 'node:assert/strict';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { describe, it } from 'node:test';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const frontendRoot = path.resolve(__dirname, '..');
const require = createRequire(import.meta.url);
const ts = require(path.join(frontendRoot, 'node_modules/typescript'));

function loadTs(relPath, extraModules = {}) {
  const fullPath = path.join(frontendRoot, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const mod = { exports: {} };
  const localRequire = (spec) => extraModules[spec] ?? require(spec);
  new Function('exports', 'require', 'module', outputText)(
    mod.exports,
    localRequire,
    mod,
  );
  return mod.exports;
}

const dateUtils = loadTs('src/utils/date.ts', {
  '../types': { WEEKDAY_OPTIONS: [] },
});
const { formatBookingExportText } = loadTs('src/utils/exportBooking.ts', {
  './date': dateUtils,
});

describe('formatBookingExportText', () => {
  it('inclui "check-in feito" ao lado dos alunos marcados por ID ou flag', () => {
    const text = formatBookingExportText(
      {
        date: '2026-12-22',
        startTime: '18:00',
        endTime: '19:00',
        classLevel: 'Intermediário',
        students: [
          { _id: 's1', name: 'Ana Clara' },
          { _id: 's2', name: 'Lucas Andrade' },
          { _id: 's3', name: 'Beatriz Dias', externalCheckin: true },
        ],
        externalCheckinStudentIds: ['s1'],
        waitlist: [{ name: 'Pedro Henrique' }],
      },
      new Date(2026, 11, 22),
    );

    const lines = text.split('\n');
    assert.ok(lines.includes('1. Ana Clara - check-in feito'));
    assert.ok(lines.includes('2. Lucas Andrade'));
    assert.ok(lines.includes('3. Beatriz Dias - check-in feito'));
    assert.ok(lines.includes('1. Pedro Henrique'));
  });

  it('mantém texto limpo quando nenhum aluno tem check-in marcado', () => {
    const text = formatBookingExportText(
      {
        date: '2026-12-23',
        startTime: '08:00',
        endTime: '09:00',
        classLevel: 'Iniciante',
        students: [{ _id: 's1', name: 'Mariana Souza' }],
      },
      new Date(2026, 11, 22),
    );

    assert.ok(text.includes('1. Mariana Souza'));
    assert.ok(!text.includes('check-in feito'));
  });
});
