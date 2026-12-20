import { isAudio, compatibility, clipChannels, channelName } from "./clips";
import React, { useState } from "react";
import { ArrowRight, Play, Pause, Trash2 } from "lucide-react";
import {
  covers,
  firstClip,
  checkTransition,
  replaceTransition,
  crossLevel,
  transitions,
} from "./fades";
import { end } from "./music";
import { timestamp } from "./timeScale";
import { moveClip } from "./tracks";
import { colors } from "./controls";

export function Crossfade({
  p,
  t,
  range,
  pos,
  original,
  apply,
  preview,
  pause,
  playing,
  before,
}) {
  const rate = p.bpm / p.base;
  const tracks = p.tracks.filter((x) => x.clips.length);
  const source =
    tracks.find((x) => x.id === (original?.from || t.id)) || tracks[0];
  const [from, F] = useState(source.id);
  const available = tracks.filter((x) => x.id !== source.id);
  const initial = range || [pos, pos + rate];
  const [to, T] = useState(
    original?.to ||
      available.find((x) => covers(x, ...initial))?.id ||
      available[0]?.id,
  );
  const [shape, H] = useState(original?.shape || "power");
  const [align, A] = useState(false);
  const [duration, D] = useState(
    original
      ? Math.round(((original.end - original.start) * 1000) / rate)
      : range
        ? Math.round(((range[1] - range[0]) * 1000) / rate)
        : Math.min(
            1000,
            Math.floor(((end(source) - firstClip(source)) * 1000) / rate),
          ),
  );
  const [seconds, S] = useState(
    +(
      (original?.start ??
        range?.[0] ??
        Math.max(
          firstClip(source),
          Math.min(pos, end(source) - (duration * rate) / 1000),
        )) / rate
    ).toFixed(6),
  );
  const a = tracks.find((x) => x.id === from),
    b = tracks.find((x) => x.id === to);
  const start = seconds * rate,
    stop = start + (Number(duration) * rate) / 1000;
  const f = { from, to, start, end: stop, shape };
  const delta = align ? start - firstClip(b) : 0;
  const shifted = delta
    ? {
        ...p,
        tracks: p.tracks.map((track) =>
          track !== b
            ? track
            : {
                ...track,
                clips: track.clips.map((c) => ({
                  ...c,
                  start: c.start + delta,
                })),
              },
        ),
      }
    : p;
  const error =
    seconds === "" ||
    duration === "" ||
    +duration < 1 ||
    !Number.isInteger(+duration)
      ? "Choose at least 1 ms in whole milliseconds."
      : from === to
        ? "Choose two different tracks."
        : align && transitions(p, b.id).some((x) => x !== original)
          ? "Moving this track would change another crossfade. Keep its timing instead."
          : checkTransition(shifted, f, original);
  const next = replaceTransition(shifted, original, f);
  const dropdown = (id, set, label, other) => (
    <label>
      {label}
      <select
        value={id}
        aria-label={label}
        onChange={(e) => {
          pause();
          set(e.target.value);
          A(false);
        }}
      >
        {tracks.map((x) => (
          <option key={x.id} value={x.id} disabled={x.id === other}>
            {x.name}
          </option>
        ))}
      </select>
    </label>
  );
  return (
    <>
      <div className="row cross-inputs">
        {dropdown(from, F, "Fade out", to)}
        <button
          title="Swap tracks"
          onClick={() => {
            pause();
            F(to);
            T(from);
            A(false);
          }}
        >
          ⇄
        </button>
        {dropdown(to, T, "Fade in", from)}
      </div>
      <div className="cross-graph">
        <svg
          width="100%"
          height="74"
          viewBox="0 0 400 74"
          preserveAspectRatio="none"
          aria-label="Volume during the transition"
        >
          {[a, b].map((x) => (
            <polyline
              key={x.id}
              fill="none"
              stroke={colors[x.color % colors.length]}
              strokeWidth="3"
              points={Array.from({ length: 101 }, (_, i) =>
                [
                  i * 4,
                  67 -
                    60 *
                      crossLevel({ from, shape, start: 0, end: 100 }, x.id, i),
                ].join(","),
              ).join(" ")}
            />
          ))}
        </svg>
        <div className="row">
          <b>{timestamp(start / rate)}</b>
          <span className="push">{duration} ms</span>
          <b className="push">{timestamp(stop / rate)}</b>
        </div>
      </div>
      <div className="row cross-inputs">
        <label>
          Start (seconds)
          <input
            type="number"
            step=".001"
            min="0"
            value={seconds}
            onChange={(e) => {
              pause();
              S(e.target.value);
            }}
          />
        </label>
        <label>
          Duration (ms)
          <input
            type="number"
            min="1"
            step="1"
            value={duration}
            onChange={(e) => {
              pause();
              D(e.target.value);
            }}
          />
        </label>
      </div>
      <p>
        <label>
          <input
            type="checkbox"
            checked={align}
            onChange={(e) => {
              pause();
              A(e.target.checked);
            }}
          />{" "}
          Move <b>{b.name}</b> to start here
        </label>
      </p>
      <select
        aria-label="Fade shape"
        value={shape}
        onChange={(e) => {
          pause();
          H(e.target.value);
        }}
      >
        <option value="power">Smooth blend · fuller in the middle</option>
        <option value="linear">Straight blend · softer in the middle</option>
      </select>
      <p className={error ? "warning" : ""}>
        {error ||
          "The first track goes quiet as the second takes over. The second stays quiet before the blend, and the first stays quiet after it."}
      </p>
      <div className="row wrap">
        {["Before", "After"].map((label, i) => (
          <button
            key={label}
            disabled={!!error}
            className={playing && before === !i ? "tint" : "outline"}
            onClick={() => preview(next, f, !i)}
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
            className="remove push"
            onClick={() => apply(replaceTransition(p, original), true)}
          >
            <Trash2 size={16} />
            Remove
          </button>
        )}
      </div>
      <button
        className="primary full"
        disabled={!!error}
        onClick={() => apply(next)}
      >
        {original ? "Save changes" : "Apply crossfade"}
      </button>
    </>
  );
}
export function MoveClip({ p, t, index, apply }) {
  const options = p.tracks.filter(
    (x) => x !== t && !compatibility(t, t.clips[index], x),
  );
  const [id, S] = useState(options[0]?.id);
  const [append, A] = useState(false);
  if (!options.length)
    return (
      <p>
        Add another{" "}
        {isAudio(t)
          ? channelName(clipChannels(t, t.clips[index])).toLowerCase()
          : "MIDI"}{" "}
        track to move this clip to.
      </p>
    );
  const dst = options.find((x) => x.id === id);
  const c = t.clips[index];
  const result = moveClip(
    p.tracks,
    t.id,
    index,
    id,
    append ? end(dst) : c.start,
  );
  return (
    <>
      <div className="row cross-inputs">
        <b className="cut">{c.label || t.name}</b>
        <ArrowRight />
        <select
          aria-label="Destination track"
          value={id}
          onChange={(e) => S(e.target.value)}
        >
          {options.map((x) => (
            <option key={x.id} value={x.id}>
              {x.name}
            </option>
          ))}
        </select>
      </div>
      <label className="row order">
        <input
          type="radio"
          name="at"
          checked={!append}
          onChange={() => A(false)}
        />
        Keep timing
      </label>
      <label className="row order">
        <input
          type="radio"
          name="at"
          checked={append}
          onChange={() => A(true)}
        />
        Place at the end
      </label>
      <p>
        {result.error ||
          "Only this clip moves. It will use the destination track’s settings."}
      </p>
      <button
        disabled={!!result.error}
        className="primary full"
        onClick={() => apply(result.tracks, id, result.index)}
      >
        Move clip
      </button>
    </>
  );
}
