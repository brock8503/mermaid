import type { BlockDB } from './blockDB.js';
import type { Block } from './blockTypes.js';
import { log } from '../../logger.js';
import { getConfig } from '../../diagram-api/diagramAPI.js';
// TODO: This means the number we provide in diagram's config will never be used. Should fix.
// Read from config in layout() on every call, so block.padding changes take effect.
let padding = 8;

interface BlockPosition {
  px: number;
  py: number;
}

interface BlockRowItem {
  block: Block;
  columnPosition: number;
}

interface BlockRow {
  children: BlockRowItem[];
  height: number;
  hasVisibleContent: boolean;
}

interface BlockLayout {
  occupiedColumns: number;
  rows: BlockRow[];
  topGutter: number;
}

function rowsFor(block: Block, columns: number): BlockRow[] {
  const rows: BlockRow[] = [];
  let usedColumns = 0;

  for (const child of block.children) {
    const requestedColumns = child.widthInColumns ?? 1;
    if (
      columns > 0 &&
      usedColumns % columns !== 0 &&
      requestedColumns > columns - (usedColumns % columns)
    ) {
      usedColumns += columns - (usedColumns % columns);
    }
    const columnsFilled =
      columns > 0 ? Math.min(requestedColumns, columns - (usedColumns % columns)) : 1;
    const rowIndex = columns > 0 ? Math.floor(usedColumns / columns) : 0;
    const row = (rows[rowIndex] ??= { children: [], height: 0, hasVisibleContent: false });
    row.children.push({ block: child, columnPosition: usedColumns });
    if (child.type === 'space') {
      if (!row.hasVisibleContent) {
        row.height = Math.max(row.height, child.size?.height ?? 0);
      }
    } else {
      if (!row.hasVisibleContent) {
        row.height = 0;
        row.hasVisibleContent = true;
      }
      row.height = Math.max(row.height, child.size?.height ?? 0);
    }
    usedColumns += columnsFilled;
  }

  return rows;
}

export function calculateBlockPosition(columns: number, position: number): BlockPosition {
  // log.debug('calculateBlockPosition abc89', columns, position);
  // Ensure that columns is a positive integer
  if (columns === 0 || !Number.isInteger(columns)) {
    throw new Error('Columns must be an integer !== 0.');
  }

  // Ensure that position is a non-negative integer
  if (position < 0 || !Number.isInteger(position)) {
    throw new Error('Position must be a non-negative integer.' + position);
  }

  if (columns < 0) {
    // Auto columns is set
    return { px: position, py: 0 };
  }
  if (columns === 1) {
    // Auto columns is set
    return { px: 0, py: position };
  }
  // Calculate posX and posY
  const px = position % columns;
  const py = Math.floor(position / columns);
  // log.debug('calculateBlockPosition abc89', columns, position, '=> (', px, py, ')');
  return { px, py };
}

const getMaxChildWidth = (block: Block) => {
  let maxWidth = 0;

  for (const child of block.children) {
    if (child.type === 'space') {
      continue;
    }
    const span = child.widthInColumns ?? 1;
    const width = ((child.size?.width ?? 0) - padding * (span - 1)) / span;
    maxWidth = Math.max(maxWidth, width);
  }

  return maxWidth;
};

function setChildWidths(block: Block, childWidth: number) {
  for (const child of block.children) {
    if (child.size) {
      const span = child.widthInColumns ?? 1;
      child.size.width = childWidth * span + padding * (span - 1);
      child.size.x = 0;
      child.size.y = 0;
    }
  }
}

function measureBlockSizes(block: Block, layouts: Map<Block, BlockLayout>) {
  log.debug('measureBlockSizes (start)', block.id, block.size);

  if (!block.size?.width) {
    block.size = { width: 0, height: 0, x: 0, y: 0 };
  }
  if (!block.children?.length) {
    return;
  }

  const minimumWidth = block.size.width;
  const minimumHeight = block.size.height;
  for (const child of block.children) {
    measureBlockSizes(child, layouts);
  }

  const childWidth = getMaxChildWidth(block);
  setChildWidths(block, childWidth);

  const columns = block.columns ?? -1;
  const rows = rowsFor(block, columns);
  for (const row of rows) {
    for (const { block: child } of row.children) {
      if (child.size && child.type !== 'composite') {
        child.size.height = child.type === 'space' && row.hasVisibleContent ? 0 : row.height;
      }
    }
  }

  const occupiedSpans = block.children.reduce((sum, child) => sum + (child.widthInColumns ?? 1), 0);
  const occupiedColumns = columns > 0 ? Math.min(columns, occupiedSpans) : occupiedSpans;
  const intrinsicWidth = occupiedColumns * (childWidth + padding) + padding;
  const borderLabelWidth = block.borderLabel
    ? (block.borderLabelSize?.width ?? 0) + 2 * padding
    : 0;
  const width = Math.max(intrinsicWidth, minimumWidth, borderLabelWidth);
  const topGutter = block.borderLabel ? (block.borderLabelSize?.height ?? 0) : 0;
  const contentHeight =
    rows.reduce((sum, row) => sum + row.height, 0) + (rows.length + 1) * padding + topGutter;
  const height = Math.max(contentHeight, minimumHeight);

  block.size = { width, height, x: 0, y: 0 };
  layouts.set(block, { occupiedColumns, rows, topGutter });
  log.debug('measureBlockSizes (done)', block.id, block.size);
}

function fitBlockWidths(block: Block, layouts: Map<Block, BlockLayout>) {
  const blockLayout = layouts.get(block);
  if (!blockLayout || !block.size) {
    return;
  }

  const { occupiedColumns } = blockLayout;
  if (occupiedColumns > 0) {
    const childWidth = (block.size.width - occupiedColumns * padding - padding) / occupiedColumns;
    setChildWidths(block, childWidth);
  }

  for (const child of block.children) {
    fitBlockWidths(child, layouts);
  }
}

function layoutBlocks(block: Block, layouts: Map<Block, BlockLayout>) {
  log.debug(
    `layoutBlocks (start) ${block.id} x: ${block.size?.x} y: ${block.size?.y} width: ${block.size?.width}`
  );
  const blockLayout = layouts.get(block);
  if (!blockLayout || !block.size) {
    return;
  }

  let rowTop = padding + blockLayout.topGutter;
  for (const [rowIndex, row] of blockLayout.rows.entries()) {
    let startingPosX = block.size.x ? block.size.x - block.size.width / 2 : -padding;
    for (const { block: child, columnPosition } of row.children) {
      if (!child.size) {
        continue;
      }

      const { width, height } = child.size;
      const halfWidth = width / 2;
      child.size.x = startingPosX + padding + halfWidth;
      child.size.y = block.size.y - block.size.height / 2 + rowTop + height / 2;
      startingPosX = child.size.x + halfWidth;

      log.debug(
        `layoutBlocks (child) ${child.id} position: ${columnPosition} row: ${rowIndex} x: ${child.size.x} y: ${child.size.y}`
      );
      layoutBlocks(child, layouts);
    }
    rowTop += row.height + padding;
  }

  log.debug(
    `layoutBlocks (done) ${block.id} x: ${block.size.x} y: ${block.size.y} width: ${block.size.width}`
  );
}

function findBounds(
  block: Block,
  { minX, minY, maxX, maxY } = { minX: 0, minY: 0, maxX: 0, maxY: 0 }
) {
  if (block.size && block.id !== 'root') {
    const { x, y, width, height } = block.size;
    if (x - width / 2 < minX) {
      minX = x - width / 2;
    }
    if (y - height / 2 < minY) {
      minY = y - height / 2;
    }
    if (x + width / 2 > maxX) {
      maxX = x + width / 2;
    }
    if (y + height / 2 > maxY) {
      maxY = y + height / 2;
    }
  }
  if (block.children) {
    for (const child of block.children) {
      ({ minX, minY, maxX, maxY } = findBounds(child, { minX, minY, maxX, maxY }));
    }
  }
  return { minX, minY, maxX, maxY };
}

export function layout(db: BlockDB) {
  const root = db.getBlock('root');
  if (!root) {
    return;
  }

  padding = getConfig()?.block?.padding ?? 8;
  const layouts = new Map<Block, BlockLayout>();
  measureBlockSizes(root, layouts);
  fitBlockWidths(root, layouts);
  layoutBlocks(root, layouts);
  // Position blocks relative to parents
  // positionBlock(root, root, db);
  log.debug('getBlocks', JSON.stringify(root, null, 2));

  const { minX, minY, maxX, maxY } = findBounds(root);

  const height = maxY - minY;
  const width = maxX - minX;
  return { x: minX, y: minY, width, height };
}
