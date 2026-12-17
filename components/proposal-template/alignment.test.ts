import { test } from "node:test";
import assert from "node:assert/strict";
import { alignBox, nudgeDelta, expandField, resizeWidth } from "./alignment.ts";

const box = { id: "a", x: 90, y: 120, w: 120, h: 40 };
const other = { id: "b", x: 203, y: 333, w: 200, h: 60 };
const move = (dx: number, dy: number, free = false, shift = false, scale = 1) =>
  alignBox(box, [box, other], 816, 1056, dx, dy, scale, free, shift);

test("snap to paragraph edges, including non-grid positions", () => {
  const result = move(111, 210);
  assert.equal(result.x, 203);
  assert.equal(result.y, 333);
  assert.equal(result.vertical, 203);
  assert.equal(result.horizontal, 333);
});
test("hold Alt for exact placement without guides", () => {
  assert.deepEqual(move(111,210,true), { x:201, y:330, vertical:undefined, horizontal:undefined });
});
test("lock to dominant axis and respect page bounds", () => {
  assert.equal(move(5,200,false,true).x,90);
  assert.equal(move(-200,20,false,true).y,120);
  assert.equal(move(900,2000).x,696);
  assert.equal(move(900,2000).y,976);
});
test("zoom changes tolerance while keeping page coordinates", () => {
  assert.equal(move(110,0,false,false,2).x,200);
  assert.equal(move(110,0,false,false,0.5).x,203);
  assert.equal(move(-49,0).x,40);
});

test("short fields shrink from either side without moving the opposite edge", () => {
  assert.deepEqual(resizeWidth({ x: 37, w: 220 }, false, -192, 816), { x: 37, w: 28 });
  assert.deepEqual(resizeWidth({ x: 37, w: 220 }, true, 192, 816), { x: 229, w: 28 });
  assert.deepEqual(resizeWidth({ x: 37, w: 220 }, true, 300, 816), { x: 241, w: 16 });
});

test("a manually narrowed variable grows to show the value and larger font", () => {
  const narrow = { w: 34, h: 20 };
  const label = { w: 104, h: 22 };
  const value = { w: 78, h: 22 };
  const large = { w: 122, h: 34 };
  assert.deepEqual(expandField(narrow, label, value, 400), value);
  assert.deepEqual(expandField(value, value, large, 400), large);
  assert.deepEqual(expandField(value, value, large, 90), { w: 90, h: 34 });
  assert.deepEqual(expandField(large, label, value, 400), large);
});

test("nudges move one document pixel or ten with Shift", () => {
  for (const shift of [false, true]) {
    const step = shift ? 10 : 1;
    assert.deepEqual(nudgeDelta("ArrowLeft", shift), { dx: -step, dy: 0 });
    assert.deepEqual(nudgeDelta("ArrowRight", shift), { dx: step, dy: 0 });
    assert.deepEqual(nudgeDelta("ArrowUp", shift), { dx: 0, dy: -step });
    assert.deepEqual(nudgeDelta("ArrowDown", shift), { dx: 0, dy: step });
    assert.equal(nudgeDelta("Enter", shift), null);
  }
});
