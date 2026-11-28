const test = require("node:test");
const assert = require("node:assert/strict");

const {
  renderContestBoard,
  renderContestMenu,
  renderGameOver,
  renderResolution,
  renderRound,
  renderResult,
  renderSetupSummary,
  renderTimeline,
  renderTurn,
} = require("./ui.js");

const SLOT_LINE = /^\s*(\d+)\s+─+$/;

function card(year, title, id = title) {
  return { id, title, year, overview: "A plot." };
}

function slotLines(output) {
  return output.split("\n").filter((line) => SLOT_LINE.test(line));
}

// --- renderTimeline --------------------------------------------------------

test("renderTimeline draws one numbered divider per insertion slot", () => {
  const timeline = [card(2001, "First"), card(2004, "Second"), card(2010, "Third")];
  const lines = renderTimeline({ timeline, width: 80 }).split("\n");

  assert.deepEqual(
    slotLines(lines.join("\n")).map((line) => Number(line.match(SLOT_LINE)[1])),
    [1, 2, 3, 4]
  );

  for (const movie of timeline) {
    assert.ok(
      lines.some((line) => line.includes(movie.title)),
      `missing title ${movie.title}`
    );
  }
});

test("renderTimeline marks only the highlighted card as new", () => {
  const timeline = [card(2001, "First", 1), card(2004, "Second", 2)];
  const output = renderTimeline({ timeline, width: 80, highlightId: 2 });
  const marked = output.split("\n").filter((line) => line.includes("<- new"));

  assert.equal(marked.length, 1);
  assert.ok(marked[0].includes("Second"));
});

test("renderTimeline of a single card shows both slots", () => {
  const output = renderTimeline({ timeline: [card(2001, "Only")], width: 80 });

  assert.equal(slotLines(output).length, 2);
});

// --- renderRound -----------------------------------------------------------

test("renderRound wraps every line inside the requested width", () => {
  const timeline = [
    card(2001, "A Fairly Long Title That Should Wrap Somewhere"),
    card(2004, "Another Long Title For Wrapping Purposes"),
  ];
  const movie = {
    id: 9,
    title: "Hidden",
    year: 2008,
    overview:
      "A long plot summary that goes on and on so the wrapping logic has to break it across several lines instead of printing one enormous terminal line.",
  };

  for (const width of [40, 60, 100]) {
    const output = renderRound({ movie, timeline, width, round: 2, score: 1 });
    for (const line of output.split("\n")) {
      assert.ok(line.length <= width, `${JSON.stringify(line)} is wider than ${width}`);
    }
  }
});

test("renderRound never reveals the movie title or year before the guess", () => {
  const movie = {
    id: 9,
    title: "Zzyzx Secret Title",
    year: 2008,
    overview: "A plot that mentions neither the title nor the release year.",
  };
  const output = renderRound({ movie, timeline: [card(2001, "First")], width: 80 });

  assert.ok(output.includes("Plot summary"));
  assert.ok(output.includes("A plot that mentions"));
  assert.ok(!output.includes("Zzyzx"), "title leaked before the guess");
  assert.ok(!output.includes("2008"), "year leaked before the guess");
  assert.ok(output.includes("(1-2)"), "input range should be 1..n+1");
});

test("renderRound accepts a missing round header", () => {
  const output = renderRound({
    movie: { id: 9, title: "Hidden", year: 2008, overview: "A plot." },
    timeline: [card(2001, "First")],
    width: 80,
  });

  assert.ok(!/^Round /m.test(output));
});

test("narrow widths are clamped instead of producing broken layout", () => {
  const output = renderRound({
    movie: { id: 9, title: "Hidden", year: 2008, overview: "A short plot." },
    timeline: [card(2001, "A Title")],
    width: 5,
  });

  for (const line of output.split("\n")) {
    assert.ok(line.length <= 40, `${JSON.stringify(line)} broke the 40-column floor`);
  }
});

// --- renderResult ----------------------------------------------------------

test("a correct result reveals the card and marks it in the timeline", () => {
  const movie = card(2008, "The Dark Knight", 5);
  const timeline = [card(2001, "First", 1), movie];
  const output = renderResult({ correct: true, movie, timeline, width: 80 });

  assert.ok(output.includes("Correct!"));
  assert.ok(output.includes("The Dark Knight (2008)"));
  assert.ok(output.includes("<- new"));
  assert.equal(output.split("<- new").length - 1, 1);
});

test("a wrong result names the two neighbours it belongs between", () => {
  const timeline = [card(2001, "First"), card(2010, "Third")];
  const output = renderResult({
    correct: false,
    movie: card(2005, "Middle"),
    timeline,
    width: 100,
  });

  assert.ok(output.includes("Not quite."));
  assert.ok(output.includes('between "First" (2001) and "Third" (2010)'));
  assert.ok(output.includes("discarded"));
  assert.ok(!output.includes("<- new"));
});

test("a wrong result says when the card belongs before or after everything", () => {
  const first = renderResult({
    correct: false,
    movie: card(1990, "Older"),
    timeline: [card(2001, "First")],
    width: 100,
  });
  const last = renderResult({
    correct: false,
    movie: card(2010, "Newer"),
    timeline: [card(2001, "Last")],
    width: 100,
  });

  assert.ok(first.includes('It belongs before "First" (2001).'));
  assert.ok(last.includes('It belongs after "Last" (2001).'));
});

test("a wrong result with a tied year mentions the other same-year cards", () => {
  const timeline = [card(2001, "Before"), card(2004, "A"), card(2004, "B")];
  const output = renderResult({
    correct: false,
    movie: card(2004, "Newcomer"),
    timeline,
    width: 100,
  });

  assert.ok(output.includes("other 2004 movies"));
  assert.ok(!output.includes("<- new"));
});

// --- multiplayer views -----------------------------------------------------

test("renderTimeline replaces a taken slot with a label instead of a number", () => {
  const timeline = [card(2000, "A"), card(2001, "B")];
  const output = renderTimeline({
    timeline,
    width: 80,
    takenSlots: { 2: "guessed by Steve" },
  });
  const lines = output.split("\n");

  assert.deepEqual(
    slotLines(output).map((line) => Number(line.match(SLOT_LINE)[1])),
    [1, 3]
  );
  assert.ok(lines.some((line) => line.startsWith(" --")));
  assert.ok(lines.some((line) => line.includes("guessed by Steve")));
  assert.ok(!lines.some((line) => /^\s*2\s+─/.test(line)));
});

test("taken-slot labels stay inside the requested width", () => {
  const timeline = [card(2000, "A"), card(2001, "B")];

  for (const width of [40, 60, 100]) {
    const output = renderTimeline({
      timeline,
      width,
      takenSlots: { 2: "guessed by Bartholomew Longname" },
    });
    for (const line of output.split("\n")) {
      assert.ok(line.length <= width, `${JSON.stringify(line)} is wider than ${width}`);
    }
  }
});

test("renderSetupSummary lists every player's starting card", () => {
  const match = {
    players: [
      { id: 1, name: "Alice", timeline: [card(2001, "A", 1)] },
      { id: 2, name: "Bob", timeline: [card(1995, "B", 2)] },
    ],
  };
  const output = renderSetupSummary({ match, width: 80 });

  assert.ok(output.includes("Starting timelines:"));
  assert.ok(output.includes("1. Alice - 2001 A"));
  assert.ok(output.includes("2. Bob - 1995 B"));
});

test("renderSetupSummary keeps long starting cards inside the width", () => {
  const match = {
    players: [
      {
        id: 1,
        name: "Bartholomew Montgomery III",
        timeline: [card(2001, "A Very Long Starting Movie Title", 1)],
      },
    ],
  };

  for (const width of [40, 60]) {
    const output = renderSetupSummary({ match, width });
    for (const line of output.split("\n")) {
      assert.ok(line.length <= width, `${JSON.stringify(line)} is wider than ${width}`);
    }
  }
});

test("renderTurn shows the player, cards, tokens and round but hides the movie", () => {
  const player = {
    name: "Alice",
    tokens: 2,
    timeline: [card(2001, "A"), card(2004, "B")],
  };
  const movie = { id: 9, title: "Zzyzx Secret", year: 2008, overview: "A plot." };
  const output = renderTurn({ player, movie, width: 80, round: 3 });

  assert.ok(output.includes("Alice's turn"));
  assert.ok(output.includes("2 cards"));
  assert.ok(output.includes("2 tokens"));
  assert.ok(output.includes("Round 3"));
  assert.ok(!output.includes("Zzyzx"), "title leaked before the guess");
  assert.ok(!output.includes("2008"), "year leaked before the guess");
  assert.ok(output.includes("(1-3)"));
});

test("renderTurn uses singular units for one card and one token", () => {
  const output = renderTurn({
    player: { name: "Bob", tokens: 1, timeline: [card(2001, "A")] },
    movie: { id: 9, title: "Hidden", year: 2002, overview: "A plot." },
    width: 80,
    round: 1,
  });

  assert.ok(output.includes("1 card"));
  assert.ok(output.includes("1 token"));
  assert.ok(!output.includes("1 cards"));
  assert.ok(!output.includes("1 tokens"));
});

test("renderContestMenu numbers only the players who can contest", () => {
  const entries = [
    { playerId: 1, name: "Alice", tokens: 3, eligible: true, reason: null },
    { playerId: 2, name: "Bob", tokens: 0, eligible: false, reason: "no tokens" },
    { playerId: 3, name: "Eve", tokens: 1, eligible: true, reason: null },
    { playerId: 5, name: "Mallory", tokens: 2, eligible: false, reason: "already guessed" },
  ];
  const output = renderContestMenu({ entries, width: 80 });
  const lines = output.split("\n");

  assert.ok(lines.includes("  1 - Alice (3 tokens)"));
  assert.ok(lines.includes("    - Bob (0 tokens)"));
  assert.ok(lines.includes("  3 - Eve (1 token)"));
  assert.ok(lines.includes("    - Mallory (already guessed)"));
  assert.ok(!lines.some((line) => /^\s*5\s*-/.test(line)));
  assert.ok(output.trimEnd().endsWith("Player number (c=cancel, q=quit):"));
});

test("renderContestMenu truncates long names instead of overflowing", () => {
  const entries = [
    { playerId: 1, name: "Bartholomew Montgomery III", tokens: 2, eligible: true, reason: null },
  ];

  for (const width of [40, 60]) {
    const output = renderContestMenu({ entries, width });
    for (const line of output.split("\n")) {
      assert.ok(line.length <= width, `${JSON.stringify(line)} is wider than ${width}`);
    }
  }
});

test("renderContestBoard repeats the plot and lists only the free slots", () => {
  const timeline = [card(2000, "A"), card(2001, "B"), card(2002, "C")];
  const movie = { id: 9, title: "Hidden", year: 2008, overview: "A mysterious plot." };
  const output = renderContestBoard({
    playerName: "Eve",
    movie,
    timeline,
    width: 80,
    slots: [1, 2, 4],
    takenSlots: { 3: "guessed by Steve" },
  });

  assert.ok(output.includes("Eve, where does it go?"));
  assert.ok(output.includes("A mysterious plot."));
  assert.ok(output.includes("guessed by Steve"));
  assert.ok(output.includes("Your guess (1, 2, 4), c=cancel, q=quit:"));
  assert.ok(!output.includes("2008"), "year leaked during the contest");
});

test("renderResolution shows the verdicts, refund and updated winner board", () => {
  const match = {
    players: [
      {
        id: 1,
        name: "Alice",
        tokens: 3,
        timeline: [card(2001, "Spirited Away", 9), card(2001, "Harry Potter", 1)],
      },
      { id: 2, name: "Bob", tokens: 2, timeline: [card(1995, "Toy Story", 2)] },
    ],
  };
  const outcome = {
    activePlayerId: 1,
    movie: card(2001, "Spirited Away", 9),
    guesses: [
      { playerId: 1, slot: 1, correct: true },
      { playerId: 2, slot: 2, correct: true },
    ],
    winnerId: 1,
    discarded: false,
    titleGuess: "spirited away",
    titleCorrect: true,
    titleTokenAwarded: true,
    refundedPlayerIds: [2],
    gameWinnerId: null,
  };

  for (const width of [40, 80]) {
    const output = renderResolution({ match, outcome, width });
    for (const line of output.split("\n")) {
      assert.ok(line.length <= width, `${JSON.stringify(line)} is wider than ${width}`);
    }
  }

  const output = renderResolution({ match, outcome, width: 100 });
  assert.ok(output.includes("The movie was Spirited Away (2001)."));
  assert.ok(output.includes("Alice - slot 1: correct, keeps the card"));
  assert.ok(output.includes('title guess "spirited away": correct, +1 token'));
  assert.ok(output.includes("Bob - slot 2: correct, token refunded"));
  assert.ok(output.includes("Alice's timeline:"));

  const marked = output.split("\n").find((line) => line.includes("<- new"));
  assert.ok(marked.includes("Spirited Away"));
});

test("a challenger win says 'takes the card' and marks their own board", () => {
  const match = {
    players: [
      { id: 1, name: "Alice", tokens: 2, timeline: [card(2001, "A", 1)] },
      {
        id: 2,
        name: "Bob",
        tokens: 1,
        timeline: [card(1995, "B", 2), card(2004, "Spider-Man 2", 9)],
      },
    ],
  };
  const outcome = {
    activePlayerId: 1,
    movie: card(2004, "Spider-Man 2", 9),
    guesses: [
      { playerId: 1, slot: 1, correct: false },
      { playerId: 2, slot: 2, correct: true },
    ],
    winnerId: 2,
    discarded: false,
    titleGuess: null,
    titleCorrect: false,
    titleTokenAwarded: false,
    refundedPlayerIds: [],
    gameWinnerId: null,
  };
  const output = renderResolution({ match, outcome, width: 80 });

  assert.ok(output.includes("Alice - slot 1: wrong"));
  assert.ok(!output.includes("Alice - slot 1: wrong, token spent"));
  assert.ok(output.includes("Bob - slot 2: correct, takes the card"));
  assert.ok(output.includes("Bob's timeline:"));
  assert.ok(!output.includes("title guess"));
});

test("a discarded card explains where it belonged, with no winner board", () => {
  const match = {
    players: [
      {
        id: 1,
        name: "Alice",
        tokens: 2,
        timeline: [card(2000, "A", 1), card(2004, "C", 2)],
      },
      { id: 2, name: "Bob", tokens: 1, timeline: [card(1995, "B", 3)] },
    ],
  };
  const outcome = {
    activePlayerId: 1,
    movie: card(2002, "Middle", 9),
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
  const output = renderResolution({ match, outcome, width: 80 });

  assert.ok(output.includes("No one placed it correctly. The card is discarded."));
  assert.ok(output.includes('between "A" (2000) and "C" (2004)'));
  assert.ok(!output.includes("<- new"));
  assert.ok(!output.includes("'s timeline:"));
});

test("a correct title without a placement explains why no token was earned", () => {
  const match = {
    players: [
      { id: 1, name: "Alice", tokens: 2, timeline: [card(2001, "A", 1)] },
      { id: 2, name: "Bob", tokens: 1, timeline: [card(1995, "B", 2)] },
    ],
  };
  const output = renderResolution({
    match,
    outcome: {
      activePlayerId: 1,
      movie: card(2004, "The Dark Knight", 9),
      guesses: [
        { playerId: 1, slot: 1, correct: false },
        { playerId: 2, slot: 2, correct: true },
      ],
      winnerId: 2,
      discarded: false,
      titleGuess: "The Dark Knight",
      titleCorrect: true,
      titleTokenAwarded: false,
      refundedPlayerIds: [],
      gameWinnerId: null,
    },
    width: 100,
  });

  assert.ok(output.includes("correct, but no token without a correct placement"));
});

test("renderGameOver announces a card-count winner and ranks the table", () => {
  const match = {
    players: [
      {
        id: 1,
        name: "Alice",
        tokens: 3,
        timeline: Array.from({ length: 10 }, (_, index) => card(1990 + index, `A${index}`)),
      },
      {
        id: 2,
        name: "Bob",
        tokens: 1,
        timeline: Array.from({ length: 7 }, (_, index) => card(2000 + index, `B${index}`)),
      },
    ],
    winnerId: 1,
  };
  const output = renderGameOver({ match, width: 80 });

  assert.ok(output.includes("Alice wins with 10 cards!"));
  assert.ok(output.includes("1. Alice - 10 cards (3 tokens)"));
  assert.ok(output.includes("2. Bob - 7 cards (1 token)"));
});

test("renderGameOver handles deck exhaustion and a shared win", () => {
  const match = {
    players: [
      {
        id: 1,
        name: "Alice",
        tokens: 2,
        timeline: Array.from({ length: 8 }, (_, index) => card(1990 + index, `A${index}`)),
      },
      {
        id: 2,
        name: "Bob",
        tokens: 2,
        timeline: Array.from({ length: 8 }, (_, index) => card(2000 + index, `B${index}`)),
      },
      {
        id: 3,
        name: "Eve",
        tokens: 5,
        timeline: Array.from({ length: 6 }, (_, index) => card(2010 + index, `C${index}`)),
      },
    ],
    winnerId: null,
  };
  const output = renderGameOver({ match, width: 80 });

  assert.ok(
    output.includes("The deck is exhausted. Alice and Bob share the win with 8 cards.")
  );
});

test("renderGameOver speaks to a solo player", () => {
  const solo = {
    id: 1,
    name: "Solo",
    tokens: 2,
    timeline: Array.from({ length: 7 }, (_, index) => card(1990 + index, `S${index}`)),
  };

  const exhausted = renderGameOver({ match: { players: [solo], winnerId: null }, width: 80 });
  assert.ok(exhausted.includes("The deck is exhausted."));
  assert.ok(exhausted.includes("You finished with 7 cards and 2 tokens."));

  const won = renderGameOver({ match: { players: [solo], winnerId: 1 }, width: 80 });
  assert.ok(won.includes("You win with 7 cards!"));
});
