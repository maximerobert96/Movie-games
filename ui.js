// Terminal rendering for the movie timeline game. Pure string builders: every
// function returns a string and touches neither the terminal nor the network.
//
// The timeline is vertical, one numbered divider per insertion slot:
//
//   1  ────────────────────────────────────
//      2001   Harry Potter and the Sorcerer's Stone
//   2  ────────────────────────────────────
//      2004   Spider-Man 2
//   3  ────────────────────────────────────
//
// Widths are clamped to 40..100 columns. The caller passes the width in,
// usually process.stdout.columns || 80.

const { findCorrectSlot } = require("./game.js");

const MIN_WIDTH = 40;
const MAX_WIDTH = 100;

const SLOT_WIDTH = 3;
const SLOT_GAP = 2;
const INDENT = SLOT_WIDTH + SLOT_GAP; // 5
const YEAR_WIDTH = 4;
const TITLE_GAP = 3;
const TITLE_COLUMN = INDENT + YEAR_WIDTH + TITLE_GAP; // 12

const RULE_MIN = 10;
const RULE_MAX = 40;

const PROSE_INDENT = "  ";

function normalizeWidth(width) {
  const value = Number.isInteger(width) ? width : 80;
  return Math.min(MAX_WIDTH, Math.max(MIN_WIDTH, value));
}

// Greedy word wrap. Words longer than `width` are left on their own line and
// the terminal will hard-wrap them.
function wrapText(text, width) {
  const words = text.split(/\s+/).filter(Boolean);
  const lines = [];
  let line = "";

  for (const word of words) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);

  return lines;
}

function renderEntry(movie, width, highlightId) {
  const year = String(movie.year).padStart(YEAR_WIDTH);
  const title = movie.title || "(untitled)";
  const titleWidth = Math.max(10, width - TITLE_COLUMN);
  const titleLines = wrapText(title, titleWidth);

  const prefix = `${" ".repeat(INDENT)}${year}${" ".repeat(TITLE_GAP)}`;
  const continuation = " ".repeat(TITLE_COLUMN);
  const lines = titleLines.map(
    (line, index) => `${index === 0 ? prefix : continuation}${line}`
  );

  if (highlightId !== null && movie.id === highlightId && lines.length > 0) {
    lines[lines.length - 1] += "  <- new";
  }

  return lines;
}

// Renders the timeline with one numbered divider per insertion slot, so a
// timeline of n cards shows slots 1..n+1. Passing highlightId marks that card
// as the one just added.
function renderTimeline({ timeline, width, highlightId = null }) {
  const w = normalizeWidth(width);
  const ruleLength = Math.min(RULE_MAX, Math.max(RULE_MIN, w - INDENT));
  const rule = "─".repeat(ruleLength);
  const lines = [];

  for (let slot = 1; slot <= timeline.length + 1; slot++) {
    lines.push(`${String(slot).padStart(SLOT_WIDTH)}${" ".repeat(SLOT_GAP)}${rule}`);
    if (slot <= timeline.length) {
      lines.push(...renderEntry(timeline[slot - 1], w, highlightId));
    }
  }

  return lines.join("\n");
}

// The turn view: plot summary first, title and year withheld, then the
// timeline and the input prompt. The returned string ends on the prompt line
// (no trailing newline) so it can be handed straight to readline.question.
function renderRound({ movie, timeline, width, round, score, streak }) {
  const w = normalizeWidth(width);
  const lines = [];

  const header = [
    Number.isInteger(round) ? `Round ${round}` : null,
    Number.isInteger(score) ? `Score ${score}` : null,
    Number.isInteger(streak) ? `Streak ${streak}` : null,
  ].filter(Boolean);
  if (header.length > 0) {
    lines.push(header.join("   "));
    lines.push("");
  }

  lines.push("Plot summary");
  lines.push("");
  const proseWidth = w - PROSE_INDENT.length;
  const overview = wrapText(movie.overview || "(no overview available)", proseWidth);
  for (const line of overview) {
    lines.push(`${PROSE_INDENT}${line}`);
  }
  lines.push("");
  lines.push("Where does it belong on your timeline?");
  lines.push("");
  lines.push(renderTimeline({ timeline, width: w }));
  lines.push("");
  lines.push(`Your guess (1-${timeline.length + 1}) or "q" to quit: `);

  return lines.join("\n");
}

function describePlacement(timeline, movie, width) {
  if (timeline.some((card) => card.year === movie.year)) {
    return wrapText(`It belongs with the other ${movie.year} movies.`, width);
  }

  const index = findCorrectSlot(timeline, movie) - 1;
  const before = timeline[index - 1];
  const after = timeline[index];

  let text;
  if (before && after) {
    text = `It belongs between "${before.title}" (${before.year}) and "${after.title}" (${after.year}).`;
  } else if (before) {
    text = `It belongs after "${before.title}" (${before.year}).`;
  } else if (after) {
    text = `It belongs before "${after.title}" (${after.year}).`;
  } else {
    text = "It belongs at the start of your timeline.";
  }

  return wrapText(text, width);
}

// The outcome view. On a correct guess pass the timeline *after* insertion so
// the new card can be marked; on a wrong guess pass the unchanged timeline.
function renderResult({ correct, movie, timeline, width }) {
  const w = normalizeWidth(width);
  const lines = [];

  if (correct) {
    lines.push(`Correct!  ${movie.title} (${movie.year})`);
    lines.push("");
    lines.push(renderTimeline({ timeline, width: w, highlightId: movie.id }));
  } else {
    lines.push(`Not quite.  ${movie.title} (${movie.year})`);
    lines.push("");
    const placement = describePlacement(timeline, movie, w - PROSE_INDENT.length);
    for (const line of placement) {
      lines.push(`${PROSE_INDENT}${line}`);
    }
    lines.push("");
    lines.push("The card is discarded.");
  }

  return lines.join("\n");
}

// --- Demo CLI --------------------------------------------------------------

const DEMO_TIMELINE = [
  { id: 1, title: "Harry Potter and the Sorcerer's Stone", year: 2001, overview: "" },
  { id: 2, title: "Kill Bill: Vol. 1", year: 2003, overview: "" },
  { id: 3, title: "Spider-Man 2", year: 2004, overview: "" },
  { id: 4, title: "Casino Royale", year: 2006, overview: "" },
];

const DEMO_MOVIE = {
  id: 5,
  title: "The Dark Knight",
  year: 2008,
  overview:
    "When a new criminal mastermind starts a campaign of chaos in Gotham, Batman, Gordon and Dent must work together to stop him before the city tears itself apart.",
};

const DEMO_LONG_TITLE = {
  id: 6,
  title: "Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb",
  year: 1964,
  overview:
    "A delusional general orders a nuclear first strike on the Soviet Union, and the men in the war room have to talk the world back from the brink.",
};

function demo() {
  const width = process.stdout.columns || 80;

  function section(title) {
    console.log(`\n${"=".repeat(width)}\n${title}\n${"=".repeat(width)}\n`);
  }

  section(`Round view (width ${width})`);
  console.log(
    renderRound({
      movie: DEMO_MOVIE,
      timeline: DEMO_TIMELINE,
      width,
      round: 3,
      score: 2,
      streak: 1,
    })
  );

  section("Correct guess (card added, marked <- new)");
  console.log(
    renderResult({
      correct: true,
      movie: DEMO_MOVIE,
      timeline: [...DEMO_TIMELINE, DEMO_MOVIE],
      width,
    })
  );

  section("Wrong guess (2008 goes at the end)");
  console.log(
    renderResult({ correct: false, movie: DEMO_MOVIE, timeline: DEMO_TIMELINE, width })
  );

  section("Wrong guess (year already on the timeline)");
  console.log(
    renderResult({
      correct: false,
      movie: { ...DEMO_MOVIE, id: 7, title: "The Bourne Supremacy", year: 2004 },
      timeline: DEMO_TIMELINE,
      width,
    })
  );

  section("Narrow terminal (width 48), long title");
  console.log(
    renderRound({
      movie: DEMO_LONG_TITLE,
      timeline: DEMO_TIMELINE,
      width: 48,
      round: 9,
      score: 5,
      streak: 0,
    })
  );
}

if (require.main === module) {
  demo();
}

module.exports = {
  renderTimeline,
  renderRound,
  renderResult,
};
