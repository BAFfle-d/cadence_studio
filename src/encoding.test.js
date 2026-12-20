import test from "node:test";
import assert from "node:assert/strict";
import { encodeAudio, fileStem } from "./encoding.js";
import { projectBytes, openProject } from "./files.js";
import { empty } from "./music.js";

function mix(rate, ...channels) {
  return {
    sampleRate: rate,
    length: channels[0].length,
    numberOfChannels: channels.length,
    getChannelData: (i) => Float32Array.from(channels[i]),
  };
}
const bytes = async (mix, settings) =>
  Buffer.from(await (await encodeAudio(mix, settings)).arrayBuffer());

test("the selected extension replaces a typed one, preserving other dots", () => {
  assert.equal(fileStem("  Demo.2.MP3  "), "Demo.2");
  assert.equal(fileStem("Part 1/2.wav"), "Part 1_2");
  assert.equal(fileStem("Notes.midi"), "Notes");
  assert.equal(fileStem("  .wav "), "");
});
test("24-bit mono WAV pads odd audio lengths before UTF-8 credits", async () => {
  const b = await bytes(mix(48000, [-1, 0, 1]), {
    format: "WAV",
    depth: 24,
    metadata: { title: "Café", artist: "DJ" },
  });
  assert.equal(b.readUInt32LE(4), b.length - 8);
  assert.equal(b.readUInt16LE(22), 1);
  assert.equal(b.readUInt32LE(24), 48000);
  assert.equal(b.readUInt16LE(34), 24);
  assert.equal(b.readUInt32LE(40), 9);
  assert.equal(b.readIntLE(44, 3), -8388607);
  assert.equal(b.readIntLE(50, 3), 8388607);
  assert.equal(b.toString("ascii", 54, 58), "LIST");
  assert.equal(b.readUInt32LE(58), b.length - 62);
  assert.ok(b.includes(Buffer.from("Café\0")));
});
test("normalizing preserves the stereo balance, handles silence and skips empty tags", async () => {
  const opts = {
    format: "WAV",
    depth: 16,
    normalize: true,
    metadata: { title: " " },
  };
  const b = await bytes(mix(44100, [0.25, 0], [-0.5, 0]), opts);
  assert.equal(b.length, 52);
  assert.equal(b.readUInt16LE(22), 2);
  assert.equal(b.readInt16LE(46), Math.round(-32767 * 10 ** (-1 / 20)));
  assert.ok(Math.abs(b.readInt16LE(44) * 2 + b.readInt16LE(46)) <= 1);
  const silent = await bytes(mix(44100, [0]), opts);
  assert.equal(silent.readInt16LE(44), 0);
});
test("MP3 credits use ID3v2.3 text, comments and sync-safe sizes", async () => {
  const metadata = { title: "Été 🌊", comment: "Take one ".repeat(20) };
  const b = await bytes(mix(44100, new Float32Array(23000)), {
    format: "MP3",
    bitrate: 192,
    metadata,
  });
  assert.equal(b.toString("ascii", 0, 4), "ID3\x03");
  const n = b.subarray(6, 10).reduce((size, x) => size * 128 + x, 0);
  assert.equal(b.readUInt16BE(10 + n), 0xfffb);
  assert.ok(b.includes(Buffer.from(metadata.title, "utf16le")));
  assert.ok(b.includes(Buffer.from("COMM")));
  assert.ok(b.includes(Buffer.from(metadata.comment.trim(), "utf16le")));
});
test("MP3 headers match chosen rates, channels, bitrate and clip duration", async () => {
  for (const [rate, channels, bitrate, index] of [
    [44100, 2, 192, 11],
    [32000, 1, 96, 7],
    [48000, 2, 320, 14],
  ]) {
    const input = new Float32Array(33501);
    const b = await bytes(mix(rate, ...Array(channels).fill(input)), {
      format: "MP3",
      bitrate,
    });
    assert.equal(b.readUInt16BE(0), 0xfffb);
    assert.equal([44100, 48000, 32000][(b[2] >> 2) & 3], rate);
    assert.equal(b[2] >> 4, index);
    assert.equal(b[3] >> 6 === 3, channels === 1);
    const info = b.indexOf("Info");
    assert.equal(info, channels === 1 ? 21 : 36);
    assert.equal(b.readUInt32BE(info + 12), b.length);
    const trim = b.readUIntBE(info + 16 + 21, 3);
    assert.equal(
      b.readUInt32BE(info + 8) * 1152 - (trim >> 12) - (trim & 4095),
      input.length,
    );
  }
});
test("project copies retain credits independently of the project name", async () => {
  const metadata = { title: "Other name", artist: "François", track: "04" };
  const project = await openProject(
    await projectBytes({ ...empty(), metadata }),
  );
  assert.deepEqual(project.metadata, metadata);
  assert.equal(project.name, "Untitled");
});
