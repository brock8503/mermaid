import { describe, expect, it } from 'vitest';
import getStyles from './styles.js';

describe('state diagram styles', () => {
  const css: string = getStyles({});

  it('gives state boxes, choice diamonds and composite containers one shared border rule', () => {
    expect(css).toMatch(/\.node rect,\s*\.node polygon,\s*\.node path,\s*\.cluster rect\s*{/);
  });

  it('does not override the shared border weight for composite states', () => {
    const clusterRule = /\.statediagram-cluster rect\s*{([^}]*)}/.exec(css);
    expect(clusterRule).not.toBeNull();
    expect(clusterRule![1]).not.toContain('stroke-width');
  });
});
