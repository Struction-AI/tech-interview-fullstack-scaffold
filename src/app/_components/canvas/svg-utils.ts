export function getSvgPoint(
  svg: SVGSVGElement,
  evt: { clientX: number; clientY: number },
): { x: number; y: number } {
  const pt = svg.createSVGPoint();
  pt.x = evt.clientX;
  pt.y = evt.clientY;
  const ctm = svg.getScreenCTM();
  const svgP = ctm ? pt.matrixTransform(ctm.inverse()) : pt;
  return { x: svgP.x, y: svgP.y };
}
