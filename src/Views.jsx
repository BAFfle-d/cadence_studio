import React, { useEffect, useState, useRef, useMemo } from "react";
import abc from "abcjs";
import { Printer, Plus, Maximize, Pause, Play, Repeat2 } from "lucide-react";
import { Slider, Help } from "./controls";
import { arranged, transpose, pitch, length } from "./music";
function abcNote(m) {
  const n = ["C", "^C", "D", "^D", "E", "F", "^F", "G", "^G", "A", "^A", "B"][
      m % 12
    ],
    o = Math.floor(m / 12) - 5;
  return (
    (n.startsWith("^") ? "" : "=") + n + (o < 0 ? "," : "'").repeat(Math.abs(o))
  );
}
function scoreText(p, tracks, simple) {
  const unit = 15 / p.base,
    barCount = Math.ceil(length(p) / unit / 16),
    map = {};
  let str =
    "X:1\nM:4/4\nL:1/16\n%%score " +
    tracks.map((_, i) => "T" + i).join(" ") +
    "\n";
  const bars = tracks.map((t, i) => {
    str +=
      "V:T" +
      i +
      " clef=" +
      (t.kind === "bass" ? "bass" : "treble") +
      ' name="' +
      t.name.replace(/[^a-zA-Z0-9 ]/g, "").slice(0, 20) +
      '"\n';
    const groups = new Map();
    for (const n of arranged(t)) {
      const at = Math.floor(n.at / unit + 0.5);
      const a = groups.get(at) || { ms: new Set(), d: 1 };
      a.ms.add(transpose(p, t, n.m));
      a.d = Math.max(a.d, Math.round(n.dur / unit));
      groups.set(at, a);
    }
    return groups;
  });
  str += "K:C\n";
  for (let bar = 0; bar < barCount; bar += 3)
    bars.forEach((groups, i) => {
      str += "[V:T" + i + "] ";
      for (let b = bar; b < Math.min(bar + 3, barCount); b++) {
        let s = b * 16;
        while (s < (b + 1) * 16) {
          const a = groups.get(s);
          let d = 1;
          while (s + d < (b + 1) * 16 && !groups.has(s + d) && (!a || d < a.d))
            d++;
          const ms = a ? [...a.ms].sort((a, b) => a - b) : [];
          const notes = simple ? ms.slice(-1) : ms;
          map[str.length] = s * unit;
          str +=
            (!a
              ? "z"
              : notes.length === 1
                ? abcNote(notes[0])
                : "[" + notes.map(abcNote).join("") + "]") +
            (d === 1 ? "" : d) +
            " ";
          s += d;
        }
        str += "| ";
      }
      str += "\n";
    });
  return { str, map };
}
export function Score({ p, parts, setParts, only, toggle, write, seek, pos }) {
  const ref = useRef(),
    items = useRef([]),
    [simple, mode] = useState(false);
  const playable = p.tracks.filter((t) => t.notes.length && t.kind !== "drums");
  useEffect(() => {
    const tracks = playable.filter((t) => parts.includes(t.id));
    ref.current.innerHTML = "";
    items.current = [];
    if (!tracks.length) return;
    const { str, map } = scoreText(p, tracks, simple);
    const [tune] = abc.renderAbc(ref.current, str, {
      responsive: "resize",
      staffwidth: 950,
      clickListener: (e) => {
        if (map[e.startChar] != null) seek(map[e.startChar]);
      },
    });
    for (const el of tune.getSelectableArray()) {
      const n = el.absEl.abcelem;
      if (n.el_type === "note" && map[n.startChar] != null)
        items.current.push({
          el: el.svgEl,
          at: map[n.startChar],
          dur: (n.duration * 240) / p.base,
        });
    }
  }, [p, parts, simple]);
  useEffect(() => {
    for (const i of items.current)
      i.el?.classList.toggle("now", pos >= i.at && pos < i.at + i.dur);
  }, [pos, p, parts, simple]);
  return (
    <div className="card page">
      <div className="row wrap">
        <h2>Score</h2>
        <Help>
          Click a note to jump there. This reading view rounds notes to the
          nearest sixteenth in groups of four beats.
        </Help>
        <button className="outline" onClick={write}>
          <Plus />
          Write notes
        </button>
        <button
          className={simple ? "tint" : "outline"}
          onClick={() => mode(!simple)}
        >
          Top melody
        </button>
        <button
          className={only ? "tint" : "outline"}
          onClick={() => toggle(!only)}
        >
          Play shown parts only
        </button>
        <button className="outline push" onClick={() => window.print()}>
          <Printer />
          Print
        </button>
      </div>
      <div className="row wrap">
        {playable.map((t) => (
          <label key={t.id}>
            <input
              type="checkbox"
              checked={parts.includes(t.id)}
              onChange={(e) =>
                setParts(
                  e.target.checked
                    ? [...parts, t.id]
                    : parts.filter((id) => id !== t.id),
                )
              }
            />
            {t.name}
          </label>
        ))}
      </div>
      {!parts.length && (
        <p>Select a part above, import MIDI or write a melody to see notes.</p>
      )}
      <div id="paper" ref={ref} />
    </div>
  );
}
export function Lyrics({ p, t, select, patch, pos, seek, write }) {
  const tracks = p.tracks.filter((x) => x.notes.length && x.kind !== "drums");
  const part = tracks.includes(t) ? t : tracks[0];
  const edit = (index, o) =>
    patch(
      { notes: part.notes.map((n, i) => (index === i ? { ...n, ...o } : n)) },
      part.id,
    );
  return (
    <div className="card page">
      <div className="row wrap">
        <h2>Lyrics</h2>
        <Help>
          Attach a word or syllable to each note. It stays with that note when
          you move the clip or change key.
        </Help>
        <select value={part?.id || ""} onChange={(e) => select(e.target.value)}>
          {tracks.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
        <button className="outline" onClick={write}>
          <Plus />
          Write notes
        </button>
      </div>
      {part ? (
        <>
          <p>
            Jump to a note with its time. Edit the original pitch below. The
            next column shows what you hear.
          </p>
          {arranged(part).map((n, i) => (
            <div
              key={i}
              className={
                "lyric row " + (pos >= n.at && pos < n.at + n.dur ? "tint" : "")
              }
            >
              <button onClick={() => seek(n.at)}>
                {((n.at * p.base) / p.bpm).toFixed(2)}s
              </button>
              <select
                aria-label="Original pitch"
                value={n.m}
                onChange={(e) => edit(n.index, { m: +e.target.value })}
              >
                {Array.from({ length: 128 }, (_, m) => (
                  <option key={m} value={m}>
                    {pitch(m)}
                  </option>
                ))}
              </select>
              <b>{pitch(transpose(p, part, n.m))}</b>
              <input
                placeholder="Word or syllable"
                value={n.word || ""}
                onChange={(e) => edit(n.index, { word: e.target.value })}
              />
            </div>
          ))}
        </>
      ) : (
        <p>Import MIDI or write some notes to attach lyrics.</p>
      )}
    </div>
  );
}
const palettes = {
  Lagoon: ["#2ef5d2", "#42bcff", "#b077ff"],
  Sunset: ["#ffb548", "#ff556d", "#cd64ff"],
  Meadow: ["#9aff48", "#41ffb4", "#25bdaa"],
  Glacier: ["#c3fffd", "#6fc7ff", "#526df6"],
};
export function Visualizer({
  p,
  pos,
  engine,
  seek,
  playing,
  play,
  loop,
  repeat,
}) {
  const ref = useRef(),
    [mode, M] = useState("Silk"),
    [palette, C] = useState("Lagoon"),
    [captions, L] = useState(true),
    [motion, V] = useState(65),
    [visible, H] = useState(true),
    timer = useRef();
  const words = useMemo(
    () => p.tracks.flatMap(arranged).filter((n) => n.word),
    [p],
  );
  function wake() {
    H(true);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => H(false), 3000);
  }
  useEffect(() => {
    const canvas = ref.current,
      c = canvas.getContext("2d"),
      freq = new Uint8Array(1024),
      wave = new Uint8Array(2048),
      colors = palettes[palette];
    let frame;
    function paint(ms) {
      frame = requestAnimationFrame(paint);
      const w = canvas.clientWidth,
        h = canvas.clientHeight;
      if (!w || !h) return;
      if (canvas.width !== w || canvas.height !== h) {
        canvas.width = w;
        canvas.height = h;
      }
      const a = engine.current?.analyser;
      freq.fill(0);
      wave.fill(128);
      a?.getByteFrequencyData(freq);
      a?.getByteTimeDomainData(wave);
      const energy = freq.slice(0, 65).reduce((x, y) => x + y, 0) / 16575,
        k = motion / 100,
        time = ms * 0.00055 * k;
      const amp = (0.3 + energy * k) * h * 0.4;
      c.globalCompositeOperation = "source-over";
      const bg = c.createRadialGradient(
        w * 0.45,
        h * 0.55,
        0,
        w * 0.45,
        h * 0.55,
        w * 0.75,
      );
      bg.addColorStop(0, "#14224b");
      bg.addColorStop(1, "#030716");
      c.fillStyle = bg;
      c.fillRect(0, 0, w, h);
      c.globalCompositeOperation = "lighter";
      for (let i = 0; i < 220; i++) {
        c.fillStyle =
          "rgba(184,224,255," + (0.22 + 0.17 * Math.sin(i + time * 5)) + ")";
        c.fillRect((i * 911.31 + time * 4) % w, (i * 787.23) % h, 1.4, 1.4);
      }
      const g = c.createLinearGradient(0, 0, w, 0);
      colors.forEach((v, i) => g.addColorStop(i / 2, v));
      c.strokeStyle = g;
      c.fillStyle = g;
      if (mode === "Orbit") {
        for (let j = 0; j < 16; j++) {
          c.beginPath();
          for (let i = 0; i <= 512; i++) {
            const t = (i * Math.PI) / 256,
              r =
                Math.min(w, h) *
                (0.2 +
                  j * 0.004 +
                  0.023 * Math.sin(6 * t + time * 3 + j * 0.18) +
                  (k *
                    0.13 *
                    freq[Math.round(Math.abs(Math.sin(t * 2)) * 160)]) /
                    255);
            c.lineTo(
              w / 2 + r * Math.cos(t + time),
              h / 2 + r * Math.sin(t + time),
            );
          }
          c.globalAlpha = 0.24;
          c.stroke();
        }
      } else if (mode === "Spectrum") {
        for (let i = 0; i < 112; i++) {
          const b =
            h *
            0.65 *
            (0.02 + (k * freq[Math.floor((i / 112) ** 2 * 360)]) / 255);
          c.fillRect((i * w) / 112, h / 2 - b / 2, w / 155, b);
        }
      } else if (mode === "Waveform") {
        c.beginPath();
        c.lineWidth = 2;
        for (let i = 0; i < w; i++)
          c.lineTo(i, h / 2 + ((wave[i % 2048] - 128) * h * k) / 100);
        c.stroke();
        c.lineWidth = 1;
      } else {
        for (let j = 0; j < 110; j++) {
          const z = (j % 55) / 55,
            side = j < 55 ? 1 : -1;
          c.beginPath();
          for (let i = 0; i <= w; i += 3) {
            const x = i / w,
              env = Math.sin(Math.PI * x),
              y =
                Math.sin(x * 8 + time * 2 + z * 2) * 0.6 +
                Math.cos(x * 13 - time + side * z * 2) * 0.42 +
                (z - 0.5) * 0.75;
            c.lineTo(
              i,
              h / 2 +
                side *
                  (amp * y +
                    env *
                      k *
                      freq[Math.floor(Math.abs(x - 0.5) * 260)] *
                      0.18) *
                  env,
            );
          }
          c.globalAlpha = 0.05 + 0.11 * z;
          c.stroke();
        }
      }
      c.globalAlpha = 1;
    }
    frame = requestAnimationFrame(paint);
    return () => cancelAnimationFrame(frame);
  }, [mode, palette, motion]);
  return (
    <div className="visual" onPointerMove={wake} onClick={wake}>
      <canvas ref={ref} />
      {captions && (
        <h1>{words.find((n) => n.at <= pos && n.at + n.dur > pos)?.word}</h1>
      )}
      <div
        className="row wrap"
        style={{ opacity: visible || !playing ? 1 : 0 }}
      >
        {[mode, palette].map((x, i) => (
          <select
            key={i}
            value={x}
            onChange={(e) => (i ? C : M)(e.target.value)}
          >
            {(i
              ? Object.keys(palettes)
              : ["Silk", "Orbit", "Spectrum", "Waveform"]
            ).map((n) => (
              <option key={n}>{n}</option>
            ))}
          </select>
        ))}
        Motion
        <Slider value={motion} on={V} label="Motion" />
        <button onClick={() => L(!captions)}>
          {captions ? "Hide" : "Show"} lyrics
        </button>
        <button onClick={play}>{playing ? <Pause /> : <Play />}</button>
        <button onClick={repeat} className={loop ? "tint" : ""}>
          <Repeat2 />
        </button>
        <button
          title="Full screen"
          onClick={() =>
            document.fullscreenElement
              ? document.exitFullscreen()
              : ref.current.parentElement.requestFullscreen()
          }
        >
          <Maximize />
        </button>
        <Slider
          value={pos}
          max={length(p)}
          step={0.01}
          label="Seek"
          on={seek}
        />
      </div>
    </div>
  );
}
