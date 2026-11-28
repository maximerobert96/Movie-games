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
// During a contest, slots already guessed this turn lose their number and get a
// label instead:
//
//   1  ────────────────────────────────────
//      2001   Harry Potter and the Sorcerer's Stone
//  --  ──────────────────────  guessed by Steve
//      2004   Spider-Man 2
//   3  ────────────────────────────────────
//
// Widths are clamped to 40..100 columns. The caller passes the width in,
// usually process.stdout.columns || 80.

const { findCorrectSlot } = require("./game.js");
const {
  addContest,
  beginTurn,
  createMatch,
  resolveTurn,
  setPlacement,
  setTitleGuess,
  standings,
} = require("./match.js");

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

function countLabel(count, singular) {
  return `${count} ${count === 1 ? singular : `${singular}s`}`;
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

function renderTakenDivider(label, width, ruleLength) {
  const marker = "--".padStart(SLOT_WIDTH);
  const maxLabel = Math.max(6, width - INDENT - 2 - 4);
  const shown =
    label.length > maxLabel ? `${label.slice(0, maxLabel - 1)}…` : label;
  const takenRule = Math.max(
    4,
    Math.min(ruleLength, width - INDENT - 2 - shown.length)
  );

  return `${marker}${" ".repeat(SLOT_GAP)}${"─".repeat(takenRule)}  ${shown}`;
}

// Renders the timeline with one numbered divider per insertion slot, so a
// timeline of n cards shows slots 1..n+1. Passing highlightId marks that card
// as the one just added; takenSlots ({ [slot]: label }) replaces a divider's
// number with the label of whoever already guessed there.
function renderTimeline({ timeline, width, highlightId = null, takenSlots = {} }) {
  const w = normalizeWidth(width);
  const ruleLength = Math.min(RULE_MAX, Math.max(RULE_MIN, w - INDENT));
  const rule = "─".repeat(ruleLength);
  const lines = [];

  for (let slot = 1; slot <= timeline.length + 1; slot++) {
    const takenLabel = takenSlots[slot];
    if (takenLabel !== undefined) {
      lines.push(renderTakenDivider(String(takenLabel), w, ruleLength));
    } else {
      lines.push(`${String(slot).padStart(SLOT_WIDTH)}${" ".repeat(SLOT_GAP)}${rule}`);
    }

    if (slot <= timeline.length) {
      lines.push(...renderEntry(timeline[slot - 1], w, highlightId));
    }
  }

  return lines.join("\n");
}

function renderPlot(movie, width) {
  const w = normalizeWidth(width);
  const proseWidth = w - PROSE_INDENT.length;
  const lines = ["Plot summary", ""];

  for (const line of wrapText(movie.overview || "(no overview available)", proseWidth)) {
    lines.push(`${PROSE_INDENT}${line}`);
  }

  return lines;
}

// The single-player turn view, kept for the original loop. The returned string
// ends on the prompt line (no trailing newline) so it can be handed straight
// to readline.
function renderRound({ movie, timeline, width, round, score }) {
  const w = normalizeWidth(width);
  const lines = [];

  const header = [
    Number.isInteger(round) ? `Round ${round}` : null,
    Number.isInteger(score) ? `Score ${score}` : null,
  ].filter(Boolean);
  if (header.length > 0) {
    lines.push(header.join("   "));
    lines.push("");
  }

  lines.push(...renderPlot(movie, w));
  lines.push("");
  lines.push("Where does it belong on your timeline?");
  lines.push("");
  lines.push(renderTimeline({ timeline, width: w }));
  lines.push("");
  lines.push(`Your guess (1-${timeline.length + 1}) or "q" to quit: `);

  return lines.join("\n");
}

// The multiplayer turn view. Title and year stay hidden; the header carries
// the active player's board and token counts.
function renderTurn({ player, movie, width, round }) {
  const w = normalizeWidth(width);
  const header = [
    `${player.name}'s turn`,
    countLabel(player.timeline.length, "card"),
    countLabel(player.tokens, "token"),
    Number.isInteger(round) ? `Round ${round}` : null,
  ].filter(Boolean);

  const lines = [header.join("   "), ""];
  lines.push(...renderPlot(movie, w));
  lines.push("");
  lines.push("Where does it belong on your timeline?");
  lines.push("");
  lines.push(renderTimeline({ timeline: player.timeline, width: w }));
  lines.push("");
  lines.push(`Your guess (1-${player.timeline.length + 1}) or "q" to quit: `);

  return lines.join("\n");
}

function menuLine(prefix, name, suffix, width) {
  const room = width - prefix.length - suffix.length;
  const shown =
    room >= 2 && name.length > room ? `${name.slice(0, room - 1)}…` : name;
  return `${prefix}${shown}${suffix}`;
}

// The player picker shown after somebody says they want to contest. Eligible
// players keep their number; tokenless, already-contested and slot-blocked
// players stay visible without one, so it is clear who was skipped and why.
function renderContestMenu({ entries, width }) {
  const w = normalizeWidth(width);
  const lines = ["Who is contesting?", ""];

  for (const entry of entries) {
    if (entry.eligible) {
      lines.push(
        menuLine(
          `  ${entry.playerId} - `,
          entry.name,
          ` (${countLabel(entry.tokens, "token")})`,
          w
        )
      );
    } else {
      const suffix =
        entry.reason === "no tokens"
          ? ` (${countLabel(entry.tokens, "token")})`
          : ` (${entry.reason})`;
      lines.push(menuLine("    - ", entry.name, suffix, w));
    }
  }

  lines.push("");
  lines.push("Player number (c=cancel, q=quit): ");
  return lines.join("\n");
}

// The contestant's view: the active player's board, with slots that were
// already guessed this turn labelled instead of numbered. The plot is repeated
// so late challengers do not have to scroll back.
function renderContestBoard({
  playerName,
  movie,
  timeline,
  width,
  slots,
  takenSlots = {},
}) {
  const w = normalizeWidth(width);
  const lines = [`${playerName}, where does it go?`, ""];

  lines.push(...renderPlot(movie, w));
  lines.push("");
  lines.push(renderTimeline({ timeline, width: w, takenSlots }));
  lines.push("");
  lines.push(`Your guess (${slots.join(", ")}), c=cancel, q=quit: `);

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

function pushWrapped(lines, text, width, firstIndent, restIndent) {
  const indentWidth = Math.max(firstIndent.length, restIndent.length);
  const parts = wrapText(text, Math.max(10, width - indentWidth));

  lines.push(`${firstIndent}${parts[0] ?? ""}`);
  for (const part of parts.slice(1)) {
    lines.push(`${restIndent}${part}`);
  }
}

function playerName(match, playerId) {
  const player = match.players.find((candidate) => candidate.id === playerId);
  return player ? player.name : `player ${playerId}`;
}

// The reveal after resolveTurn(). `match` must be the returned (post-
// resolution) match so the winner's updated board and token counts are shown.
function renderResolution({ match, outcome, width }) {
  const w = normalizeWidth(width);
  const lines = [];

  pushWrapped(
    lines,
    `The movie was ${outcome.movie.title} (${outcome.movie.year}).`,
    w,
    "",
    ""
  );
  lines.push("");

  for (const guess of outcome.guesses) {
    const name = playerName(match, guess.playerId);
    let verdict;

    if (guess.playerId === outcome.activePlayerId) {
      verdict = guess.correct ? "correct, keeps the card" : "wrong";
    } else if (guess.playerId === outcome.winnerId) {
      verdict = "correct, takes the card";
    } else if (guess.correct) {
      verdict = "correct, token refunded";
    } else {
      verdict = "wrong, token spent";
    }

    pushWrapped(
      lines,
      `${name} - slot ${guess.slot}: ${verdict}`,
      w,
      PROSE_INDENT,
      PROSE_INDENT + PROSE_INDENT
    );

    if (guess.playerId === outcome.activePlayerId && outcome.titleGuess !== null) {
      let titleVerdict;
      if (!outcome.titleCorrect) titleVerdict = "wrong";
      else if (outcome.titleTokenAwarded) titleVerdict = "correct, +1 token";
      else titleVerdict = "correct, but no token without a correct placement";

      pushWrapped(
        lines,
        `title guess "${outcome.titleGuess}": ${titleVerdict}`,
        w,
        PROSE_INDENT + PROSE_INDENT,
        PROSE_INDENT + PROSE_INDENT + PROSE_INDENT
      );
    }
  }

  if (outcome.winnerId !== null) {
    const winner = match.players.find((player) => player.id === outcome.winnerId);
    lines.push("");
    lines.push(`${winner.name}'s timeline:`);
    lines.push("");
    lines.push(
      ...renderTimeline({
        timeline: winner.timeline,
        width: w,
        highlightId: outcome.movie.id,
      }).split("\n")
    );
  } else {
    lines.push("");
    lines.push("No one placed it correctly. The card is discarded.");
    const active = match.players.find((player) => player.id === outcome.activePlayerId);
    lines.push("");
    for (const line of describePlacement(
      active.timeline,
      outcome.movie,
      w - PROSE_INDENT.length
    )) {
      lines.push(`${PROSE_INDENT}${line}`);
    }
  }

  return lines.join("\n");
}

function formatNameList(names) {
  if (names.length === 1) return names[0];
  if (names.length === 2) return `${names[0]} and ${names[1]}`;
  return `${names.slice(0, -1).join(", ")} and ${names[names.length - 1]}`;
}

// The table before play begins: every player's number, name, and starting
// movie. The starting cards are public information.
function renderSetupSummary({ match, width }) {
  const w = normalizeWidth(width);
  const lines = ["Starting timelines:", ""];

  for (const player of match.players) {
    const movie = player.timeline[0];
    pushWrapped(
      lines,
      `${player.id}. ${player.name} - ${movie.year}  ${movie.title}`,
      w,
      PROSE_INDENT,
      "     "
    );
  }

  return lines.join("\n");
}

// End screen for both finish triggers: first to WIN_CARDS (match.winnerId set)
// or deck exhaustion (standings decide, with tokens as the tiebreak).
function renderGameOver({ match, width }) {
  const w = normalizeWidth(width);
  const sorted = standings(match);
  const lines = [];

  if (match.winnerId !== null) {
    const winner = sorted.find((entry) => entry.playerId === match.winnerId);
    const text =
      sorted.length === 1
        ? `You win with ${countLabel(winner.cards, "card")}!`
        : `${winner.name} wins with ${countLabel(winner.cards, "card")}!`;
    pushWrapped(lines, text, w, "", "");
  } else if (sorted.length === 1) {
    lines.push("The deck is exhausted.");
    lines.push("");
    pushWrapped(
      lines,
      `You finished with ${countLabel(sorted[0].cards, "card")} and ${countLabel(sorted[0].tokens, "token")}.`,
      w,
      "",
      ""
    );
    return lines.join("\n");
  } else {
    const top = sorted[0];
    const leaders = sorted.filter(
      (entry) => entry.cards === top.cards && entry.tokens === top.tokens
    );
    const text =
      leaders.length === 1
        ? `The deck is exhausted. ${leaders[0].name} wins with ${countLabel(leaders[0].cards, "card")}.`
        : `The deck is exhausted. ${formatNameList(
            leaders.map((entry) => entry.name)
          )} share the win with ${countLabel(top.cards, "card")}.`;
    pushWrapped(lines, text, w, "", "");
  }

  lines.push("");
  for (const [index, entry] of sorted.entries()) {
    pushWrapped(
      lines,
      `${index + 1}. ${entry.name} - ${countLabel(entry.cards, "card")} (${countLabel(entry.tokens, "token")})`,
      w,
      PROSE_INDENT,
      "     "
    );
  }

  return lines.join("\n");
}

// --- Demo CLI --------------------------------------------------------------

function demoCard(id, year, title) {
  return { id, year, title, overview: "" };
}

const DEMO_PLAYER = {
  id: 1,
  name: "Alice",
  tokens: 2,
  timeline: [
    demoCard(101, 1999, "The Matrix"),
    demoCard(102, 2001, "Harry Potter and the Sorcerer's Stone"),
    demoCard(103, 2004, "Spider-Man 2"),
  ],
};

const DEMO_MOVIE = {
  id: 104,
  title: "The Dark Knight",
  year: 2008,
  overview:
    "When a new criminal mastermind starts a campaign of chaos in Gotham, Batman, Gordon and Dent must work together to stop him before the city tears itself apart.",
};

const DEMO_LONG_TITLE = {
  id: 105,
  title: "Dr. Strangelove or: How I Learned to Stop Worrying and Love the Bomb",
  year: 1964,
  overview:
    "A delusional general orders a nuclear first strike on the Soviet Union, and the men in the war room have to talk the world back from the brink.",
};

const DEMO_MENU = [
  { playerId: 1, name: "Alice", tokens: 3, eligible: true, reason: null },
  { playerId: 2, name: "Bob", tokens: 0, eligible: false, reason: "no tokens" },
  { playerId: 3, name: "Eve", tokens: 1, eligible: true, reason: null },
  { playerId: 5, name: "Mallory", tokens: 2, eligible: false, reason: "already guessed" },
];

const DEMO_CONTEST_TIMELINE = [
  demoCard(201, 2000, "Movie A"),
  demoCard(202, 2001, "Movie B"),
  demoCard(203, 2002, "Movie C"),
];

function demoResolutionActiveWins(width) {
  let match = beginTurn(
    createMatch({
      names: ["Alice", "Bob"],
      deck: [
        demoCard(301, 2001, "Harry Potter and the Sorcerer's Stone"),
        demoCard(302, 1995, "Toy Story"),
        demoCard(303, 2001, "Spirited Away"),
      ],
    })
  );
  match = setPlacement(match, 1);
  match = setTitleGuess(match, "spirited away");
  match = addContest(match, 2, 2);

  const { match: resolved, outcome } = resolveTurn(match);
  console.log(renderResolution({ match: resolved, outcome, width }));
}

function demoResolutionChallengerWins(width) {
  let match = beginTurn(
    createMatch({
      names: ["Alice", "Bob"],
      deck: [
        demoCard(311, 2001, "Harry Potter and the Sorcerer's Stone"),
        demoCard(312, 1995, "Toy Story"),
        demoCard(313, 2004, "Spider-Man 2"),
      ],
    })
  );
  match = setPlacement(match, 1);
  match = setTitleGuess(match, null);
  match = addContest(match, 2, 2);

  const { match: resolved, outcome } = resolveTurn(match);
  console.log(renderResolution({ match: resolved, outcome, width }));
}

function demoResolutionDiscarded(width) {
  const match = {
    players: [
      {
        id: 1,
        name: "Alice",
        tokens: 2,
        timeline: [demoCard(321, 2000, "Movie A"), demoCard(322, 2004, "Movie C")],
      },
      { id: 2, name: "Bob", tokens: 1, timeline: [demoCard(323, 1995, "Movie B")] },
    ],
    deck: [],
    turnIndex: 0,
    round: 3,
    finished: false,
    winnerId: null,
    turn: null,
  };
  const outcome = {
    activePlayerId: 1,
    movie: demoCard(324, 2002, "The Forgotten Movie"),
    guesses: [
      { playerId: 1, slot: 1, correct: false },
      { playerId: 2, slot: 3, correct: false },
    ],
    winnerId: null,
    discarded: true,
    titleGuess: null,
    titleCorrect: false,
    titleTokenAwarded: false,
    refundedPlayerIds: [],
    gameWinnerId: null,
  };

  console.log(renderResolution({ match, outcome, width }));
}

function demoGameOver(width) {
  const tenCards = Array.from({ length: 10 }, (_, index) =>
    demoCard(400 + index, 1990 + index, `Alice Movie ${index + 1}`)
  );
  const sevenCards = Array.from({ length: 7 }, (_, index) =>
    demoCard(420 + index, 2000 + index, `Bob Movie ${index + 1}`)
  );
  const match = {
    players: [
      { id: 1, name: "Alice", tokens: 3, timeline: tenCards },
      { id: 2, name: "Bob", tokens: 1, timeline: sevenCards },
    ],
    deck: [],
    turnIndex: 0,
    round: 20,
    finished: true,
    winnerId: 1,
    turn: null,
  };

  console.log(renderGameOver({ match, width }));
}

function demo() {
  const width = process.stdout.columns || 80;

  function section(title) {
    console.log(`\n${"=".repeat(width)}\n${title}\n${"=".repeat(width)}\n`);
  }

  section("Setup summary");
  console.log(
    renderSetupSummary({
      match: {
        players: [
          { id: 1, name: "Alice", timeline: [demoCard(1, 2001, "Harry Potter and the Sorcerer's Stone")] },
          { id: 2, name: "Bob", timeline: [demoCard(2, 1995, "Toy Story")] },
          { id: 3, name: "Eve", timeline: [demoCard(3, 2010, "Inception")] },
        ],
      },
      width,
    })
  );

  section(`Turn view (width ${width})`);
  console.log(renderTurn({ player: DEMO_PLAYER, movie: DEMO_MOVIE, width, round: 4 }));

  section("Contest menu (tokenless and already-guessed stay visible)");
  console.log(renderContestMenu({ entries: DEMO_MENU, width }));

  section("Contest board (slot 3 already guessed by Steve)");
  console.log(
    renderContestBoard({
      playerName: "Eve",
      movie: DEMO_MOVIE,
      timeline: DEMO_CONTEST_TIMELINE,
      width,
      slots: [1, 2, 4],
      takenSlots: { 3: "guessed by Steve" },
    })
  );

  section("Resolution: active player keeps the card, title bonus, refund");
  demoResolutionActiveWins(width);

  section("Resolution: challenger takes the card");
  demoResolutionChallengerWins(width);

  section("Resolution: nobody correct, card discarded");
  demoResolutionDiscarded(width);

  section("Game over: first to 10 cards");
  demoGameOver(width);

  section("Narrow terminal (width 48)");
  console.log(
    renderTurn({
      player: {
        name: "Bob",
        tokens: 1,
        timeline: [
          demoCard(501, 1993, "Jurassic Park"),
          demoCard(502, 2001, "Harry Potter and the Sorcerer's Stone"),
        ],
      },
      movie: DEMO_LONG_TITLE,
      width: 48,
      round: 9,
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
  renderTurn,
  renderContestMenu,
  renderContestBoard,
  renderResolution,
  renderGameOver,
  renderSetupSummary,
};
