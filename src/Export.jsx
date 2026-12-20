import React, { useState, useEffect, useRef } from "react";
import { Download, Tags } from "lucide-react";
import { isAudio } from "./clips";
import { length } from "./music";
import { audible, renderAudio } from "./audio";
import { download, midiFile } from "./files";
import { timestamp } from "./timeScale";
import { Help } from "./controls";
import { fields, encodeAudio, extensions, fileStem } from "./encoding";

export function Metadata({ p, save, cancel }) {
  const [draft, setDraft] = useState(p.metadata || {});
  return (
    <>
      <p>
        Music players can show these details when someone opens your MP3 or WAV.
        Leave any field blank to skip it. The title is separate from the file
        name.
      </p>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          const entries = fields
            .map(([key]) => [key, String(draft[key] ?? "").trim()])
            .filter(([, v]) => v);
          save(Object.fromEntries(entries));
        }}
      >
        <div className="tag-grid">
          {fields.map(([key, label]) => (
            <label key={key}>
              {label}
              <input
                value={draft[key] ?? ""}
                maxLength={key === "year" ? 4 : key === "comment" ? 1000 : 200}
                pattern={key === "year" ? "[0-9]{4}" : undefined}
                title={key === "year" ? "Enter a four-digit year" : undefined}
                placeholder={key === "year" ? "YYYY" : undefined}
                onChange={(e) => setDraft({ ...draft, [key]: e.target.value })}
              />
            </label>
          ))}
        </div>
        <p>Saved with this project. Some players only show a few WAV fields.</p>
        <div className="row">
          <button type="button" onClick={() => setDraft({})}>
            Clear all
          </button>
          <button type="button" className="push" onClick={cancel}>
            Cancel
          </button>
          <button className="primary" type="submit">
            Save metadata
          </button>
        </div>
      </form>
    </>
  );
}

const formatNotes = {
  MP3: "Smaller files for sharing. Higher quality keeps more detail.",
  WAV: "Uncompressed audio for editing or keeping a master copy.",
  MIDI: "Notes and lyrics for another editor. Recordings and effects stay here.",
};
function sizeLabel(bytes) {
  return bytes < 1e6
    ? Math.ceil(bytes / 1000) + " KB"
    : (bytes / 1e6).toFixed(1) + " MB";
}
export function ExportPanel({ p, range, close, error, editing, edit, save }) {
  const rate = p.bpm / p.base,
    total = length(p) / rate;
  const [format, F] = useState("WAV"),
    [name, setName] = useState(p.name || "Untitled"),
    [ids, I] = useState(audible(p).map((t) => t.id)),
    [a, A] = useState(range ? range[0] / rate : 0),
    [b, B] = useState(range ? range[1] / rate : total),
    [channels, C] = useState(2),
    [sampleRate, R] = useState(44100),
    [bitrate, K] = useState(192),
    [depth, D] = useState(16),
    [normalize, N] = useState(false),
    [include, T] = useState(true),
    [busy, S] = useState("");
  const canceled = useRef(false);
  useEffect(
    () => () => {
      canceled.current = true;
    },
    [],
  );
  if (editing)
    return (
      <Metadata
        p={p}
        cancel={close}
        save={(metadata) => {
          save(metadata);
          T(true);
        }}
      />
    );
  const audio = format !== "MIDI",
    mp3 = format === "MP3";
  const tracks = p.tracks.filter(
    (x) => x.clips.length && (audio || !isAudio(x)),
  );
  const chosen = tracks.filter((t) => ids.includes(t.id)).map((t) => t.id);
  const stem = fileStem(name),
    ext = "." + extensions[format];
  const count = Object.keys(p.metadata || {}).length;
  const seconds = b - a;
  const size =
    (seconds * (mp3 ? bitrate * 1000 : sampleRate * channels * depth)) / 8;
  const issue = !stem
    ? "Enter a file name."
    : !tracks.length
      ? "No compatible tracks to export."
      : !chosen.length
        ? "Select at least one track."
        : a === "" || b === "" || seconds <= 0 || a < 0 || b > total + 0.001
          ? "Choose a start and end within the project."
          : "";
  async function go() {
    S("Mixing…");
    try {
      let data;
      if (audio) {
        const mix = await renderAudio(
          p,
          a * rate,
          b * rate,
          chosen,
          channels,
          sampleRate,
        );
        if (canceled.current) return;
        data = await encodeAudio(
          mix,
          {
            format,
            depth,
            bitrate,
            normalize,
            metadata: include ? p.metadata : null,
          },
          (percent) => {
            if (canceled.current) throw Error("Canceled");
            S("Encoding " + format + " · " + percent + "%");
          },
        );
      } else data = midiFile(p, a * rate, b * rate, chosen);
      if (canceled.current) return;
      download(data, stem + ext);
      close();
    } catch (e) {
      if (!canceled.current) {
        error(e);
        S("");
      }
    }
  }
  return (
    <fieldset disabled={!!busy} className="export-form">
      <div className="export-name">
        <label>
          File name
          <div className="file-stem">
            <input
              aria-label="File name"
              value={name}
              maxLength={160}
              onChange={(e) => setName(e.target.value)}
              onBlur={() => setName(stem)}
            />
            <span>{ext}</span>
          </div>
        </label>
        <label>
          Format
          <select
            aria-label="Format"
            value={format}
            onChange={(e) => F(e.target.value)}
          >
            {Object.keys(extensions).map((f) => (
              <option key={f}>{f}</option>
            ))}
          </select>
        </label>
      </div>
      <p>{formatNotes[format]}</p>
      {audio && (
        <>
          <div className="export-settings">
            <div>
              Channels{" "}
              <Help>
                Stereo keeps sounds on the left and right. Mono combines both
                sides into one, useful for spoken voice.
              </Help>
              <select
                aria-label="Channels"
                value={channels}
                onChange={(e) => C(+e.target.value)}
              >
                <option value={2}>Stereo</option>
                <option value={1}>Mono</option>
              </select>
            </div>
            <div>
              Sample rate{" "}
              <Help deep="Hz counts sound measurements each second. Cadence prepares sources at 44,100 Hz. Exporting at a higher rate won’t recover missing detail.">
                Use 44,100 Hz for music or 48,000 Hz for video. Choose 32,000 Hz
                if a player needs it.
              </Help>
              <select
                aria-label="Sample rate"
                value={sampleRate}
                onChange={(e) => R(+e.target.value)}
              >
                {[32000, 44100, 48000].map((n) => (
                  <option key={n} value={n}>
                    {n.toLocaleString("en-US")} Hz
                  </option>
                ))}
              </select>
            </div>
            {mp3 ? (
              <div>
                MP3 quality{" "}
                <Help deep="kbps is the amount of data stored per second. At the same bitrate, mono and stereo files are about the same size.">
                  Try 96 for speech, 192 for everyday music, or 320 to keep the
                  most detail.
                </Help>
                <select
                  aria-label="MP3 quality"
                  value={bitrate}
                  onChange={(e) => K(+e.target.value)}
                >
                  {[96, 128, 160, 192, 256, 320].map((n) => (
                    <option key={n} value={n}>
                      {n} kbps
                    </option>
                  ))}
                </select>
              </div>
            ) : (
              <div>
                Bit depth{" "}
                <Help>
                  16-bit is great for listening. 24-bit keeps finer differences
                  in volume for further editing and uses more space.
                </Help>
                <select
                  aria-label="Bit depth"
                  value={depth}
                  onChange={(e) => D(+e.target.value)}
                >
                  <option value={16}>16-bit</option>
                  <option value={24}>24-bit</option>
                </select>
              </div>
            )}
          </div>
          <div className="row wrap export-options">
            <label>
              <input
                type="checkbox"
                checked={normalize}
                onChange={(e) => N(e.target.checked)}
              />
              Normalize volume
            </label>
            <Help deep="Peak normalization adjusts both sides by the same amount to put the loudest sample at −1 dB. It keeps the balance between tracks.">
              Turns the whole export up or down to leave a little room below
              distortion. Your project stays the same.
            </Help>
            <button className="outline push" onClick={edit}>
              <Tags />
              Edit metadata
            </button>
          </div>
          {count > 0 && (
            <label className="row tag-summary">
              <input
                type="checkbox"
                checked={include}
                onChange={(e) => T(e.target.checked)}
              />
              Include metadata{" "}
              <span className="cut">
                {[p.metadata.title, p.metadata.artist]
                  .filter(Boolean)
                  .join(" · ") || count + " fields"}
              </span>
            </label>
          )}
        </>
      )}
      <div className="export-selection">
        <div className="row">
          Include tracks{" "}
          <span className="push">
            {chosen.length} of {tracks.length}
          </span>
        </div>
        <div className="export-tracks">
          {tracks.map((t) => (
            <label key={t.id} className="row">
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
              <span className="cut" title={t.name}>
                {t.name}
              </span>
            </label>
          ))}
        </div>
        <div className="row export-range">
          <label>
            From (seconds)
            <input
              type="number"
              min="0"
              step=".001"
              value={a}
              onChange={(e) => A(e.target.value)}
            />
          </label>
          <label>
            To (seconds)
            <input
              type="number"
              min="0"
              step=".001"
              value={b}
              onChange={(e) => B(e.target.value)}
            />
          </label>
          <button
            onClick={() => {
              A(0);
              B(total);
            }}
          >
            Full length
          </button>
        </div>
      </div>
      <div className="row export-bottom">
        <span aria-live="polite">
          {issue || (
            <>
              {timestamp(seconds)} {audio && " · ≈ " + sizeLabel(size)}
            </>
          )}
        </span>
        <button
          className="primary push"
          onClick={go}
          disabled={!!issue || !!busy}
        >
          <Download />
          {busy || "Download " + format}
        </button>
      </div>
    </fieldset>
  );
}
