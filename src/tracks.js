import { remapDucking } from "./ducking.js";

export function moveTrack(tracks, id, index) {
  const at = tracks.findIndex((t) => t.id === id);
  if (at < 0 || index < 0 || index >= tracks.length || index === at)
    return tracks;
  const next = [...tracks];
  next.splice(index, 0, ...next.splice(at, 1));
  return next;
}

export function removeTrack(tracks, id) {
  return tracks
    .filter((t) => t.id !== id)
    .map((t) => ({
      ...t,
      ...remapDucking(t, (source) => (source === id ? "" : source)),
    }));
}

// The destination supplies the mixer controls. Keep each original recording
// and its tempo, or allocate a separate part of the destination note data.
export function combineTracks(tracks, destination, ids, append = false) {
  const selected = new Set(ids);
  const base = tracks.find((t) => t.id === destination);
  const donors = tracks.filter((t) => t !== base && selected.has(t.id));
  if (
    !base ||
    !donors.length ||
    donors.some((t) => !!t.source !== !!base.source)
  )
    return { error: "Choose recordings together or note tracks together." };
  const clips = base.clips.map((c) => ({ ...c, label: c.label || base.name })),
    notes = [...base.notes];
  let offset = 0,
    end = 0;
  for (const t of [base, ...donors]) {
    const first = t.clips.reduce((min, c) => Math.min(min, c.start), Infinity);
    const shift = t !== base && append ? end - first : 0;
    if (t !== base) {
      if (!base.source)
        for (const n of t.notes) notes.push({ ...n, at: n.at + offset });
      for (const c of t.clips) {
        const start = c.start + shift,
          label = c.label || t.name;
        if (
          !append &&
          clips.some(
            (x) =>
              x.start < start + c.dur - 1e-7 && x.start + x.dur > start + 1e-7,
          )
        )
          return {
            error:
              "These clips overlap. Choose “Place one after another” or move the clips apart first.",
          };
        clips.push(
          base.source
            ? {
                ...c,
                start,
                label,
                source: c.source || t.source,
                sourceRate: c.sourceRate || t.sourceRate || 1,
              }
            : { ...c, start, label, offset: c.offset + offset },
        );
      }
    }
    let size = 0;
    for (const c of t.clips) {
      end = Math.max(end, c.start + shift + c.dur);
      size = Math.max(size, c.offset + c.dur);
    }
    for (const n of t.notes) size = Math.max(size, n.at + n.dur);
    offset += size;
  }
  clips.sort((a, b) => a.start - b.start);
  const result = tracks
    .filter((t) => t === base || !selected.has(t.id))
    .map((t) => {
      const refs = remapDucking(t, (source) => {
        const id = selected.has(source) ? base.id : source;
        return id === t.id ? "" : id;
      });
      return t === base
        ? { ...base, clips, notes, ...refs }
        : { ...t, ...refs };
    });
  return { tracks: result };
}

// A single clip moves to the destination mixer but keeps its original source.
// Copy only its own notes so edits to either part stay independent.
export function moveClip(tracks, sourceId, index, targetId, start) {
  const src = tracks.find((t) => t.id === sourceId),
    dst = tracks.find((t) => t.id === targetId);
  const c = src?.clips[index];
  if (!c || !dst || src === dst || !!src.source !== !!dst.source)
    return {
      error: "Move recordings to an audio line and notes to a MIDI line.",
    };
  if (
    dst.clips.some(
      (x) => x.start < start + c.dur - 1e-7 && x.start + x.dur > start + 1e-7,
    )
  )
    return {
      error:
        "That spot already has a clip. Choose a gap or place this clip at the end.",
    };
  const moved = { ...c, start, label: c.label || src.name };
  let notes = dst.notes;
  if (src.source) {
    moved.source = c.source || src.source;
    moved.sourceRate = c.sourceRate || src.sourceRate || 1;
  } else {
    const offset = dst.notes.reduce(
      (max, n) => Math.max(max, n.at + n.dur),
      dst.clips.reduce((max, x) => Math.max(max, x.offset + x.dur), 0),
    );
    moved.offset = offset;
    notes = [...notes];
    for (const n of src.notes) {
      const a = Math.max(c.offset, n.at),
        b = Math.min(c.offset + c.dur, n.at + n.dur);
      if (b > a) notes.push({ ...n, at: offset + a - c.offset, dur: b - a });
    }
  }
  return {
    tracks: tracks.map((t) =>
      t === src
        ? { ...src, clips: src.clips.filter((_, i) => i !== index) }
        : t === dst
          ? {
              ...dst,
              notes,
              clips: [...dst.clips, moved].sort((a, b) => a.start - b.start),
            }
          : t,
    ),
  };
}
