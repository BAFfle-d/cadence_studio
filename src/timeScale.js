export function timestamp(seconds, precise = true) {
  const ms = Math.round(Math.max(0, seconds) * 1000);
  const pad = (n) => String(n).padStart(2, "0");
  return (
    pad(Math.floor(ms / 60000)) +
    ":" +
    pad(Math.floor(ms / 1000) % 60) +
    (precise ? "." + String(ms % 1000).padStart(3, "0") : "")
  );
}
export function windowSpan(total, rate, zoom) {
  // Ten milliseconds at maximum, independent of recording length.
  return total * Math.pow((0.01 * rate) / total, zoom / 100);
}
export function ruler(left, span, rate, pixels) {
  const min =
    span /
    rate /
    Math.max(2, Math.floor(pixels / (span / rate < 12 ? 76 : 66)));
  const scale = 10 ** Math.floor(Math.log10(Math.max(0.001, min)));
  const step = [1, 2, 5, 10].find((x) => x * scale >= min - 1e-10) * scale;
  const first = Math.ceil(left / rate / step - 1e-8);
  const ticks = [];
  for (let i = first; i * step < (left + span) / rate - 1e-9; i++) {
    const sec = i * step;
    ticks.push({ at: sec * rate, label: timestamp(sec, step < 1) });
  }
  return { tick: step * rate, ticks };
}
export function visiblePiece(start, end, left, span) {
  const a = Math.max(left, start),
    b = Math.min(left + span, end);
  if (b <= a + 1e-10) return null;
  return {
    offset: a - start,
    dur: b - a,
    style: {
      left: (100 * (a - left)) / span + "%",
      width: (100 * (b - a)) / span + "%",
    },
  };
}
