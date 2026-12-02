// Splits one chapter recording into its cues, from a loudness envelope (RMS per short window).
// Pure, so it can be unit-tested; align-audio.mjs does the decoding.
//
// A chapter with N cues was generated with a pause between cues, so the N-1 longest silences are the
// cue boundaries. Choosing the longest (rather than "every silence over X ms") copes with voices
// that pause for breath: a breath is shorter than a between-cue pause.

/** Silent runs: [{ start, end }] in seconds, ignoring leading/trailing silence. */
export function silentRuns(rms, windowSec, opts = {}) {
  const peak = rms.reduce((m, v) => (v > m ? v : m), 0) || 1;
  const threshold = peak * (opts.relativeThreshold ?? 0.06);
  const minRun = opts.minSilenceSec ?? 0.25;
  const quiet = rms.map((v) => v < threshold);

  const first = quiet.indexOf(false);
  const last = quiet.lastIndexOf(false);
  if (first < 0) return { runs: [], soundStart: 0, soundEnd: 0 };

  const runs = [];
  let runStart = -1;
  for (let i = first; i <= last; i++) {
    if (quiet[i] && runStart < 0) runStart = i;
    if (!quiet[i] && runStart >= 0) {
      const len = (i - runStart) * windowSec;
      if (len >= minRun) runs.push({ start: runStart * windowSec, end: i * windowSec });
      runStart = -1;
    }
  }
  return { runs, soundStart: first * windowSec, soundEnd: (last + 1) * windowSec };
}

/**
 * Cue segments for one chapter: [{ start, end }] x cueCount, plus a confidence report.
 * `confidence` compares the shortest chosen gap with the longest gap left inside a cue: a clear
 * margin means the split is unambiguous; a small one means a human should listen.
 */
export function splitIntoCues(rms, windowSec, cueCount, opts = {}) {
  const { runs, soundStart, soundEnd } = silentRuns(rms, windowSec, opts);
  const lead = opts.leadSec ?? 0.12;
  const tail = opts.tailSec ?? 0.2;
  const len = (r) => r.end - r.start;

  if (cueCount < 1) return { ok: false, reason: 'no cues', segments: [] };
  if (runs.length < cueCount - 1) {
    return {
      ok: false,
      reason: `found ${runs.length} pauses but ${cueCount} cues need ${cueCount - 1}`,
      segments: [],
    };
  }

  const ranked = runs.slice().sort((a, b) => len(b) - len(a));
  const chosen = ranked.slice(0, cueCount - 1).sort((a, b) => a.start - b.start);
  const leftover = ranked.slice(cueCount - 1);

  const segments = [];
  let start = Math.max(0, soundStart - lead);
  for (const gap of chosen) {
    segments.push({ start: round(start), end: round(gap.start + tail) });
    start = Math.max(gap.start, gap.end - lead);
  }
  segments.push({ start: round(start), end: round(soundEnd + tail) });

  const shortestChosen = chosen.length ? Math.min(...chosen.map(len)) : Infinity;
  const longestLeft = leftover.length ? len(leftover[0]) : 0;
  return {
    ok: true,
    segments,
    confidence: {
      shortestBoundary: round(shortestChosen),
      longestInsideCue: round(longestLeft),
      clear: shortestChosen === Infinity || shortestChosen >= longestLeft * 1.3,
    },
  };
}

/** How long a line takes to say, in arbitrary units: letters and digits, plus a little per pause mark. */
export function spokenWeight(text) {
  const s = String(text || '');
  const letters = (s.match(/[A-Za-z0-9]/g) || []).length;
  const pauses = (s.match(/[.,:;!?—]/g) || []).length;
  return letters + pauses * 4;
}

/**
 * Split a chapter into cues using the cue texts. Every boundary must fall in a pause, but the
 * pauses between cues may be no longer than the pauses between sentences (ElevenLabs often ignores
 * <break> tags), so instead of "the longest pauses" this picks the set of pauses whose segment
 * lengths best match how long each line should take to say. Dynamic programming over pauses:
 * cost = Σ ((actual − expected) / expected)², with a small bonus for longer pauses.
 *
 * Returns segments plus each line's actual/expected ratio; ratios far from 1 mean "listen to this".
 */
export function alignToTexts(rms, windowSec, texts, opts = {}) {
  const n = texts.length;
  const { runs, soundStart, soundEnd } = silentRuns(rms, windowSec, opts);
  const lead = opts.leadSec ?? 0.12;
  const tail = opts.tailSec ?? 0.2;
  if (n < 1) return { ok: false, reason: 'no cues', segments: [] };
  if (runs.length < n - 1) {
    return { ok: false, reason: `found ${runs.length} pauses but ${n} lines need ${n - 1}`, segments: [] };
  }

  const weights = texts.map(spokenWeight);
  const totalW = weights.reduce((a, w) => a + w, 0) || 1;
  const total = soundEnd - soundStart;
  const expected = weights.map((w) => (w / totalW) * total);
  const mid = (r) => (r.start + r.end) / 2;
  const bonus = opts.gapBonus ?? 0.15;

  if (n === 1) {
    return finish([], 'single');
  }

  // dp[i][k]: best cost with boundary i (0-based, i < n-1) placed at pause k.
  const R = runs.length;
  const segCost = (from, to, i) => {
    const d = to - from;
    const e = Math.max(expected[i], 1);
    return ((d - e) / e) ** 2;
  };
  const dp = Array.from({ length: n - 1 }, () => new Array(R).fill(Infinity));
  const prev = Array.from({ length: n - 1 }, () => new Array(R).fill(-1));
  for (let k = 0; k < R; k++) {
    dp[0][k] = segCost(soundStart, mid(runs[k]), 0) - bonus * (runs[k].end - runs[k].start);
  }
  for (let i = 1; i < n - 1; i++) {
    for (let k = i; k < R; k++) {
      for (let j = i - 1; j < k; j++) {
        if (dp[i - 1][j] === Infinity) continue;
        const c = dp[i - 1][j] + segCost(mid(runs[j]), mid(runs[k]), i) - bonus * (runs[k].end - runs[k].start);
        if (c < dp[i][k]) { dp[i][k] = c; prev[i][k] = j; }
      }
    }
  }
  let best = Infinity;
  let at = -1;
  for (let k = n - 2; k < R; k++) {
    const c = dp[n - 2][k] + segCost(mid(runs[k]), soundEnd, n - 1);
    if (c < best) { best = c; at = k; }
  }
  const chosen = [];
  for (let i = n - 2; i >= 0; i--) { chosen.unshift(runs[at]); at = prev[i][at]; }
  return finish(chosen, 'aligned');

  function finish(gaps) {
    const segments = [];
    let start = Math.max(0, soundStart - lead);
    for (const gap of gaps) {
      segments.push({ start: round(start), end: round(gap.start + tail) });
      start = Math.max(gap.start, gap.end - lead);
    }
    segments.push({ start: round(start), end: round(soundEnd + tail) });
    const ratios = segments.map((s, i) => round((s.end - s.start) / Math.max(expected[i], 0.5)));
    return { ok: true, segments, ratios, clear: ratios.every((r) => r > 0.65 && r < 1.5) };
  }
}

function round(n) {
  return Math.round(n * 1000) / 1000;
}
