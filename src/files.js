import { isAudio } from "./clips.js";
import { remapDucking } from "./ducking.js";
import tone from "@tonejs/midi/build/Midi.js";
import { writeMidi, parseMidi } from "midi-file";
import { zipSync, unzipSync, strToU8, strFromU8 } from "fflate";
import { get, set } from "idb-keyval";
import {
  track,
  transpose,
  arranged,
  minor,
  tonic,
  settings,
  clamp,
} from "./music.js";
import { blobs, restoreChannels } from "./audio.js";
export function download(data, name) {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(data instanceof Blob ? data : new Blob([data]));
  a.download = name;
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 60000);
}
function recordings(p) {
  return p.tracks.flatMap((t) => [t, ...t.clips]).filter((x) => x.source);
}
export async function projectBytes(p) {
  const files = { "project.json": strToU8(JSON.stringify(p)) };
  for (const id of new Set(recordings(p).map((r) => r.source))) {
    files[id] = new Uint8Array(
      await (blobs.get(id) || (await get(id))).arrayBuffer(),
    );
  }
  return zipSync(files);
}
export async function save(p) {
  download(await projectBytes(p), p.name + ".cadence");
}
// Remap each recording once even if several clips reference it.
export async function openProject(data) {
  const files = unzipSync(data);
  const p = JSON.parse(strFromU8(files["project.json"]));
  const ids = new Map(p.tracks.map((t) => [t.id, crypto.randomUUID()]));
  const sources = new Map();
  for (const item of recordings(p)) {
    if (!sources.has(item.source)) {
      if (!files[item.source]) throw Error("Missing audio file");
      const b = new Blob([files[item.source]]);
      const id = crypto.randomUUID();
      sources.set(item.source, id);
      blobs.set(id, b);
      try {
        await set(id, b);
      } catch {
        /* The in-memory copy still plays in private browsing. */
      }
    }
    item.source = sources.get(item.source);
  }
  p.tracks = p.tracks.map((t) => ({
    ...settings,
    ...t,
    notes: t.notes || [],
    id: ids.get(t.id),
    ...remapDucking(t, (id) => ids.get(id)),
  }));
  p.crossfades = (p.crossfades || [])
    .filter((f) => ids.has(f.from) && ids.has(f.to))
    .map((f) => ({ ...f, from: ids.get(f.from), to: ids.get(f.to) }));
  return restoreChannels(p);
}
export function importMidi(data, p) {
  const midi = new tone.Midi(data),
    raw = parseMidi(data);
  const tempo = midi.header.tempos[0]?.bpm || 120,
    ratio = p.tracks.length ? p.bpm / p.base : 1;
  const lyrics = raw.tracks.map((events) => {
    const map = new Map();
    let pos = 0;
    for (const e of events) {
      pos += e.deltaTime;
      if (e.type === "lyrics")
        map.set(
          pos,
          new TextDecoder().decode(
            Uint8Array.from(e.text, (x) => x.charCodeAt(0)),
          ),
        );
    }
    return map;
  });
  const signature = raw.tracks.flat().find((e) => e.type === "keySignature");
  const tracks = midi.tracks
    .map((tr, i) => {
      const kind =
        tr.channel === 9
          ? "drums"
          : { bass: "bass", guitar: "guitar" }[tr.instrument.family] || "keys";
      const t = track(
        tr.name || tr.instrument.name || "Piano",
        kind,
        (i + p.tracks.length) % 5,
      );
      const words = lyrics[i + raw.tracks.length - midi.tracks.length];
      t.notes = tr.notes.map((n) => ({
        at: n.time * ratio,
        dur: n.duration * ratio,
        v: n.velocity,
        m: n.midi,
        word: words?.get(n.ticks) || "",
      }));
      t.clips = [{ start: 0, offset: 0, dur: tr.duration * ratio }];
      return t;
    })
    .filter((t) => t.notes.length);
  if (!tracks.length) throw Error("This MIDI file has no notes.");
  return {
    ...(!p.tracks.length
      ? {
          base: tempo,
          bpm: tempo,
          root: signature
            ? (signature.key * 7 + 60 + (signature.scale ? 9 : 0)) % 12
            : 0,
          minor: !!signature?.scale,
          shift: 0,
          flip: false,
        }
      : {}),
    tracks: [...p.tracks, ...tracks],
  };
}
export function midiFile(p, from, to, ids) {
  const ticks = (a) => Math.round((a - from) * p.base * 8);
  const tracks = [
    [
      {
        deltaTime: 0,
        type: "setTempo",
        microsecondsPerBeat: Math.round(60000000 / p.bpm),
      },
      {
        deltaTime: 0,
        type: "keySignature",
        key: [0, -5, 2, -3, 4, -1, 6, 1, -4, 3, -2, 5][
          (tonic(p) + (minor(p) ? 3 : 0)) % 12
        ],
        scale: +minor(p),
      },
      { deltaTime: 0, type: "endOfTrack" },
    ],
  ];
  for (const t of p.tracks.filter((t) => ids.includes(t.id) && !isAudio(t))) {
    const channel =
      t.kind === "drums"
        ? 9
        : ((tracks.length - 1) % 15) + ((tracks.length - 1) % 15 >= 9 ? 1 : 0);
    const events = [
      { at: 0, type: "trackName", text: t.name },
      {
        at: 0,
        type: "programChange",
        channel,
        programNumber:
          { guitar: 25, bass: 33, voice: 53, keys: 4 }[t.kind] || 0,
      },
    ];
    for (const n of arranged(t)) {
      if (n.at >= to || n.at + n.dur <= from) continue;
      const at = Math.max(0, ticks(n.at)),
        noteNumber = transpose(p, t, n.m);
      if (n.word)
        events.push({
          at,
          type: "lyrics",
          text: String.fromCharCode(...new TextEncoder().encode(n.word)),
        });
      events.push(
        {
          at,
          type: "noteOn",
          channel,
          noteNumber,
          velocity: clamp(Math.round(127 * n.v), 1, 127),
        },
        {
          at: Math.max(at + 1, ticks(Math.min(to, n.at + n.dur))),
          type: "noteOff",
          channel,
          noteNumber,
          velocity: 0,
        },
      );
    }
    events.sort((a, b) => a.at - b.at);
    tracks.push([
      ...events.map((e, i) => ({
        ...e,
        deltaTime: e.at - (events[i - 1]?.at || 0),
      })),
      { deltaTime: 0, type: "endOfTrack" },
    ]);
  }
  return Uint8Array.from(
    writeMidi({
      header: { format: 1, numTracks: tracks.length, ticksPerBeat: 480 },
      tracks,
    }),
  );
}
