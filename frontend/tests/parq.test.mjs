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

function loadTs(relPath) {
  const fullPath = path.join(frontendRoot, relPath);
  const src = fs.readFileSync(fullPath, 'utf8');
  const { outputText } = ts.transpileModule(src, {
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
    },
  });
  const mod = { exports: {} };
  new Function('exports', 'require', 'module', outputText)(
    mod.exports,
    require,
    mod,
  );
  return mod.exports;
}

const {
  PARQ_HEALTH_QUESTIONS,
  computeParqHasMedicalRisk,
  formatBirthDateBR,
  formatCpfInput,
  isValidCpfFormat,
} = loadTs('src/utils/parq.ts');

describe('PAR-Q helpers', () => {
  it('inclui exatamente as 10 perguntas de saúde', () => {
    assert.equal(PARQ_HEALTH_QUESTIONS.length, 10);
  });

  it('computeParqHasMedicalRisk retorna false quando todas são false/null e true quando qualquer uma é true', () => {
    const base = Object.fromEntries(
      PARQ_HEALTH_QUESTIONS.map((q) => [q.key, false]),
    );
    assert.equal(computeParqHasMedicalRisk(base), false);

    const pending = Object.fromEntries(
      PARQ_HEALTH_QUESTIONS.map((q) => [q.key, null]),
    );
    assert.equal(computeParqHasMedicalRisk(pending), false);

    for (const q of PARQ_HEALTH_QUESTIONS) {
      assert.equal(
        computeParqHasMedicalRisk({ ...base, [q.key]: true }),
        true,
      );
    }
  });

  it('formatCpfInput e isValidCpfFormat tratam CPF corretamente', () => {
    assert.equal(formatCpfInput('12345678901'), '123.456.789-01');
    assert.equal(formatCpfInput('123.456.789-01999'), '123.456.789-01');
    assert.equal(isValidCpfFormat('12345678901'), true);
    assert.equal(isValidCpfFormat('123.456.789-01'), true);
    assert.equal(isValidCpfFormat('123.456.789-0'), false);
    assert.equal(isValidCpfFormat('abc'), false);
  });

  it('formatBirthDateBR formata YYYY-MM-DD sem deslocamento de fuso', () => {
    assert.equal(formatBirthDateBR('1998-05-14'), '14/05/1998');
  });
});
