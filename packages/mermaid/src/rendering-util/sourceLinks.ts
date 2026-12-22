import type { SourceLinks } from '../config.type.js';
import { log } from '../logger.js';

const SVG_NS = 'http://www.w3.org/2000/svg';
const XLINK_NS = 'http://www.w3.org/1999/xlink';
const DEFAULT_TEMPLATE = 'vscode://file{path}:{line}';
const MEMBER_GROUPS = ['members-group', 'methods-group'];
const BLOCKED_SCHEME = /^\s*(?:javascript|data|vbscript):/i;
// A scheme needs at least two characters so Windows drive letters (C:\...) stay paths
const HAS_SCHEME = /^[a-z][\d+.a-z-]+:/i;
// `name.ext:12` is a file and line, not a URL, even though `name.ext:` looks like a scheme
const FILE_WITH_LINE = /^[^/:]+:\d+$/;
const LOCATION = /^(.*?)(?::(\d+))?$/;

export interface SourceLocation {
  path: string;
  line?: number;
}

/** Split `path`, `path:line` into its parts. */
export const parseSourceLocation = (spec: string): SourceLocation => {
  const [, path, line] = LOCATION.exec(spec.trim())!;
  return line ? { path, line: Number(line) } : { path };
};

const joinRoot = (root: string | undefined, path: string): string => {
  if (!root || path.startsWith('/') || /^[a-z]:[/\\]/i.test(path)) {
    return path;
  }
  return `${root.replace(/[/\\]+$/, '')}/${path.replace(/^\.\//, '')}`;
};

/**
 * Build the URL for one `links` entry. Entries that already carry a scheme are used as is.
 * Returns undefined for URLs with a script-capable scheme.
 */
export const buildSourceUrl = (spec: string, config: SourceLinks = {}): string | undefined => {
  const trimmed = spec.trim();
  let url: string;
  if (HAS_SCHEME.test(trimmed) && !FILE_WITH_LINE.test(trimmed)) {
    url = trimmed;
  } else {
    const { path, line } = parseSourceLocation(trimmed);
    const absolute = joinRoot(config.root, path);
    const withLeadingSlash = /^[a-z]:/i.test(absolute) ? `/${absolute}` : absolute;
    url = (config.urlTemplate ?? DEFAULT_TEMPLATE)
      .replaceAll('{path}', encodeURI(withLeadingSlash))
      .replaceAll('{relPath}', encodeURI(path))
      .replaceAll('{line}', String(line ?? 1));
  }
  if (BLOCKED_SCHEME.test(url)) {
    log.warn('sourceLinks: ignoring link with a blocked scheme', url);
    return undefined;
  }
  return url;
};

const memberName = (text: string): string =>
  text
    .trim()
    .replace(/^[#+~-]/, '')
    .trim();

/**
 * Match `name` against a rendered member label: methods and name-first fields start with the name
 * (`+run(ads)`, `cost`), Java-style fields end with it (`-Auction auction`).
 */
const matchesMember = (text: string, name: string): boolean => {
  const label = memberName(text);
  if (label.startsWith(name)) {
    const next = label.charAt(name.length);
    if (next === '' || /[\s$(*:<~]/.test(next)) {
      return true;
    }
  }
  if (label.includes('(')) {
    return false;
  }
  const lastWord = label.split(/\s+/).at(-1) ?? '';
  return lastWord.replace(/[$*]+$/, '') === name;
};

const findElement = (svg: Element, id: string): Element | undefined =>
  [...svg.querySelectorAll('g.node[data-id], g.cluster[data-id]')].find(
    (el) => el.getAttribute('data-id') === id
  );

const findMember = (svg: Element, key: string): Element | undefined => {
  const dot = key.indexOf('.');
  if (dot <= 0) {
    return undefined;
  }
  const node = findElement(svg, key.slice(0, dot));
  const name = key.slice(dot + 1);
  if (!node) {
    return undefined;
  }
  const labels = MEMBER_GROUPS.flatMap((group) => [
    ...node.querySelectorAll(`.${group} > g.label`),
  ]);
  return labels.find((label) => matchesMember(label.textContent ?? '', name));
};

const wrap = (el: Element, url: string, title: string, target?: string): Element => {
  const doc = el.ownerDocument;
  const anchor = doc.createElementNS(SVG_NS, 'a');
  anchor.setAttribute('class', 'sourceLink');
  anchor.setAttribute('href', url);
  anchor.setAttributeNS(XLINK_NS, 'xlink:href', url);
  if (target) {
    anchor.setAttribute('target', target);
  }
  const tooltip = doc.createElementNS(SVG_NS, 'title');
  tooltip.textContent = title;
  anchor.appendChild(tooltip);
  el.parentNode!.insertBefore(anchor, el);
  anchor.appendChild(el);
  return anchor;
};

/**
 * Wrap a whole node in a link. When some of its members carry their own link, the node's other
 * children are wrapped one by one instead, so links never nest.
 */
const wrapNode = (el: Element, url: string, title: string, target?: string) => {
  const hasMemberLinks = el.querySelector('a.sourceLink') !== null;
  if (!hasMemberLinks) {
    wrap(el, url, title, target);
    return;
  }
  for (const child of [...el.children]) {
    if (MEMBER_GROUPS.some((group) => child.classList.contains(group))) {
      for (const label of child.querySelectorAll(':scope > g.label')) {
        wrap(label, url, title, target);
      }
    } else if (child.tagName.toLowerCase() !== 'a') {
      wrap(child, url, title, target);
    }
  }
};

/**
 * Wrap the elements named in `config.links` in links to their source location.
 * Member links (`Class.member`) are applied before node links so they win where both exist.
 * @returns the set of URLs that were emitted, so the sanitizer can keep exactly those.
 */
export const applySourceLinks = (svg: Element, config?: SourceLinks): Set<string> => {
  const emitted = new Set<string>();
  const links = Object.entries(config?.links ?? {});
  if (links.length === 0) {
    return emitted;
  }
  const isMember = ([key]: [string, string]) => findElement(svg, key) === undefined;
  const ordered = [...links.filter(isMember), ...links.filter((entry) => !isMember(entry))];
  for (const [key, spec] of ordered) {
    const url = buildSourceUrl(spec, config);
    if (!url) {
      continue;
    }
    const node = findElement(svg, key);
    if (node) {
      wrapNode(node, url, spec, config?.target);
    } else {
      const member = findMember(svg, key);
      if (!member) {
        log.warn(`sourceLinks: no element found for "${key}"`);
        continue;
      }
      wrap(member, url, spec, config?.target);
    }
    emitted.add(url);
  }
  return emitted;
};
