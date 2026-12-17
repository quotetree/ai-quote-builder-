type Box = { id: string; x: number; y: number; w: number; h: number };

function axis(position: number, size: number, targets: number[], low: number, high: number, radius: number) {
  const clamped = Math.max(low, Math.min(high, position));
  let value = clamped;
  let guide: number | undefined;
  let distance = radius;
  for (const target of targets) {
    for (const offset of [0, size / 2, size]) {
      const candidate = target - offset;
      const gap = Math.abs(candidate - clamped);
      if (candidate >= low && candidate <= high && gap <= distance) {
        value = candidate;
        guide = target;
        distance = gap;
      }
    }
  }
  return { value, guide };
}

// All measurements are document pixels. Zoom changes the magnetic radius only.
export function alignBox(box: Box, siblings: Box[], width: number, height: number,
  dx: number, dy: number, scale: number, free: boolean, constrain: boolean) {
  const xs = [40, width / 2, width - 40];
  const ys = [32, height / 2, height - 40];
  for (const el of siblings) {
    if (el.id === box.id) continue;
    xs.push(el.x, el.x + el.w / 2, el.x + el.w);
    ys.push(el.y, el.y + el.h / 2, el.y + el.h);
  }
  const radius = free ? -1 : 4 / scale;
  const lockX = constrain && Math.abs(dx) < Math.abs(dy);
  const lockY = constrain && !lockX;
  const x = lockX || !dx ? { value: box.x, guide: undefined } : axis(Math.round(box.x + dx), box.w, xs, 0, width - box.w, radius);
  const y = lockY || !dy ? { value: box.y, guide: undefined } : axis(Math.round(box.y + dy), box.h, ys, 32, height - 40 - box.h, radius);
  return { x: x.value, y: y.value, vertical: x.guide, horizontal: y.guide };
}

export function resizeWidth(box: Pick<Box, "x" | "w">, left: boolean, dx: number, pageWidth: number) {
  const edge = left ? box.x + box.w : box.x;
  const w = Math.min(left ? edge : pageWidth - edge,
    Math.max(16, Math.round(box.w + (left ? -dx : dx))));
  return { x: left ? edge - w : edge, w };
}

export function fieldSize(name: string, value: string, styles: { fontSize: number; fontFamily: string }) {
  const ctx = document.createElement("canvas").getContext("2d");
  const size = styles.fontSize || 14;
  if (ctx) ctx.font = `${size}px "${styles.fontFamily}", Arial`;
  const label = value.trim() ? value : `[${name}]`;
  const width = ctx?.measureText(label).width ?? label.length * size;
  return { w: Math.ceil(width) + 16, h: Math.ceil(size * 1.25) + 4 };
}

type Size = Pick<Box, "w" | "h">;

// A manual width is a minimum. Fitted fields can also shrink when the value gets shorter.
export function expandField(box: Size, previous: Size, desired: Size, available: number) {
  const fitted = box.h === previous.h && box.w === Math.min(previous.w, available);
  return {
    w: Math.min(available, fitted ? desired.w : Math.max(box.w, desired.w)),
    h: fitted ? desired.h : Math.max(box.h, desired.h),
  };
}

// Use document pixels, independent of zoom and pointer snapping.
export function nudgeDelta(key: string, shift: boolean) {
  const step = shift ? 10 : 1;
  switch (key) {
    case "ArrowLeft": return { dx: -step, dy: 0 };
    case "ArrowRight": return { dx: step, dy: 0 };
    case "ArrowUp": return { dx: 0, dy: -step };
    case "ArrowDown": return { dx: 0, dy: step };
    default: return null;
  }
}
