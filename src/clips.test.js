import test from "node:test";
import assert from "node:assert/strict";
import { track, empty } from "./music.js";
import {
  splitTrack,
  clipLevel,
  clipPoints,
  dropError,
  dropStart,
  sliceClip,
} from "./clips.js";
import { moveClip, combineTracks } from "./tracks.js";
import { projectBytes, openProject } from "./files.js";
import { blobs } from "./audio.js";

const audio = (channels, clips = []) => ({
  ...track("Line", "audio", 0),
  channels,
  clips,
});
const take = {
  start: 1,
  offset: 5,
  dur: 4,
  source: "take",
  sourceRate: 1.25,
  channels: 1,
};
const near = (x, y) =>
  assert.ok(Math.abs(x - y) < 1e-8, x + " differs from " + y);
test("split keeps exact source offsets and only the two original outside fades", () => {
  const parent = { ...audio(1, [take]), fadeIn: 0.1, fadeOut: 0.25 };
  const { track: result, index } = splitTrack(parent, 3, 1);
  const [left, right] = result.clips;
  assert.equal(index, 1);
  assert.equal(left.dur, 2);
  assert.equal(right.offset, 7);
  assert.equal(right.start, 3);
  assert.equal(right.sourceRate, 1.25);
  assert.equal(left.fadeIn, 0.1);
  assert.equal(right.fadeOut, 0.25);
  assert.equal(left.fadeOut, undefined);
  assert.equal(right.fadeIn, undefined);
  assert.equal(result.fadeOut, 0);
  assert.equal(parent.fadeOut, 0.25);
  assert.equal(splitTrack(result, 3, 1), null);
});
test("the two sides of a split have independent gain, fade lengths and partial renders", () => {
  const {
    track: { clips },
  } = splitTrack(audio(1, [take]), 3, 1);
  const a = { ...clips[0], fadeOut: 0.2 },
    b = { ...clips[1], fadeIn: 0.4, gain: 50 };
  near(clipLevel(a, 1.9, 1), 0.5);
  near(clipLevel(b, 0.2, 1), 0.25);
  near(clipLevel(b, 0.5, 1), 0.5);
  near(clipPoints(a, 1, 2.9, 3)[0][1], 0.5);
  near(clipPoints(b, 1, 3.2, 4)[0][1], 0.25);
  assert.equal(clipLevel(a, 1, 1), 1);
});
test("a cut inside a ramp sounds continuous at different tempos, including repeated cuts", () => {
  for (const rate of [0.5, 1, 2]) {
    const c = { ...take, fadeIn: 1.5, fadeOut: 1.25, gain: 80 };
    const { track: t } = splitTrack(audio(1, [c]), 1.25, rate);
    const split = splitTrack(t, 4.6, rate);
    for (const piece of split.track.clips) {
      for (let i = 0; i <= 10; i++) {
        const time = (piece.dur * i) / 10;
        near(
          clipLevel(piece, time, rate),
          clipLevel(c, piece.start - c.start + time, rate),
        );
      }
    }
    const mid = sliceClip(c, 2, 4, rate);
    near(clipLevel(mid, 0.5, rate), clipLevel(c, 1.5, rate));
  }
});
test("mono and stereo drop rules apply to both single clips and combine", () => {
  for (const n of [1, 2]) {
    const c = { ...take, channels: n },
      src = audio(n, [c]);
    const dst = audio(3 - n, [{ start: 9, dur: 3, offset: 0 }]);
    assert.ok(dropError(src, c, dst, 1));
    assert.ok(moveClip([src, dst], src.id, 0, dst.id, 1).error);
    assert.ok(combineTracks([src, dst], dst.id, [src.id]).error);
    assert.ok(dropError(src, c, track("Keys", "keys", 1), 1));
    const gap = audio(n, [
      { start: 0, dur: 2, offset: 0 },
      { start: 6, dur: 1, offset: 0 },
    ]);
    assert.equal(dropError(src, c, gap, 2), "");
    assert.ok(dropError(src, c, gap, 2.01));
    assert.equal(dropStart(src, c, gap, 1.997, 0.01), 2);
    assert.ok(moveClip([src, gap], src.id, 0, gap.id, 2).tracks);
    assert.equal(src.clips[0], c);
  }
});
test("vertical moves keep both clips independent after a project round trip", async () => {
  blobs.set(take.source, new Blob(["demo"]));
  const { track: src } = splitTrack(audio(1, [{ ...take, gain: 75 }]), 3, 1);
  src.clips[1].fadeIn = 0.45;
  const dst = audio(1);
  const { tracks, index } = moveClip([src, dst], src.id, 1, dst.id, 3);
  assert.equal(index, 0);
  assert.equal(tracks[0].clips[0], src.clips[0]);
  const [left, right] = (
    await openProject(await projectBytes({ ...empty(), tracks }))
  ).tracks;
  assert.equal(right.channels, 1);
  assert.equal(right.clips[0].start, 3);
  assert.equal(right.clips[0].offset, 7);
  assert.equal(right.clips[0].gain, 75);
  assert.equal(right.clips[0].fadeIn, 0.45);
  assert.equal(left.clips[0].fadeIn, undefined);
  assert.equal(left.clips[0].source, right.clips[0].source);
});
test("moving a split along its current line rejects collisions and updates selection", () => {
  const { track: src } = splitTrack(audio(1, [take]), 3, 1);
  assert.ok(moveClip([src], src.id, 1, src.id, 2).error);
  const result = moveClip([src], src.id, 0, src.id, 5);
  assert.equal(result.index, 1);
  assert.equal(result.tracks[0].clips[0], src.clips[1]);
  assert.equal(result.tracks[0].clips[1].offset, take.offset);
});
