const test = require("node:test");
const assert = require("node:assert/strict");

const {
  MAX_PLAYERS,
  STARTING_TOKENS,
  WIN_CARDS,
  addContest,
  availableSlots,
  beginTurn,
  canPlayerContest,
  contestMenu,
  createMatch,
  currentPlayer,
  getPlayer,
  normalizeTitle,
  resolveTurn,
  setPlacement,
  setTitleGuess,
  standings,
  titleMatches,
} = require("./match.js");

function card(year, title = `Movie ${year}`, originalTitle = undefined) {
  const result = { id: `${title}-${year}`, title, year, overview: "A plot." };
  if (originalTitle !== undefined) result.originalTitle = originalTitle;
  return result;
}

function player(id, name, years, tokens = STARTING_TOKENS) {
  return {
    id,
    name,
    tokens,
    timeline: years.map((year, index) => ({
      id: `${name}-${index}`,
      title: `${name} ${year}`,
      year,
      overview: "A plot.",
    })),
  };
}

// A hand-built mid-game state. Contest tokens are already spent in fixtures,
// matching what addContest would have produced.
function contestingMatch({
  players,
  movie,
  activeId = players[0].id,
  activeSlot,
  titleGuess = null,
  contests = [],
}) {
  return {
    players,
    deck: [],
    turnIndex: players.findIndex((candidate) => candidate.id === activeId),
    round: 1,
    finished: false,
    winnerId: null,
    turn: {
      playerId: activeId,
      movie,
      slot: activeSlot,
      titleGuess,
      contests,
      phase: "contesting",
    },
  };
}

// --- createMatch -----------------------------------------------------------

test("createMatch deals one starting card each and keeps the rest", () => {
  const deck = [
    card(2001, "A"),
    card(1995, "B"),
    card(2004, "C"),
    card(2010, "D"),
  ];
  const match = createMatch({ names: ["Alice", "Bob"], deck });

  assert.deepEqual(match.players.map((candidate) => candidate.id), [1, 2]);
  assert.deepEqual(match.players.map((candidate) => candidate.name), ["Alice", "Bob"]);
  assert.deepEqual(match.players.map((candidate) => candidate.timeline[0].title), ["A", "B"]);
  assert.deepEqual(
    match.players.map((candidate) => candidate.tokens),
    [STARTING_TOKENS, STARTING_TOKENS]
  );
  assert.deepEqual(match.deck.map((movie) => movie.title), ["C", "D"]);
  assert.equal(deck.length, 4, "the input deck must not be mutated");
  assert.equal(match.turnIndex, 0);
  assert.equal(match.round, 0);
  assert.equal(match.finished, false);
  assert.equal(match.winnerId, null);
  assert.equal(match.turn, null);
});

test("createMatch trims names and supports 1 to 8 players", () => {
  const solo = createMatch({ names: ["  Solo  "], deck: [card(2001)] });
  assert.equal(solo.players[0].name, "Solo");
  assert.equal(solo.players[0].id, 1);

  const names = Array.from({ length: MAX_PLAYERS }, (_, index) => `P${index + 1}`);
  const deck = names.map((_, index) => card(1980 + index));
  const eight = createMatch({ names, deck });

  assert.equal(eight.players.length, MAX_PLAYERS);
  assert.equal(new Set(eight.players.map((candidate) => candidate.timeline[0].id)).size, MAX_PLAYERS);
});

test("createMatch validates player count, names and deck size", () => {
  assert.throws(() => createMatch({ names: [], deck: [card(2001)] }), RangeError);
  assert.throws(
    () =>
      createMatch({
        names: Array.from({ length: MAX_PLAYERS + 1 }, (_, index) => `P${index}`),
        deck: [],
      }),
    RangeError
  );
  assert.throws(() => createMatch({ names: ["   "], deck: [card(2001)] }), TypeError);
  assert.throws(() => createMatch({ names: [42], deck: [card(2001)] }), TypeError);
  assert.throws(() => createMatch({ names: ["Alice", "Bob"], deck: [card(2001)] }), RangeError);
  assert.throws(() => createMatch({ names: ["Alice"], deck: "not a deck" }), RangeError);
});

// --- beginTurn -------------------------------------------------------------

test("beginTurn draws a movie for the current player", () => {
  const deck = [card(2001, "A"), card(1995, "B"), card(2004, "C")];
  const match = createMatch({ names: ["Alice", "Bob"], deck });
  const next = beginTurn(match);

  assert.equal(match.turn, null, "the input match must not be mutated");
  assert.equal(next.round, 1);
  assert.equal(next.turn.playerId, 1);
  assert.equal(next.turn.movie.title, "C");
  assert.equal(next.turn.phase, "placing");
  assert.equal(next.turn.slot, null);
  assert.equal(next.turn.titleGuess, null);
  assert.deepEqual(next.turn.contests, []);
  assert.equal(next.deck.length, 0);
});

test("beginTurn returns null when the deck runs out", () => {
  const match = createMatch({ names: ["Alice"], deck: [card(2001)] });
  assert.equal(beginTurn(match), null);
});

test("beginTurn refuses a second turn or a finished match", () => {
  const match = beginTurn(
    createMatch({ names: ["Alice"], deck: [card(2001), card(2002)] })
  );

  assert.throws(() => beginTurn(match), /already in progress/);
  assert.throws(
    () => beginTurn({ ...match, turn: null, finished: true }),
    /already finished/
  );
});

// --- placement and title phases -------------------------------------------

test("placement and title move the turn through placing, title and contesting", () => {
  const match = beginTurn(
    createMatch({ names: ["Alice"], deck: [card(2001), card(2004, "New")] })
  );

  const placed = setPlacement(match, 2);
  assert.equal(placed.turn.phase, "title");
  assert.equal(placed.turn.slot, 2);

  const titled = setTitleGuess(placed, "  New  ");
  assert.equal(titled.turn.phase, "contesting");
  assert.equal(titled.turn.titleGuess, "New");

  const skipped = setTitleGuess(placed, "   ");
  assert.equal(skipped.turn.titleGuess, null);
  assert.equal(skipped.turn.phase, "contesting");
});

test("setPlacement rejects slots outside the timeline", () => {
  const match = beginTurn(
    createMatch({ names: ["Alice"], deck: [card(2001), card(2004)] })
  );

  for (const slot of [0, 3, -1, 1.5, "2", null, undefined]) {
    assert.throws(() => setPlacement(match, slot), RangeError);
  }
});

test("setTitleGuess accepts null/undefined and rejects other non-strings", () => {
  const match = setPlacement(
    beginTurn(createMatch({ names: ["Alice"], deck: [card(2001), card(2004)] })),
    1
  );

  assert.equal(setTitleGuess(match, null).turn.titleGuess, null);
  assert.equal(setTitleGuess(match, undefined).turn.titleGuess, null);
  assert.throws(() => setTitleGuess(match, 42), TypeError);
});

test("turn functions require an active turn and the right phase", () => {
  const fresh = createMatch({ names: ["Alice", "Bob"], deck: [card(2001), card(1995)] });
  assert.throws(() => setPlacement(fresh, 1), /no turn in progress/);
  assert.throws(() => setTitleGuess(fresh, "x"), /no turn in progress/);
  assert.throws(() => availableSlots(fresh), /no turn in progress/);

  const match = beginTurn(
    createMatch({ names: ["Alice", "Bob"], deck: [card(2001), card(1995), card(2004)] })
  );
  assert.throws(() => setTitleGuess(match, "x"), /expected phase "title"/);
  assert.throws(() => availableSlots(match), /expected phase "contesting"/);
  assert.throws(() => addContest(match, 2, 1), /expected phase "contesting"/);
  assert.throws(() => resolveTurn(match), /expected phase "contesting"/);

  const placed = setPlacement(match, 1);
  assert.throws(() => setPlacement(placed, 1), /expected phase "placing"/);
  assert.throws(() => resolveTurn(placed), /expected phase "contesting"/);
});

// --- available slots and contest menu -------------------------------------

test("availableSlots removes the active guess and every contest", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2000, 2001]),
      player(2, "Bob", [1995]),
      player(3, "Eve", [1990]),
    ],
    movie: card(2004),
    activeSlot: 2,
    contests: [{ playerId: 2, slot: 1 }],
  });

  assert.deepEqual(availableSlots(match), [3]);
});

test("availableSlots can be empty when every slot is taken", () => {
  const match = contestingMatch({
    players: [player(1, "Alice", [2001]), player(2, "Bob", [1995])],
    movie: card(2004),
    activeSlot: 1,
    contests: [{ playerId: 2, slot: 2 }],
  });

  assert.deepEqual(availableSlots(match), []);
});

test("contestMenu omits the active player and explains who cannot contest", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2000, 2001]),
      player(2, "Bob", [1995], 0),
      player(3, "Eve", [1990], 1),
      player(4, "Steve", [1980], 2),
    ],
    movie: card(2004),
    activeSlot: 2,
    contests: [{ playerId: 3, slot: 1 }],
  });

  const { entries, slots } = contestMenu(match);

  assert.deepEqual(slots, [3]);
  assert.deepEqual(entries, [
    { playerId: 2, name: "Bob", tokens: 0, eligible: false, reason: "no tokens" },
    { playerId: 3, name: "Eve", tokens: 1, eligible: false, reason: "already guessed" },
    { playerId: 4, name: "Steve", tokens: 2, eligible: true, reason: null },
  ]);
});

test("contestMenu marks a player with tokens as blocked when no slot is free", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2001]),
      player(2, "Bob", [1995]),
      player(3, "Eve", [1990], 2),
    ],
    movie: card(2004),
    activeSlot: 1,
    contests: [{ playerId: 2, slot: 2 }],
  });

  const { entries } = contestMenu(match);
  assert.deepEqual(entries[1], {
    playerId: 3,
    name: "Eve",
    tokens: 2,
    eligible: false,
    reason: "no free slots",
  });
});

test("canPlayerContest applies tokens, one contest each and the active exclusion", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2000, 2001]),
      player(2, "Bob", [1995], 0),
      player(3, "Eve", [1990], 1),
      player(4, "Steve", [1980], 2),
    ],
    movie: card(2004),
    activeSlot: 2,
    contests: [{ playerId: 3, slot: 1 }],
  });

  assert.equal(canPlayerContest(match, 1), false, "active player");
  assert.equal(canPlayerContest(match, 2), false, "no tokens");
  assert.equal(canPlayerContest(match, 3), false, "already guessed");
  assert.equal(canPlayerContest(match, 4), true);
  assert.equal(canPlayerContest(match, 99), false, "unknown player");
});

// --- addContest ------------------------------------------------------------

test("addContest spends a token and records the guess", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2000, 2001]),
      player(2, "Bob", [1995], 2),
    ],
    movie: card(2004),
    activeSlot: 2,
  });

  const next = addContest(match, 2, 1);

  assert.equal(match.players[1].tokens, 2, "the input match must not be mutated");
  assert.equal(next.players[1].tokens, 1);
  assert.deepEqual(next.turn.contests, [{ playerId: 2, slot: 1 }]);
  assert.equal(canPlayerContest(next, 2), false, "one contest per player");
});

test("addContest rejects ineligible players and taken slots", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2000, 2001]),
      player(2, "Bob", [1995], 2),
      player(3, "Eve", [1990], 0),
    ],
    movie: card(2004),
    activeSlot: 2,
  });

  assert.throws(() => addContest(match, 1, 1), /cannot contest/);
  assert.throws(() => addContest(match, 3, 1), /cannot contest/);
  assert.throws(() => addContest(match, 2, 2), RangeError, "slot taken by the active player");
  assert.throws(() => addContest(match, 2, 9), RangeError, "slot out of range");
});

// --- resolution ------------------------------------------------------------

test("a correct active guess wins the card and advances the turn", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2001]),
      player(2, "Bob", [1995]),
      player(3, "Eve", [1990]),
    ],
    movie: card(2004, "New"),
    activeSlot: 2,
  });

  const { match: next, outcome } = resolveTurn(match);

  assert.equal(outcome.winnerId, 1);
  assert.equal(outcome.discarded, false);
  assert.deepEqual(outcome.guesses, [{ playerId: 1, slot: 2, correct: true }]);
  assert.deepEqual(next.players[0].timeline.map((movie) => movie.title), [
    "Alice 2001",
    "New",
  ]);
  assert.equal(next.players[1].timeline.length, 1);
  assert.equal(next.players[0].tokens, 2);
  assert.equal(next.turn, null);
  assert.equal(next.turnIndex, 1);
  assert.equal(next.round, 1);
});

test("a correct title with a correct placement earns a token", () => {
  const match = contestingMatch({
    players: [player(1, "Alice", [2001]), player(2, "Bob", [1995])],
    movie: card(2004, "The Dark Knight"),
    activeSlot: 2,
    titleGuess: "the dark knight",
  });

  const { match: next, outcome } = resolveTurn(match);

  assert.equal(outcome.titleCorrect, true);
  assert.equal(outcome.titleTokenAwarded, true);
  assert.equal(next.players[0].tokens, 3);
});

test("a correct title without a correct placement earns nothing", () => {
  const match = contestingMatch({
    players: [player(1, "Alice", [2001]), player(2, "Bob", [1995])],
    movie: card(2004, "The Dark Knight"),
    activeSlot: 1,
    titleGuess: "The Dark Knight",
  });

  const { match: next, outcome } = resolveTurn(match);

  assert.equal(outcome.titleCorrect, true);
  assert.equal(outcome.titleTokenAwarded, false);
  assert.equal(next.players[0].tokens, 2);
  assert.equal(outcome.discarded, true);
  assert.equal(next.players[0].timeline.length, 1);
});

test("a wrong title with a correct placement keeps the card but earns nothing", () => {
  const match = contestingMatch({
    players: [player(1, "Alice", [2001]), player(2, "Bob", [1995])],
    movie: card(2004, "The Dark Knight"),
    activeSlot: 2,
    titleGuess: "Batman Begins",
  });

  const { match: next, outcome } = resolveTurn(match);

  assert.equal(outcome.titleCorrect, false);
  assert.equal(outcome.titleTokenAwarded, false);
  assert.equal(next.players[0].tokens, 2);
  assert.deepEqual(next.players[0].timeline.map((movie) => movie.title), [
    "Alice 2001",
    "The Dark Knight",
  ]);
});

test("a winning challenger takes the card to their own timeline", () => {
  const match = beginTurn(
    createMatch({
      names: ["Alice", "Bob"],
      deck: [card(2001, "Alice 2001"), card(1995, "Bob 1995"), card(2004, "New")],
    })
  );

  let current = setPlacement(match, 1);
  current = setTitleGuess(current, null);
  current = addContest(current, 2, 2);

  assert.equal(current.players[1].tokens, 1, "the contest token is spent up front");

  const { match: next, outcome } = resolveTurn(current);

  assert.equal(outcome.winnerId, 2);
  assert.deepEqual(outcome.guesses, [
    { playerId: 1, slot: 1, correct: false },
    { playerId: 2, slot: 2, correct: true },
  ]);
  assert.deepEqual(next.players[1].timeline.map((movie) => movie.title), [
    "Bob 1995",
    "New",
  ]);
  assert.deepEqual(next.players[0].timeline.map((movie) => movie.title), ["Alice 2001"]);
  assert.equal(next.players[1].tokens, 1, "the winner does not get the token back");
  assert.deepEqual(outcome.refundedPlayerIds, []);
});

test("the title bonus never survives a lost placement", () => {
  const match = beginTurn(
    createMatch({
      names: ["Alice", "Bob"],
      deck: [card(2001, "Alice 2001"), card(1995, "Bob 1995"), card(2004, "New")],
    })
  );

  let current = setPlacement(match, 1);
  current = setTitleGuess(current, "New");
  current = addContest(current, 2, 2);

  const { match: next, outcome } = resolveTurn(current);

  assert.equal(outcome.titleCorrect, true);
  assert.equal(outcome.titleTokenAwarded, false);
  assert.equal(outcome.winnerId, 2);
  assert.equal(next.players[0].tokens, 2);
  assert.equal(next.players[1].tokens, 1);
});

test("a correct challenger on a tie is refunded when the active player wins", () => {
  const match = beginTurn(
    createMatch({
      names: ["Alice", "Bob"],
      deck: [card(2001, "Alice 2001"), card(1995, "Bob 1995"), card(2001, "Tie")],
    })
  );

  let current = setPlacement(match, 1);
  current = setTitleGuess(current, null);
  current = addContest(current, 2, 2);

  const { match: next, outcome } = resolveTurn(current);

  assert.equal(outcome.winnerId, 1);
  assert.deepEqual(outcome.refundedPlayerIds, [2]);
  assert.equal(next.players[1].tokens, 2, "refunded");
  assert.deepEqual(next.players[0].timeline.map((movie) => movie.title), [
    "Tie",
    "Alice 2001",
  ]);
});

test("with two correct challengers, the first wins and the next is refunded", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2000, 2001]),
      player(2, "Bob", [1995], 1),
      player(3, "Eve", [1990], 1),
    ],
    movie: card(2001, "Tie"),
    activeSlot: 1,
    contests: [
      { playerId: 2, slot: 2 },
      { playerId: 3, slot: 3 },
    ],
  });

  const { match: next, outcome } = resolveTurn(match);

  assert.deepEqual(outcome.guesses, [
    { playerId: 1, slot: 1, correct: false },
    { playerId: 2, slot: 2, correct: true },
    { playerId: 3, slot: 3, correct: true },
  ]);
  assert.equal(outcome.winnerId, 2);
  assert.deepEqual(outcome.refundedPlayerIds, [3]);
  assert.equal(next.players[1].tokens, 1);
  assert.equal(next.players[2].tokens, 2);
  assert.deepEqual(next.players[1].timeline.map((movie) => movie.title), [
    "Bob 1995",
    "Tie",
  ]);
});

test("every later correct guesser is refunded, not just the second one", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2001, 2001]),
      player(2, "Bob", [1995], 1),
      player(3, "Eve", [1990], 1),
    ],
    movie: card(2001, "Tie"),
    activeSlot: 1,
    contests: [
      { playerId: 2, slot: 2 },
      { playerId: 3, slot: 3 },
    ],
  });

  const { match: next, outcome } = resolveTurn(match);

  assert.equal(outcome.winnerId, 1);
  assert.deepEqual(outcome.refundedPlayerIds, [2, 3]);
  assert.equal(next.players[0].tokens, 2);
  assert.equal(next.players[1].tokens, 2);
  assert.equal(next.players[2].tokens, 2);
});

test("if nobody is correct the card is discarded and the turn still advances", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2000, 2004]),
      player(2, "Bob", [1995], 1),
    ],
    movie: card(2002, "Middle"),
    activeSlot: 1,
    contests: [{ playerId: 2, slot: 3 }],
  });

  const { match: next, outcome } = resolveTurn(match);

  assert.equal(outcome.winnerId, null);
  assert.equal(outcome.discarded, true);
  assert.deepEqual(outcome.guesses, [
    { playerId: 1, slot: 1, correct: false },
    { playerId: 2, slot: 3, correct: false },
  ]);
  assert.deepEqual(next.players[0].timeline.map((movie) => movie.title), [
    "Alice 2000",
    "Alice 2004",
  ]);
  assert.equal(next.players[1].tokens, 1, "a wrong contest is not refunded");
  assert.equal(next.turnIndex, 1);
});

test("reaching the win threshold ends the match", () => {
  const years = [1990, 1991, 1992, 1993, 1994, 1995, 1996, 1997, 1998];
  const match = contestingMatch({
    players: [player(1, "Alice", years), player(2, "Bob", [1980])],
    movie: card(2000, "Tenth"),
    activeSlot: WIN_CARDS,
  });

  const { match: next, outcome } = resolveTurn(match);

  assert.equal(outcome.gameWinnerId, 1);
  assert.equal(next.finished, true);
  assert.equal(next.winnerId, 1);
  assert.equal(next.players[0].timeline.length, WIN_CARDS);
  assert.throws(() => beginTurn(next), /already finished/);
});

test("turn order wraps around to the first player", () => {
  const match = contestingMatch({
    players: [player(1, "Alice", [2001]), player(2, "Bob", [1995])],
    movie: card(2004),
    activeId: 2,
    activeSlot: 2,
  });

  const { match: next } = resolveTurn(match);
  assert.equal(next.turnIndex, 0);
});

test("resolveTurn leaves the input match untouched", () => {
  const match = contestingMatch({
    players: [
      player(1, "Alice", [2001]),
      player(2, "Bob", [1995], 1),
    ],
    movie: card(2001, "Tie"),
    activeSlot: 1,
    contests: [{ playerId: 2, slot: 2 }],
  });

  const snapshot = JSON.stringify(match);
  resolveTurn(match);
  assert.equal(JSON.stringify(match), snapshot);
});

// --- title matching --------------------------------------------------------

test("titleMatches folds case, punctuation, accents and leading articles", () => {
  assert.ok(titleMatches({ title: "Spider-Man 2" }, "spider man 2"));
  assert.ok(titleMatches({ title: "The Matrix" }, "Matrix"));
  assert.ok(titleMatches({ title: "Matrix" }, "the matrix"));
  assert.ok(titleMatches({ title: "Schindler's List" }, "schindlers list"));
  assert.ok(titleMatches({ title: "Amélie" }, "amelie"));
  assert.ok(
    titleMatches(
      { title: "The Lord of the Rings: The Fellowship of the Ring" },
      "  the   lord of the rings  "
    )
  );
  assert.ok(
    titleMatches(
      { title: "Spirited Away", originalTitle: "千と千尋の神隠し" },
      "千と千尋の神隠し"
    )
  );
});

test("titleMatches rejects wrong, empty and non-string guesses", () => {
  const movie = { title: "Spider-Man 2" };

  assert.equal(titleMatches(movie, "spider man 3"), false);
  assert.equal(titleMatches(movie, ""), false);
  assert.equal(titleMatches(movie, "   "), false);
  assert.equal(titleMatches(movie, "spider"), false);
  assert.equal(titleMatches(movie, null), false);
  assert.equal(titleMatches(null, "anything"), false);
});

test("normalizeTitle produces a comparable form", () => {
  assert.equal(normalizeTitle("  Amélie  "), "amelie");
  assert.equal(normalizeTitle("The  Matrix!"), "matrix");
  assert.equal(normalizeTitle("Spider-Man: No Way Home"), "spider man no way home");
  assert.equal(normalizeTitle("Schindler's List"), "schindlers list");
});

// --- standings and helpers -------------------------------------------------

test("standings ranks by cards, then tokens, then player number", () => {
  const match = {
    players: [
      player(1, "Alice", [2000, 2001], 3),
      player(2, "Bob", [1990, 1991, 1992], 0),
      player(3, "Eve", [2000, 2001], 5),
      player(4, "Steve", [1980], 9),
    ],
  };

  assert.deepEqual(
    standings(match).map((entry) => entry.playerId),
    [2, 3, 1, 4]
  );
});

test("standings uses player number to break exact ties", () => {
  const match = {
    players: [
      player(3, "Eve", [2000], 2),
      player(1, "Alice", [2000], 2),
      player(2, "Bob", [2000], 2),
    ],
  };

  assert.deepEqual(
    standings(match).map((entry) => entry.playerId),
    [1, 2, 3]
  );
});

test("currentPlayer and getPlayer follow the turn state", () => {
  const match = createMatch({
    names: ["Alice", "Bob"],
    deck: [card(2001), card(1995), card(2004)],
  });

  assert.equal(currentPlayer(match).name, "Alice");
  assert.equal(getPlayer(match, 2).name, "Bob");
  assert.throws(() => getPlayer(match, 99), RangeError);

  const active = beginTurn(match);
  assert.equal(currentPlayer(active).name, "Alice");

  const { match: next } = resolveTurn(
    setTitleGuess(setPlacement(active, 2), null)
  );
  assert.equal(currentPlayer(next).name, "Bob");
});
