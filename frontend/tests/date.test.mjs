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

const {
  addDaysISO,
  areLevelSelectionsEqual,
  getRecommendedLevelsForStudent,
  getTodayBrasiliaISO,
  isStudentLevelBlockedForClass,
  sortBookingsForPeriod,
} = loadTs('src/utils/date.ts', {
  '../types': { WEEKDAY_OPTIONS: [] },
});

describe('date helpers', () => {
  it('getTodayBrasiliaISO respeita o fuso America/Sao_Paulo', () => {
    assert.equal(
      getTodayBrasiliaISO(new Date('2026-12-23T01:30:00.000Z')),
      '2026-12-22',
    );
    assert.equal(
      getTodayBrasiliaISO(new Date('2026-12-23T04:00:00.000Z')),
      '2026-12-23',
    );
  });

  it('addDaysISO navega corretamente para o dia anterior na virada de ano', () => {
    assert.equal(addDaysISO('2026-01-01', -1), '2025-12-31');
  });

  it('sortBookingsForPeriod ordena upcoming por data ASC, horário ASC e quadra ASC sem mutar', () => {
    const items = [
      { id: 'c', date: '2026-12-24', startTime: '08:00', court: { number: 1 } },
      {
        id: 'b2',
        date: '2026-12-22',
        startTime: '09:00',
        court: { displayOrder: 2, number: 1 },
      },
      {
        id: 'b1',
        date: '2026-12-22',
        startTime: '09:00',
        court: { displayOrder: 1, number: 3 },
      },
      { id: 'a', date: '2026-12-22', startTime: '07:00', court: { number: 2 } },
    ];
    const snapshot = items.map((item) => item.id);

    const sorted = sortBookingsForPeriod(items, 'upcoming');

    assert.deepEqual(
      sorted.map((item) => item.id),
      ['a', 'b1', 'b2', 'c'],
    );
    assert.deepEqual(
      items.map((item) => item.id),
      snapshot,
    );
  });

  it('sortBookingsForPeriod ordena past por data DESC, horário ASC e quadra ASC sem mutar', () => {
    const items = [
      { id: 'old', date: '2026-12-19', startTime: '08:00', court: { number: 1 } },
      {
        id: 'y2',
        date: '2026-12-21',
        startTime: '10:00',
        court: { number: 2 },
      },
      {
        id: 'y1b',
        date: '2026-12-21',
        startTime: '08:00',
        court: { displayOrder: 2, number: 1 },
      },
      {
        id: 'y1a',
        date: '2026-12-21',
        startTime: '08:00',
        court: { displayOrder: 1, number: 2 },
      },
    ];
    const snapshot = items.map((item) => item.id);

    const sorted = sortBookingsForPeriod(items, 'past');

    assert.deepEqual(
      sorted.map((item) => item.id),
      ['y1a', 'y1b', 'y2', 'old'],
    );
    assert.deepEqual(
      items.map((item) => item.id),
      snapshot,
    );
  });

  it('getRecommendedLevelsForStudent agrupa iniciantes e intermediário/avançado corretamente', () => {
    assert.deepEqual(getRecommendedLevelsForStudent('Iniciante'), [
      'Iniciante',
      'Iniciante Plus',
    ]);
    assert.deepEqual(getRecommendedLevelsForStudent('Iniciante Plus'), [
      'Iniciante',
      'Iniciante Plus',
    ]);
    assert.deepEqual(getRecommendedLevelsForStudent('Intermediário'), [
      'Intermediário',
      'Intermediário Plus',
      'Avançado',
    ]);
    assert.deepEqual(getRecommendedLevelsForStudent('Intermediário Plus'), [
      'Intermediário',
      'Intermediário Plus',
      'Avançado',
    ]);
    assert.deepEqual(getRecommendedLevelsForStudent('Avançado'), [
      'Intermediário',
      'Intermediário Plus',
      'Avançado',
    ]);
    assert.deepEqual(getRecommendedLevelsForStudent(null), []);
    assert.deepEqual(getRecommendedLevelsForStudent(undefined), []);
  });

  it('areLevelSelectionsEqual compara conjuntos de níveis independentemente da ordem', () => {
    assert.equal(
      areLevelSelectionsEqual(
        ['Iniciante Plus', 'Iniciante'],
        ['Iniciante', 'Iniciante Plus'],
      ),
      true,
    );
    assert.equal(
      areLevelSelectionsEqual(['Iniciante'], ['Iniciante', 'Iniciante Plus']),
      false,
    );
    assert.equal(
      areLevelSelectionsEqual(['Iniciante', 'Avançado'], ['Iniciante', 'Iniciante Plus']),
      false,
    );
  });

  it('isStudentLevelBlockedForClass bloqueia apenas Iniciante/Iniciante Plus em Intermediário/Intermediário Plus/Avançado', () => {
    const allLevels = [
      'Iniciante',
      'Iniciante Plus',
      'Intermediário',
      'Intermediário Plus',
      'Avançado',
    ];
    const beginners = new Set(['Iniciante', 'Iniciante Plus']);
    const restricted = new Set([
      'Intermediário',
      'Intermediário Plus',
      'Avançado',
    ]);

    for (const sLevel of allLevels) {
      for (const cLevel of allLevels) {
        const expected = beginners.has(sLevel) && restricted.has(cLevel);
        assert.equal(
          isStudentLevelBlockedForClass(sLevel, cLevel),
          expected,
          `${sLevel} -> ${cLevel}`,
        );
      }
    }

    assert.equal(isStudentLevelBlockedForClass(null, 'Avançado'), false);
    assert.equal(isStudentLevelBlockedForClass(undefined, 'Intermediário'), false);
    assert.equal(isStudentLevelBlockedForClass('Iniciante', null), false);
    assert.equal(isStudentLevelBlockedForClass('Iniciante', undefined), false);
  });
});
