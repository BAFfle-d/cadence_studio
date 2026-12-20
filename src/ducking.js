// Section boundaries are in the same project seconds as clips. Recovery and
// detector samples use real seconds, so tempo changes keep the sections aligned.
export function duckRules(track) {
  if (track.sections?.length) return track.sections;
  return track.duck
    ? [
        {
          start: 0,
          end: Infinity,
          duck: track.duck,
          depth: track.depth,
          recovery: track.recovery,
        },
      ]
    : [];
}

export function withSection(track, section, original) {
  const sections = (track.sections || []).filter((s) => s !== original);
  if (section) sections.push(section);
  return {
    ...track,
    duck: "",
    sections: sections.sort((a, b) => a.start - b.start),
  };
}

// Both opening a project and removing a track can change available trigger IDs.
export function remapDucking(track, resolve) {
  return {
    duck: track.duck ? resolve(track.duck) || "" : "",
    sections: (track.sections || []).flatMap((section) => {
      const duck = resolve(section.duck);
      return duck ? [{ ...section, duck }] : [];
    }),
  };
}

export const detectorHz = 60;

// Produce a gain multiplier for just the rendered interval. Read up to one
// recovery period before a seek so a partial WAV starts at the same level.
export function duckEnvelope(rules, levels, rate, from, to, count) {
  const gain = new Float32Array(count).fill(1);
  const step = (to - from) / (count - 1);
  for (const rule of rules) {
    const peaks = levels.get(rule.duck);
    if (!peaks || rule.end <= from || rule.start >= to) continue;
    const first = Math.max(0, Math.ceil((rule.start - from) / step));
    const last = Math.min(count, Math.ceil((rule.end - from) / step));
    const recoveryFrames = Math.max(1, rule.recovery * detectorHz);
    const frameAt = (time) => Math.floor((time / rate) * detectorHz + 1e-8);
    let frame = Math.max(
      frameAt(rule.start),
      frameAt(from) - Math.ceil(recoveryFrames),
    );
    let activity = 0;
    for (let i = first; i < last; i++) {
      const time = from + i * step;
      const target = frameAt(time);
      while (frame <= target) {
        activity = Math.max(
          activity - 1 / recoveryFrames,
          Math.min(1, (peaks[frame] || 0) * 12),
        );
        frame++;
      }
      // A short ramp inside each boundary avoids clicks and keeps gaps clear.
      const edge =
        rule.end === Infinity
          ? 1
          : Math.max(
              0,
              Math.min(
                1,
                ((time - rule.start) / rate) * detectorHz,
                ((rule.end - time) / rate) * detectorHz,
              ),
            );
      gain[i] = 1 - (activity * edge * rule.depth) / 100;
    }
  }
  return gain;
}
