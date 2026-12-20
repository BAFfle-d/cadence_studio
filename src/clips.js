import { clamp } from "./music.js";

export const isAudio = (t) => t.kind === "audio" || !!t.source;
export const channelName = (n) =>
  n === 1 ? "Mono" : n === 2 ? "Stereo" : n ? n + " channels" : "Audio";
export const clipChannels = (t, c) => c?.channels ?? t.channels;

export function compatibility(src, c, dst) {
  if (isAudio(src) !== isAudio(dst))
    return "Move audio to an audio track, or notes to a MIDI track.";
  if (!isAudio(src)) return "";
  const channels = clipChannels(src, c);
  if (channels !== dst.channels)
    return (
      channelName(channels) +
      " clips need a matching " +
      channelName(channels).toLowerCase() +
      " track."
    );
  return "";
}

export function dropError(src, c, dst, start) {
  if (!dst || !c || !Number.isFinite(start) || start < 0)
    return "Drop the clip in an empty part of a track.";
  const error = src === dst ? "" : compatibility(src, c, dst);
  if (error) return error;
  return dst.clips.some(
    (x) =>
      !(src === dst && x === c) &&
      x.start < start + c.dur - 1e-7 &&
      x.start + x.dur > start + 1e-7,
  )
    ? "That space is occupied. Choose a gap long enough for the clip."
    : "";
}

// Preserve the grabbed point and exact timing on vertical moves. Magnetic
// edges also allow a clip to fit a gap that isn't on the beat grid.
export function dropStart(src, c, dst, desired, threshold) {
  const candidates = [c.start, 0];
  for (const x of dst.clips) {
    if (dst === src && x === c) continue;
    candidates.push(x.start + x.dur, x.start - c.dur);
  }
  return (
    candidates
      .filter((n) => n >= 0 && Math.abs(n - desired) <= threshold)
      .sort((a, b) => Math.abs(a - desired) - Math.abs(b - desired))
      .find((n) => !dropError(src, c, dst, n)) ?? desired
  );
}

// Trim amounts refer to project time. Splitting partway through an existing
// ramp preserves its sound on both sides until that edge is edited.
export function sliceClip(c, start, stop, rate) {
  const left = start - c.start,
    right = c.start + c.dur - stop;
  const next = { ...c, start, dur: stop - start, offset: c.offset + left };
  for (const [key, cut] of [
    ["fadeIn", left],
    ["fadeOut", right],
  ]) {
    if (cut < 1e-8) continue;
    const trim = (c[key + "Trim"] || 0) + cut;
    if ((c[key] || 0) * rate > trim) next[key + "Trim"] = trim;
    else {
      delete next[key];
      delete next[key + "Trim"];
    }
  }
  return next;
}
export function splitTrack(t, at, rate, index) {
  const i =
    index ?? t.clips.findIndex((c) => c.start < at && at < c.start + c.dur);
  const c = t.clips[i];
  if (!c || at - c.start <= 1e-7 || c.start + c.dur - at <= 1e-7) return null;
  const result = { ...t, clips: [...t.clips] };
  const original = { ...c };
  // On a one-clip line, existing outer fades travel with the original ends.
  if (t.clips.length === 1)
    for (const key of ["fadeIn", "fadeOut"]) {
      if (t[key] && !c[key]) {
        original[key] = t[key];
        result[key] = 0;
      }
    }
  result.clips.splice(
    i,
    1,
    sliceClip(original, c.start, at, rate),
    sliceClip(original, at, c.start + c.dur, rate),
  );
  return { track: result, index: i + 1 };
}

export function clipLevel(c, elapsed, rate) {
  const gain = (c.gain ?? 100) / 100;
  const a = c.fadeIn ? (elapsed + (c.fadeInTrim || 0)) / (rate * c.fadeIn) : 1;
  const b = c.fadeOut
    ? (c.dur - elapsed + (c.fadeOutTrim || 0)) / (rate * c.fadeOut)
    : 1;
  return gain * clamp(Math.min(a, b), 0, 1);
}

export function clipPoints(c, rate, from, to) {
  const a = c.start - (c.fadeInTrim || 0),
    b = c.start + c.dur + (c.fadeOutTrim || 0);
  const attack = (c.fadeIn || 0) * rate,
    release = (c.fadeOut || 0) * rate;
  const times = new Set([from, to]);
  if (attack) times.add(a + attack);
  if (release) times.add(b - release);
  if (attack + release > b - a)
    times.add(a + ((b - a) * attack) / (attack + release));
  return [...times]
    .filter((x) => x >= from && x <= to)
    .sort((x, y) => x - y)
    .map((x) => [x, clipLevel(c, x - c.start, rate)]);
}
export function clipEdge(c, key, rate) {
  const duration = Math.max(0, (c[key] || 0) - (c[key + "Trim"] || 0) / rate);
  return Math.min(duration, c.dur / rate);
}
