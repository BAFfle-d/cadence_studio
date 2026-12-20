import { isAudio, channelName } from "./clips.js";
import { Crossfade, MoveClip } from "./Crossfade";
import { timestamp } from "./timeScale";
import { Arrange, Combine, DuckEditor } from "./TrackTools";
import { moveTrack, removeTrack } from "./tracks";
import { detectorHz } from "./ducking";
import React, { useState, useEffect, useRef, useMemo } from "react";
import { createRoot } from "react-dom/client";
import { get, set } from "idb-keyval";
import {
  AudioLines,
  Music2,
  TextAlignStart,
  ChartNoAxesColumn,
  Undo2,
  Redo2,
  CircleHelp,
  Download,
  Plus,
  Upload,
  SkipBack,
  Play,
  Pause,
  Square,
  Repeat2,
  Volume2,
  ChevronDown,
  CloudCheck,
  X,
  Mic,
  Timer,
} from "lucide-react";
import {
  demo,
  empty,
  track,
  key,
  length,
  clamp,
  pitch,
  settings,
} from "./music";
import { mix, wav, audioTrack, audible, restoreChannels } from "./audio";
import { save, download, openProject, importMidi, midiFile } from "./files";
import {
  Help,
  clock,
  Effects,
  Slider,
  KeyPanel,
  Inspector,
  Field,
} from "./controls";
import Studio from "./Studio";
import { Score, Lyrics, Visualizer } from "./Views";
import "./style.css";
const tabs = {
  Studio: AudioLines,
  Score: Music2,
  Lyrics: TextAlignStart,
  Visualizer: ChartNoAxesColumn,
};
const backup = "cadence-rebuilt-v1";
function App({ initial }) {
  // The transport clock stays in original project seconds even when tempo changes.
  const [p, P] = useState(initial),
    [id, setId] = useState(p.tracks[0]?.id),
    [view, V] = useState("Studio"),
    [modal, M] = useState(""),
    [pos, position] = useState(p.name === "Morning Light" ? 8 : 0),
    [playing, run] = useState(false),
    [loop, repeat] = useState(false),
    [range, setRange] = useState(null),
    [tool, setTool] = useState(0),
    [editing, setEditing] = useState(null),
    [preview, setPreview] = useState(null),
    [crossDraft, setCrossDraft] = useState(null),
    [focus, setFocus] = useState(null),
    [active, setActive] = useState(null),
    [hidden, hide] = useState(innerWidth < 950),
    [status, msg] = useState(""),
    [saved, saving] = useState(false),
    [recording, record] = useState(false);
  const [draft, D] = useState(null),
    [before, B] = useState(false),
    [alone, A] = useState(false),
    [parts, setParts] = useState(
      p.tracks
        .filter((t) => t.notes.length && t.kind !== "drums")
        .slice(0, 1)
        .map((t) => t.id),
    ),
    [only, toggle] = useState(false),
    [revision, bump] = useState(0);
  useEffect(() => {
    const mobile = matchMedia("(max-width:950px)");
    const resize = () => hide(mobile.matches);
    mobile.addEventListener("change", resize);
    return () => mobile.removeEventListener("change", resize);
  }, []);
  const latest = useRef();
  latest.current = p;
  const history = useRef([]),
    future = useRef([]),
    engine = useRef(),
    time = useRef(pos),
    audio = useRef(),
    input = useRef(),
    mic = useRef(),
    timer = useRef(),
    start = useRef(),
    last = useRef({});
  const t = p.tracks.find((x) => x.id === id) || p.tracks[0],
    rate = p.bpm / p.base,
    total = length(p),
    until = preview?.[1] ?? (loop && range ? range[1] : total);
  const live = useMemo(
    () =>
      crossDraft && !before
        ? crossDraft
        : !draft || before
          ? p
          : {
              ...p,
              tracks: p.tracks.map((x) => (x.id === draft.id ? draft : x)),
            },
    [p, draft, before, crossDraft],
  );
  function notify(s) {
    msg(s);
    clearTimeout(timer.current);
    timer.current = setTimeout(() => msg(""), 3400);
  }
  function error(e) {
    console.error(e);
    notify(e.message || "Could not finish this action.");
  }
  function change(o, group) {
    const now = Date.now();
    if (!group || last.current.key !== group || now - last.current.at > 500)
      history.current = [...history.current.slice(-79), p];
    last.current = { key: group, at: now };
    future.current = [];
    const next = { ...p, ...o };
    if (o.tracks) {
      const ids = new Set(
        o.tracks.filter((x) => x.clips.length).map((x) => x.id),
      );
      next.crossfades = (next.crossfades || []).filter(
        (f) => ids.has(f.from) && ids.has(f.to),
      );
    }
    P(next);
  }
  function select(which) {
    if (which !== id) setActive(null);
    setId(which);
  }
  function patchClip(index, values) {
    if (!t.clips[index]) return;
    const next = { ...t.clips[index], ...values };
    for (const edge of ["fadeIn", "fadeOut"])
      if (edge in values) delete next[edge + "Trim"];
    const clips = t.clips.map((c, i) => (i === index ? next : c));
    change(
      { tracks: p.tracks.map((x) => (x === t ? { ...t, clips } : x)) },
      t.id + "-clip-" + index + "-" + Object.keys(values).join(),
    );
  }
  function placeClip(tracks, which, index) {
    change({ tracks });
    select(which);
    setActive(index);
    setRange(null);
    setTool(0);
  }
  function addLine(channels) {
    const name = channelName(channels) + " " + (p.tracks.length + 1);
    const line = { ...track(name, "audio", p.tracks.length % 6), channels };
    const tracks = [...p.tracks];
    tracks.splice(p.tracks.indexOf(t) + 1, 0, line);
    placeClip(tracks, line.id, null);
    close();
    V("Studio");
    notify(
      "Drag a " + channelName(channels).toLowerCase() + " clip onto " + name,
    );
  }
  function patch(o, which = t.id) {
    change(
      { tracks: p.tracks.map((x) => (x.id === which ? { ...x, ...o } : x)) },
      o.clips ? null : which + Object.keys(o).join(),
    );
  }
  function undo(redo = false) {
    const [a, b] = redo ? [future, history] : [history, future];
    if (!a.current.length) return;
    b.current.push(p);
    const restored = a.current.pop();
    const previous = restored.tracks.find((x) => x.id === t?.id)?.clips[active];
    const selected = t?.clips[active];
    if (
      !previous ||
      !selected ||
      previous.start !== selected.start ||
      previous.dur !== selected.dur ||
      previous.offset !== selected.offset ||
      previous.source !== selected.source
    )
      setActive(null);
    P(restored);
    notify(
      redo
        ? "Redid the last change"
        : "Undid the last change · Redo is available",
    );
    last.current = {};
    setRange(null);
  }
  function seek(v) {
    position((time.current = clamp(v, 0, total)));
    bump((x) => x + 1);
  }
  function play(v = time.current) {
    audio.current ??= new AudioContext();
    audio.current.resume();
    seek(
      v >= until || (loop && range && v < range[0])
        ? loop && range
          ? range[0]
          : 0
        : v,
    );
    run(true);
  }
  function transport() {
    playing ? run(false) : play();
  }
  function reorder(which, index) {
    change({ tracks: moveTrack(p.tracks, which, index) });
  }
  function editDuck(track, section = null) {
    if (!section && !range) {
      setTool(1);
      if (innerWidth <= 950) hide(true);
      notify(
        "Drag across the track you want to lower, then choose Duck selection.",
      );
      return;
    }
    select(track.id);
    run(false);
    setActive(null);
    setEditing(section);
    M("Auto duck section");
  }
  function editCross(f = null) {
    if (p.tracks.filter((x) => x.clips.length).length < 2) {
      notify("Add sound to two tracks to make a crossfade.");
      return;
    }
    run(false);
    setEditing(f);
    start.current = time.current;
    M("Crossfade");
  }
  function previewSection(track, section, original) {
    const from = Math.max(0, section.start - 0.5 * rate);
    const isCross = modal === "Crossfade";
    const limit = isCross && !original ? length(track) : total;
    setPreview([
      from,
      Math.min(limit, section.end + (isCross ? 1 : 0.5) * rate),
    ]);
    if (isCross) setCrossDraft(track);
    else D(track);
    B(original);
    audio.current ??= new AudioContext();
    audio.current.resume();
    seek(from);
    run(true);
  }
  function close() {
    if (modal === "Auto duck section" || modal === "Crossfade") {
      if (modal === "Crossfade") seek(start.current);
      setCrossDraft(null);
      run(false);
      setPreview(null);
      setEditing(null);
    }
    M("");
    D(null);
    B(false);
    A(false);
  }
  function open(next) {
    if (recording) {
      notify("Finish recording before opening another project.");
      return;
    }
    run(false);
    close();
    change(next);
    select(next.tracks[0]?.id);
    setParts(
      next.tracks
        .filter((x) => x.notes.length && x.kind !== "drums")
        .slice(0, 1)
        .map((x) => x.id),
    );
    setRange(null);
    setActive(null);
    position((time.current = 0));
    setTool(0);
    setFocus({ fit: true });
    V("Studio");
  }
  useEffect(() => {
    saving(false);
    const timeout = setTimeout(
      () =>
        set(backup, p)
          .then(() => saving(true))
          .catch(() =>
            notify(
              "Local save unavailable. Save a project copy from the title menu.",
            ),
          ),
      300,
    );
    return () => clearTimeout(timeout);
  }, [p]);
  useEffect(() => {
    if (!preview && time.current > total) seek(total);
    if (!playing) return;
    const ctx = audio.current,
      from = time.current;
    const ids =
      alone && draft
        ? [draft.id]
        : view === "Score" && only
          ? parts
          : audible(live).map((x) => x.id);
    if (!ids.length || until <= from) {
      run(false);
      notify("Choose a track with sound to play.");
      return;
    }
    let cancelled = false,
      frame;
    mix(ctx, live, from, until, ids)
      .then((handle) => {
        if (cancelled) {
          handle.stop();
          return;
        }
        engine.current = handle;
        function tick() {
          const v = from + Math.max(0, ctx.currentTime - handle.when) * rate;
          if (v >= until) {
            if (preview) {
              run(false);
              seek(preview[0]);
            } else if (loop) seek(range?.[0] || 0);
            else {
              run(false);
              seek(0);
            }
            return;
          }
          position((time.current = v));
          frame = requestAnimationFrame(tick);
        }
        tick();
      })
      .catch((e) => {
        if (!cancelled) {
          run(false);
          error(e);
        }
      });
    return () => {
      cancelled = true;
      cancelAnimationFrame(frame);
      engine.current?.stop();
      engine.current = null;
    };
  }, [playing, revision, live, loop, range, preview, view, parts, only, alone]);
  useEffect(() => {
    function keys(e) {
      if (e.key === "Escape") close();
      if (
        e.target.isContentEditable ||
        ["SELECT", "TEXTAREA"].includes(e.target.tagName) ||
        (e.target.tagName === "INPUT" &&
          !["number", "range"].includes(e.target.type))
      )
        return;
      if (e.code === "Space" && !e.repeat) {
        e.preventDefault();
        if (
          (modal === "Auto duck section" || modal === "Crossfade") &&
          !preview
        )
          return;
        transport();
      }
      if (
        (e.metaKey || e.ctrlKey) &&
        ["z", "y"].includes(e.key.toLowerCase()) &&
        !modal
      ) {
        e.preventDefault();
        undo(e.shiftKey || e.key.toLowerCase() === "y");
      }
    }
    window.addEventListener("keydown", keys);
    return () => window.removeEventListener("keydown", keys);
  });
  async function load(files) {
    if (!files.length) return;
    try {
      let q = p;
      for (const f of files) {
        if (/\.cadence$/i.test(f.name))
          q = await openProject(new Uint8Array(await f.arrayBuffer()));
        else if (/\.midi?$/i.test(f.name))
          q = { ...q, ...importMidi(new Uint8Array(await f.arrayBuffer()), q) };
        else
          q = {
            ...q,
            tracks: [
              ...q.tracks,
              await audioTrack(
                f,
                f.name.replace(/\.[^.]+$/, ""),
                0,
                q.bpm / q.base,
                q.tracks.length % 6,
              ),
            ],
          };
      }
      open(q);
      select(q.tracks[p.tracks.length]?.id || q.tracks[0]?.id);
      notify("Opened " + files[0].name);
    } catch (e) {
      error(e);
    }
  }
  async function capture() {
    if (mic.current) {
      if (mic.current.state === "recording") mic.current.stop();
      return;
    }
    let stream;
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      const rec = new MediaRecorder(stream),
        chunks = [],
        at = time.current;
      mic.current = rec;
      rec.ondataavailable = (e) => chunks.push(e.data);
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        record(false);
        mic.current = null;
        run(false);
        try {
          const x = await audioTrack(
            new Blob(chunks, { type: rec.mimeType }),
            "Recording " + (p.tracks.length + 1),
            at,
            rate,
            p.tracks.length % 6,
          );
          const current = latest.current;
          history.current = [...history.current.slice(-79), current];
          future.current = [];
          P({ ...current, tracks: [...current.tracks, x] });
          select(x.id);
          seek(at);
          V("Studio");
        } catch (e) {
          error(e);
        }
      };
      rec.start();
      record(true);
      close();
      if (total > at) play(at);
    } catch (e) {
      stream?.getTracks().forEach((t) => t.stop());
      mic.current = null;
      error(e);
    }
  }
  const desk = {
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
    tool,
    setTool,
    editDuck,
    reorder,
    playing,
    editCross,
    focus,
    transfer: () => M("Move clip"),
    active,
    setActive,
    hidden,
    menu: () => M("Edit track"),
    add: () => M("Add track"),
    show: () => hide(false),
  };
  const handle = engine.current;
  const meter =
    handle?.meters[t?.id]?.[
      Math.floor((audio.current.currentTime - handle.when) * detectorHz)
    ];
  return (
    <>
      <header>
        <div className="row brand">
          <svg width="33" height="36" viewBox="0 0 36 36">
            <path
              d="M4 16v6m7-12v17M18 5v26m7-21v15m7-11v6"
              stroke="#098875"
              strokeWidth="4.6"
              strokeLinecap="round"
            />
          </svg>
          Cadence
        </div>
        <i className="sep" />
        <button className="project" onClick={() => M("Project")}>
          <span className="cut">{p.name}</span>
          <ChevronDown size={15} />
        </button>
        {saved && (
          <CloudCheck
            className="saved"
            aria-label="Saved in this browser"
            size={18}
          />
        )}
        <nav className="row">
          {Object.entries(tabs).map(([name, Icon]) => (
            <button
              key={name}
              className={name === view ? "current" : ""}
              onClick={() => V(name)}
            >
              <Icon />
              {name}
            </button>
          ))}
        </nav>
        <div className="row actions">
          <button
            title="Undo"
            className="history"
            aria-keyshortcuts="Control+Z Meta+Z"
            disabled={!history.current.length}
            onClick={() => undo()}
          >
            <Undo2 />
            Undo
          </button>
          <button
            title="Redo"
            className="history"
            aria-keyshortcuts="Control+Shift+Z Meta+Shift+Z Control+Y"
            disabled={!future.current.length}
            onClick={() => undo(true)}
          >
            <Redo2 />
            Redo
          </button>
          <i className="sep" />
          <button title="Help" onClick={() => M("Getting started")}>
            <CircleHelp />
          </button>
          <button className="primary" onClick={() => M("Export")}>
            <Download />
            Export
          </button>
        </div>
      </header>
      <div className="transport">
        <button className="outline" onClick={desk.add}>
          <Plus />
          Add track
        </button>
        <button onClick={() => input.current.click()}>
          <Upload />
          Import
        </button>
        <input
          hidden
          ref={input}
          type="file"
          accept="audio/*,.mid,.midi,.cadence"
          multiple
          onChange={(e) => {
            load(Array.from(e.target.files));
            e.target.value = "";
          }}
        />
        <div className="row player">
          <button title="Back to start" onClick={() => seek(0)}>
            <SkipBack fill="currentColor" />
          </button>
          <button
            className="primary play"
            title={playing ? "Pause" : "Play"}
            onClick={transport}
          >
            {playing ? <Pause fill="white" /> : <Play fill="white" />}
          </button>
          <button
            title="Stop"
            onClick={() => {
              if (recording) capture();
              run(false);
              seek(0);
            }}
          >
            <Square size={16} fill="currentColor" />
          </button>
          {recording && <span className="recordlabel">Recording</span>}
          <button
            title={recording ? "Finish recording" : "Record"}
            onClick={capture}
          >
            <i className={recording ? "rec active" : "rec"} />
          </button>
          <button
            title="Loop"
            className={loop ? "tint" : ""}
            onClick={() => repeat(!loop)}
          >
            <Repeat2 />
          </button>
          <i className="sep" />
          <code>{timestamp(pos / rate)}</code>
          <span>/ &nbsp;{clock(total / rate)}</span>
          <Help>
            Space plays or pauses. Click the timeline to jump. Loop repeats your
            selection or the full song.
          </Help>
        </div>
        <div className="row actions">
          <button onClick={() => M("Tempo")}>
            <Timer />
            {+p.bpm.toFixed(1)} BPM
          </button>
          <i className="sep" />
          <button onClick={() => M("Change key")}>
            {key(p)}
            <ChevronDown size={15} />
          </button>
          <i className="sep" />
          <Volume2 />
          <Slider
            label="Master volume"
            value={p.master}
            on={(master) => change({ master }, "master")}
          />
        </div>
      </div>
      <div className="workspace">
        {view === "Studio" && (
          <>
            <Studio {...desk} />
            {!hidden && t && (
              <Inspector
                p={p}
                t={t}
                patch={patch}
                active={active}
                patchClip={patchClip}
                clearClip={() => setActive(null)}
                meter={meter}
                range={range}
                editDuck={editDuck}
                editCross={editCross}
                zoomFade={(edge, duration, sign) => {
                  run(false);
                  setRange(null);
                  setTool(0);
                  seek(edge + sign * duration * rate);
                  setFocus({ edge, duration, sign });
                  if (innerWidth <= 950) hide(true);
                }}
                close={() => hide(true)}
                effects={() => {
                  D(t);
                  start.current = t.clips.some(
                    (c) => pos >= c.start && pos < c.start + c.dur,
                  )
                    ? pos
                    : Math.min(...t.clips.map((c) => c.start), total);
                  M("Try effects");
                }}
              />
            )}
          </>
        )}
        {view === "Score" && (
          <Score
            {...desk}
            parts={parts}
            setParts={setParts}
            only={only}
            toggle={toggle}
            write={() => M("Write notes")}
          />
        )}
        {view === "Lyrics" && (
          <Lyrics {...desk} write={() => M("Write notes")} />
        )}
        {view === "Visualizer" && (
          <Visualizer
            {...desk}
            engine={engine}
            playing={playing}
            play={transport}
            loop={loop}
            repeat={() => repeat(!loop)}
          />
        )}
      </div>
      {modal && (
        <div
          className="shade"
          onMouseDown={(e) => {
            if (e.target === e.currentTarget) close();
          }}
        >
          <div className="dialog card" role="dialog" aria-label={modal}>
            <div className="row">
              <h2>{modal}</h2>
              <button className="push" title="Close" onClick={close}>
                <X />
              </button>
            </div>
            {modal === "Project" && (
              <>
                <input
                  aria-label="Project name"
                  value={p.name}
                  onChange={(e) => change({ name: e.target.value }, "name")}
                />
                <p>
                  Changes save in this browser. Download a copy with your
                  recordings to keep it safe.
                </p>
                <button
                  className="primary full"
                  onClick={() => save(p).catch(error)}
                >
                  Save project copy
                </button>
                <button
                  className="outline full"
                  onClick={() => input.current.click()}
                >
                  Open project
                </button>
                <button className="outline full" onClick={() => open(empty())}>
                  New blank project
                </button>
                <button className="outline full" onClick={() => open(demo())}>
                  Load Morning Light demo
                </button>
              </>
            )}
            {modal === "Tempo" && (
              <Tempo
                p={p}
                done={(bpm) => {
                  change({ bpm });
                  close();
                }}
              />
            )}
            {modal === "Change key" && (
              <KeyPanel
                p={p}
                apply={(q) => {
                  change(q);
                  close();
                  notify(
                    "Applied " +
                      key(q) +
                      (playing ? "" : " · Press play to listen"),
                  );
                }}
              />
            )}
            {modal === "Crossfade" && (
              <Crossfade
                p={p}
                t={t}
                pos={pos}
                range={range}
                original={editing}
                pause={() => run(false)}
                playing={playing}
                preview={previewSection}
                before={before}
                apply={(next, removed) => {
                  change(next);
                  close();
                  setRange(null);
                  setActive(null);
                  notify(
                    removed
                      ? "Crossfade removed"
                      : "Crossfade applied · Click the blend to edit it",
                  );
                }}
              />
            )}
            {modal === "Move clip" && (
              <MoveClip
                p={p}
                t={t}
                index={active}
                apply={(tracks, id, index) => {
                  placeClip(tracks, id, index);
                  close();
                  notify("Moved one clip · Undo to move it back");
                }}
              />
            )}
            {modal === "Auto duck section" && (
              <DuckEditor
                p={p}
                t={t}
                range={range}
                original={editing}
                preview={previewSection}
                playing={playing}
                before={before}
                pause={() => run(false)}
                apply={(updated, removed) => {
                  change({
                    tracks: p.tracks.map((x) =>
                      x.id === updated.id ? updated : x,
                    ),
                  });
                  close();
                  setRange(null);
                  setActive(null);
                  notify(
                    removed
                      ? "Section removed"
                      : "Auto duck saved on " + updated.name,
                  );
                }}
              />
            )}
            {draft && modal === "Try effects" && (
              <Effects
                draft={draft}
                setDraft={(x) => {
                  D(x);
                  B(false);
                }}
                before={before}
                compare={(v) => {
                  B(v);
                  play(start.current);
                }}
                alone={alone}
                solo={A}
                play={() => play(start.current)}
                apply={() => {
                  patch(draft);
                  close();
                }}
              />
            )}
            {modal === "Add track" && (
              <>
                <p>Start with an empty line for clips you want to move.</p>
                <div className="row empty-lines">
                  {[1, 2].map((n) => (
                    <button
                      key={n}
                      className="outline"
                      onClick={() => addLine(n)}
                    >
                      <Plus size={15} />
                      Empty {channelName(n).toLowerCase()}
                    </button>
                  ))}
                </div>
                <button
                  className="outline full"
                  onClick={() => input.current.click()}
                >
                  <Upload />
                  Import audio or MIDI
                </button>
                <button className="outline full" onClick={capture}>
                  <Mic />
                  Record from microphone
                </button>
                <button
                  className="outline full"
                  onClick={() => M("Write notes")}
                >
                  <Music2 />
                  Write notes
                </button>
              </>
            )}
            {modal === "Combine tracks" && t && (
              <Combine
                t={t}
                p={p}
                done={(tracks) => {
                  change({ tracks });
                  setParts([
                    ...new Set(
                      parts.map((id) =>
                        tracks.some((x) => x.id === id) ? id : t.id,
                      ),
                    ),
                  ]);
                  setRange(null);
                  setActive(null);
                  close();
                  notify("Combined onto " + t.name + " · Undo to separate");
                }}
              />
            )}
            {modal === "Edit track" && t && (
              <>
                <input
                  aria-label="Track name"
                  value={t.name}
                  onChange={(e) => patch({ name: e.target.value })}
                />
                <Arrange
                  p={p}
                  t={t}
                  move={reorder}
                  open={() => M("Combine tracks")}
                />
                <button
                  className="outline full"
                  onClick={() => {
                    change({
                      tracks: [
                        ...p.tracks,
                        {
                          ...t,
                          id: crypto.randomUUID(),
                          name: t.name + " copy",
                        },
                      ],
                    });
                    close();
                  }}
                >
                  Duplicate track
                </button>
                <button
                  className="outline full"
                  onClick={() => {
                    change({
                      tracks: removeTrack(p.tracks, t.id),
                    });
                    close();
                    setRange(null);
                    setParts(parts.filter((i) => i !== t.id));
                    setActive(null);
                  }}
                >
                  Remove track
                </button>
              </>
            )}
            {modal === "Export" && (
              <ExportPanel {...desk} close={close} error={error} />
            )}
            {modal === "Write notes" && (
              <Write
                p={p}
                pos={pos}
                done={(x) => {
                  change({ tracks: [...p.tracks, x] });
                  select(x.id);
                  setParts([...parts, x.id]);
                  V("Score");
                  close();
                }}
              />
            )}
            {modal === "Getting started" && (
              <>
                <h3>Start with a sound</h3>
                <p>
                  Press Space to hear Morning Light. Open the song title to
                  start fresh or download a backup. Import lets you bring in
                  sound files, MIDI notes or saved projects.
                </p>
                <h3>Shape your mix</h3>
                <p>
                  M silences a track. S plays it alone. Click a track name to
                  adjust its sound. Try effects lets you hear the same passage
                  before and after a change.
                </p>
                <h3>Make room for speech</h3>
                <p>
                  Choose the dotted rectangle and drag over the music. Click
                  Duck selection, choose a voice and compare Before and After.
                  Repeat for each intro. Click a dark green strip to make
                  changes.
                </p>
                <h3>Edit a single clip</h3>
                <p>
                  Set the playhead, then click the scissors. Click either half
                  to change its volume or fades. Drag it to a gap on a matching
                  track. Click the track name to return to the shared controls.
                </p>
                <h3>Organize your tracks</h3>
                <p>
                  Drag track names up or down. The three dots next to a name
                  also let you move tracks or combine several recordings onto
                  one line.
                </p>
                <h3>Blend two tracks</h3>
                <p>
                  Select the overlap on the outgoing track and choose Crossfade.
                  Preview both versions or move the second track to start at the
                  blend. Zoom beside Fade in or Fade out to see the edge in
                  milliseconds. Drag the white handles to set a fade.
                </p>
                <h3>Take a section</h3>
                <p>
                  Choose the dotted rectangle, drag across the timeline and
                  choose Export. Pick just the tracks you want. Use Ctrl or ⌘ +
                  Z to undo edits. Add Shift to redo, or use Ctrl + Y. The Undo
                  and Redo buttons are at the top.
                </p>
                <p>Look for the little ⓘ icons for tips as you work.</p>
              </>
            )}
          </div>
        </div>
      )}
      {status && <div role="status">{status}</div>}
    </>
  );
}
function Tempo({ p, done }) {
  const [v, S] = useState(p.bpm);
  return (
    <>
      <Field
        label="Speed"
        unit=" BPM"
        value={v}
        min={Math.round(p.base * 0.5)}
        max={Math.round(p.base * 2)}
        on={S}
        help="Beats per minute. Higher numbers make the music faster while keeping notes at the same pitch."
      />
      <p>Large changes can make recordings sound less natural.</p>
      <button onClick={() => S(p.base)}>Reset to original</button>
      <button className="primary full" onClick={() => done(v)}>
        Apply now
      </button>
    </>
  );
}
function Write({ p, pos, done }) {
  const [notes, S] = useState([]),
    [m, N] = useState(60),
    [d, D] = useState(1),
    [word, W] = useState(""),
    [chord, C] = useState(false);
  const beat = 60 / p.base,
    end = notes.reduce((a, n) => Math.max(a, n.at + n.dur), 0);
  return (
    <>
      <p>Start a new piano part at the playhead.</p>
      <div className="row">
        <select value={m} onChange={(e) => N(+e.target.value)}>
          {Array.from({ length: 61 }, (_, i) => (
            <option key={i} value={i + 36}>
              {pitch(i + 36)}
            </option>
          ))}
        </select>
        <select value={d} onChange={(e) => D(+e.target.value)}>
          {[0.25, 0.5, 1, 2, 3, 4].map((n) => (
            <option key={n} value={n}>
              {n} beat{n === 1 ? "" : "s"}
            </option>
          ))}
        </select>
        <input
          placeholder="Lyric"
          value={word}
          onChange={(e) => W(e.target.value)}
        />
      </div>
      <p>
        <label>
          <input type="checkbox" checked={chord} onChange={() => C(!chord)} />{" "}
          Play alongside the last note
        </label>
      </p>
      <button
        className="outline"
        onClick={() => {
          S([
            ...notes,
            {
              m,
              dur: d * beat,
              at: chord && notes.length ? notes.at(-1).at : end,
              v: 0.75,
              word,
            },
          ]);
          W("");
        }}
      >
        Add note
      </button>
      <button onClick={() => S(notes.slice(0, -1))}>Undo note</button>
      <p>{notes.map((n) => pitch(n.m)).join(" · ")}</p>
      <button
        className="primary full"
        disabled={!notes.length}
        onClick={() =>
          done({
            ...track("Piano", "keys", 4),
            notes,
            clips: [{ start: pos, dur: end, offset: 0 }],
          })
        }
      >
        Add piano track
      </button>
    </>
  );
}
function ExportPanel({ p, range, close, error }) {
  const rate = p.bpm / p.base,
    total = length(p) / rate;
  const [format, F] = useState("WAV"),
    [ids, I] = useState(audible(p).map((t) => t.id)),
    [a, A] = useState(range ? range[0] / rate : 0),
    [b, B] = useState(range ? range[1] / rate : total),
    [busy, S] = useState(false);
  const tracks = p.tracks.filter((x) => format === "WAV" || !isAudio(x));
  async function go() {
    S(true);
    try {
      const data =
        format === "WAV"
          ? await wav(p, a * rate, b * rate, ids)
          : midiFile(p, a * rate, b * rate, ids);
      download(data, p.name + (format === "WAV" ? ".wav" : ".mid"));
      close();
    } catch (e) {
      error(e);
      S(false);
    }
  }
  return (
    <>
      <p>
        WAV saves the sound you hear. MIDI saves instrument notes and lyrics for
        another editor.
      </p>
      <select value={format} onChange={(e) => F(e.target.value)}>
        <option>WAV</option>
        <option>MIDI</option>
      </select>
      <h3>Include tracks</h3>
      {tracks.map((t) => (
        <p key={t.id}>
          <label>
            <input
              type="checkbox"
              checked={ids.includes(t.id)}
              onChange={(e) =>
                I(
                  e.target.checked
                    ? [...ids, t.id]
                    : ids.filter((i) => i !== t.id),
                )
              }
            />
            {t.name}
          </label>
        </p>
      ))}
      {!tracks.length && <p>No compatible tracks to export.</p>}
      <div className="row">
        From{" "}
        <input
          type="number"
          step=".1"
          value={a}
          onChange={(e) => A(+e.target.value)}
        />
        to
        <input
          type="number"
          step=".1"
          value={b}
          onChange={(e) => B(+e.target.value)}
        />
        seconds
      </div>
      <button
        className="primary full"
        disabled={
          busy ||
          !tracks.some((x) => ids.includes(x.id)) ||
          b <= a ||
          a < 0 ||
          b > total + 0.001
        }
        onClick={go}
      >
        {busy ? "Mixing…" : "Download " + format}
      </button>
    </>
  );
}
async function boot() {
  let initial;
  try {
    initial = (await get(backup)) || (await get("cadence-v1"));
  } catch {}
  if (initial?.tracks)
    initial.tracks = initial.tracks.map((t) => ({
      ...settings,
      notes: [],
      ...t,
    }));
  if (initial?.tracks) await restoreChannels(initial);
  createRoot(document.getElementById("root")).render(
    <App initial={initial || demo()} />,
  );
}
boot();
