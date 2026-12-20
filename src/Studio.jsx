import { moveClip } from "./tracks";
import {
  sliceClip,
  splitTrack,
  dropError,
  dropStart,
  channelName,
  isAudio,
} from "./clips";
import { useTimeline, FadeOverlay } from "./Timeline";
import { visiblePiece, timestamp } from "./timeScale";
import React, { useState, useRef, useEffect, memo } from "react";
import {
  MousePointer2,
  SquareDashed,
  Scissors,
  Trash2,
  Magnet,
  Volume1,
  Shuffle,
  ArrowDownUp,
  Ellipsis,
  PanelRightOpen,
  Plus,
} from "lucide-react";
import { Badge, Help, Slider, colors, spanLabel } from "./controls";
import { source } from "./audio";
import { length, clamp, transpose } from "./music";
const Clip = memo(function Clip({ t, p, c, offset, dur }) {
  const ref = useRef();
  useEffect(() => {
    const el = ref.current;
    let live = true;
    const rate = p.bpm / p.base;
    async function draw() {
      const w = (el.width = el.clientWidth * 2),
        h = (el.height = el.clientHeight * 2);
      const ctx = el.getContext("2d");
      ctx.fillStyle = colors[t.color % colors.length];
      if (t.kind === "keys" && !t.source) {
        const notes = t.notes.filter(
          (n) => n.at < offset + dur && n.at + n.dur > offset,
        );
        const ms = notes.map((n) => transpose(p, t, n.m)),
          low = Math.min(...ms),
          high = Math.max(...ms);
        notes.forEach((n, i) =>
          ctx.fillRect(
            ((n.at - offset) * w) / dur,
            h * 0.12 + ((high - ms[i]) * h * 0.72) / Math.max(1, high - low),
            Math.max(3, (n.dur * w) / dur - 3),
            Math.max(4, h * 0.055),
          ),
        );
        return;
      }
      const { b, pad } = await source(t, p, c);
      if (!live) return;
      const channels = Math.min(b.numberOfChannels, 2);
      for (let ch = 0; ch < channels; ch++) {
        const row = h / channels,
          top = ch * row;
        const a = b.getChannelData(ch),
          step = (b.sampleRate * dur) / rate / w,
          start = b.sampleRate * (pad + offset / rate);
        // At sample scale draw the signed waveform instead of a mirrored peak.
        if (step < 8) {
          ctx.beginPath();
          ctx.strokeStyle = ctx.fillStyle;
          ctx.lineWidth = 2;
          for (
            let j = Math.floor(start);
            j <= Math.ceil(start + w * step);
            j++
          ) {
            ctx.lineTo(
              (j - start) / step,
              top + row * (0.5 - 0.44 * (a[j] || 0)),
            );
          }
          ctx.stroke();
          continue;
        }
        const peaks = new Float32Array(w);
        for (let x = 0; x < w; x++) {
          for (let j = 0; j < step; j += Math.max(1, Math.floor(step / 140)))
            peaks[x] = Math.max(
              peaks[x],
              Math.abs(a[Math.floor(start + x * step + j)] || 0),
            );
        }
        const max = peaks.reduce((v, x) => Math.max(v, x), 0.001);
        peaks.forEach((v, x) => {
          const size = 1 + row * 0.88 * (v / max) ** 0.73;
          ctx.fillRect(x, top + (row - size) / 2, 1, size);
        });
      }
    }
    const ro = new ResizeObserver(() => draw().catch(() => {}));
    ro.observe(el);
    return () => {
      live = false;
      ro.disconnect();
    };
  }, [
    c,
    offset,
    dur,
    t.notes,
    t.color,
    p.bpm,
    p.shift,
    p.flip,
    p.root,
    p.minor,
  ]);
  return <canvas ref={ref} />;
});
export default function Studio({
  p,
  t,
  select,
  patch,
  patchClip,
  placeClip,
  notify,
  seek,
  pos,
  range,
  setRange,
  active,
  setActive,
  menu,
  add,
  show,
  hidden,
  tool,
  setTool: T,
  editDuck,
  reorder,
  playing,
  editCross,
  transfer,
  focus,
}) {
  const [moving, move] = useState(null),
    [drop, over] = useState(null),
    [snap, S] = useState(0.25),
    [drag, D] = useState(null);
  const rate = p.bpm / p.base,
    total = Math.max(10, length(p)),
    { ref, zoomBar, navigator, wheel, left, span, ticks, tick, width } =
      useTimeline({ pos, total, rate, range, playing, focus });
  const pct = (x) => (100 * x) / span + "%";
  const precise = span / rate <= 2;
  const currentSnap = precise && snap > 0 ? "ms" : String(snap);
  const step = currentSnap === "ms" ? rate / 1000 : (60 / p.base) * snap;
  function round(x) {
    return clamp(step ? Math.round(x / step) * step : x, 0, total);
  }
  function split(x = t, at = pos, index) {
    const result = splitTrack(x, at, rate, index);
    if (!result) return false;
    placeClip(
      p.tracks.map((track) => (track === x ? result.track : track)),
      x.id,
      result.index,
    );
    notify("Split into two clips · Click either side to adjust it");
    return true;
  }
  function remove() {
    const [a, b] = range || [];
    patch({
      clips: t.clips.flatMap((c, i) => {
        if (!range) return i === active ? [] : [c];
        const stop = c.start + c.dur;
        if (c.start >= b || stop <= a) return [c];
        return [
          ...(c.start < a ? [sliceClip(c, c.start, a, rate)] : []),
          ...(stop > b ? [sliceClip(c, b, stop, rate)] : []),
        ];
      }),
    });
    setActive(null);
    setRange(null);
  }
  function down(e, x, i) {
    if (e.button !== 0) return;
    const el = e.currentTarget.closest(".lane"),
      r = el.getBoundingClientRect();
    const scroll = el.closest(".scroll");
    const at = round(left + ((e.clientX - r.x) / r.width) * span);
    if (x) select(x.id);
    setRange(null);
    setActive(tool === 0 ? (i ?? null) : null);
    if (tool === 2 && x) {
      if (!split(x, at, i)) notify("Click inside a clip to split it.");
      seek(at);
      return;
    }
    const c = x?.clips[i],
      originX = e.clientX,
      originY = e.clientY;
    let current = null,
      frame,
      point;
    function locate(ev) {
      const target = document
        .elementFromPoint(ev.clientX, ev.clientY)
        ?.closest("[data-lane]")?.dataset.lane;
      const dst = p.tracks.find((v) => v.id === target);
      if (!dst || ev.clientX < r.left || ev.clientX > r.right)
        return { error: "Drop inside a track to move the clip." };
      const dx = ev.clientX - originX;
      const raw = c.start + (dx * span) / r.width;
      const dest =
        Math.abs(dx) <= 4
          ? c.start
          : dropStart(
              x,
              c,
              dst,
              round(raw),
              Math.max(step / 2, (4 * span) / r.width),
            );
      return {
        id: x.id,
        i,
        target,
        dest,
        c,
        error: dropError(x, c, dst, dest),
      };
    }
    function scrollEdge() {
      const bounds = scroll.getBoundingClientRect();
      const dir =
        point.clientY < bounds.top + 55
          ? -1
          : point.clientY > bounds.bottom - 22
            ? 1
            : 0;
      const old = scroll.scrollTop;
      if (dir && point.clientY > bounds.top && point.clientY < bounds.bottom)
        scroll.scrollTop += dir * 7;
      if (old !== scroll.scrollTop) {
        current = locate(point);
        D(current);
        frame = requestAnimationFrame(scrollEdge);
      }
    }
    function move(ev) {
      if (ev.pointerId !== e.pointerId) return;
      const z = round(left + ((ev.clientX - r.x) / r.width) * span);
      if (tool === 1)
        setRange(z === at ? null : [Math.min(z, at), Math.max(z, at)]);
      else if (
        c &&
        (current || Math.hypot(ev.clientX - originX, ev.clientY - originY) > 4)
      ) {
        point = ev;
        current = locate(ev);
        D(current);
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(scrollEdge);
      }
    }
    function finish(ev) {
      if (ev.pointerId !== e.pointerId) return;
      cancelAnimationFrame(frame);
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointercancel", finish);
      window.removeEventListener("pointerup", finish);
      D(null);
      if (ev.type === "pointercancel") return;
      if (current) {
        const drop = locate(ev);
        if (drop.error) return notify(drop.error);
        if (drop.dest === c.start && drop.target === x.id) return;
        const result = moveClip(p.tracks, x.id, i, drop.target, drop.dest);
        if (result.error) return notify(result.error);
        placeClip(result.tracks, drop.target, result.index);
      } else if (tool === 1) {
        const end = round(left + ((ev.clientX - r.x) / r.width) * span);
        setActive(null);
        setRange(at === end ? null : [Math.min(at, end), Math.max(at, end)]);
        seek(Math.min(at, end));
      } else seek(at);
    }
    window.addEventListener("pointermove", move);
    window.addEventListener("pointercancel", finish);
    window.addEventListener("pointerup", finish);
  }
  const preview =
    drag?.target && visiblePiece(drag.dest, drag.dest + drag.c.dur, left, span);
  const selection = range && visiblePiece(...range, left, span);
  const marker = (
    <>
      {pos >= left && pos <= left + span && (
        <div className="needle" style={{ left: pct(pos - left) }} />
      )}
      {selection && <div className="selection" style={selection.style} />}
    </>
  );
  return (
    <main className="card">
      <div className={"tools row " + (range ? "has-range" : "")}>
        {[MousePointer2, SquareDashed, Scissors].map((Icon, i) => (
          <button
            key={i}
            className={i === tool ? "tint" : ""}
            title={
              [
                "Select and move",
                "Select a range",
                "Split at playhead or click a clip",
              ][i]
            }
            onClick={() => {
              if (i === 2 && t) {
                if (split()) return;
                notify("Click where you want to split the clip.");
              }
              T(i);
            }}
          >
            <Icon />
          </button>
        ))}
        <button
          title="Delete selected audio"
          disabled={!t || (!range && active == null)}
          onClick={remove}
        >
          <Trash2 />
        </button>
        <Help>
          Drag track names up or down. Click a clip for its own volume and
          fades. Drag it vertically to keep its timing on a matching line. Zoom
          follows the playhead or selection. At two seconds or closer, beat
          snapping switches to milliseconds. Select a range for Auto duck,
          export or cutting. Scissors split at the playhead.
        </Help>
        {range && p.tracks.length > 1 && (
          <button className="tint duck-action" onClick={() => editDuck(t)}>
            <Volume1 size={16} /> Duck selection
          </button>
        )}
        {active != null && t?.clips[active] && p.tracks.length > 1 && (
          <button className="tint move-action" onClick={transfer}>
            <ArrowDownUp size={15} />
            Move clip
          </button>
        )}
        <i className="sep" />
        <Magnet size={17} color={snap ? "teal" : undefined} />
        <select
          aria-label="Snap to beat"
          title={
            precise
              ? "Close-up view uses milliseconds. Choose Snap off for free movement."
              : "Snap to a beat or millisecond"
          }
          value={currentSnap}
          onChange={(e) => S(e.target.value === "ms" ? "ms" : +e.target.value)}
        >
          <option value="0">Snap off</option>
          <option value="ms">1 ms</option>
          <option disabled={precise} value="0.25">
            1/4 beat
          </option>
          <option disabled={precise} value="0.5">
            1/2 beat
          </option>
          <option disabled={precise} value="1">
            1 beat
          </option>
        </select>
        {zoomBar}
        {hidden && t && (
          <button
            className="open-panel"
            title={active != null ? "Clip controls" : "Track controls"}
            onClick={show}
          >
            <PanelRightOpen />
          </button>
        )}
      </div>
      {range && (
        <div className="row range-actions">
          <span>
            {timestamp(range[0] / rate)} – {timestamp(range[1] / rate)}
          </span>
          <b>{Math.round(((range[1] - range[0]) / rate) * 1000)} ms</b>
          {p.tracks.length > 1 && (
            <button className="push tint" onClick={() => editCross()}>
              <Shuffle size={15} />
              Crossfade
            </button>
          )}
          <button title="Clear selection" onClick={() => setRange(null)}>
            ×
          </button>
        </div>
      )}
      <div className="scroll" onWheel={wheel}>
        <div
          className="strip"
          style={{
            "--tick": pct(tick),
            "--origin": ((-left % tick) / tick) * width * (tick / span) + "px",
          }}
        >
          <div className="track ruler">
            <div className="head row">
              Tracks <small>{p.tracks.length}</small>
            </div>
            <div ref={ref} className="lane" onPointerDown={(e) => down(e)}>
              {ticks.map(({ at, label }) => (
                <span key={at} style={{ left: pct(at - left) }}>
                  {label}
                </span>
              ))}
              {marker}
            </div>
          </div>
          {p.tracks.map((x, index) => (
            <div
              className={
                "track " +
                (x === t ? "selected" : "") +
                (drop === index
                  ? moving < index
                    ? " insert-after"
                    : " insert-before"
                  : "")
              }
              onDragOver={(e) => {
                if (moving !== null) {
                  e.preventDefault();
                  over(index);
                }
              }}
              onDrop={(e) => {
                if (moving !== null) {
                  e.preventDefault();
                  if (moving !== index) reorder(p.tracks[moving].id, index);
                  move(null);
                  over(null);
                }
              }}
              key={x.id}
              style={{ "--c": colors[x.color % colors.length] }}
            >
              <div
                className="head"
                onClick={() => {
                  select(x.id);
                  setActive(null);
                  show();
                }}
              >
                <div
                  className="row track-name"
                  draggable
                  title="Drag up or down to reorder"
                  onDragStart={(e) => {
                    e.dataTransfer.setData("text/plain", x.name);
                    e.dataTransfer.effectAllowed = "move";
                    move(index);
                  }}
                  onDragEnd={() => {
                    move(null);
                    over(null);
                  }}
                >
                  <Badge t={x} />
                  <b className="cut">{x.name}</b>
                  {isAudio(x) && (
                    <small className="channel-label">
                      {channelName(x.channels)}
                    </small>
                  )}
                  <button
                    className="push"
                    title={"Edit " + x.name}
                    onClick={(e) => {
                      e.stopPropagation();
                      select(x.id);
                      setActive(null);
                      menu();
                    }}
                  >
                    <Ellipsis />
                  </button>
                </div>
                <div className="row mix" onClick={(e) => e.stopPropagation()}>
                  {["mute", "solo"].map((k) => (
                    <button
                      title={k}
                      key={k}
                      className={x[k] ? "lit" : ""}
                      onClick={() => patch({ [k]: !x[k] }, x.id)}
                    >
                      {k[0].toUpperCase()}
                    </button>
                  ))}
                  <Slider
                    label={x.name + " volume"}
                    value={x.vol}
                    on={(vol) => patch({ vol }, x.id)}
                  />
                </div>
              </div>
              <div
                data-lane={x.id}
                className={
                  "lane" +
                  (drag?.target === x.id
                    ? drag.error
                      ? " blocked-lane"
                      : " available-lane"
                    : "")
                }
                onPointerDown={(e) => down(e, x)}
              >
                {preview && drag.target === x.id && (
                  <div
                    className={"clip-drop" + (drag.error ? " invalid" : "")}
                    style={preview.style}
                  >
                    <span>{drag.error || timestamp(drag.dest / rate)}</span>
                  </div>
                )}
                {x.clips.map((c, i) => {
                  const start = c.start;
                  const piece = visiblePiece(start, start + c.dur, left, span);
                  if (!piece) return null;
                  return (
                    <React.Fragment key={i}>
                      <div
                        className={
                          "clip " + (x === t && active === i ? "focus" : "")
                        }
                        style={{
                          ...piece.style,
                          opacity:
                            drag?.id === x.id && drag.i === i
                              ? 0.3
                              : x.mute
                                ? 0.4
                                : 1,
                        }}
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          down(e, x, i);
                        }}
                      >
                        <Clip
                          t={x}
                          p={p}
                          c={c}
                          offset={c.offset + piece.offset}
                          dur={piece.dur}
                        />
                        {c.label && (
                          <span className="clip-label cut" title={c.label}>
                            {c.label}
                          </span>
                        )}
                      </div>
                      <FadeOverlay
                        p={p}
                        t={x}
                        clip={c}
                        selected={
                          x === t && tool === 0 && active === i && !drag
                        }
                        patch={(values) => patchClip(i, values)}
                        left={left}
                        span={span}
                      />
                    </React.Fragment>
                  );
                })}
                <FadeOverlay
                  p={p}
                  t={x}
                  selected={x === t && tool === 0 && active == null && !drag}
                  edit={editCross}
                  patch={patch}
                  left={left}
                  span={span}
                />
                {x.sections.map((s, i) => {
                  const trigger = p.tracks.find((y) => y.id === s.duck);
                  const piece = visiblePiece(s.start, s.end, left, span);
                  if (!trigger || !piece) return null;
                  return (
                    <button
                      key={i}
                      className="duck-band"
                      title={
                        "Edit ducking · " +
                        trigger.name +
                        " · " +
                        spanLabel(s, rate)
                      }
                      style={piece.style}
                      onPointerDown={(e) => e.stopPropagation()}
                      onClick={() => editDuck(x, s)}
                    >
                      <Volume1 size={14} />
                      <span className="cut">{trigger.name}</span>
                    </button>
                  );
                })}
                {marker}
              </div>
            </div>
          ))}
          {!p.tracks.length && (
            <button className="tint empty" onClick={add}>
              <Plus />
              Add your first track
            </button>
          )}
        </div>
      </div>
      {navigator}
    </main>
  );
}
