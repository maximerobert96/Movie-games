const test = require("node:test");
const assert = require("node:assert/strict");

const { renderRound, renderTimeline, renderResult } = require("./ui.js");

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
    const output = renderRound({ movie, timeline, width, round: 2, score: 1, streak: 1 });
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
