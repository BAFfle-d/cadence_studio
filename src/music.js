export const names = "C C♯ D E♭ E F F♯ G A♭ A B♭ B".split(" ");
export const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
export const tonic = (p) => (p.root + p.shift + 12) % 12,
  minor = (p) => p.minor !== p.flip,
  key = (p) => names[tonic(p)] + (minor(p) ? " minor" : " major");
export const pitch = (m) => names[m % 12] + (Math.floor(m / 12) - 1);
export function target(p, n) {
  const steps = (n - p.root + 12) % 12;
  return (steps ? [steps, steps - 12] : [0, -12, 12]).sort(
    (a, b) => Math.abs(a - p.shift) - Math.abs(b - p.shift),
  )[0];
}
export function transpose(p, t, m) {
  if (t.kind === "drums") return m;
  const degree = (m - p.root + 12) % 12;
  const move = p.flip && (p.minor ? [3, 8, 10] : [4, 9, 11]).includes(degree);
  return clamp(m + p.shift + (move ? (p.minor ? 1 : -1) : 0), 0, 127);
}
export const end = (t) => Math.max(0, ...t.clips.map((c) => c.start + c.dur));
export const length = (p) => Math.max(0, ...p.tracks.map(end));
export const settings = {
  vol: 80,
  pan: 0,
  tone: 0,
  room: 0,
  fadeIn: 0,
  fadeOut: 0,
  duck: "",
  sections: [],
  depth: 55,
  recovery: 0.25,
  level: 0,
  warm: 0,
  clear: 0,
  clean: false,
  echo: 0,
};
export const track = (name, kind, color, regions = []) => ({
  id: crypto.randomUUID(),
  name,
  kind,
  color,
  notes: [],
  clips: regions.map(([start, to]) => ({
    start,
    dur: to - start,
    offset: start,
  })),
  mute: false,
  solo: false,
  ...settings,
});
export function arranged(t) {
  return t.clips
    .flatMap((c) =>
      t.notes.flatMap((n, index) => {
        const a = Math.max(n.at, c.offset),
          b = Math.min(n.at + n.dur, c.offset + c.dur);
        return b - a > 0.001
          ? [{ ...n, index, at: c.start + a - c.offset, dur: b - a }]
          : [];
      }),
    )
    .sort((a, b) => a.at - b.at || a.m - b.m);
}
export const empty = () => ({
  name: "Untitled",
  tracks: [],
  crossfades: [],
  bpm: 96,
  base: 96,
  root: 0,
  minor: false,
  shift: 0,
  flip: false,
  master: 83,
});
export function demo() {
  const tracks = [
    track("Lead Vocal", "voice", 0, [
      [1.25, 17.5],
      [20, 37.5],
    ]),
    track("Acoustic Guitar", "guitar", 1, [[0, 40]]),
    track("Bass Guitar", "bass", 2, [
      [0, 18.75],
      [20, 40],
    ]),
    track("Drums", "drums", 3, [
      [5, 25],
      [25, 40],
    ]),
    track("Electric Piano", "keys", 4, [
      [0, 10],
      [12.5, 27.5],
      [30, 40],
    ]),
  ];
  const add = (i, a, d, m, v, word = "") =>
    tracks[i].notes.push({ at: a * 0.625, dur: d * 0.625, m, v, word });
  for (const [a, ms, ds, w] of [
    [
      2,
      [67, 69, 71, 74, 71, 67],
      [1, 0.5, 0.5, 1.5, 0.5, 1.5],
      "When the morn ing light comes",
    ],
    [
      8,
      [69, 72, 71, 69, 67, 64],
      [0.5, 1, 0.5, 1, 1.5, 2],
      "in through my win dow pane",
    ],
    [
      16,
      [64, 67, 72, 71, 67, 62],
      [0.5, 0.5, 1.5, 1, 1, 2],
      "I can hear the sky line",
    ],
    [24, [64, 67, 69, 67], [0.5, 0.5, 1, 1.75], "sing out a gain"],
    [
      32,
      [72, 76, 74, 72, 71, 67],
      [1.5, 0.5, 1, 0.5, 1.5, 1.5],
      "Stay a lit tle long er",
    ],
    [
      40,
      [69, 72, 76, 74, 72, 69],
      [0.5, 0.5, 1.5, 0.5, 1, 2.5],
      "let the day be gin slow",
    ],
    [
      48,
      [67, 72, 76, 74, 71, 67],
      [0.5, 0.5, 1.5, 1, 1.25, 2],
      "We can chase the sun light",
    ],
    [56, [69, 71, 72], [1, 0.5, 2.25], "all way home"],
  ]) {
    let at = a;
    ms.forEach((m, i) => {
      add(0, at, ds[i] * 0.95, m, 0.82, w.split(" ")[i]);
      at += ds[i];
    });
  }
  for (let bar = 0; bar < 16; bar++) {
    const c = [
        [48, 55, 60, 64, 67],
        [43, 55, 59, 62, 67],
        [45, 52, 57, 60, 64],
        [41, 53, 57, 60, 64],
      ][bar % 4],
      a = bar * 4;
    for (const b of [0, 0.75, 1.5, 2, 2.5, 3.5])
      c.forEach((m, i) =>
        add(
          1,
          a + b + i * 0.013,
          b === 2.5 ? 0.8 : 0.45,
          m,
          b % 2 === 0 ? 0.55 : 0.3,
        ),
      );
    for (const b of [0, 1.5, 2, 3, 3.5])
      add(
        2,
        a + b,
        b === 0 ? 1.35 : b === 2 ? 0.86 : 0.4,
        c[0] - (b === 3 ? 5 : 12),
        0.8,
      );
    for (let b = 0; b < 4; b += 0.5) {
      add(3, a + b, 0.2, 42, b % 1 ? 0.3 : 0.53);
      if (b % 1 === 0 || b === 2.5)
        add(3, a + b, 0.48, b % 2 === 1 ? 38 : 36, 0.87);
    }
    c.slice(1).forEach((m, i) => {
      add(4, a, 1.8, m + 12, 0.5);
      add(4, a + 2 + i * 0.25, 1.75 - i * 0.25, m + 12, 0.44);
    });
  }
  tracks[0].room = 18;
  return { ...empty(), name: "Morning Light", tracks };
}
