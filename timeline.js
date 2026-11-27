// Entry point and game loop. Step 5 plays from a hardcoded deck so the game
// works without network access; step 6 swaps in the TMDB pool.

const readline = require("node:readline");
const { stdin: input, stdout: output } = require("node:process");

const { createDeck, drawCard, insertAt, isCorrectSlot } = require("./game.js");
const { renderRound, renderResult, renderTimeline } = require("./ui.js");
const demoDeck = require("./demo-deck.js");

const RULES = [
  "Read the plot, then type the number of the slot where the movie",
  "belongs. Title and release year are revealed after you guess.",
  "",
  "A correct card joins your timeline; a wrong one is discarded.",
  "Movies with the same year may go on either side of each other.",
  "",
  'Type "q" at any prompt to quit.',
];

function currentWidth() {
  return output.columns || 80;
}

function renderIntro(startingCard) {
  return [
    "Movie Timeline",
    "==============",
    "",
    ...RULES,
    "",
    "Your starting movie:",
    "",
    renderTimeline({ timeline: [startingCard], width: currentWidth() }),
    "",
    "Press Enter to start. ",
  ].join("\n");
}

function renderFinalScore(score, rounds) {
  if (rounds === 0) {
    return "Deck exhausted. No rounds were played.";
  }
  const percent = Math.round((score / rounds) * 100);
  return ["Deck exhausted.", "", `Final score: ${score} of ${rounds} correct (${percent}%).`].join(
    "\n"
  );
}

// Writes the prompt and waits for one line. Reading through the interface's
// async iterator (instead of rl.question) means lines typed or pasted while
// the screen is rendering stay queued instead of being dropped. Returns null
// on EOF (Ctrl+D).
async function nextLine(lines, prompt) {
  output.write(prompt);
  const { value, done } = await lines.next();
  return done ? null : value;
}

function isQuit(answer) {
  const normalized = answer.trim().toLowerCase();
  return normalized === "q" || normalized === "quit";
}

// Asks until the answer is a valid slot or a quit command. The whole round
// view doubles as the first prompt; retries get a short prompt instead of
// reprinting the plot and timeline.
async function askForSlot(lines, renderedRound, slotCount) {
  let prompt = renderedRound;

  for (;;) {
    const answer = await nextLine(lines, prompt);
    if (answer === null || isQuit(answer)) return null;

    const slot = Number(answer.trim());
    if (Number.isInteger(slot) && slot >= 1 && slot <= slotCount) return slot;

    console.log(`\nPlease type a slot number from 1 to ${slotCount}, or "q" to quit.`);
    prompt = `Your guess (1-${slotCount}) or "q" to quit: `;
  }
}

async function play(lines) {
  const deck = createDeck(demoDeck);
  const startingCard = drawCard(deck);

  if (!startingCard) {
    console.log("The deck is empty, nothing to play.");
    return;
  }

  const start = await nextLine(lines, renderIntro(startingCard));
  if (start === null || isQuit(start)) {
    console.log("\nBye.");
    return;
  }

  let timeline = [startingCard];
  let score = 0;
  let round = 0;

  for (let card = drawCard(deck); card !== null; card = drawCard(deck)) {
    round++;
    const slotCount = timeline.length + 1;
    const roundView = renderRound({
      movie: card,
      timeline,
      width: currentWidth(),
      round,
      score,
    });

    const slot = await askForSlot(lines, roundView, slotCount);
    if (slot === null) {
      console.log(`\nYou scored ${score} of ${round - 1}. Bye.`);
      return;
    }

    const correct = isCorrectSlot(timeline, slot, card);
    if (correct) {
      timeline = insertAt(timeline, slot, card);
      score++;
    }

    console.log(`\n${renderResult({ correct, movie: card, timeline, width: currentWidth() })}\n`);
  }

  console.log(`\n${renderFinalScore(score, round)}\n`);
}

async function main() {
  const rl = readline.createInterface({ input, output });

  rl.on("SIGINT", () => {
    console.log("\nBye.");
    process.exit(0);
  });

  try {
    await play(rl[Symbol.asyncIterator]());
  } finally {
    rl.close();
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`\nError: ${err.message}`);
    process.exitCode = 1;
  });
}
