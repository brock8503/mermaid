import { describe, it, expect, vi, afterEach } from 'vitest';
import * as diagramAPI from '../../diagram-api/diagramAPI.js';
import type { BlockDB } from './blockDB.js';
import type { Block } from './blockTypes.js';
import { calculateBlockPosition, layout } from './layout.js';

const box = (id: string, height: number, widthInColumns?: number): Block => ({
  id,
  type: 'square',
  children: [],
  size: { width: 100, height, x: 0, y: 0 },
  widthInColumns,
});

const space = (id: string, height: number): Block => ({
  ...box(id, height),
  type: 'space',
});

const layoutRoot = (root: Block) =>
  layout({ getBlock: (id: string) => (id === 'root' ? root : undefined) } as BlockDB);

const snapshotSizes = (block: Block): Record<string, Block['size']> =>
  Object.fromEntries([
    [block.id, block.size ? { ...block.size } : undefined],
    ...block.children.flatMap((child) => Object.entries(snapshotSizes(child))),
  ]);

describe('Layout', function () {
  it('should calculate position correctly', () => {
    expect(calculateBlockPosition(2, 0)).toEqual({ px: 0, py: 0 });
    expect(calculateBlockPosition(2, 1)).toEqual({ px: 1, py: 0 });
    expect(calculateBlockPosition(2, 2)).toEqual({ px: 0, py: 1 });
    expect(calculateBlockPosition(2, 3)).toEqual({ px: 1, py: 1 });
    expect(calculateBlockPosition(2, 4)).toEqual({ px: 0, py: 2 });
    expect(calculateBlockPosition(1, 3)).toEqual({ px: 0, py: 3 });
  });

  it('lays out a parsed leaf without children', () => {
    const leaf = {
      id: 'a',
      label: 'A',
      type: 'square',
      size: { width: 100, height: 22, x: 0, y: 0 },
    } as Block;
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 1,
      children: [leaf],
    };

    expect(() => layoutRoot(root)).not.toThrow();
  });

  it('preserves content heights for same-row composites and clears the next row', () => {
    const short: Block = {
      id: 'short',
      type: 'composite',
      columns: 1,
      children: [box('a', 22)],
    };
    const tall: Block = {
      id: 'tall',
      type: 'composite',
      columns: 1,
      children: [box('b', 22), box('c', 60)],
    };
    const nextRow = box('next-row', 18);
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 2,
      children: [short, tall, nextRow],
    };

    layoutRoot(root);

    expect(short.size!.height).toBe(38);
    expect(tall.size!.height).toBe(106);
    expect(short.size!.y - short.size!.height / 2).toBe(tall.size!.y - tall.size!.height / 2);
    expect(short.size!.x + short.size!.width / 2).toBeLessThanOrEqual(
      tall.size!.x - tall.size!.width / 2
    );
    expect(nextRow.size!.y - nextRow.size!.height / 2).toBeGreaterThanOrEqual(
      tall.size!.y + tall.size!.height / 2
    );
  });

  it('preserves a labeled composite intrinsic height while containing its child', () => {
    const child = box('child', 22);
    const labeled: Block = {
      id: 'labeled',
      label: 'A tall composite label',
      type: 'composite',
      columns: 1,
      children: [child],
      size: { width: 100, height: 100, x: 0, y: 0 },
    };
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 1,
      children: [labeled],
    };

    layoutRoot(root);

    expect(labeled.size!.height).toBe(100);
    expect(child.size!.y - child.size!.height / 2).toBeGreaterThanOrEqual(
      labeled.size!.y - labeled.size!.height / 2 + 8
    );
    expect(child.size!.y + child.size!.height / 2).toBeLessThanOrEqual(
      labeled.size!.y + labeled.size!.height / 2 - 8
    );
  });

  it('widens an opted-in composite for a border label and includes it in the bounds', () => {
    const child = box('child', 22);
    const labeled: Block = {
      id: 'labeled',
      label: 'A border label wider than its child',
      type: 'composite',
      borderLabel: true,
      borderLabelSize: { width: 180, height: 20 },
      columns: 1,
      children: [child],
      size: { width: 100, height: 20, x: 0, y: 0 },
    };
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 1,
      children: [labeled],
    };

    const bounds = layoutRoot(root);

    expect(labeled.size!.width).toBe(180 + 2 * 8);
    expect(child.size!.width).toBe(180);
    expect(bounds!.width).toBe(labeled.size!.width);
  });

  it('reserves measured border-label height above the first child row', () => {
    const child = box('child', 22);
    const labeled: Block = {
      id: 'labeled',
      label: 'Border label',
      type: 'composite',
      borderLabel: true,
      borderLabelSize: { width: 80, height: 24 },
      columns: 1,
      children: [child],
      size: { width: 100, height: 24, x: 0, y: 0 },
    };
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 1,
      children: [labeled],
    };

    layoutRoot(root);

    const labeledTop = labeled.size!.y - labeled.size!.height / 2;
    const childTop = child.size!.y - child.size!.height / 2;
    expect(childTop).toBe(labeledTop + labeled.borderLabelSize!.height + 8);
    expect(labeled.size!.height).toBe(24 + 22 + 2 * 8);
  });

  it('leaves legacy labeled composite geometry unchanged', () => {
    const child = box('child', 22);
    const labeled: Block = {
      id: 'labeled',
      label: 'Legacy centered label',
      type: 'composite',
      columns: 1,
      children: [child],
      size: { width: 180, height: 24, x: 0, y: 0 },
    };
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 1,
      children: [labeled],
    };

    layoutRoot(root);

    const labeledTop = labeled.size!.y - labeled.size!.height / 2;
    const childTop = child.size!.y - child.size!.height / 2;
    expect(labeled.size).toMatchObject({ width: 180, height: 38 });
    expect(child.size!.width).toBe(164);
    expect(childTop).toBe(labeledTop + 8);
  });

  it('contains a nested opted-in composite beside a same-row sibling', () => {
    const child = box('child', 22);
    const labeled: Block = {
      id: 'labeled',
      label: 'A wide nested border label',
      type: 'composite',
      borderLabel: true,
      borderLabelSize: { width: 200, height: 24 },
      columns: 1,
      children: [child],
      size: { width: 100, height: 24, x: 0, y: 0 },
    };
    const sibling = box('sibling', 22);
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 2,
      children: [labeled, sibling],
    };

    layoutRoot(root);

    const labeledTop = labeled.size!.y - labeled.size!.height / 2;
    const siblingTop = sibling.size!.y - sibling.size!.height / 2;
    const childTop = child.size!.y - child.size!.height / 2;
    expect(labeled.size!.width).toBe(200 + 2 * 8);
    expect(labeledTop).toBe(siblingTop);
    expect(childTop).toBe(labeledTop + labeled.borderLabelSize!.height + 8);
    expect(labeled.size!.x + labeled.size!.width / 2).toBeLessThanOrEqual(
      sibling.size!.x - sibling.size!.width / 2
    );
  });

  it('uses the tallest intrinsic height in each row rather than across all rows', () => {
    const first = box('first', 22);
    const tallest = box('tallest', 60);
    const third = box('third', 30);
    const nextRow = box('next-row', 18);
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 3,
      children: [first, tallest, third, nextRow],
    };

    layoutRoot(root);

    expect(first.size!.height).toBe(60);
    expect(tallest.size!.height).toBe(60);
    expect(third.size!.height).toBe(60);
    expect(nextRow.size!.height).toBe(18);
    expect(first.size!.y).toBe(tallest.size!.y);
    expect(tallest.size!.y).toBe(third.size!.y);
    expect(nextRow.size!.y - nextRow.size!.height / 2).toBeGreaterThanOrEqual(
      tallest.size!.y + tallest.size!.height / 2
    );
  });

  it('places column-spanning blocks in rows without overlap', () => {
    const wide = box('wide', 40, 2);
    const narrow = box('narrow', 60);
    const nextRow = box('next-row', 22);
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 3,
      children: [wide, narrow, nextRow],
    };

    layoutRoot(root);

    expect(wide.size!.height).toBe(60);
    expect(narrow.size!.height).toBe(60);
    expect(wide.size!.y).toBe(narrow.size!.y);
    expect(wide.size!.width).toBe(narrow.size!.width * 2 + 8);
    expect(nextRow.size!.y - nextRow.size!.height / 2).toBeGreaterThanOrEqual(
      wide.size!.y + wide.size!.height / 2
    );
  });

  it('wraps a full-width child when the preceding child leaves too few columns', () => {
    const first = box('first', 22);
    const fullWidth = box('full-width', 40, 3);
    const composite: Block = {
      id: 'composite',
      type: 'composite',
      columns: 3,
      children: [first, fullWidth],
    };
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 1,
      children: [composite],
    };

    layoutRoot(root);

    expect(first.size!.height).toBe(22);
    expect(fullWidth.size!.y - fullWidth.size!.height / 2).toBe(
      first.size!.y + first.size!.height / 2 + 8
    );
    expect(fullWidth.size!.width).toBe(composite.size!.width - 2 * 8);
    expect(fullWidth.size!.x).toBe(composite.size!.x);
    expect(composite.size!.height).toBe(22 + 40 + 3 * 8);
  });

  it('ignores a tall space when sizing a row with visible content', () => {
    const spacer = space('spacer', 200);
    const visible = box('visible', 22);
    const nextRow = box('next-row', 18);
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 2,
      children: [spacer, visible, nextRow],
    };

    layoutRoot(root);

    expect(spacer.size!.height).toBe(0);
    expect(visible.size!.height).toBe(22);
    expect(root.size!.height).toBe(64);
    expect(nextRow.size!.y - nextRow.size!.height / 2).toBeGreaterThanOrEqual(
      visible.size!.y + visible.size!.height / 2
    );
  });

  it('uses the measured space height for an all-space row between visible rows', () => {
    const firstRow = box('first-row', 22, 3);
    const firstSpace = space('first-space', 30);
    const secondSpace = space('second-space', 18);
    const thirdSpace = space('third-space', 24);
    const lastRow = box('last-row', 18, 3);
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 3,
      children: [firstRow, firstSpace, secondSpace, thirdSpace, lastRow],
    };

    layoutRoot(root);

    expect(firstSpace.size!.height).toBe(30);
    expect(secondSpace.size!.height).toBe(30);
    expect(thirdSpace.size!.height).toBe(30);
    expect(root.size!.height).toBe(102);
    expect(lastRow.size!.y - lastRow.size!.height / 2).toBe(
      firstRow.size!.y + firstRow.size!.height / 2 + 30 + 2 * 8
    );
  });

  it('keeps auto-column children in one row with the tallest leaf height', () => {
    const first = box('first', 22);
    const tallest = box('tallest', 60);
    const third = box('third', 30);
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: -1,
      children: [first, tallest, third],
    };

    layoutRoot(root);

    expect(first.size!.height).toBe(60);
    expect(tallest.size!.height).toBe(60);
    expect(third.size!.height).toBe(60);
    expect(first.size!.y).toBe(tallest.size!.y);
    expect(tallest.size!.y).toBe(third.size!.y);
    expect(root.size!.height).toBe(76);
  });

  it('contains spanning children in a nested auto-column composite', () => {
    const spanning = box('spanning', 22, 2);
    const neighbor = box('neighbor', 22);
    const composite: Block = {
      id: 'composite',
      type: 'composite',
      columns: -1,
      children: [spanning, neighbor],
    };
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 1,
      children: [composite],
    };

    layoutRoot(root);

    const compositeLeft = composite.size!.x - composite.size!.width / 2;
    const compositeRight = composite.size!.x + composite.size!.width / 2;
    for (const child of composite.children) {
      const childLeft = child.size!.x - child.size!.width / 2;
      const childRight = child.size!.x + child.size!.width / 2;
      expect(childLeft).toBeGreaterThanOrEqual(compositeLeft + 8);
      expect(childRight).toBeLessThanOrEqual(compositeRight - 8);
    }

    expect(spanning.size!.x + spanning.size!.width / 2).toBeLessThanOrEqual(
      neighbor.size!.x - neighbor.size!.width / 2
    );
  });

  it('contains an exact row of column-spanning children', () => {
    const wide = box('wide', 22, 2);
    const narrow = box('narrow', 22);
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 3,
      children: [wide, narrow],
    };

    layoutRoot(root);

    expect(root.size!.width).toBe(wide.size!.width + narrow.size!.width + 3 * 8);
    expect(wide.size!.x).toBe(wide.size!.width / 2);
    expect(narrow.size!.x).toBe(wide.size!.width + 8 + narrow.size!.width / 2);
    expect(wide.size!.x + wide.size!.width / 2).toBeLessThanOrEqual(
      narrow.size!.x - narrow.size!.width / 2
    );
  });

  it('produces the same positions and sizes when laying out the same tree twice', () => {
    const nested: Block = {
      id: 'nested',
      type: 'composite',
      columns: 2,
      children: [box('nested-visible', 22), space('nested-space', 80)],
    };
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 1,
      children: [box('first', 30), space('row-space', 24), nested],
    };

    layoutRoot(root);
    const firstLayout = snapshotSizes(root);

    layoutRoot(root);

    expect(snapshotSizes(root)).toEqual(firstLayout);
  });

  it('keeps a grown exact-fill row within its composite', () => {
    const wide = box('wide', 22, 2);
    const narrow = box('narrow', 22);
    const composite: Block = {
      id: 'composite',
      type: 'composite',
      columns: 3,
      children: [wide, narrow],
      widthInColumns: 2,
    };
    const widerSibling = box('wider-sibling', 22);
    widerSibling.size!.width = 400;
    const root: Block = {
      id: 'root',
      type: 'composite',
      columns: 3,
      children: [composite, widerSibling],
    };

    layoutRoot(root);

    const compositeLeft = composite.size!.x - composite.size!.width / 2;
    const compositeRight = composite.size!.x + composite.size!.width / 2;
    const roundingTolerance = Number.EPSILON * composite.size!.width;
    for (const child of composite.children) {
      const childLeft = child.size!.x - child.size!.width / 2;
      const childRight = child.size!.x + child.size!.width / 2;
      expect(childLeft).toBeGreaterThanOrEqual(compositeLeft + 8 - roundingTolerance);
      expect(childRight).toBeLessThanOrEqual(compositeRight - 8 + roundingTolerance);
    }

    const wideRight = wide.size!.x + wide.size!.width / 2;
    const narrowLeft = narrow.size!.x - narrow.size!.width / 2;
    expect(wideRight).toBeLessThanOrEqual(narrowLeft);
    expect(narrowLeft - wideRight).toBeCloseTo(8);
  });
});

describe('layout runtime config', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('should read block.padding from config at call time, not at import time', () => {
    const makeRoot = (): Block => ({
      id: 'root',
      type: 'square',
      columns: 2,
      children: [
        { id: 'b1', type: 'square', children: [], size: { width: 100, height: 50, x: 0, y: 0 } },
        { id: 'b2', type: 'square', children: [], size: { width: 100, height: 50, x: 0, y: 0 } },
      ],
    });

    const makeDb = (root: Block): BlockDB =>
      ({ getBlock: (id: string) => (id === 'root' ? root : undefined) }) as unknown as BlockDB;

    vi.spyOn(diagramAPI, 'getConfig').mockReturnValue({ block: { padding: 4 } } as any);
    const result1 = layout(makeDb(makeRoot()));

    vi.spyOn(diagramAPI, 'getConfig').mockReturnValue({ block: { padding: 20 } } as any);
    const result2 = layout(makeDb(makeRoot()));

    // padding=4:  width = 2*(100+4)+4 = 212
    // padding=20: width = 2*(100+20)+20 = 260
    // If padding were cached at module load time both calls would return the same value.
    expect(result1).not.toEqual(result2);
    expect(result1!.width).toBeLessThan(result2!.width);
  });
});
