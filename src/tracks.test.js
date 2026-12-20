import test from "node:test";
import assert from "node:assert/strict";
import { empty, track, arranged } from "./music.js";
import { duckRules, duckEnvelope, withSection } from "./ducking.js";
import { combineTracks, moveTrack, removeTrack } from "./tracks.js";
import { openProject, projectBytes } from "./files.js";
import { blobs } from "./audio.js";

const intro1 = { start: 1, end: 3, duck: "one", depth: 50, recovery: 1 };
const intro2 = { start: 5, end: 7, duck: "two", depth: 75, recovery: 0.25 };
const steady = new Float32Array(601).fill(0.5);
const levels = new Map([
  ["one", steady],
  ["two", steady],
]);
const rules = [intro1, intro2];
test("two intro sections reset between triggers and after the last one", () => {
  const gain = duckEnvelope(rules, levels, 1, 0, 10, 601);
  assert.deepEqual(
    [0.5, 1, 2, 3, 4, 6, 7, 8].map((s) => gain[s * 60]),
    [1, 1, 0.5, 1, 1, 0.25, 1, 1],
  );
  const one = duckEnvelope(rules, new Map([["one", steady]]), 1, 0, 10, 601);
  assert.equal(one[120], 0.5);
  assert.equal(one[360], 1);
});
test("seeking during a release matches uninterrupted playback, even at double tempo", () => {
  const source = new Float32Array(301);
  source[45] = 0.5;
  const levels = new Map([["one", source]]);
  const full = duckEnvelope(rules, levels, 2, 0, 10, 301);
  const partial = duckEnvelope(rules, levels, 2, 2, 4, 61);
  assert.ok(partial[0] < 1 && partial[0] > 0.5);
  assert.deepEqual(partial, full.slice(60, 121));
  assert.equal(partial[30], 1);
});
test("whole-track projects still work and editing a section leaves the others alone", () => {
  const original = { duck: "two", depth: 30, recovery: 0.3 };
  assert.ok(
    Math.abs(duckEnvelope(duckRules(original), levels, 1, 0, 1, 61)[0] - 0.7) <
      1e-6,
  );
  const a = withSection(original, intro2);
  const b = withSection(a, intro1);
  assert.deepEqual(duckRules(b), rules);
  const updated = withSection(b, { ...intro2, duck: "one" }, intro2);
  assert.equal(updated.sections[0], intro1);
  assert.deepEqual(withSection(updated, null, updated.sections[1]).sections, [
    intro1,
  ]);
  assert.equal(original.duck, "two");
});
function audio(id, start) {
  const t = {
    ...track(id, "audio", 1),
    id,
    source: "source-" + id,
    sourceRate: 1,
    clips: [{ start, dur: 2, offset: 0.5 }],
  };
  blobs.set(t.source, new Blob([id]));
  return t;
}
function fixture() {
  return [
    { ...audio("bed", 0), sections: rules },
    audio("one", 1),
    audio("two", 5),
  ];
}
test("reorder is non-destructive, deleting one trigger leaves the other intact", () => {
  const tracks = fixture();
  const moved = moveTrack(tracks, "two", 0);
  assert.deepEqual(
    moved.map((x) => x.id),
    ["two", "bed", "one"],
  );
  assert.equal(moved[0], tracks[2]);
  assert.deepEqual(removeTrack(moved, "two")[0].sections, [intro1]);
  assert.deepEqual(tracks[0].sections, rules);
});
test("combined recordings and trigger references survive saving and reopening", async () => {
  const input = fixture();
  input[2].sourceRate = 1.25;
  const { tracks } = combineTracks(input, "one", ["two"]);
  assert.equal(tracks.length, 2);
  const bytes = await projectBytes({ ...empty(), tracks });
  const [bed, voice] = (await openProject(bytes)).tracks;
  assert.notEqual(voice.id, "one");
  assert.equal(await blobs.get(voice.source).text(), "one");
  assert.equal(await blobs.get(voice.clips[1].source).text(), "two");
  assert.equal(voice.clips[1].sourceRate, 1.25);
  assert.deepEqual(
    voice.clips.map((c) => c.label),
    ["one", "two"],
  );
  assert.deepEqual(
    voice.clips.map((c) => c.start),
    [1, 5],
  );
  assert.deepEqual(
    bed.sections.map((s) => s.duck),
    [voice.id, voice.id],
  );
  assert.equal(input[1].clips.length, 1);
});
test("overlapping recordings can be appended in track order, preserving internal gaps", () => {
  const a = audio("a", 0),
    b = audio("b", 0),
    c = audio("c", 0);
  b.clips.push({ start: 3, dur: 1, offset: 3 });
  assert.ok(combineTracks([a, b, c], "a", ["b", "c"]).error);
  const { tracks } = combineTracks([a, b, c], "a", ["c", "b"], true);
  assert.deepEqual(
    tracks[0].clips.map((x) => x.start),
    [0, 2, 5, 6],
  );
});
test("combined notes stay associated with the correct clips and words", () => {
  const a = track("A", "keys", 0, [[0, 1]]),
    b = track("B", "keys", 1, [[0, 1]]);
  a.notes = [{ at: 0, m: 60, word: "hi", dur: 1 }];
  b.notes = [{ at: 0, m: 65, word: "there", dur: 1 }];
  const { tracks } = combineTracks([a, b], a.id, [b.id], true);
  assert.deepEqual(
    arranged(tracks[0]).map((n) => [n.at, n.m, n.word]),
    [
      [0, 60, "hi"],
      [1, 65, "there"],
    ],
  );
});
