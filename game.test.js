const test = require("node:test");
const assert = require("node:assert/strict");

const {
  createDeck,
  drawCard,
  findCorrectSlot,
  insertAt,
  isCorrectSlot,
} = require("./game.js");

function card(year, title = `Movie ${year}`) {
  return { id: `${title}-${year}`, title, year, overview: "A plot." };
}

function isSorted(timeline) {
  return timeline.every(
    (movie, index) => index === 0 || timeline[index - 1].year <= movie.year
  );
}

function validSlots(timeline, year) {
  const slots = [];
  for (let slot = 1; slot <= timeline.length + 1; slot++) {
    if (isCorrectSlot(timeline, slot, card(year))) slots.push(slot);
  }
  return slots;
}

// Every sorted timeline of up to `maxLength` cards whose years come from
// YEAR_POOL, used for the brute-force check below.
const YEAR_POOL = [1990, 1995, 2000];

function sortedTimelines(maxLength) {
  const timelines = [[]];

  function build(current) {
    if (current.length === maxLength) return;
    for (const year of YEAR_POOL) {
      if (current.length > 0 && year < current[current.length - 1]) continue;
      const next = [...current, year];
      timelines.push(next);
      build(next);
    }
  }

  build([]);
  return timelines;
}

// --- isCorrectSlot ---------------------------------------------------------

test("empty timeline only accepts slot 1", () => {
  assert.deepEqual(validSlots([], 1987), [1]);
});

test("a card can go before or after a single existing card", () => {
  const timeline = [card(2001)];

  assert.deepEqual(validSlots(timeline, 1998), [1]);
  assert.deepEqual(validSlots(timeline, 2004), [2]);
});

test("a card between two others is only correct in the middle", () => {
  const timeline = [card(1994), card(2004)];

  assert.deepEqual(validSlots(timeline, 1999), [2]);
});

test("the same year is correct on either side of an existing card", () => {
  const timeline = [card(2001)];

  assert.deepEqual(validSlots(timeline, 2001), [1, 2]);
});

test("a same-year card accepts every slot inside the tie block", () => {
  const timeline = [card(2001), card(2004), card(2004), card(2010)];

  assert.deepEqual(validSlots(timeline, 2004), [2, 3, 4]);
});

test("a tie never lets an unrelated year through", () => {
  const timeline = [card(2001, "A"), card(2001, "B")];

  assert.deepEqual(validSlots(timeline, 2004), [3]);
  assert.deepEqual(validSlots(timeline, 1998), [1]);
});

test("isCorrectSlot matches 'the resulting timeline is sorted' for every slot", () => {
  const movieYears = [1980, 1990, 1995, 2000, 2010];

  for (const years of sortedTimelines(3)) {
    const timeline = years.map((year, index) => card(year, `Movie ${index}`));

    for (const year of movieYears) {
      const movie = card(year, "New Movie");
      for (let slot = 1; slot <= timeline.length + 1; slot++) {
        assert.equal(
          isCorrectSlot(timeline, slot, movie),
          isSorted(insertAt(timeline, slot, movie)),
          `timeline [${years}] + ${year} at slot ${slot}`
        );
      }

      // findCorrectSlot must return a correct slot, and the leftmost one:
      // every earlier slot has to be wrong.
      const correctSlot = findCorrectSlot(timeline, movie);
      assert.equal(
        isCorrectSlot(timeline, correctSlot, movie),
        true,
        `findCorrectSlot [${years}] + ${year} returned ${correctSlot}`
      );
      for (let earlier = 1; earlier < correctSlot; earlier++) {
        assert.equal(
          isCorrectSlot(timeline, earlier, movie),
          false,
          `findCorrectSlot [${years}] + ${year} skipped earlier slot ${earlier}`
        );
      }
    }
  }
});

test("the worked example from the design: 2001, then 2004, then 2003", () => {
  let timeline = [card(2001, "Harry Potter and the Sorcerer's Stone")];

  assert.equal(isCorrectSlot(timeline, 2, card(2004, "Spider-Man 2")), true);
  timeline = insertAt(timeline, 2, card(2004, "Spider-Man 2"));
  assert.deepEqual(timeline.map((movie) => movie.title), [
    "Harry Potter and the Sorcerer's Stone",
    "Spider-Man 2",
  ]);

  // Kill Bill (2003) belongs in the middle; before 2001 and after 2004 are
  // both wrong.
  assert.deepEqual(validSlots(timeline, 2003), [2]);
});

test("findCorrectSlot points at the leftmost correct slot", () => {
  const timeline = [card(2001, "A"), card(2004, "B"), card(2004, "C")];

  assert.equal(findCorrectSlot(timeline, card(1998)), 1);
  assert.equal(findCorrectSlot(timeline, card(2001)), 1);
  assert.equal(findCorrectSlot(timeline, card(2002)), 2);
  assert.equal(findCorrectSlot(timeline, card(2004)), 2);
  assert.equal(findCorrectSlot(timeline, card(2007)), 4);
});

// --- insertAt --------------------------------------------------------------

test("insertAt can insert at the start, middle and end", () => {
  const first = card(1994, "First");
  const last = card(2004, "Last");
  const timeline = [first, last];
  const middle = card(1999, "Middle");

  assert.deepEqual(insertAt(timeline, 1, middle), [middle, first, last]);
  assert.deepEqual(insertAt(timeline, 2, middle), [first, middle, last]);
  assert.deepEqual(insertAt(timeline, 3, middle), [first, last, middle]);
  assert.deepEqual(insertAt([], 1, middle), [middle]);
});

test("insertAt keeps the player's chosen order inside a same-year block", () => {
  const timeline = [card(2001, "Before"), card(2004, "A"), card(2004, "B")];
  const newcomer = card(2004, "Newcomer");

  assert.deepEqual(
    insertAt(timeline, 2, newcomer).map((movie) => movie.title),
    ["Before", "Newcomer", "A", "B"]
  );
  assert.deepEqual(
    insertAt(timeline, 4, newcomer).map((movie) => movie.title),
    ["Before", "A", "B", "Newcomer"]
  );
});

test("insertAt returns a new array and leaves the input alone", () => {
  const timeline = [card(2001, "A"), card(2004, "B")];
  const original = [...timeline];

  const updated = insertAt(timeline, 2, card(2003, "New"));

  assert.notEqual(updated, timeline);
  assert.deepEqual(timeline, original);
  assert.equal(updated.length, 3);
});

// --- validation ------------------------------------------------------------

test("slot validation rejects out-of-range and non-integer slots", () => {
  const timeline = [card(2001), card(2004)];

  for (const slot of [0, 4, -1, 1.5, "2", NaN, Infinity, null, undefined]) {
    assert.throws(() => isCorrectSlot(timeline, slot, card(2000)), RangeError);
    assert.throws(() => insertAt(timeline, slot, card(2000)), RangeError);
  }
});

test("movie validation rejects objects without an integer year", () => {
  const timeline = [card(2001)];

  for (const movie of [null, undefined, {}, { year: "2001" }, { year: 2001.5 }, { year: NaN }]) {
    assert.throws(() => isCorrectSlot(timeline, 1, movie), TypeError);
    assert.throws(() => insertAt(timeline, 1, movie), TypeError);
  }
});

test("timeline validation rejects non-arrays", () => {
  assert.throws(() => isCorrectSlot(null, 1, card(2001)), TypeError);
  assert.throws(() => insertAt("timeline", 1, card(2001)), TypeError);
});

// --- deck ------------------------------------------------------------------

test("createDeck copies the pool instead of aliasing it", () => {
  const pool = [card(2001, "A"), card(2004, "B")];
  const deck = createDeck(pool);

  assert.notEqual(deck, pool);
  assert.deepEqual(deck, pool);
  assert.throws(() => createDeck(null), TypeError);
});

test("drawCard hands out cards in order and then returns null", () => {
  const first = card(2001, "A");
  const second = card(2004, "B");
  const deck = createDeck([first, second]);

  assert.equal(drawCard(deck), first);
  assert.equal(drawCard(deck), second);
  assert.equal(drawCard(deck), null);
  assert.deepEqual(deck, []);
});

test("drawCard does not touch the original pool", () => {
  const pool = [card(2001, "A"), card(2004, "B")];
  const deck = createDeck(pool);

  drawCard(deck);

  assert.equal(pool.length, 2);
});
