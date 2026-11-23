import { expect, test } from '@playwright/test';

import { renderGraph } from '../../helpers/util.ts';

// Runs in the page: finds a diagram element by its node id.
const inPageHelpers = `
  window.__byId = (id) => document.querySelector('svg').querySelector('[id$="-' + id + '"]');
  window.__box = (el) => {
    const r = el.getBoundingClientRect();
    return { left: r.left, right: r.right, top: r.top, bottom: r.bottom, width: r.width, height: r.height };
  };
  window.__edgeHitsLabel = (edge, label) => {
    const labelBox = label.getBoundingClientRect();
    const m = edge.getScreenCTM();
    const inLabel = (p) =>
      p.x > labelBox.left && p.x < labelBox.right && p.y > labelBox.top && p.y < labelBox.bottom;
    const total = edge.getTotalLength();
    for (let d = 0; d <= total; d += 0.5) {
      if (inLabel(edge.getPointAtLength(d).matrixTransform(m))) {
        return d;
      }
    }
    return -1;
  };
`;

const renderBorderLabel = async (page, testInfo, code) => {
  await renderGraph(page, testInfo, code, { screenshot: false });
  await page.evaluate(inPageHelpers);
};

const edgeHitsFieldsetLabel = (page) =>
  page.evaluate(() =>
    window.__edgeHitsLabel(
      document.querySelector('svg path.flowchart-link'),
      window.__byId('fieldset').querySelector(':scope > g.label')
    )
  );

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
    await renderBorderLabel(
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
`
    );

    const m = await page.evaluate(() => {
      const fieldset = window.__byId('fieldset');
      const legacy = window.__byId('legacy');
      const fill = fieldset.querySelector('rect.composite-fill');
      const outline = fieldset.querySelector('path.composite-outline');
      return {
        hasFill: fill !== null,
        hasOutline: outline !== null,
        hasPatch: document.querySelector('rect.border-label-background') !== null,
        fieldRect: window.__box(fill),
        fieldLabel: window.__box(fieldset.querySelector(':scope > g.label')),
        child: window.__box(window.__byId('fieldChild')),
        fillStroke: getComputedStyle(fill).stroke,
        outlineFill: getComputedStyle(outline).fill,
        fillColor: getComputedStyle(fill).fill,
        legacyRect: window.__box(legacy.querySelector('rect.composite')),
        legacyLabel: window.__box(legacy.querySelector(':scope > g.label')),
      };
    });

    expect(m.hasFill).toBe(true);
    expect(m.hasOutline).toBe(true);
    expect(m.hasPatch).toBe(false);
    expect(Math.abs(m.fieldLabel.left - (m.fieldRect.left + 8))).toBeLessThanOrEqual(1);
    expect(
      Math.abs(m.fieldLabel.top + m.fieldLabel.height / 2 - m.fieldRect.top)
    ).toBeLessThanOrEqual(1);
    expect(m.fieldLabel.right).toBeLessThan(m.fieldRect.right);
    expect(m.fieldLabel.bottom).toBeLessThan(m.child.top);
    expect(m.fillStroke).toBe('none');
    expect(m.outlineFill).toBe('none');
    expect(m.fillColor).not.toBe('rgb(255, 255, 255)');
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
    expect(await edgeHitsFieldsetLabel(page)).toBe(-1);
  });

  test('BL40: should paint a default translucent composite fill only once', async ({
    page,
  }, testInfo) => {
    await renderBorderLabel(
      page,
      testInfo,
      `block
  block:fieldset["Default translucent label"]@border
    child["Child"]
  end
`
    );

    const m = await page.evaluate(() => {
      const fieldset = window.__byId('fieldset');
      const fill = fieldset.querySelector('rect.composite-fill');
      const outline = fieldset.querySelector('path.composite-outline');
      return {
        fillCount: fieldset.querySelectorAll('rect.composite-fill').length,
        hasOutline: outline !== null,
        hasPatch: fieldset.querySelector('rect.border-label-background') !== null,
        fillColor: getComputedStyle(fill).fill,
        fillStroke: getComputedStyle(fill).stroke,
        outlineFill: getComputedStyle(outline).fill,
      };
    });

    expect(m.fillCount).toBe(1);
    expect(m.hasOutline).toBe(true);
    expect(m.hasPatch).toBe(false);
    const alpha = /rgba\([^)]*,\s*([\d.]+)\)$/.exec(m.fillColor);
    expect(alpha, `translucent computed fill: ${m.fillColor}`).not.toBeNull();
    expect(Number(alpha[1])).toBeLessThan(1);
    expect(m.fillStroke).toBe('none');
    expect(m.outlineFill).toBe('none');
  });

  test('BL41: should interrupt the outline when a composite has no fill', async ({
    page,
  }, testInfo) => {
    await renderBorderLabel(
      page,
      testInfo,
      `block
  block:fieldset["Transparent label"]@border
    child["Child"]
  end
  style fieldset fill:none,stroke:#24527a,stroke-width:2px
`
    );

    const m = await page.evaluate(() => {
      const fieldset = window.__byId('fieldset');
      const fill = fieldset.querySelector('rect.composite-fill');
      const outline = fieldset.querySelector('path.composite-outline');
      const labelBox = fieldset.querySelector(':scope > g.label').getBoundingClientRect();
      const point = outline.ownerSVGElement.createSVGPoint();
      point.x = labelBox.left + labelBox.width / 2;
      point.y = labelBox.top + labelBox.height / 2;
      const labelCenter = point.matrixTransform(outline.getScreenCTM().inverse());
      return {
        fillColor: getComputedStyle(fill).fill,
        hasPatch: fieldset.querySelector('rect.border-label-background') !== null,
        strokeUnderLabel: outline.isPointInStroke(labelCenter),
      };
    });

    expect(m.fillColor).toBe('none');
    expect(m.hasPatch).toBe(false);
    expect(m.strokeUnderLabel).toBe(false);
  });

  test('BL42: should route a centered incoming arrow around a border label', async ({
    page,
  }, testInfo) => {
    await renderBorderLabel(
      page,
      testInfo,
      `block
  columns 1
  source["Centered source"]
  block:fieldset["Border label spanning the center"]@border
    child["Child"]
  end
  source --> fieldset
`
    );
    expect(await edgeHitsFieldsetLabel(page)).toBe(-1);
  });

  test('BL43: should route a diagonal incoming arrow around a border label', async ({
    page,
  }, testInfo) => {
    await renderBorderLabel(
      page,
      testInfo,
      `block
  columns 2
  source["Diagonal source"]
  space
  space
  block:fieldset["Border label spanning the diagonal entry"]@border
    child["Child"]
  end
  source --> fieldset
`
    );
    expect(await edgeHitsFieldsetLabel(page)).toBe(-1);
  });
});
