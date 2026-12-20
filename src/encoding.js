import { createMp3Encoder } from "wasm-media-encoders/esnext";
import { clamp } from "./music.js";

export const extensions = { WAV: "wav", MP3: "mp3", MIDI: "mid" };
export function fileStem(name) {
  return name
    .trim()
    .replace(/(\.(wav|mp3|midi?))+$/i, "")
    .replace(/[\\/:*?"<>|\p{Cc}]/gu, "_")
    .replace(/[. ]+$/, "");
}

// Fields shared between the project, ID3v2.3 and RIFF INFO.
export const fields = [
  ["title", "Title", "TIT2", "INAM"],
  ["artist", "Artist", "TPE1", "IART"],
  ["album", "Album", "TALB", "IPRD"],
  ["composer", "Composer", "TCOM", "IMUS"],
  ["genre", "Genre", "TCON", "IGNR"],
  ["year", "Year", "TYER", "ICRD"],
  ["track", "Track number", "TRCK", "ITRK"],
  ["copyright", "Copyright", "TCOP", "ICOP"],
  ["comment", "Comment", "COMM", "ICMT"],
];

const text = (s) => new TextEncoder().encode(s);
function tags(metadata, encode) {
  return fields.flatMap(([key, , id, riff]) => {
    const value = String(metadata?.[key] ?? "")
      .replaceAll("\0", "")
      .trim();
    return value ? [encode(value, id, riff)] : [];
  });
}
function sizeOf(parts) {
  return parts.reduce((n, x) => n + x.length, 0);
}
function id3(metadata) {
  const frames = tags(metadata, (value, id) => {
    // UTF-16LE with a byte order mark. Comments also carry a language
    // and an empty, terminated short description before the text.
    const prefix = id === "COMM" ? [1, ...text("eng"), 255, 254, 0, 0] : [1];
    const data = new Uint8Array(10 + prefix.length + 2 + value.length * 2);
    const view = new DataView(data.buffer);
    data.set(text(id));
    view.setUint32(4, data.length - 10);
    data.set([...prefix, 255, 254], 10);
    for (let i = 0; i < value.length; i++)
      view.setUint16(12 + prefix.length + 2 * i, value.charCodeAt(i), true);
    return data;
  });
  if (!frames.length) return [];
  const n = sizeOf(frames);
  // The ID3 header size uses only seven bits of each byte.
  return [
    Uint8Array.of(
      ...text("ID3"),
      3,
      0,
      0,
      (n >> 21) & 127,
      (n >> 14) & 127,
      (n >> 7) & 127,
      n & 127,
    ),
    ...frames,
  ];
}
function info(metadata) {
  const parts = tags(metadata, (value, id, riff) => {
    const bytes = text(value);
    const n = bytes.length + 1;
    const part = new Uint8Array(8 + n + (n % 2));
    part.set(text(riff));
    new DataView(part.buffer).setUint32(4, n, true);
    part.set(bytes, 8);
    return part;
  });
  if (!parts.length) return [];
  const header = text("LIST    INFO");
  new DataView(header.buffer).setUint32(4, 4 + sizeOf(parts), true);
  return [header, ...parts];
}
function wavHeader(channels, rate, depth, length, extra) {
  const stride = (channels * depth) / 8,
    bytes = stride * length;
  const size = 36 + bytes + (bytes % 2) + extra;
  if (size > 0xffffffff)
    throw Error(
      "This WAV exceeds 4 GB. Try exporting a shorter section or an MP3.",
    );
  const header = new Uint8Array(44),
    view = new DataView(header.buffer);
  header.set(text("RIFF"));
  header.set(text("WAVEfmt "), 8);
  header.set(text("data"), 36);
  for (const [offset, value] of [
    [4, size],
    [16, 16],
    [24, rate],
    [28, rate * stride],
    [40, bytes],
  ])
    view.setUint32(offset, value, true);
  for (const [offset, value] of [
    [20, 1],
    [22, channels],
    [32, stride],
    [34, depth],
  ])
    view.setUint16(offset, value, true);
  return header;
}
function pcm(samples, depth) {
  const bytes = new Uint8Array(
    (samples.length * samples[0].length * depth) / 8,
  );
  const view = new DataView(bytes.buffer);
  const scale = 2 ** (depth - 1) - 1;
  let offset = 0;
  for (let i = 0; i < samples[0].length; i++) {
    for (let ch = 0; ch < samples.length; ch++) {
      const value = Math.round(samples[ch][i] * scale);
      view.setInt16(offset, value, true);
      offset += 2;
      if (depth === 24) bytes[offset++] = value >> 16;
    }
  }
  return bytes;
}

// The streaming encoder cannot seek back to write its Info frame. Supply
// the LAME delay and padding so gapless decoders recover the selected frames.
// All rates offered by the export menu are MPEG-1 Layer III (1152 samples).
function gaplessHeader(blocks, length, channels, sampleRate, bitrate) {
  const first = blocks.find((block) => block.length);
  const size = Math.floor((144000 * bitrate) / sampleRate);
  const header = new Uint8Array(size);
  header.set(first.subarray(0, 4));
  header[2] &= 0xfd; // This extra frame has no padding byte.
  const view = new DataView(header.buffer);
  const offset = channels === 1 ? 21 : 36;
  const bytes = sizeOf(blocks);
  const frames = Math.round((bytes * sampleRate) / (144000 * bitrate));
  const delay = 576,
    padding = frames * 1152 - length - delay;
  header.set(text("Info"), offset);
  view.setUint32(offset + 4, 3); // Frame and byte counts follow.
  view.setUint32(offset + 8, frames);
  view.setUint32(offset + 12, bytes + size);
  const tag = offset + 16;
  header.set(text("LAME3.100"), tag);
  header[tag + 9] = 1; // Constant bitrate.
  header[tag + 20] = Math.min(255, bitrate);
  header[tag + 21] = delay >> 4;
  header[tag + 22] = ((delay & 15) << 4) | (padding >> 8);
  header[tag + 23] = padding & 255;
  view.setUint32(tag + 28, bytes + size);
  return header;
}

// Input is a fresh offline mix, never the source recordings. Work in small
// blocks and yield to the UI during longer exports.
export async function encodeAudio(
  mix,
  { format, bitrate, depth, normalize, metadata },
  progress = () => {},
) {
  const { numberOfChannels: channels, sampleRate, length } = mix;
  const samples = Array.from({ length: channels }, (_, i) =>
    mix.getChannelData(i),
  );
  const mp3 = format === "MP3";
  const encoder = mp3 ? await createMp3Encoder() : null;
  if (mp3)
    encoder.configure({
      channels,
      sampleRate,
      outputSampleRate: sampleRate,
      bitrate,
    });
  const extra = mp3 ? [] : info(metadata);
  const parts = mp3
    ? []
    : [wavHeader(channels, sampleRate, depth, length, sizeOf(extra))];
  let peak = 0;
  if (normalize)
    for (const channel of samples)
      for (let i = 0; i < length; i++)
        peak = Math.max(peak, Math.abs(channel[i]));
  const gain = peak ? 10 ** (-1 / 20) / peak : 1;
  let last = performance.now();
  const block = 16384;
  for (let i = 0; i < length; i += block) {
    const section = samples.map((channel) => channel.subarray(i, i + block));
    for (const a of section)
      for (let j = 0; j < a.length; j++) a[j] = clamp(a[j] * gain, -1, 1);
    // LAME reuses the same output memory for each block.
    parts.push(mp3 ? encoder.encode(section).slice() : pcm(section, depth));
    if (performance.now() - last > 65) {
      progress(Math.floor((i / length) * 100));
      await new Promise((resolve) => setTimeout(resolve, 0));
      last = performance.now();
    }
  }
  if (mp3) {
    parts.push(encoder.finalize().slice());
    parts.unshift(
      ...id3(metadata),
      gaplessHeader(parts, length, channels, sampleRate, bitrate),
    );
  } else {
    if (((channels * length * depth) / 8) % 2) parts.push(Uint8Array.of(0));
    parts.push(...extra);
  }
  return new Blob(parts, { type: mp3 ? "audio/mpeg" : "audio/wav" });
}
