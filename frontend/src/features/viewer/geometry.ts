export interface Size { width: number; height: number }
export interface Point { x: number; y: number }

export function fitScale(image: Size, viewport: Size): number {
  if (image.width <= 0 || image.height <= 0 || viewport.width <= 0 || viewport.height <= 0) return 1;
  return Math.min(viewport.width / image.width, viewport.height / image.height);
}

export function clampPan(pan: Point, image: Size, viewport: Size, scale: number): Point {
  const x = Math.max(0, (image.width * scale - viewport.width) / 2);
  const y = Math.max(0, (image.height * scale - viewport.height) / 2);
  return { x: x === 0 ? 0 : Math.max(-x, Math.min(x, pan.x)), y: y === 0 ? 0 : Math.max(-y, Math.min(y, pan.y)) };
}

/** Lo que da de sí al arrastrar más allá del borde: cada vez cuesta más. */
export function stretchPan(pan: Point, image: Size, viewport: Size, scale: number): Point {
  const edge = clampPan(pan, image, viewport, scale);
  const give = (over: number, room: number) => (room > 0 ? (over * 0.5) / (1 + Math.abs(over) / room) : 0);
  return { x: edge.x + give(pan.x - edge.x, viewport.width), y: edge.y + give(pan.y - edge.y, viewport.height) };
}

/** Anchor is relative to the viewport centre, in CSS pixels. */
export function zoomAt(pan: Point, anchor: Point, oldScale: number, newScale: number): Point {
  const ratio = newScale / oldScale;
  return { x: anchor.x - (anchor.x - pan.x) * ratio, y: anchor.y - (anchor.y - pan.y) * ratio };
}

export function rotatedSize(size: Size, turns: number): Size {
  return turns % 2 === 0 ? size : { width: size.height, height: size.width };
}

export function visibleArea(image: Size, viewport: Size, scale: number, pan: Point) {
  const width = Math.min(1, viewport.width / (image.width * scale));
  const height = Math.min(1, viewport.height / (image.height * scale));
  return {
    width, height,
    x: Math.max(0, Math.min(1 - width, (1 - width) / 2 - pan.x / (image.width * scale))),
    y: Math.max(0, Math.min(1 - height, (1 - height) / 2 - pan.y / (image.height * scale))),
  };
}
