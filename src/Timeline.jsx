import { clipEdge, clipPoints } from "./clips";
import React, { useRef, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  LocateFixed,
  Scan,
  ZoomIn,
  ZoomOut,
} from "lucide-react";
import { Slider } from "./controls";
import { clamp } from "./music";
import { timestamp, ruler, windowSpan, visiblePiece } from "./timeScale";
import { edgeLevel, firstClip, transitions, transitionLevel } from "./fades";
import { end } from "./music";

export function useTimeline({ pos, total, rate, range, playing, focus }) {
  const [zoom, Z] = useState(0),
    [offset, pan] = useState(0),
    [width, W] = useState(800);
  const ref = useRef();
  const span = windowSpan(total, rate, zoom),
    limit = Math.max(0, total - span),
    left = clamp(offset, 0, limit);
  const { ticks, tick } = ruler(left, span, rate, width);
  function changeZoom(v) {
    const newZoom = clamp(v, 0, 100);
    const center = range ? (range[0] + range[1]) / 2 : pos;
    const focus =
      center >= left - 1e-7 && center <= left + span + 1e-7
        ? center
        : left + span / 2;
    const size = windowSpan(total, rate, newZoom);
    pan(clamp(focus - size / 2, 0, total - size));
    Z(newZoom);
  }
  useEffect(() => {
    if (!focus) return;
    if (focus.fit) {
      Z(0);
      pan(0);
      return;
    }
    const size = clamp(
      Math.max(0.05, focus.duration * 1.6) * rate,
      0.01 * rate,
      total,
    );
    Z((100 * Math.log(size / total)) / Math.log((0.01 * rate) / total));
    pan(
      clamp(
        focus.edge + (focus.sign * focus.duration * rate) / 2 - size / 2,
        0,
        total - size,
      ),
    );
  }, [focus]);
  function slide(x) {
    pan(clamp(x, 0, limit));
  }
  useEffect(() => {
    const el = ref.current;
    const observer = new ResizeObserver(() => W(el.clientWidth));
    observer.observe(el);
    return () => observer.disconnect();
  }, []);
  useEffect(() => {
    if (playing && (pos < left || pos > left + span)) slide(pos - span * 0.15);
  }, [pos, playing]);
  function wheel(e) {
    const delta = e.deltaX || (e.shiftKey ? e.deltaY : 0);
    if (delta) slide(left + (span * delta) / width);
  }
  const zoomBar = (
    <div className="row push zoom">
      <button
        title="Zoom out"
        disabled={!zoom}
        onClick={() => changeZoom(zoom - 7)}
      >
        <ZoomOut size={17} />
      </button>
      <Slider
        label="Zoom"
        value={zoom}
        on={changeZoom}
        min={0}
        max={100}
        step={0.1}
      />
      <button
        title="Zoom in"
        disabled={zoom >= 100}
        onClick={() => changeZoom(zoom + 7)}
      >
        <ZoomIn size={17} />
      </button>
      <button title="Fit project" onClick={() => changeZoom(0)}>
        <Scan />
      </button>
    </div>
  );
  const navigator = zoom > 0 && (
    <div className="row navigation">
      <button title="Center on playhead" onClick={() => slide(pos - span / 2)}>
        <LocateFixed size={16} />
      </button>
      <span>{timestamp(left / rate)}</span>
      <button
        title="Pan left"
        onClick={() => slide(left - span * 0.7)}
        disabled={left <= 0}
      >
        <ChevronLeft />
      </button>
      <Slider
        label="Scroll timeline"
        value={left}
        min={0}
        max={limit}
        step={0.0001 * rate}
        on={slide}
      />
      <button
        title="Pan right"
        onClick={() => slide(left + span * 0.7)}
        disabled={left >= limit}
      >
        <ChevronRight />
      </button>
      <span>{timestamp((left + span) / rate)}</span>
      <b>
        {span / rate <= 1
          ? Math.round((span / rate) * 1000) + " ms"
          : +(span / rate).toFixed(2) + " s"}
      </b>
    </div>
  );
  return { ref, zoomBar, navigator, wheel, span, left, ticks, tick, width };
}

export function FadeOverlay({ p, t, left, span, selected, edit, patch, clip }) {
  const rate = p.bpm / p.base;
  const list = clip ? [] : transitions(p, t.id);
  const [drag, setDrag] = useState(null);
  const current =
    clip && drag
      ? { ...clip, [drag.key]: drag.duration, [drag.key + "Trim"]: 0 }
      : clip;
  const track = clip
    ? {
        ...t,
        clips: [current],
        fadeIn: clipEdge(current, "fadeIn", rate),
        fadeOut: clipEdge(current, "fadeOut", rate),
      }
    : drag
      ? { ...t, [drag.key]: drag.duration }
      : t;
  if (!track.clips.length) return null;
  const first = firstClip(track),
    last = end(track);
  const handles = [
    { key: "fadeIn", edge: first, sign: 1, name: "Fade in" },
    { key: "fadeOut", edge: last, sign: -1, name: "Fade out" },
  ];
  const x = (time) => ((time - left) / span) * 100;
  function down(e, h) {
    e.preventDefault();
    e.stopPropagation();
    const r = e.currentTarget.closest(".lane").getBoundingClientRect();
    let duration = track[h.key];
    function move(ev) {
      const at = left + ((ev.clientX - r.left) / r.width) * span;
      duration =
        clamp(
          Math.round((((at - h.edge) * h.sign) / rate) * 1000),
          0,
          Math.floor(((last - first) / rate) * 1000),
        ) / 1000;
      setDrag({ key: h.key, duration });
    }
    function finish(ev) {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", finish);
      window.removeEventListener("pointercancel", finish);
      if (ev.type === "pointerup" && duration !== track[h.key])
        patch({ [h.key]: duration }, track.id);
      setDrag(null);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", finish);
    window.addEventListener("pointercancel", finish);
  }
  const times = new Set([
    left,
    left + span,
    first,
    last,
    first + track.fadeIn * rate,
    last - track.fadeOut * rate,
  ]);
  if (track.fadeIn + track.fadeOut)
    times.add(
      first + ((last - first) * track.fadeIn) / (track.fadeIn + track.fadeOut),
    );
  for (const f of list)
    for (let i = 0; i <= 48; i++)
      times.add(f.start + ((f.end - f.start) * i) / 48);
  const points = [...times]
    .filter(
      (time) =>
        time >= Math.max(left, first) && time <= Math.min(last, left + span),
    )
    .sort((a, b) => a - b);
  const line = clip
    ? clipPoints(
        current,
        rate,
        Math.max(left, first),
        Math.min(left + span, last),
      )
        .map(([time, value]) => x(time) + "," + (91 - 82 * value))
        .join(" ")
    : points
        .map(
          (time) =>
            x(time) +
            "," +
            (91 -
              82 *
                edgeLevel(track, rate, time) *
                transitionLevel(list, t.id, time)),
        )
        .join(" ");
  return (
    <>
      {line &&
        !!(
          list.length ||
          track.fadeIn ||
          track.fadeOut ||
          (clip?.gain ?? 100) !== 100
        ) && (
          <svg
            className="fade-overlay"
            viewBox="0 0 100 100"
            preserveAspectRatio="none"
          >
            <polygon
              points={
                x(points[0]) + ",9 " + line + " " + x(points.at(-1)) + ",9"
              }
              fill="rgba(255,255,255,.65)"
            />
            <polyline
              points={line}
              fill="none"
              stroke="#173c45"
              strokeWidth="2"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
        )}
      {selected &&
        handles.map((h) => {
          const at = h.edge + h.sign * rate * track[h.key],
            pct = x(at);
          if (pct < -0.0001 || pct > 100.0001) return null;
          return (
            <div
              key={h.key}
              className={"fade-handle" + (clip ? " clip-handle" : "")}
              title={"Drag to change " + h.name.toLowerCase()}
              style={{
                left: "clamp(7px," + pct + "%,calc(100% - 7px))",
                top: clip
                  ? 91 - (82 * (current.gain ?? 100)) / 100 + "%"
                  : undefined,
              }}
              onPointerDown={(e) => down(e, h)}
            >
              {drag?.key === h.key && (
                <strong style={pct > 75 ? { right: 0 } : { left: 0 }}>
                  {Math.round(1000 * drag.duration)} ms
                </strong>
              )}
            </div>
          );
        })}
      {list.map((f) => {
        const piece = visiblePiece(f.start, f.end, left, span);
        if (!piece) return null;
        const name = p.tracks.find(
          (x) => x.id === (t.id === f.from ? f.to : f.from),
        )?.name;
        return (
          <button
            key={f.start}
            title={"Edit crossfade with " + name}
            className="cross-band"
            onPointerDown={(e) => e.stopPropagation()}
            onClick={() => edit(f)}
            style={piece.style}
          >
            <span className="cut">
              {t.id === f.from ? "↘ To " : "↗ From "}
              {name}
            </span>
          </button>
        );
      })}
    </>
  );
}
