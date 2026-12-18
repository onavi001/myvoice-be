// Vercel corta la función al llegar a maxDuration (10 s por defecto en Hobby): las esperas a la IA deben caber dentro.
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { GROQ_TEXT_TIMEOUT_MS, ROUTINE_IMPORT_BUDGET_MS } from './index';

// @vercel/node lee `export const config` del archivo de entrada sin ejecutarlo; se comprueba el texto igual.
function maxDurationMs(): number {
  const entry = readFileSync(resolve(__dirname, '../index.ts'), 'utf8');
  const match = /export const config = \{ maxDuration: (\d+) \};/.exec(entry);
  return (match ? Number(match[1]) : 10) * 1000;
}

describe('duración máxima de la función en Vercel', () => {
  it('no pasa de 60 s, el máximo del plan Hobby sin Fluid compute', () => {
    expect(maxDurationMs()).toBeLessThanOrEqual(60_000);
  });

  it('deja margen tras el presupuesto de importación con IA', () => {
    expect(ROUTINE_IMPORT_BUDGET_MS + 3_000).toBeLessThanOrEqual(maxDurationMs());
  });

  it('cabe la generación de texto con su reintento', () => {
    expect(2 * GROQ_TEXT_TIMEOUT_MS + 3_000).toBeLessThanOrEqual(maxDurationMs());
  });
});
