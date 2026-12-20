import test from "node:test";
import assert from "node:assert/strict";
import { demo, transpose, tonic, target, arranged, length } from "./music.js";
const p = demo(),
  t = p.tracks[4];
test("every starting and target key, moving up and down", () => {
  for (let root = 0; root < 12; root++)
    for (let shift = -12; shift <= 12; shift++)
      for (let note = 0; note < 12; note++) {
        const song = { ...p, root, shift };
        song.shift = target(song, note);
        assert.equal(tonic(song), note);
        assert.equal(transpose(song, t, 60 + root) % 12, note);
        assert.equal(transpose(song, p.tracks[3], 36), 36);
      }
});
test("major to natural minor, both directions", () => {
  for (const minor of [true, false]) {
    const source = [0, 2, minor ? 3 : 4, 5, 7, minor ? 8 : 9, minor ? 10 : 11];
    assert.deepEqual(
      source.map((m) => transpose({ ...p, flip: true, minor }, t, m + 60) - 60),
      [0, 2, minor ? 4 : 3, 5, 7, minor ? 9 : 8, minor ? 11 : 10],
    );
  }
});
test("arrangement and clipping", () => {
  assert.equal(length(p), 40);
  assert.equal(arranged(p.tracks[0])[0].word, "When");
  assert.deepEqual(
    arranged({
      ...t,
      clips: [{ start: 1, dur: 2, offset: 3 }],
      notes: [{ m: 65, at: 2, dur: 4 }],
    }),
    [{ index: 0, m: 65, at: 1, dur: 2 }],
  );
});
