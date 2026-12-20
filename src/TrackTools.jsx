import { isAudio, compatibility, channelName } from "./clips";
import React, { useState } from "react";
import { ArrowDown, ArrowUp, Play, Pause, Trash2 } from "lucide-react";
import { Field } from "./controls";
import { combineTracks } from "./tracks";
import { withSection } from "./ducking";
import { length } from "./music";

export function Arrange({ p, t, move, open }) {
  const index = p.tracks.indexOf(t);
  return (
    <>
      <div className="row arrange">
        <button
          className="outline"
          disabled={!index}
          onClick={() => move(t.id, index - 1)}
        >
          <ArrowUp />
          Move up
        </button>
        <button
          className="outline"
          disabled={index === p.tracks.length - 1}
          onClick={() => move(t.id, index + 1)}
        >
          <ArrowDown />
          Move down
        </button>
      </div>
      <button className="outline full" onClick={open}>
        Combine tracks
      </button>
    </>
  );
}
export function Combine({ p, t, done }) {
  const [ids, choose] = useState([]),
    [append, order] = useState(false);
  const options = p.tracks.filter(
    (x) =>
      x !== t &&
      isAudio(x) === isAudio(t) &&
      x.clips.length &&
      !x.clips.some((c) => compatibility(x, c, t)),
  );
  const result = combineTracks(p.tracks, t.id, ids, append);
  return (
    <>
      <p>
        Bring clips onto <b>{t.name}</b>. Each clip stays movable. All clips
        will use this track’s volume, fades, effects and ducking
        {isAudio(t) ? "" : " and play with its instrument"}.
      </p>
      {!options.length ? (
        <p>
          Add another{" "}
          {isAudio(t)
            ? channelName(t.channels).toLowerCase() + " recording"
            : "note track"}{" "}
          to combine. Recordings and MIDI notes stay on separate lines.
        </p>
      ) : (
        <>
          <div className="combine-list">
            {options.map((x) => (
              <label key={x.id} className="row">
                <input
                  type="checkbox"
                  checked={ids.includes(x.id)}
                  onChange={(e) =>
                    choose(
                      e.target.checked
                        ? [...ids, x.id]
                        : ids.filter((id) => id !== x.id),
                    )
                  }
                />
                <span className="cut">{x.name}</span>
                <small className="push">
                  {x.clips.length} {x.clips.length === 1 ? "clip" : "clips"}
                </small>
              </label>
            ))}
          </div>
          <label className="row order">
            <input
              name="timing"
              type="radio"
              checked={!append}
              onChange={() => order(false)}
            />
            Keep timing
          </label>
          <label className="row order">
            <input
              name="timing"
              type="radio"
              checked={append}
              onChange={() => order(true)}
            />
            Place one after another
          </label>
          <p>
            {ids.length && result.error
              ? result.error
              : append
                ? "Starts after the last clip on this line, in track order. Gaps within each track stay intact."
                : "Keeps the start times and quiet gaps between clips."}
          </p>
          <button
            className="primary full"
            disabled={!!result.error}
            onClick={() => done(result.tracks)}
          >
            Combine onto one line
          </button>
        </>
      )}
    </>
  );
}

export function DuckEditor({
  p,
  t,
  range,
  original,
  apply,
  preview,
  pause,
  playing,
  before,
}) {
  const rate = p.bpm / p.base,
    others = p.tracks.filter((x) => x !== t);
  const [section, set] = useState(
    () =>
      original || {
        start: range[0],
        end: Math.min(length(p), range[1]),
        duck: t.duck || others[0]?.id,
        depth: t.depth,
        recovery: t.recovery,
      },
  );
  function edit(key, value) {
    pause();
    set({ ...section, [key]: value });
  }
  const { start, end, duck, depth, recovery } = section;
  const error =
    start === "" ||
    end === "" ||
    start < 0 ||
    end <= start ||
    end > length(p) + 1e-6
      ? "Choose a start and end inside the song."
      : t.sections.some((s) => s !== original && s.start < end && s.end > start)
        ? "This overlaps another section. Adjust the times or click the existing section to edit it."
        : !t.clips.some((c) => c.start < end && c.start + c.dur > start)
          ? "There are no clips on this track in that time."
          : "";
  const trigger = others.find((x) => x.id === duck);
  const updated = withSection(t, section, original);
  return (
    <>
      <p>
        Lower <b>{t.name}</b> only when the following track makes sound in this
        section.
      </p>
      <select
        aria-label="Trigger track"
        value={duck}
        onChange={(e) => edit("duck", e.target.value)}
      >
        {others.map((x) => (
          <option key={x.id} value={x.id}>
            {x.name}
          </option>
        ))}
      </select>
      <div className="row duck-times">
        {["start", "end"].map((k, i) => (
          <label key={k}>
            {i ? "End" : "Start"} (seconds)
            <input
              type="number"
              step="any"
              value={section[k] === "" ? "" : +(section[k] / rate).toFixed(4)}
              onChange={(e) =>
                edit(k, e.target.value === "" ? "" : +e.target.value * rate)
              }
            />
          </label>
        ))}
      </div>
      <Field
        label="Reduce by"
        value={depth}
        on={(v) => edit("depth", v)}
        help="At 50%, a strong voice cuts the level of the backing track in half."
      />
      <Field
        label="Return time"
        value={recovery}
        on={(v) => edit("recovery", v)}
        unit=" s"
        min={0.05}
        max={2}
        step={0.05}
        help="How quickly the volume comes back during a pause. The track is back to normal by the end of the section."
      />
      <p className="duck-info">
        {error ||
          (t.duck
            ? "Applying switches from whole-track ducking to sections. Volume stays normal elsewhere."
            : !trigger?.clips.some(
                  (c) => c.start < end && c.start + c.dur > start,
                )
              ? "The trigger has no clips here yet. You’ll hear a change once it has sound here."
              : "Outside your sections, this track stays at its usual volume.")}
      </p>
      <div className="row wrap">
        {["Before", "After"].map((label, i) => (
          <button
            key={label}
            disabled={!!error}
            className={playing && before === !i ? "tint" : "outline"}
            onClick={() => preview(updated, section, !i)}
          >
            <Play size={14} />
            {label}
          </button>
        ))}
        {playing && (
          <button title="Pause preview" onClick={pause}>
            <Pause />
          </button>
        )}
        {original && (
          <button
            className="push remove"
            title="Remove section"
            onClick={() => apply(withSection(t, null, original), true)}
          >
            <Trash2 />
            Remove
          </button>
        )}
      </div>
      <button
        className="primary full"
        disabled={!!error || !trigger}
        onClick={() => apply(updated)}
      >
        {original ? "Save changes" : "Apply auto duck"}
      </button>
    </>
  );
}
