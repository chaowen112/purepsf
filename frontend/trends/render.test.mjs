import assert from 'node:assert/strict';
import { test } from 'node:test';
import { readFileSync } from 'node:fs';
import { render } from './render.mjs';

const input = JSON.parse(readFileSync(new URL('./snapshot.json', import.meta.url)));
test('embed aggregates without unexpanded tokens or script injection', () => {
  const html = render(input);
  assert.ok(!html.includes('@@'));
  assert.ok(html.includes('Resales through ' + (2021 + input.last / 4) + ' Q3'));
  assert.throws(() => render({ ...input, data: { ...input.data, '</script>': {} } }));
});
test('matched counts and index links reconcile', () => {
  const total = Object.values(input.data.Singapore)
    .flatMap((v) => v[1])
    .reduce((sum, [n]) => sum + n, 0);
  assert.equal(total, input.records);
  for (const types of Object.values(input.data))
    for (const s of Object.values(types)) {
      for (const w of [1, 4]) for (const [n, m] of s[w]) assert.equal(m !== null, n >= 20);
      for (let i = 8; i <= input.last; i += 4) {
        const a = s.adjusted[i];
        if (!a) continue;
        assert.ok(
          a.current >= 30 &&
            a.current <= s[4][i][0] &&
            a.prior >= 30 &&
            a.prior <= s[4][i - 4][0] &&
            a.sites >= 5,
        );
        if (a.index != null)
          assert.ok(Math.abs((a.index / s.adjusted[i - 4].index) * 100 - 100 - a.change) < 1e-7);
      }
    }
});
