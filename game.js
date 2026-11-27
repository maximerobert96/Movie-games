// Pure timeline and deck logic for the movie timeline game. No I/O here.
//
// A timeline is an array of movie cards ({ id, title, year, ... }) kept sorted
// by release year. Cards with the same year may appear in any order: the
// player decides where their card goes inside a same-year block.
//
// Slots are 1-based and are what the player types. For a timeline of n cards
// there are n + 1 slots: slot 1 inserts before the first card, slot n + 1 after
// the last.
//
// A guess is correct exactly when inserting the card at that slot leaves the
// timeline sorted by year. That one rule also covers ties: a slot next to an
// existing card of the same year is correct on either side, while a different
// year still has to land between its neighbours.

function assertTimeline(timeline) {
  if (!Array.isArray(timeline)) {
    throw new TypeError("timeline must be an array");
  }
}

function assertMovie(movie) {
  if (!movie || typeof movie !== "object" || !Number.isInteger(movie.year)) {
    throw new TypeError("movie must be an object with an integer year");
  }
}

function assertSlot(timeline, slot) {
  const slotCount = timeline.length + 1;
  if (!Number.isInteger(slot) || slot < 1 || slot > slotCount) {
    throw new RangeError(`slot must be an integer between 1 and ${slotCount} (got ${slot})`);
  }
}

// True when placing `movie` in `slot` keeps the timeline sorted by year.
function isCorrectSlot(timeline, slot, movie) {
  assertTimeline(timeline);
  assertSlot(timeline, slot);
  assertMovie(movie);

  const index = slot - 1;
  const before = timeline[index - 1];
  const after = timeline[index];

  return (!before || before.year <= movie.year) && (!after || movie.year <= after.year);
}

// The leftmost slot that would keep the timeline sorted. For a year that
// already exists this points just before the first card of that year; any slot
// inside the tie block is still a correct guess, this is only used for
// feedback text and tests.
function findCorrectSlot(timeline, movie) {
  assertTimeline(timeline);
  assertMovie(movie);

  const index = timeline.findIndex((card) => card.year >= movie.year);
  return index === -1 ? timeline.length + 1 : index + 1;
}

// Returns a new timeline with `movie` inserted at `slot`; the input is not
// modified. Callers are expected to check isCorrectSlot first, so a card can
// only be added on a correct guess (and keeps the player's chosen order inside
// a same-year block).
function insertAt(timeline, slot, movie) {
  assertTimeline(timeline);
  assertSlot(timeline, slot);
  assertMovie(movie);

  const index = slot - 1;
  return [...timeline.slice(0, index), movie, ...timeline.slice(index)];
}

// The deck is a plain array used as a queue. The pool arrives shuffled from
// tmdb.js, so this only makes a copy; it does not shuffle.
function createDeck(cards) {
  if (!Array.isArray(cards)) {
    throw new TypeError("cards must be an array");
  }
  return cards.slice();
}

// Removes and returns the next card, or null when the deck is empty.
function drawCard(deck) {
  if (!Array.isArray(deck)) {
    throw new TypeError("deck must be an array");
  }
  return deck.length > 0 ? deck.shift() : null;
}

module.exports = {
  isCorrectSlot,
  findCorrectSlot,
  insertAt,
  createDeck,
  drawCard,
};
