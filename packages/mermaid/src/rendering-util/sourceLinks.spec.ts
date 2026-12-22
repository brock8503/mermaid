import { beforeEach, describe, expect, it } from 'vitest';
import { applySourceLinks, buildSourceUrl, parseSourceLocation } from './sourceLinks.js';
import { sanitizeKeepingSourceLinks } from '../mermaidAPI.js';

const SVG_NS = 'http://www.w3.org/2000/svg';

describe('parseSourceLocation', () => {
  it('splits a trailing line number', () => {
    expect(parseSourceLocation('src/Auction.java:42')).toEqual({
      path: 'src/Auction.java',
      line: 42,
    });
  });

  it('keeps paths without a line', () => {
    expect(parseSourceLocation('src/Auction.java')).toEqual({ path: 'src/Auction.java' });
  });
});

describe('buildSourceUrl', () => {
  it('uses the vscode template by default and joins root', () => {
    expect(buildSourceUrl('src/A.java:7', { root: '/repo/' })).toBe(
      'vscode://file/repo/src/A.java:7'
    );
  });

  it('defaults the line to 1 and keeps absolute paths', () => {
    expect(buildSourceUrl('/abs/A.java', { root: '/repo' })).toBe('vscode://file/abs/A.java:1');
  });

  it('supports custom templates with path, relPath and line', () => {
    expect(
      buildSourceUrl('src/My File.java:3', {
        root: '/repo',
        urlTemplate: 'idea://open?file={path}&line={line}&rel={relPath}',
      })
    ).toBe('idea://open?file=/repo/src/My%20File.java&line=3&rel=src/My%20File.java');
  });

  it('treats a bare file name with a line as a path, not a scheme', () => {
    expect(buildSourceUrl('defaultConfig.ts:33', { root: '/repo' })).toBe(
      'vscode://file/repo/defaultConfig.ts:33'
    );
    expect(buildSourceUrl('mailto:someone')).toBe('mailto:someone');
  });

  it('treats Windows drive paths as paths, not schemes', () => {
    expect(buildSourceUrl('C:/repo/A.java:2')).toBe('vscode://file/C:/repo/A.java:2');
  });

  it('passes full URLs through', () => {
    expect(buildSourceUrl('https://example.com/A.java#L4')).toBe('https://example.com/A.java#L4');
  });

  it('rejects script-capable schemes', () => {
    expect(buildSourceUrl('javascript:alert(1)')).toBeUndefined();
    expect(buildSourceUrl('a.java', { urlTemplate: 'javascript:alert("{path}")' })).toBeUndefined();
  });
});

describe('applySourceLinks', () => {
  let svg: SVGSVGElement;

  const g = (parent: Element, cls: string, id?: string, text?: string) => {
    const el = document.createElementNS(SVG_NS, 'g');
    el.setAttribute('class', cls);
    if (id) {
      el.setAttribute('data-id', id);
    }
    if (text) {
      el.textContent = text;
    }
    parent.appendChild(el);
    return el;
  };

  beforeEach(() => {
    svg = document.createElementNS(SVG_NS, 'svg');
    const cls = g(svg, 'node default', 'Auction');
    cls.appendChild(document.createElementNS(SVG_NS, 'rect'));
    g(cls, 'label-group text', undefined, 'Auction');
    const methods = g(cls, 'methods-group text');
    g(methods, 'label', undefined, '+run(ads, floors) : List');
    g(methods, 'label', undefined, '+runner() : int');
    g(svg, 'cluster statediagram-cluster', 'ApplySP');
    g(svg, 'label', 'edge0');
  });

  it('wraps a node in a link with a tooltip', () => {
    const urls = applySourceLinks(svg, { links: { ApplySP: '/r/A.java:9' } });
    const anchor = svg.querySelector('[data-id="ApplySP"]')!.parentElement!;
    expect(anchor.tagName).toBe('a');
    expect(anchor.getAttribute('href')).toBe('vscode://file/r/A.java:9');
    expect(anchor.getAttributeNS('http://www.w3.org/1999/xlink', 'href')).toBe(
      'vscode://file/r/A.java:9'
    );
    expect(anchor.querySelector('title')!.textContent).toBe('/r/A.java:9');
    expect([...urls]).toEqual(['vscode://file/r/A.java:9']);
  });

  it('links a class member by name without matching longer names', () => {
    applySourceLinks(svg, { links: { 'Auction.run': '/r/A.java:20' } });
    const links = svg.querySelectorAll('a.sourceLink');
    expect(links).toHaveLength(1);
    expect(links[0].textContent).toContain('+run(ads');
  });

  it('links Java-style fields by their trailing name', () => {
    const members = g(svg.querySelector('[data-id="Auction"]')!, 'members-group text');
    g(members, 'label', undefined, '-Supplier~CurrencyConverter~ currencyConverter');
    g(members, 'label', undefined, '-CPP_ZERO_FLOOR_USD$');
    applySourceLinks(svg, {
      links: {
        'Auction.currencyConverter': '/r/A.java:5',
        'Auction.CPP_ZERO_FLOOR_USD': '/r/A.java:6',
      },
    });
    const linked = [...svg.querySelectorAll('a.sourceLink')].map((a) => a.textContent);
    expect(linked).toHaveLength(2);
    expect(linked[0]).toContain('currencyConverter');
    expect(linked[1]).toContain('CPP_ZERO_FLOOR_USD');
  });

  it('never nests links when a class and its members are both linked', () => {
    applySourceLinks(svg, {
      links: { Auction: '/r/A.java:1', 'Auction.run': '/r/A.java:20' },
    });
    expect(svg.querySelectorAll('a a')).toHaveLength(0);
    const hrefs = [...svg.querySelectorAll('a.sourceLink')].map((a) => [
      a.textContent,
      a.getAttribute('href'),
    ]);
    expect(hrefs).toContainEqual([
      expect.stringContaining('+run(ads'),
      'vscode://file/r/A.java:20',
    ]);
    expect(hrefs).toContainEqual([
      expect.stringContaining('+runner()'),
      'vscode://file/r/A.java:1',
    ]);
  });

  it('ignores edges, unknown ids and blocked URLs', () => {
    const urls = applySourceLinks(svg, {
      links: { edge0: '/r/A.java', Missing: '/r/B.java', ApplySP: 'javascript:alert(1)' },
    });
    expect(urls.size).toBe(0);
    expect(svg.querySelector('a')).toBeNull();
  });

  it('does nothing without links', () => {
    expect(applySourceLinks(svg, undefined).size).toBe(0);
    expect(svg.querySelector('a')).toBeNull();
  });
});

describe('sanitizeKeepingSourceLinks', () => {
  const svgWith = (href: string) =>
    `<svg xmlns="${SVG_NS}"><a href="${href}"><rect></rect></a></svg>`;

  it('keeps emitted editor links that DOMPurify would otherwise drop', () => {
    const url = 'vscode://file/r/A.java:9';
    expect(sanitizeKeepingSourceLinks(svgWith(url), new Set())).not.toContain(url);
    expect(sanitizeKeepingSourceLinks(svgWith(url), new Set([url]))).toContain(`href="${url}"`);
  });

  it('still strips links that were not emitted', () => {
    const result = sanitizeKeepingSourceLinks(
      svgWith('vscode://file/etc/passwd:1'),
      new Set(['vscode://file/r/A.java:9'])
    );
    expect(result).not.toContain('vscode://');
  });

  it('removes its hook afterwards', () => {
    const url = 'vscode://file/r/A.java:9';
    sanitizeKeepingSourceLinks(svgWith(url), new Set([url]));
    expect(sanitizeKeepingSourceLinks(svgWith(url), new Set())).not.toContain(url);
  });
});
