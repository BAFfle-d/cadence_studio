import { clamp, end } from "./music.js";

export const firstClip = (t) =>
  t.clips.reduce((a, c) => Math.min(a, c.start), Infinity);
export const transitions = (p, id) =>
  (p.crossfades || [])
    .filter((f) => f.from === id || f.to === id)
    .sort((a, b) => a.start - b.start);
export function replaceTransition(p, original, next) {
  const crossfades = (p.crossfades || []).filter((x) => x !== original);
  if (next) crossfades.push(next);
  return { ...p, crossfades };
}
export function checkTransition(p, f, original) {
  if (
    !Number.isFinite(f.start) ||
    !Number.isFinite(f.end) ||
    f.start < 0 ||
    f.end <= f.start
  )
    return "Enter a start time and a positive duration.";
  for (const id of [f.from, f.to]) {
    const t = p.tracks.find((x) => x.id === id);
    if (!t) return "Choose two tracks.";
    if (!covers(t, f.start, f.end))
      return (
        t.name +
        " needs audio throughout the transition. Move a clip or choose another time."
      );
    const list = transitions(replaceTransition(p, original, f), id);
    for (let i = 1; i < list.length; i++) {
      const prev = list[i - 1],
        next = list[i];
      if (prev.end > next.start + 1e-8)
        return "This overlaps another crossfade on " + t.name + ".";
      if ((prev.from === id) === (next.from === id))
        return (
          t.name +
          " needs to alternate between fading in and fading out. Edit the existing crossfade instead."
        );
    }
  }
  return "";
}
export function covers(t, start, stop) {
  let cursor = start;
  for (const c of [...t.clips].sort((a, b) => a.start - b.start)) {
    if (c.start > cursor + 1e-8) break;
    cursor = Math.max(cursor, c.start + c.dur);
    if (cursor >= stop - 1e-8) return true;
  }
  return false;
}

export function crossLevel(f, id, time) {
  const progress = clamp((time - f.start) / (f.end - f.start), 0, 1);
  const level = f.from === id ? 1 - progress : progress;
  return f.shape === "linear" ? level : Math.sin((level * Math.PI) / 2);
}
export function transitionLevel(list, id, time) {
  if (!list.length) return 1;
  return crossLevel(list.find((f) => time <= f.end) || list.at(-1), id, time);
}
export function edgeLevel(t, rate, time) {
  const a = t.fadeIn ? (time - firstClip(t)) / (rate * t.fadeIn) : 1;
  const b = t.fadeOut ? (end(t) - time) / (rate * t.fadeOut) : 1;
  return clamp(Math.min(a, b), 0, 1);
}

// Schedule automation at exact audio times, independently of the duck detector.
// Including the value at the seek point also preserves partial WAV exports.
export function fadePoints(t, rate, from, to) {
  const first = firstClip(t),
    last = end(t);
  const a = t.fadeIn * rate,
    b = t.fadeOut * rate;
  const points = [from, to];
  if (a) points.push(first, first + a);
  if (b) points.push(last - b, last);
  if (a && b && a + b > last - first)
    points.push(first + ((last - first) * a) / (a + b));
  return [...new Set(points)]
    .filter((x) => x >= from && x <= to)
    .sort((a, b) => a - b)
    .map((x) => [x, edgeLevel(t, rate, x)]);
}
export function transitionPoints(list, id, from, to) {
  const times = new Set([from, to]);
  for (const f of list) {
    if (f.start >= to || f.end <= from) continue;
    const n = f.shape === "linear" ? 1 : 64;
    for (let i = 0; i <= n; i++) {
      const time = i === n ? f.end : f.start + ((f.end - f.start) * i) / n;
      if (time > from && time < to) times.add(time);
    }
  }
  return [...times]
    .sort((a, b) => a - b)
    .map((x) => [x, transitionLevel(list, id, x)]);
}
export function scheduleGain(ctx, input, points, rate, when) {
  const node = ctx.createGain();
  input.connect(node);
  const [from, initial] = points[0];
  node.gain.setValueAtTime(initial, when);
  for (const [time, value] of points.slice(1))
    node.gain.linearRampToValueAtTime(value, when + (time - from) / rate);
  return node;
}
