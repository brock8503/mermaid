import type { D3Selection } from '../../../types.js';
import type { Node } from '../../types.js';
import intersect from '../intersect/index.js';
import { labelHelper, updateNodeBounds } from './util.js';

type CompositeNode = Node & {
  class?: string;
  positioned?: boolean;
  style?: string;
  borderLabel?: string;
  borderLabelSize?: { width: number; height: number };
  borderLabelPadding?: number;
};

export async function composite<T extends SVGGraphicsElement>(parent: D3Selection<T>, node: Node) {
  const compositeNode = node as CompositeNode;
  const classes = ['node', compositeNode.cssClasses, compositeNode.class].filter(Boolean).join(' ');
  const { shapeSvg, bbox, halfPadding } = await labelHelper(parent, compositeNode, classes);
  const rect = shapeSvg.insert('rect', ':first-child');
  const nodePadding = compositeNode.padding ?? 0;
  const totalWidth = compositeNode.positioned
    ? (compositeNode.width ?? 0)
    : bbox.width + nodePadding;
  const totalHeight = compositeNode.positioned
    ? (compositeNode.height ?? 0)
    : bbox.height + nodePadding;
  const x = compositeNode.positioned ? -totalWidth / 2 : -bbox.width / 2 - halfPadding;
  const y = compositeNode.positioned ? -totalHeight / 2 : -bbox.height / 2 - halfPadding;
  const hasBorderLabel = Boolean(compositeNode.borderLabel);
  const borderLabelHeight = hasBorderLabel
    ? (compositeNode.borderLabelSize?.height ?? bbox.height)
    : 0;
  // A border label straddles the top edge, so the visible box starts half a label lower.
  const visibleY = y + borderLabelHeight / 2;
  const visibleHeight = totalHeight - borderLabelHeight / 2;

  rect
    .attr('class', 'basic cluster composite label-container')
    .attr('style', compositeNode.style ?? null)
    .attr('rx', compositeNode.rx ?? null)
    .attr('ry', compositeNode.ry ?? null)
    .attr('x', x)
    .attr('y', visibleY)
    .attr('width', totalWidth)
    .attr('height', visibleHeight);

  if (hasBorderLabel) {
    const labelPadding = compositeNode.borderLabelPadding ?? 8;
    const gapPadding = labelPadding / 2;
    const labelSelection = shapeSvg.select<SVGGraphicsElement>(':scope > g.label');
    const labelBounds = labelSelection.node()!.getBBox();
    const labelLeft = x + labelPadding;
    labelSelection.attr(
      'transform',
      `translate(${labelLeft - labelBounds.x}, ${visibleY - labelBounds.y - labelBounds.height / 2})`
    );
    const effectiveFill = rect.style('fill');

    shapeSvg
      .insert('rect', ':scope > g.label')
      .attr('class', 'border-label-background')
      .attr('x', labelLeft - gapPadding)
      .attr('y', visibleY - borderLabelHeight / 2)
      .attr('width', labelBounds.width + 2 * gapPadding)
      .attr('height', borderLabelHeight)
      .style('fill', effectiveFill)
      .style('stroke', 'none');

    labelSelection.raise();

    const visibleRect = {
      ...compositeNode,
      y: (compositeNode.y ?? 0) + borderLabelHeight / 4,
      width: totalWidth,
      height: visibleHeight,
    };
    compositeNode.width = totalWidth;
    compositeNode.height = totalHeight;
    compositeNode.intersect = function (point) {
      return intersect.rect(visibleRect, point);
    };
    return shapeSvg;
  }

  updateNodeBounds(compositeNode, rect);

  compositeNode.intersect = function (point) {
    return intersect.rect(compositeNode, point);
  };

  return shapeSvg;
}
