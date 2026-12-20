import { clipLevel, clipPoints } from "./clips.js";
import {
  transitions,
  fadePoints,
  transitionPoints,
  scheduleGain,
  edgeLevel,
  transitionLevel,
} from "./fades.js";
import { duckEnvelope, duckRules, detectorHz } from "./ducking.js";
import Stretch from "signalsmith-stretch";
import { get, set } from "idb-keyval";
import { transpose, clamp, track } from "./music.js";
const sr = 44100,
  tau = Math.PI * 2,
  originals = new Map(),
  cache = new Map();
export const blobs = new Map();
export async function audioTrack(blob, name, start, rate, color) {
  const t = track(name, "audio", color);
  t.source = crypto.randomUUID();
  blobs.set(t.source, blob);
  const b = await decode(t);
  t.channels = b.numberOfChannels;
  t.clips = [{ start, offset: 0, dur: b.duration * rate }];
  t.sourceRate = rate;
  await set(t.source, blob).catch(() => {});
  return t;
}
async function decode(t) {
  if (!originals.has(t.source)) {
    const file = blobs.get(t.source) || (await get(t.source));
    if (!file)
      throw Error(
        "Missing recording for " +
          t.name +
          ". Open your saved project to restore it.",
      );
    const b = await new OfflineAudioContext(2, 1, sr).decodeAudioData(
      await file.arrayBuffer(),
    );
    originals.set(t.source, b);
  }
  return originals.get(t.source);
}
// Older project copies did not store channel counts. Read them from the
// original file, before any panning or stereo output processing.
export async function restoreChannels(project) {
  if (typeof OfflineAudioContext === "undefined") return project;
  for (const t of project.tracks) {
    for (const item of [t, ...t.clips]) {
      if (!item.source || item.channels) continue;
      try {
        item.channels = (
          await decode({ source: item.source, name: t.name })
        ).numberOfChannels;
      } catch {
        /* Playback reports missing or unsupported files. */
      }
    }
  }
  return project;
}
function synth(t, p, rate) {
  const duration =
    t.notes.reduce((s, n) => Math.max(s, n.at + n.dur), 0) / rate;
  const b = new AudioBuffer({
      length: Math.ceil((duration + 0.25) * sr),
      sampleRate: sr,
    }),
    data = b.getChannelData(0);
  let seed = 71;
  for (const n of t.notes) {
    const start = Math.round((n.at * sr) / rate),
      m = transpose(p, t, n.m),
      freq = 440 * 2 ** ((m - 69) / 12),
      d = n.dur / rate;
    const voice = t.kind === "voice",
      bass = t.kind === "bass",
      guitar = t.kind === "guitar",
      drums = t.kind === "drums";
    for (let j = 0; j < d * sr; j++) {
      const s = j / sr,
        phase = tau * freq * s,
        sin = Math.sin;
      let v;
      if (drums) {
        seed = (seed * 16807) % 2147483647;
        const noise = seed / 1073741824 - 1;
        v =
          m <= 36
            ? 0.7 *
              sin(tau * (48 * s + 2.8 * (1 - Math.exp(-39 * s)))) *
              Math.exp(-15 * s)
            : m <= 40
              ? 0.42 * (noise + 0.45 * sin(tau * 180 * s)) * Math.exp(-18 * s)
              : 0.28 * noise * Math.exp(-45 * s);
      } else if (voice) {
        const x = phase + 0.32 * sin(33 * s) * Math.min(1, s * 4);
        v =
          0.215 *
          (sin(x) + 0.38 * sin(x * 2) + 0.14 * sin(x * 3) + 0.09 * sin(x * 5)) *
          Math.min(1, s * 16) *
          (0.78 + 0.12 * sin(s * 12) + 0.1 * sin(s * 33)) *
          Math.pow(Math.max(0, 1 - s / d), 0.38);
      } else if (bass)
        v =
          0.35 *
          (sin(phase) + 0.3 * sin(phase * 2) + 0.12 * sin(phase * 3)) *
          Math.exp(-2.6 * s) *
          (0.9 + 0.1 * sin(s * 48));
      else if (guitar)
        v =
          0.135 *
          (sin(phase) +
            0.42 * sin(phase * 2.002) +
            0.24 * sin(phase * 3) +
            0.21 * sin(phase * 5) * Math.exp(-12 * s)) *
          Math.exp(-5 * s);
      else
        v =
          0.14 *
          (sin(phase + 0.7 * Math.exp(-6 * s) * sin(phase * 2)) +
            0.18 * sin(phase * 3.003)) *
          Math.exp(-1.7 * s);
      data[start + j] += v * n.v * Math.min(1, s * 320, (d - s) * 25);
    }
  }
  return b;
}
export async function source(t, p, clip) {
  if (clip?.source)
    t = { ...t, source: clip.source, sourceRate: clip.sourceRate };
  const cacheKey = t.source || t.id;
  const rate = p.bpm / p.base,
    k = [rate, p.shift, p.flip, p.root, p.minor, t.source, t.sourceRate].join(
      "/",
    );
  const old = cache.get(cacheKey);
  if (old?.key === k && (t.source || old.notes === t.notes)) return old.result;
  const result = (async () => {
    if (!t.source) return { b: synth(t, p, rate), pad: 0 };
    const b = await decode(t),
      speed = rate / (t.sourceRate || 1);
    if (speed === 1 && !p.shift) return { b, pad: 0 };
    const ch = b.numberOfChannels,
      ctx = new OfflineAudioContext(ch, Math.ceil(b.length / speed) + 8820, sr);
    const node = await Stretch(ctx, {
      numberOfInputs: 1,
      numberOfOutputs: 1,
      outputChannelCount: [ch],
    });
    node.connect(ctx.destination);
    await node.addBuffers(
      Array.from({ length: ch }, (_, i) => b.getChannelData(i)),
    );
    await node.schedule({
      input: 0,
      output: 0.2,
      active: true,
      rate: speed,
      semitones: p.shift,
    });
    return { b: await ctx.startRendering(), pad: 0.2 };
  })();
  cache.set(cacheKey, { key: k, notes: t.notes, result });
  return result;
}
function peaks(t, buffers, rate, duration) {
  const out = new Float32Array(Math.ceil(duration * detectorHz) + 1);
  for (const c of t.clips) {
    if (!buffers.has(c)) continue;
    const { b, pad } = buffers.get(c);
    const start = Math.floor((pad + c.offset / rate) * sr);
    const frames = Math.min(c.dur / rate, duration - c.start / rate) * sr;
    for (let ch = 0; ch < b.numberOfChannels; ch++) {
      const a = b.getChannelData(ch);
      for (let j = 0; j < frames && j + start < a.length; j += 5) {
        const i = Math.floor((c.start / rate + j / sr) * detectorHz);
        out[i] = Math.max(
          out[i],
          Math.abs(a[start + j]) * clipLevel(c, (j / sr) * rate, rate),
        );
      }
    }
  }
  return out;
}
let impulse;
function room() {
  if (!impulse) {
    impulse = new AudioBuffer({
      numberOfChannels: 2,
      length: sr * 1.6,
      sampleRate: sr,
    });
    for (let ch = 0; ch < 2; ch++) {
      const a = impulse.getChannelData(ch);
      for (let i = 0; i < a.length; i++)
        a[i] = (2 * Math.random() - 1) * (1 - i / a.length) ** 4;
    }
  }
  return impulse;
}
export const audible = (p) =>
  p.tracks.filter((t) => !t.mute && (!p.tracks.some((x) => x.solo) || t.solo));
export async function mix(ctx, p, from, to, ids, offline = false) {
  const rate = p.bpm / p.base,
    duration = (to - from) / rate;
  const tracks = p.tracks.filter((t) => ids.includes(t.id)),
    rules = new Map(
      tracks.map((t) => [
        t.id,
        duckRules(t).filter((r) => r.start < to && r.end > from),
      ]),
    ),
    triggerIds = new Set([...rules.values()].flat().map((r) => r.duck)),
    drivers = p.tracks.filter((t) => triggerIds.has(t.id));
  const buffers = new Map(),
    levels = new Map();
  // Duplicated tracks can share clip objects while playing different notes.
  // Keep clip lookups local to each track.
  await Promise.all(
    [...new Set([...tracks, ...drivers])].map(async (t) => {
      const clips = new Map();
      buffers.set(t.id, clips);
      const lookback = triggerIds.has(t.id) ? 2 * rate : 0;
      await Promise.all(
        t.clips
          .filter((c) => c.start < to && c.start + c.dur > from - lookback)
          .map(async (c) => clips.set(c, await source(t, p, c))),
      );
    }),
  );
  for (const t of drivers)
    levels.set(t.id, peaks(t, buffers.get(t.id), rate, to / rate));
  const master = ctx.createGain(),
    analyser = ctx.createAnalyser(),
    sources = [],
    meters = {};
  master.gain.value = p.master / 100;
  master.connect(analyser).connect(ctx.destination);
  const when = offline ? 0 : ctx.currentTime + 0.04;
  for (const t of tracks) {
    const input = ctx.createGain(),
      gain = ctx.createGain(),
      pan = ctx.createStereoPanner();
    pan.pan.value = t.pan / 100;
    let tail = input;
    for (const [type, freq, value] of [
      ["highpass", 90, t.clean ? 1 : 0],
      ["lowshelf", 300, t.warm],
      ["peaking", 2500, t.clear],
      ["highshelf", 4000, t.tone],
    ]) {
      if (!value) continue;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = freq;
      f.gain.value = value * 0.12;
      tail = tail.connect(f);
    }
    if (t.level) {
      const comp = ctx.createDynamicsCompressor();
      comp.threshold.value = -8 - t.level * 0.25;
      comp.ratio.value = 1 + t.level * 0.07;
      tail = tail.connect(comp);
    }
    tail.connect(gain);
    for (const amount of ["room", "echo"]) {
      if (!t[amount]) continue;
      const wet = ctx.createGain(),
        fx = amount === "room" ? ctx.createConvolver() : ctx.createDelay();
      if (amount === "room") fx.buffer = room();
      else fx.delayTime.value = 30 / p.bpm;
      wet.gain.value = t[amount] / 115;
      tail.connect(fx).connect(wet).connect(gain);
    }
    // Short fades need sample-time ramps, independent of the meter refresh rate.
    const list = transitions(p, t.id);
    let output = gain;
    const edges = (t.fadeIn || t.fadeOut) && t.clips.length;
    if (edges)
      output = scheduleGain(
        ctx,
        output,
        fadePoints(t, rate, from, to),
        rate,
        when,
      );
    if (list.length)
      output = scheduleGain(
        ctx,
        output,
        transitionPoints(list, t.id, from, to),
        rate,
        when,
      );
    output.connect(pan).connect(master);
    const curve = new Float32Array(
        Math.max(2, Math.ceil(duration * detectorHz) + 1),
      ),
      duck = duckEnvelope(
        rules.get(t.id),
        levels,
        rate,
        from,
        to,
        curve.length,
      );
    const meter = (meters[t.id] = new Float32Array(curve.length));
    for (let i = 0; i < curve.length; i++) {
      const time = from + ((to - from) * i) / (curve.length - 1);
      curve[i] = (duck[i] * t.vol) / 100;
      meter[i] =
        curve[i] *
        (edges ? edgeLevel(t, rate, time) : 1) *
        transitionLevel(list, t.id, time);
    }
    gain.gain.setValueCurveAtTime(curve, when, duration);

    for (const c of t.clips) {
      const start = Math.max(from, c.start),
        stop = Math.min(to, c.start + c.dur);
      if (start >= stop) continue;
      const { b, pad } = buffers.get(t.id).get(c);
      const node = ctx.createBufferSource();
      node.buffer = b;
      if (c.fadeIn || c.fadeOut || c.gain != null) {
        const points = clipPoints(c, rate, start, stop);
        scheduleGain(
          ctx,
          node,
          points,
          rate,
          when + (start - from) / rate,
        ).connect(input);
      } else node.connect(input);
      node.start(
        when + (start - from) / rate,
        pad + (c.offset + start - c.start) / rate,
        (stop - start) / rate,
      );
      sources.push(node);
    }
  }
  return {
    analyser,
    when,
    meters,
    stop() {
      sources.forEach((s) => s.stop());
      master.disconnect();
    },
  };
}
export async function wav(p, from, to, ids) {
  const ctx = new OfflineAudioContext(
    2,
    Math.ceil((((to - from) * p.base) / p.bpm) * sr),
    sr,
  );
  await mix(ctx, p, from, to, ids, true);
  const b = await ctx.startRendering(),
    bytes = new Uint8Array(44 + 4 * b.length),
    v = new DataView(bytes.buffer);
  const tag = (i, s) => bytes.set(new TextEncoder().encode(s), i);
  tag(0, "RIFF");
  tag(8, "WAVEfmt ");
  tag(36, "data");
  for (const [i, n] of [
    [4, bytes.length - 8],
    [16, 16],
    [24, sr],
    [28, sr * 4],
    [40, bytes.length - 44],
  ])
    v.setUint32(i, n, true);
  for (const [i, n] of [
    [20, 1],
    [22, 2],
    [32, 4],
    [34, 16],
  ])
    v.setUint16(i, n, true);
  for (let ch = 0; ch < 2; ch++) {
    const a = b.getChannelData(ch);
    for (let i = 0; i < a.length; i++)
      v.setInt16(44 + i * 4 + 2 * ch, clamp(a[i], -1, 1) * 32767, true);
  }
  return bytes;
}
