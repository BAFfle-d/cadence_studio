import test from "node:test";
import assert from "node:assert/strict";
import {
  edgeLevel,
  fadePoints,
  transitionLevel,
  transitionPoints,
  transitions,
  checkTransition,
  replaceTransition,
} from "./fades.js";
import { windowSpan, ruler, visiblePiece, timestamp } from "./timeScale.js";
import { empty, track, arranged } from "./music.js";
import { projectBytes, openProject } from "./files.js";
import { moveClip } from "./tracks.js";

const near = (a, b) => assert.ok(Math.abs(a - b) < 1e-8, a + " vs " + b);
const a = track("A", "keys", 0, [[0, 10]]),
  b = track("B", "keys", 1, [[0, 10]]);
const p = { ...empty(), tracks: [a, b] };
const f = { from: a.id, to: b.id, start: 2, end: 4, shape: "power" };
test("zoom reaches 10 ms and a 1 ms grid regardless of recording length or tempo", () => {
  for (const rate of [0.5, 1, 1.5, 2])
    for (const duration of [10, 600, 7200]) {
      const span = windowSpan(duration, rate, 100);
      near(span / rate, 0.01);
      const left = duration - span;
      const { tick, ticks } = ruler(left, span, rate, 800);
      near(tick / rate, 0.001);
      assert.equal(ticks.length, 10);
      const piece = visiblePiece(0, duration, left, span);
      near(piece.offset, left);
      near(piece.dur, span);
      assert.equal(visiblePiece(0, 1, left, span), null);
    }
  assert.equal(timestamp(599.993), "09:59.993");
  assert.equal(timestamp(59.9998), "01:00.000");
});

test("short fades retain exact ramp endpoints, including seeks", () => {
  const t = { ...a, fadeIn: 0.007, fadeOut: 0.003 };
  for (const rate of [0.5, 1, 2]) {
    const points = fadePoints(t, rate, 0, 10);
    near(points[1][0], 0.007 * rate);
    near(points.at(-2)[0], 10 - 0.003 * rate);
    near(edgeLevel(t, rate, 10 - 0.0015 * rate), 0.5);
    near(fadePoints(t, rate, 0.003 * rate, 0.005 * rate)[0][1], 3 / 7);
  }
});
test("smooth blends maintain equal power and linear blends preserve the sum", () => {
  for (const shape of ["power", "linear"]) {
    const list = [{ ...f, shape }];
    for (let i = 0; i <= 60; i++) {
      const x = transitionLevel(list, a.id, i / 10);
      const y = transitionLevel(list, b.id, i / 10);
      near(shape === "linear" ? x + y : x * x + y * y, 1);
    }
    near(
      transitionPoints(list, b.id, 3, 4)[0][1],
      shape === "linear" ? 0.5 : Math.SQRT1_2,
    );
  }
});
test("crossfade chains allow a return transition, reject collisions and validate clip coverage", () => {
  assert.equal(checkTransition(p, f), "");
  const q = replaceTransition(p, null, f);
  const back = { ...f, from: b.id, to: a.id, start: 6, end: 7 };
  assert.equal(checkTransition(q, back), "");
  assert.ok(checkTransition(q, { ...back, start: 3 }));
  assert.ok(checkTransition(q, { ...f, start: 5, end: 7 }));
  assert.ok(checkTransition(p, { ...f, end: 12 }));
  assert.equal(checkTransition(q, { ...f, start: 1 }, f), "");
  const list = transitions(replaceTransition(q, null, back), a.id);
  near(transitionLevel(list, a.id, 5), 0);
  near(transitionLevel(list, a.id, 8), 1);
});
test("project copies remap both crossfade tracks", async () => {
  const q = await openProject(
    await projectBytes(replaceTransition(p, null, f)),
  );
  const [fade] = q.crossfades;
  assert.equal(fade.from, q.tracks[0].id);
  assert.equal(fade.to, q.tracks[1].id);
  assert.notEqual(fade.from, f.from);
  assert.equal(fade.shape, "power");
});
test("moving one audio clip preserves its file and leaves its neighbor alone", () => {
  const src = {
    ...a,
    source: "first",
    clips: [
      { start: 1, offset: 0, dur: 2 },
      { start: 6, offset: 0.4, dur: 1, source: "second", sourceRate: 1.5 },
    ],
  };
  const dst = {
    ...b,
    source: "third",
    clips: [{ start: 0, offset: 0, dur: 3 }],
  };
  assert.ok(moveClip([src, dst], src.id, 0, dst.id, 1).error);
  const { tracks } = moveClip([src, dst], src.id, 1, dst.id, 6);
  assert.deepEqual(tracks[0].clips, [src.clips[0]]);
  assert.deepEqual(tracks[1].clips[1], { ...src.clips[1], label: src.name });
  assert.equal(src.clips.length, 2);
});
test("one MIDI phrase can move without bringing unrelated notes", () => {
  const src = {
    ...a,
    clips: [{ start: 1, offset: 2, dur: 1 }],
    notes: [
      { at: 0, m: 64, dur: 0.5 },
      { at: 2, m: 67, dur: 0.5, word: "here" },
    ],
  };
  const { tracks } = moveClip([src, b], a.id, 0, b.id, 12);
  assert.deepEqual(
    arranged(tracks[1]).map((n) => [n.at, n.m, n.word]),
    [[12, 67, "here"]],
  );
});
