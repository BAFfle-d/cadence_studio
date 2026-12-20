import { clipEdge } from "./clips";
import { end } from "./music";
import { firstClip, transitions } from "./fades";
import { timestamp } from "./timeScale";
import React, { useState, useRef } from "react";
import { createPortal } from "react-dom";
import {
  Info,
  SlidersHorizontal,
  RotateCcw,
  Mic2,
  Guitar,
  Drum,
  Piano,
  AudioLines,
  PanelRightClose,
  Sparkles,
  ZoomIn,
  Shuffle,
  Minus,
  Plus,
} from "lucide-react";
import { settings, clamp, names, key, minor, target, tonic } from "./music";
export const clock = (n) =>
  [Math.floor(n / 60), Math.floor(n % 60)]
    .map((i) => String(i).padStart(2, "0"))
    .join(":");
export function Help({ children, deep }) {
  const [rect, R] = useState(null),
    timer = useRef();
  function hide() {
    timer.current = setTimeout(() => R(null), 250);
  }
  function show(e) {
    clearTimeout(timer.current);
    R(e.currentTarget.getBoundingClientRect());
  }
  return (
    <span
      onMouseEnter={show}
      onMouseLeave={hide}
      onBlur={hide}
      onFocus={show}
      tabIndex="0"
      role="button"
      className="help"
      onClick={show}
      aria-label="Learn more"
    >
      <Info size={15} />
      {rect &&
        createPortal(
          <span
            className="tip"
            style={{
              left: clamp(rect.left - 120, 6, innerWidth - 276),
              ...(rect.top < innerHeight / 2
                ? { top: rect.bottom + 6 }
                : { bottom: innerHeight - rect.top + 6 }),
            }}
            onMouseEnter={() => clearTimeout(timer.current)}
            onClick={(e) => e.stopPropagation()}
          >
            {children}
            {deep && (
              <details>
                <summary>How it works</summary>
                {deep}
              </details>
            )}
          </span>,
          document.body,
        )}
    </span>
  );
}
export function Slider({ value, on, min = 0, max = 100, step = 1, label }) {
  return (
    <input
      type="range"
      aria-label={label}
      min={min}
      max={max}
      step={step}
      value={value}
      style={{ "--fill": (100 * (value - min)) / (max - min) + "%" }}
      onChange={(e) => on(+e.target.value)}
    />
  );
}
export function Field({ label, value, on, unit = "%", help, deep, ...rest }) {
  return (
    <div className="field">
      <div className="row">
        {label}
        {help && <Help deep={deep}>{help}</Help>}
        <strong className="push">
          {value}
          {unit}
        </strong>
      </div>
      <Slider {...{ label, value, on, ...rest }} />
    </div>
  );
}
export const colors = [
  "#078e7d",
  "#8658d7",
  "#df8028",
  "#4085de",
  "#dc5698",
  "#568d38",
];
export function Badge({ t }) {
  const Icon =
    { voice: Mic2, guitar: Guitar, bass: Guitar, keys: Piano, drums: Drum }[
      t.kind
    ] || AudioLines;
  return (
    <span className="badge" style={{ "--c": colors[t.color % colors.length] }}>
      <Icon size={19} />
    </span>
  );
}
export const spanLabel = (section, rate) =>
  [section.start, section.end]
    .map((n) => Math.round((n / rate) * 100))
    .map(
      (ticks) =>
        clock(ticks / 100) + "." + String(ticks % 100).padStart(2, "0"),
    )
    .join(" – ");
const fields = [
  ["room", "Reverb", "Adds a sense of space, like singing in a hall."],
  [
    "tone",
    "Tone",
    "Slide left to soften the bright edges, right for more sparkle.",
    -100,
  ],
  [
    "warm",
    "Warmth",
    "Adds body to low sounds. Too much can sound muddy.",
    -100,
  ],
  ["clear", "Clarity", "Helps words stand out over the music.", -100],
  ["echo", "Echo", "Adds a quieter repeat half a beat later."],
  [
    "level",
    "Tame peaks",
    "Turns down sudden loud moments so they feel smoother.",
  ],
];
export function Inspector({
  p,
  t,
  patch,
  close,
  effects,
  meter,
  range,
  editDuck,
  editCross,
  zoomFade,
  active,
  patchClip,
  clearClip,
}) {
  const clip = t.clips[active];
  const rate = p.bpm / p.base;
  const change = (k) => (v) => patch({ [k]: v });
  const others = p.tracks.filter((x) => x.id !== t.id);
  return (
    <aside className="card">
      <section className="row">
        <SlidersHorizontal size={18} />
        <b>{clip ? "Clip controls" : "Track controls"}</b>
        <button className="push" title="Hide track controls" onClick={close}>
          <PanelRightClose />
        </button>
      </section>
      {clip ? (
        <section className="clip-controls">
          <div className="row">
            <Badge t={t} />
            <b className="cut">{clip.label || t.name}</b>
            <small className="push">Clip {active + 1}</small>
          </div>
          <p>
            {timestamp(clip.start / rate)} –{" "}
            {timestamp((clip.start + clip.dur) / rate)}
          </p>
          <Field
            label="Clip volume"
            help="Adjust just this clip. At 100% it plays at the track’s normal level."
            value={clip.gain ?? 100}
            on={(gain) => patchClip(active, { gain })}
          />
        </section>
      ) : (
        <>
          <section>
            <div className="row">
              <Badge t={t} />
              <b className="cut">{t.name}</b>
              <button
                className="push"
                title="Reset track controls"
                onClick={() => patch(settings)}
              >
                <RotateCcw size={15} />
              </button>
            </div>
            <Field
              label="Volume"
              help="Sets how loud this track is in the mix."
              value={t.vol}
              on={change("vol")}
            />
            <Field
              label="Pan"
              help="Move this sound toward the left or right headphone. Zero puts it in the middle."
              min={-100}
              value={t.pan}
              on={change("pan")}
              unit={t.pan < 0 ? " L" : t.pan > 0 ? " R" : " · Center"}
            />
          </section>
          <section>
            <div className="row">
              <b>Sound</b>
              <Help>
                Try a change, listen to both versions and keep the one you like.
              </Help>
              <button className="push tint" onClick={effects}>
                <Sparkles size={15} />
                Try effects
              </button>
            </div>
            <div className="dials">
              {fields.slice(0, 2).map(([k, label, help, min = 0]) => (
                <div key={k}>
                  <div
                    className="dial"
                    style={{
                      "--arc": (270 * (t[k] - min)) / (100 - min) + "deg",
                    }}
                  >
                    <span>
                      {t[k]}
                      {k === "room" ? "%" : ""}
                    </span>
                    <Slider
                      min={min}
                      label={label}
                      value={t[k]}
                      on={change(k)}
                    />
                  </div>
                  {label} <Help>{help}</Help>
                </div>
              ))}
            </div>
          </section>
        </>
      )}
      <section>
        <div className="row">
          <b>{clip ? "Clip fades" : "Track fades"}</b>
          <Help>
            Type a length in milliseconds. 1,000 ms is one second. Use the
            magnifier to see a fade up close. Drag the white handle on the
            waveform to adjust it.
          </Help>
          <button
            className="push tint"
            onClick={() => editCross()}
            disabled={!others.length}
          >
            <Shuffle size={14} />
            Crossfade
          </button>
        </div>
        {["fadeIn", "fadeOut"].map((k, i) => {
          const label = i ? "Fade out" : "Fade in",
            duration = clip ? clipEdge(clip, k, rate) : t[k],
            ms = Math.round(1000 * duration);
          const update = (v) => {
            const value = Math.max(0, Math.round(v)) / 1000;
            if (clip)
              patchClip(active, { [k]: Math.min(value, clip.dur / rate) });
            else change(k)(value);
          };
          return (
            <div className="row fade" key={k}>
              {label}
              <button
                className="edge-zoom"
                disabled={!t.clips.length}
                title={"Zoom to " + label.toLowerCase()}
                onClick={() =>
                  zoomFade(
                    clip
                      ? clip.start + (i ? clip.dur : 0)
                      : i
                        ? end(t)
                        : firstClip(t),
                    duration,
                    i ? -1 : 1,
                  )
                }
              >
                <ZoomIn size={15} />
              </button>
              <div className="step push row">
                <button
                  aria-label={"Shorten " + k}
                  title="Shorten by 1 ms · Shift for 100 ms"
                  onClick={(e) => update(ms - (e.shiftKey ? 100 : 1))}
                >
                  <Minus size={13} />
                </button>
                <input
                  aria-label={label + " milliseconds"}
                  type="number"
                  min="0"
                  step="1"
                  value={ms}
                  onFocus={(e) => e.target.select()}
                  onChange={(e) => update(+e.target.value)}
                />
                ms
                <button
                  aria-label={"Extend " + k}
                  title="Extend by 1 ms · Shift for 100 ms"
                  onClick={(e) => update(ms + (e.shiftKey ? 100 : 1))}
                >
                  <Plus size={13} />
                </button>
              </div>
            </div>
          );
        })}
        {!clip &&
          transitions(p, t.id).map((f) => (
            <button
              key={f.start}
              className="duck-link"
              onClick={() => editCross(f)}
            >
              <span className="cut">
                {f.from === t.id ? "To " : "From "}
                {
                  p.tracks.find(
                    (x) => x.id === (f.from === t.id ? f.to : f.from),
                  )?.name
                }
              </span>
              <span>
                {timestamp((f.start * p.base) / p.bpm)} –{" "}
                {timestamp((f.end * p.base) / p.bpm)}
              </span>
            </button>
          ))}
      </section>
      {clip ? (
        <section>
          <button className="outline whole-line" onClick={clearClip}>
            <SlidersHorizontal size={15} />
            Track controls
          </button>
          <p>
            These fades and volume affect only this clip. Pan, effects,
            crossfades and ducking are shared by the track.
          </p>
        </section>
      ) : (
        <section>
          <div className="row">
            <b>Auto duck</b>
            <Help deep="Cadence listens before the other track’s volume slider, even if you export just this track. Each section stays at its position on the timeline.">
              Make space for a voice. Select part of this track, then choose
              which voice turns it down there.
            </Help>
            <button
              className="push tint"
              disabled={!others.length}
              onClick={() => editDuck(t)}
            >
              {range ? (
                "Duck selection"
              ) : (
                <>
                  <Plus size={14} />
                  Add section
                </>
              )}
            </button>
          </div>
          {t.sections.map((s, i) => (
            <button
              key={i}
              className="duck-link"
              title="Edit auto duck section"
              onClick={() => editDuck(t, s)}
            >
              <span className="cut">
                {others.find((x) => x.id === s.duck)?.name}
              </span>
              <span>{spanLabel(s, p.bpm / p.base)}</span>
            </button>
          ))}
          {!t.sections.length && (
            <div className="row whole">
              Whole track
              <button
                className={"push toggle " + (t.duck ? "on" : "")}
                disabled={!others.length}
                aria-label="Auto duck whole track"
                aria-pressed={!!t.duck}
                onClick={() => change("duck")(t.duck ? "" : others[0].id)}
              >
                <i />
              </button>
            </div>
          )}
          {t.duck && (
            <>
              <p>Turn down when this plays</p>
              <select
                value={t.duck}
                onChange={(e) => change("duck")(e.target.value)}
              >
                {others.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              <Field
                label="Reduce by"
                value={t.depth}
                on={change("depth")}
                help="At 50%, a strong sound cuts this track’s level in half."
              />
              <Field
                label="Return time"
                value={t.recovery}
                on={change("recovery")}
                min={0.05}
                max={2}
                step={0.05}
                unit=" s"
                help="How long it takes to come back to full volume."
              />
            </>
          )}
          {(t.duck || t.sections.length > 0) && (
            <>
              <p>Current level</p>
              <meter value={meter ?? t.vol / 100} max="1" />
            </>
          )}
        </section>
      )}
    </aside>
  );
}
export function Effects({
  draft: D,
  setDraft: S,
  before,
  compare,
  alone,
  solo,
  play,
  apply,
}) {
  const patch = (o) => S({ ...D, ...o });
  return (
    <>
      <p>Listen to {D.name} with and without your changes.</p>
      <div className="row wrap">
        {Object.entries({
          "Clear voice": { clear: 50, level: 35, clean: true },
          "Warm room": { warm: 55, room: 40 },
          "Deep echo": { echo: 75, room: 24 },
          Dry: {},
        }).map(([name, o]) => (
          <button
            className="outline"
            key={name}
            onClick={() =>
              patch({
                clear: 0,
                tone: 0,
                warm: 0,
                echo: 0,
                room: 0,
                level: 0,
                clean: false,
                ...o,
              })
            }
          >
            {name}
          </button>
        ))}
      </div>
      {fields.map(([k, label, help, min = 0]) => (
        <Field
          key={k}
          {...{ label, help, min }}
          value={D[k]}
          on={(v) => patch({ [k]: v })}
        />
      ))}
      <p>
        <label>
          <input
            type="checkbox"
            checked={D.clean}
            onChange={() => patch({ clean: !D.clean })}
          />{" "}
          Cut low rumble
        </label>
      </p>
      <div className="row wrap">
        <button
          className={before ? "tint" : "outline"}
          onClick={() => compare(true)}
        >
          Before
        </button>
        <button
          className={!before ? "tint" : "outline"}
          onClick={() => compare(false)}
        >
          After
        </button>
        <label>
          <input
            type="checkbox"
            checked={alone}
            onChange={() => solo(!alone)}
          />{" "}
          Hear alone
        </label>
        <button className="outline" onClick={play}>
          Replay
        </button>
      </div>
      <button className="primary full" onClick={apply}>
        Apply effects
      </button>
    </>
  );
}
export function KeyPanel({ p, apply }) {
  const [q, S] = useState(p),
    change = (o) => S({ ...q, ...o });
  return (
    <>
      <p>
        Move the whole song higher or lower. Try a minor key for a darker sound.
      </p>
      <div className="row">
        <select
          aria-label="Target key"
          value={tonic(q)}
          onChange={(e) => change({ shift: target(q, +e.target.value) })}
        >
          {names.map((n, i) => (
            <option key={n} value={i}>
              {n}
            </option>
          ))}
        </select>
        {["Major", "Minor"].map((m, i) => (
          <button
            key={m}
            className={+minor(q) === i ? "tint" : "outline"}
            onClick={() => change({ flip: !!i !== q.minor })}
          >
            {m}
          </button>
        ))}
      </div>
      <div className="row" style={{ marginTop: 12 }}>
        <button
          className="outline"
          disabled={q.shift <= -12}
          onClick={() => change({ shift: q.shift - 1 })}
        >
          <Minus size={14} /> Lower
        </button>
        <b className="push">{key(q)}</b>
        <button
          className="push outline"
          disabled={q.shift >= 12}
          onClick={() => change({ shift: q.shift + 1 })}
        >
          Higher <Plus size={14} />
        </button>
      </div>
      <Field
        label="Pitch"
        help="One step moves to the next piano key, including black keys. Twelve steps is one octave."
        min={-12}
        max={12}
        value={q.shift}
        unit=" steps"
        on={(shift) => change({ shift })}
      />
      <p>
        Drums keep their pitch. Major and minor changes reshape the notes of
        MIDI instruments. Recordings can move up or down as a whole.
      </p>
      <details>
        <summary>Correct starting key</summary>
        <p>
          Set this to the original song’s key if the starting label is wrong.
        </p>
        <div className="row">
          <select
            value={q.root}
            onChange={(e) => change({ root: +e.target.value })}
          >
            {names.map((n, i) => (
              <option key={n} value={i}>
                {n}
              </option>
            ))}
          </select>
          <select
            value={+q.minor}
            onChange={(e) => change({ minor: !!+e.target.value })}
          >
            <option value="0">Major</option>
            <option value="1">Minor</option>
          </select>
        </div>
      </details>
      <p className="row">
        <b>
          {key(p)} → {key(q)}
        </b>
        <button
          className="push outline"
          onClick={() => change({ shift: 0, flip: false })}
        >
          Reset pitch
        </button>
      </p>
      <button className="primary full" onClick={() => apply(q)}>
        Apply now
      </button>
    </>
  );
}
