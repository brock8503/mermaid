import { expect, test } from '@playwright/test';

import { renderGraph } from '../../helpers/util.ts';

test.describe('Block diagram', () => {
  test('BL38: should not let a sibling with a much wider label overflow into its neighbors', async ({
    page,
  }, testInfo) => {
    await renderGraph(
      page,
      testInfo,
      `block-beta
  block:ID
    A
    B["This label is intentionally very wide so that it clearly exceeds the two hundred pixel default wrap threshold"]
    C
  end`,
      { screenshot: false }
    );

    const ranges = await page.evaluate(() => {
      const svg = document.querySelector('svg');
      return ['A', 'B', 'C'].map((id) => {
        const g = svg.querySelector(`[id$="-${id}"]`);
        const rect = g.querySelector('rect');
        const transform = g.getAttribute('transform');
        const tx = parseFloat(/translate\(([\d.-]+)/.exec(transform)[1]);
        const x = parseFloat(rect.getAttribute('x'));
        const width = parseFloat(rect.getAttribute('width'));
        return { id, left: tx + x, right: tx + x + width };
      });
    });

    const sorted = [...ranges].sort((a, b) => a.left - b.left);
    for (let i = 1; i < sorted.length; i++) {
      expect(
        sorted[i].left,
        `${sorted[i - 1].id} [${sorted[i - 1].left}, ${sorted[i - 1].right}] should not overlap ${sorted[i].id} [${sorted[i].left}, ${sorted[i].right}]`
      ).toBeGreaterThanOrEqual(sorted[i - 1].right);
    }
  });
  test('BL39: should render opted-in composite labels across the visible border', async ({
    page,
  }, testInfo) => {
    await renderGraph(
      page,
      testInfo,
      `block
  columns 1
  source["Source"]
  block:fieldset["A long fieldset-style service label"]@border
    fieldChild["Fieldset child"]
  end
  block:legacy["Legacy centered label"]
    legacyChild["Legacy child"]
  end
  source --- fieldset
  style fieldset fill:#d6e8ff,stroke:#24527a,stroke-width:2px
`,
      { screenshot: false }
    );

    const m = await page.evaluate(() => {
      const svg = document.querySelector('svg');
      const byId = (id) => svg.querySelector(`[id$="-${id}"], #${id}`);
      const box = (el) => {
        const r = el.getBoundingClientRect();
        return {
          left: r.left,
          right: r.right,
          top: r.top,
          bottom: r.bottom,
          width: r.width,
          height: r.height,
        };
      };
      const fieldset = byId('fieldset');
      const legacy = byId('legacy');
      const fieldRect = fieldset.querySelector('rect.composite');
      const labelBackground = fieldset.querySelector('rect.border-label-background');
      const edge = svg.querySelector('path.flowchart-link');
      const end = edge.getPointAtLength(edge.getTotalLength());
      const endOnScreen = new DOMPoint(end.x, end.y).matrixTransform(edge.getScreenCTM());
      return {
        fieldRect: box(fieldRect),
        fieldLabel: box(fieldset.querySelector(':scope > g.label')),
        background: labelBackground ? box(labelBackground) : null,
        backgroundFill: labelBackground ? getComputedStyle(labelBackground).fill : null,
        fieldFill: getComputedStyle(fieldRect).fill,
        child: box(byId('fieldChild')),
        legacyRect: box(legacy.querySelector('rect.composite')),
        legacyLabel: box(legacy.querySelector(':scope > g.label')),
        legacyHasBackground: legacy.querySelector('rect.border-label-background') !== null,
        edgeEnd: { x: endOnScreen.x, y: endOnScreen.y },
      };
    });

    expect(m.background).not.toBeNull();
    expect(Math.abs(m.fieldLabel.left - (m.fieldRect.left + 8))).toBeLessThanOrEqual(1);
    expect(
      Math.abs(m.fieldLabel.top + m.fieldLabel.height / 2 - m.fieldRect.top)
    ).toBeLessThanOrEqual(1);
    expect(m.fieldLabel.right).toBeLessThan(m.fieldRect.right);
    expect(m.fieldLabel.bottom).toBeLessThan(m.child.top);
    expect(m.background.left).toBeLessThanOrEqual(m.fieldLabel.left);
    expect(m.background.right).toBeGreaterThanOrEqual(m.fieldLabel.right);
    expect(m.backgroundFill).toBe(m.fieldFill);
    expect(m.fieldFill).not.toBe('rgb(255, 255, 255)');

    expect(
      Math.abs(
        m.legacyLabel.left + m.legacyLabel.width / 2 - (m.legacyRect.left + m.legacyRect.width / 2)
      )
    ).toBeLessThanOrEqual(1);
    expect(
      Math.abs(
        m.legacyLabel.top + m.legacyLabel.height / 2 - (m.legacyRect.top + m.legacyRect.height / 2)
      )
    ).toBeLessThanOrEqual(1);
    expect(m.legacyHasBackground).toBe(false);

    expect(Math.abs(m.edgeEnd.y - m.fieldRect.top)).toBeLessThanOrEqual(2);
    expect(m.edgeEnd.x).toBeGreaterThanOrEqual(m.fieldRect.left);
    expect(m.edgeEnd.x).toBeLessThanOrEqual(m.fieldRect.right);
  });
});
