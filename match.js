// Pure multiplayer rules for Movie Timeline. No I/O here.
//
// A match owns the players (each with their own timeline and tokens), the deck
// and whose turn it is. A turn moves through three phases:
//
//   placing     the active player picks a slot on their own timeline
//   title       they may guess the movie title; the verdict stays hidden
//   contesting  other players spend a token, one contest each, and pick a
//               still-free slot on the active player's timeline
//
// resolveTurn() reveals the outcome. Guesses are checked in order (active
// player first, then contests in the order they volunteered):
//   - the first correct guess wins the card, which joins that player's board;
//   - every other correct contest guesser gets their token back;
//   - the active player earns a token only if both their placement and their
//     title guess were right;
//   - if nobody was right, the card is discarded.
//
// Functions return a new match and never mutate their arguments.

const { drawCard, findCorrectSlot, insertAt, isCorrectSlot } = require("./game.js");

const MAX_PLAYERS = 8;
const STARTING_TOKENS = 2;
const WIN_CARDS = 10;

function requireTurn(match) {
  if (!match || typeof match !== "object" || !match.turn) {
    throw new Error("no turn in progress");
  }
}

function requirePhase(match, phase) {
  requireTurn(match);
  if (match.turn.phase !== phase) {
    throw new Error(`expected phase "${phase}", got "${match.turn.phase}"`);
  }
}

function currentPlayer(match) {
  return match.players[match.turnIndex];
}

function getPlayer(match, playerId) {
  const player = match.players.find((candidate) => candidate.id === playerId);
  if (!player) throw new RangeError(`unknown player id ${playerId}`);
  return player;
}

function createMatch({ names, deck }) {
  if (!Array.isArray(names) || names.length < 1 || names.length > MAX_PLAYERS) {
    throw new RangeError(`names must contain 1 to ${MAX_PLAYERS} players`);
  }
  if (names.some((name) => typeof name !== "string" || name.trim() === "")) {
    throw new TypeError("every player needs a non-empty name");
  }
  if (!Array.isArray(deck) || deck.length < names.length) {
    throw new RangeError("the deck needs at least one starting card per player");
  }

  const remaining = deck.slice();
  const players = names.map((name, index) => ({
    id: index + 1,
    name: name.trim(),
    tokens: STARTING_TOKENS,
    timeline: [drawCard(remaining)],
  }));

  return {
    players,
    deck: remaining,
    turnIndex: 0,
    round: 0,
    finished: false,
    winnerId: null,
    turn: null,
  };
}

// Draws the next movie and puts the current player on the clock. Returns null
// when the deck is exhausted, which is the secondary end-of-game trigger.
function beginTurn(match) {
  if (match.finished) throw new Error("the match is already finished");
  if (match.turn) throw new Error("a turn is already in progress");

  const deck = match.deck.slice();
  const movie = drawCard(deck);
  if (movie === null) return null;

  return {
    ...match,
    deck,
    round: match.round + 1,
    turn: {
      playerId: currentPlayer(match).id,
      movie,
      slot: null,
      titleGuess: null,
      contests: [],
      phase: "placing",
    },
  };
}

function setPlacement(match, slot) {
  requirePhase(match, "placing");
  const active = getPlayer(match, match.turn.playerId);
  const slotCount = active.timeline.length + 1;

  if (!Number.isInteger(slot) || slot < 1 || slot > slotCount) {
    throw new RangeError(`slot must be an integer between 1 and ${slotCount} (got ${slot})`);
  }

  return { ...match, turn: { ...match.turn, slot, phase: "title" } };
}

function setTitleGuess(match, guess) {
  requirePhase(match, "title");
  if (guess !== null && guess !== undefined && typeof guess !== "string") {
    throw new TypeError("the title guess must be a string, null or undefined");
  }

  const trimmed = typeof guess === "string" ? guess.trim() : "";
  return {
    ...match,
    turn: {
      ...match.turn,
      titleGuess: trimmed === "" ? null : trimmed,
      phase: "contesting",
    },
  };
}

// Free slots on the active player's timeline: everything except the active
// player's guess and the guesses already made by contestants.
function availableSlots(match) {
  requirePhase(match, "contesting");
  const active = getPlayer(match, match.turn.playerId);
  const taken = new Set([
    match.turn.slot,
    ...match.turn.contests.map((contest) => contest.slot),
  ]);

  const slots = [];
  for (let slot = 1; slot <= active.timeline.length + 1; slot++) {
    if (!taken.has(slot)) slots.push(slot);
  }
  return slots;
}

// Everything the contest prompt needs: every non-active player, whether they
// can contest, and why not when they can't. Tokenless and already-guessed
// players stay in the list so the UI can show them without a number.
function contestMenu(match) {
  requirePhase(match, "contesting");
  const slots = availableSlots(match);
  const activeId = match.turn.playerId;
  const contested = new Set(match.turn.contests.map((contest) => contest.playerId));

  const entries = match.players
    .filter((player) => player.id !== activeId)
    .map((player) => {
      let reason = null;
      if (player.tokens <= 0) reason = "no tokens";
      else if (contested.has(player.id)) reason = "already guessed";
      else if (slots.length === 0) reason = "no free slots";

      return {
        playerId: player.id,
        name: player.name,
        tokens: player.tokens,
        eligible: reason === null,
        reason,
      };
    });

  return { entries, slots };
}

function canPlayerContest(match, playerId) {
  requirePhase(match, "contesting");
  const player = match.players.find((candidate) => candidate.id === playerId);
  if (!player) return false;
  if (player.id === match.turn.playerId) return false;
  if (player.tokens <= 0) return false;
  if (match.turn.contests.some((contest) => contest.playerId === playerId)) return false;
  return availableSlots(match).length > 0;
}

// Records a contest and spends the token. The token is only spent once a valid
// slot has been submitted, so selecting a player and backing out is free.
function addContest(match, playerId, slot) {
  requirePhase(match, "contesting");
  if (!canPlayerContest(match, playerId)) {
    throw new Error(`player ${playerId} cannot contest this turn`);
  }

  const slots = availableSlots(match);
  if (!slots.includes(slot)) {
    throw new RangeError(`slot must be one of ${slots.join(", ")} (got ${slot})`);
  }

  const players = match.players.map((player) =>
    player.id === playerId ? { ...player, tokens: player.tokens - 1 } : player
  );

  return {
    ...match,
    players,
    turn: {
      ...match.turn,
      contests: [...match.turn.contests, { playerId, slot }],
    },
  };
}

function normalizeTitle(value) {
  return String(value)
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[’']/g, "")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim()
    .replace(/^(the|a|an)\s+/, "");
}

// Accepted answers: the localized title, the original title, and the part
// before a colon in either of them.
function titleCandidates(movie) {
  const candidates = new Set();

  for (const raw of [movie.title, movie.originalTitle]) {
    if (!raw) continue;
    candidates.add(normalizeTitle(raw));

    const colon = raw.indexOf(":");
    if (colon > 0) candidates.add(normalizeTitle(raw.slice(0, colon)));
  }

  candidates.delete("");
  return candidates;
}

function titleMatches(movie, guess) {
  if (!movie || typeof guess !== "string") return false;
  const normalized = normalizeTitle(guess);
  return normalized !== "" && titleCandidates(movie).has(normalized);
}

function resolveTurn(match) {
  requirePhase(match, "contesting");

  const turn = match.turn;
  const active = getPlayer(match, turn.playerId);
  const activeTimeline = active.timeline;

  const guesses = [
    { playerId: active.id, slot: turn.slot },
    ...turn.contests.map((contest) => ({ ...contest })),
  ].map((guess) => ({
    ...guess,
    correct: isCorrectSlot(activeTimeline, guess.slot, turn.movie),
  }));

  const winningGuess = guesses.find((guess) => guess.correct) ?? null;
  const winnerId = winningGuess === null ? null : winningGuess.playerId;

  const titleCorrect = turn.titleGuess !== null && titleMatches(turn.movie, turn.titleGuess);
  const titleTokenAwarded = titleCorrect && guesses[0].correct;

  const refundedPlayerIds = guesses
    .filter((guess, index) => index > 0 && guess.correct && guess.playerId !== winnerId)
    .map((guess) => guess.playerId);

  const players = match.players.map((player) => ({ ...player }));

  for (const playerId of refundedPlayerIds) {
    players.find((player) => player.id === playerId).tokens += 1;
  }
  if (titleTokenAwarded) {
    players.find((player) => player.id === active.id).tokens += 1;
  }

  if (winnerId !== null) {
    const winner = players.find((player) => player.id === winnerId);
    if (winnerId === active.id) {
      winner.timeline = insertAt(winner.timeline, turn.slot, turn.movie);
    } else {
      // The contest was played on the active player's board, so the winner's
      // own board gets the card at its correct position.
      winner.timeline = insertAt(
        winner.timeline,
        findCorrectSlot(winner.timeline, turn.movie),
        turn.movie
      );
    }
  }

  const winner = winnerId === null ? null : players.find((player) => player.id === winnerId);
  const gameWinnerId =
    winner !== null && winner.timeline.length >= WIN_CARDS ? winner.id : null;

  return {
    match: {
      ...match,
      players,
      turn: null,
      turnIndex: (match.turnIndex + 1) % match.players.length,
      finished: gameWinnerId !== null,
      winnerId: gameWinnerId,
    },
    outcome: {
      activePlayerId: turn.playerId,
      movie: turn.movie,
      guesses,
      winnerId,
      discarded: winnerId === null,
      titleGuess: turn.titleGuess,
      titleCorrect,
      titleTokenAwarded,
      refundedPlayerIds,
      gameWinnerId,
    },
  };
}

// Cards first, then tokens, then player number. A deck-exhaustion finish can
// still be a draw when two players match on both.
function standings(match) {
  return match.players
    .map((player) => ({
      playerId: player.id,
      name: player.name,
      cards: player.timeline.length,
      tokens: player.tokens,
    }))
    .sort((a, b) => b.cards - a.cards || b.tokens - a.tokens || a.playerId - b.playerId);
}

module.exports = {
  MAX_PLAYERS,
  STARTING_TOKENS,
  WIN_CARDS,
  createMatch,
  beginTurn,
  setPlacement,
  setTitleGuess,
  availableSlots,
  contestMenu,
  canPlayerContest,
  addContest,
  resolveTurn,
  currentPlayer,
  getPlayer,
  standings,
  normalizeTitle,
  titleMatches,
};
