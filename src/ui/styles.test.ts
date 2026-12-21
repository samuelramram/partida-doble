// Red de seguridad: dos merges ya se comieron una llave de cierre y rompieron todo el CSS de abajo.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

describe('styles.css', () => {
  it('las llaves están balanceadas (nunca se abre una regla dentro de otra por accidente)', () => {
    const css = readFileSync(new URL('./styles.css', import.meta.url), 'utf8').replace(/\/\*[\s\S]*?\*\//g, '');
    let depth = 0;
    css.split('\n').forEach((line, i) => {
      for (const ch of line) {
        if (ch === '{') depth++;
        else if (ch === '}') depth--;
      }
      expect(depth, `línea ${i + 1}`).toBeGreaterThanOrEqual(0);
    });
    expect(depth).toBe(0);
  });
});
