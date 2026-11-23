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
    .attr(
      'class',
      hasBorderLabel
        ? 'basic cluster composite composite-fill label-container'
        : 'basic cluster composite label-container'
    )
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
    const gapLeft = labelLeft - gapPadding;
    const gapRight = labelLeft + labelBounds.width + gapPadding;
    const right = x + totalWidth;
    const bottom = visibleY + visibleHeight;
    const nodeX = compositeNode.x ?? 0;
    const nodeY = compositeNode.y ?? 0;
    const geometry = {
      gapLeft: nodeX + gapLeft,
      gapRight: nodeX + gapRight,
      labelTop: nodeY + visibleY - borderLabelHeight / 2,
      labelBottom: nodeY + visibleY + borderLabelHeight / 2,
      left: nodeX + x,
      right: nodeX + right,
      routePadding: labelPadding,
    };
    labelSelection.attr(
      'transform',
      `translate(${labelLeft - labelBounds.x}, ${visibleY - labelBounds.y - labelBounds.height / 2})`
    );

    // The fill rect has no stroke; a path draws the outline with a gap behind the label,
    // so a translucent fill is painted once and the label needs no background patch.
    rect.style('stroke', 'none');
    shapeSvg
      .insert('path', ':scope > g.label')
      .attr('class', 'basic cluster composite composite-outline label-container')
      .attr('style', compositeNode.style ?? null)
      .attr(
        'd',
        `M ${x},${visibleY} H ${gapLeft} M ${gapRight},${visibleY} H ${right} V ${bottom} H ${x} V ${visibleY}`
      )
      .style('fill', 'none');

    labelSelection.raise();

    const visibleRect = {
      ...compositeNode,
      y: nodeY + borderLabelHeight / 4,
      width: totalWidth,
      height: visibleHeight,
    };
    compositeNode.width = totalWidth;
    compositeNode.height = totalHeight;
    compositeNode.intersect = function (point) {
      const rectIntersection = intersect.rect(visibleRect, point);
      const visibleTop = visibleRect.y - visibleRect.height / 2;
      const intersectsLabelGap =
        Math.abs(rectIntersection.y - visibleTop) < 0.01 &&
        rectIntersection.x > geometry.gapLeft &&
        rectIntersection.x < geometry.gapRight;

      if (!intersectsLabelGap) {
        return rectIntersection;
      }

      // Enter from the side below the label instead of through it.
      const routeRight = point.x >= nodeX;
      const direction = routeRight ? 1 : -1;
      const sideX = routeRight ? geometry.right : geometry.left;
      const outsideX = sideX + direction * geometry.routePadding;
      const aboveLabelY = Math.min(point.y, geometry.labelTop - 2 * geometry.routePadding);
      const endpointY = geometry.labelBottom + geometry.routePadding / 2;
      return {
        x: sideX,
        y: endpointY,
        routePoints: [
          { x: outsideX, y: endpointY },
          { x: outsideX, y: aboveLabelY },
          { x: point.x, y: aboveLabelY },
        ],
      };
    };
    return shapeSvg;
  }

  updateNodeBounds(compositeNode, rect);

  compositeNode.intersect = function (point) {
    return intersect.rect(compositeNode, point);
  };

  return shapeSvg;
}
