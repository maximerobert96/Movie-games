// Entry point and multiplayer game loop.

const readline = require("node:readline");
const { stdin: input, stdout: output } = require("node:process");

const {
  MAX_PLAYERS,
  addContest,
  beginTurn,
  canPlayerContest,
  contestMenu,
  createMatch,
  resolveTurn,
  setPlacement,
  setTitleGuess,
} = require("./match.js");
const {
  renderContestBoard,
  renderContestMenu,
  renderGameOver,
  renderResolution,
  renderSetupSummary,
  renderStandings,
  renderTurn,
} = require("./ui.js");
const { fetchMoviePool } = require("./tmdb.js");

const CARDS_PER_PLAYER = 25;
const CANCEL = Symbol("cancel");

const RULES = [
  "Read the plot, then pick a slot on your own timeline.",
  "A correct placement adds the card. First to 10 cards wins.",
  "On your turn you may also guess the title to earn a token.",
  "Other players can spend a token to contest; the first correct",
  "guess wins the card. Everyone starts with 2 tokens.",
  "",
  'Type "q" at any prompt to quit.',
];

function currentWidth() {
  return output.columns || 80;
}

// Prints the current table when a match was already dealt, then signs off.
function sayBye(match = null) {
  if (match !== null && Array.isArray(match.players) && match.players.length > 0) {
    console.log(`\n${renderStandings({ match, width: currentWidth() })}`);
  }
  console.log("\nBye.");
}

// Writes the prompt and waits for one line. Reading through the interface's
// async iterator keeps input typed while the screen renders queued instead of
// dropping it. Returns null on EOF (Ctrl+D).
async function nextLine(lines, prompt) {
  output.write(prompt);
  const { value, done } = await lines.next();
  return done ? null : value;
}

function isQuit(answer) {
  const normalized = answer.trim().toLowerCase();
  return normalized === "q" || normalized === "quit";
}

function renderIntro() {
  return ["Movie Timeline", "==============", "", ...RULES].join("\n");
}

async function askCount(lines) {
  for (;;) {
    const answer = await nextLine(lines, `\nHow many players? (1-${MAX_PLAYERS}): `);
    if (answer === null || isQuit(answer)) return null;

    const count = Number(answer.trim());
    if (Number.isInteger(count) && count >= 1 && count <= MAX_PLAYERS) {
      return count;
    }

    console.log(`\nPlease enter a whole number from 1 to ${MAX_PLAYERS}.`);
  }
}

async function askNames(lines, count) {
  const names = [];

  for (let index = 1; index <= count; index++) {
    const answer = await nextLine(lines, `Player ${index} name: `);
    if (answer === null || isQuit(answer)) return null;

    const name = answer.trim();
    names.push(name === "" ? `Player ${index}` : name);
  }

  return names;
}

// One free retry covers transient network blips and TMDB hiccups.
async function loadPool(size) {
  console.log(`\nShuffling ${size} cards from TMDB...\n`);

  try {
    return await fetchMoviePool({ size });
  } catch (err) {
    console.log(`Deck fetch failed (${err.message}). Retrying once...\n`);
    await new Promise((resolve) => setTimeout(resolve, 1000));
    return fetchMoviePool({ size });
  }
}

async function askSlot(lines, view, slotCount) {
  let prompt = view;

  for (;;) {
    const answer = await nextLine(lines, prompt);
    if (answer === null || isQuit(answer)) return null;

    const slot = Number(answer.trim());
    if (Number.isInteger(slot) && slot >= 1 && slot <= slotCount) return slot;

    console.log(`\nPlease type a slot number from 1 to ${slotCount}, or "q" to quit.`);
    prompt = `Your guess (1-${slotCount}) or "q" to quit: `;
  }
}

// Returns a player id, CANCEL, or null for quit/EOF. Enter and "c" both back
// out of the contest before any token is spent.
async function askContester(lines, match, menu) {
  let prompt = renderContestMenu({ entries: menu.entries, width: currentWidth() });

  for (;;) {
    const answer = await nextLine(lines, prompt);
    if (answer === null || isQuit(answer)) return null;

    const trimmed = answer.trim().toLowerCase();
    if (trimmed === "" || trimmed === "c") return CANCEL;

    const playerId = Number(trimmed);
    if (Number.isInteger(playerId) && canPlayerContest(match, playerId)) {
      return playerId;
    }

    console.log("\nPick one of the numbered players, c=cancel, q=quit.");
    prompt = "Player number (c=cancel, q=quit): ";
  }
}

// Returns a slot, CANCEL, or null for quit/EOF. Cancelling here also spends
// nothing, so the same player could come back later in this turn.
async function askContestSlot(lines, match, active, contester, slots, takenSlots) {
  let prompt = renderContestBoard({
    playerName: contester.name,
    movie: match.turn.movie,
    timeline: active.timeline,
    width: currentWidth(),
    slots,
    takenSlots,
  });

  for (;;) {
    const answer = await nextLine(lines, prompt);
    if (answer === null || isQuit(answer)) return null;

    const trimmed = answer.trim().toLowerCase();
    if (trimmed === "" || trimmed === "c") return CANCEL;

    const slot = Number(trimmed);
    if (Number.isInteger(slot) && slots.includes(slot)) return slot;

    console.log(`\nPick one of these slots: ${slots.join(", ")}. c=cancel.`);
    prompt = `Your guess (${slots.join(", ")}), c=cancel, q=quit: `;
  }
}

function takenSlotLabels(match, active) {
  const labels = {};
  labels[match.turn.slot] = `guessed by ${active.name}`;

  for (const contest of match.turn.contests) {
    const player = match.players.find((candidate) => candidate.id === contest.playerId);
    labels[contest.slot] = `guessed by ${player.name}`;
  }

  return labels;
}

// The contest loop. Returns the updated match, or null when the player quits.
async function runContests(lines, match) {
  for (;;) {
    const menu = contestMenu(match);
    const anyoneCanContest = menu.entries.some((entry) => entry.eligible);
    if (menu.slots.length === 0 || !anyoneCanContest) return match;

    const active = match.players.find((player) => player.id === match.turn.playerId);
    const answer = await nextLine(
      lines,
      `\nDoes anyone want to contest ${active.name}'s guess? (y/N): `
    );
    if (answer === null || isQuit(answer)) return null;

    const wants = answer.trim().toLowerCase();
    if (wants !== "y" && wants !== "yes") return match;

    const chosen = await askContester(lines, match, menu);
    if (chosen === null) return null;
    if (chosen === CANCEL) {
      console.log("\nContest canceled. No token spent.");
      continue;
    }

    const contester = match.players.find((player) => player.id === chosen);
    const slot = await askContestSlot(
      lines,
      match,
      active,
      contester,
      menu.slots,
      takenSlotLabels(match, active)
    );
    if (slot === null) return null;
    if (slot === CANCEL) {
      console.log(`\n${contester.name} backs out. No token spent.`);
      continue;
    }

    match = addContest(match, chosen, slot);
  }
}

async function play(lines) {
  console.log(renderIntro());

  const playerCount = await askCount(lines);
  if (playerCount === null) {
    sayBye();
    return;
  }

  const names = await askNames(lines, playerCount);
  if (names === null) {
    sayBye();
    return;
  }

  const deckSize = CARDS_PER_PLAYER * playerCount;
  let pool;
  try {
    pool = await loadPool(deckSize);
  } catch (err) {
    console.error(`\nCould not build the deck: ${err.message}`);
    console.error("Check API_READ_ACCESS_TOKEN in .env and your connection, then try again.");
    process.exitCode = 1;
    return;
  }

  if (pool.length < playerCount + 1) {
    console.error(
      `\nTMDB returned only ${pool.length} usable movie(s), not enough for ${playerCount} player(s). Try again in a moment.`
    );
    process.exitCode = 1;
    return;
  }

  let match = createMatch({ names, deck: pool });
  console.log(`\n${renderSetupSummary({ match, width: currentWidth() })}`);

  const start = await nextLine(lines, "\nPress Enter to start. ");
  if (start === null || isQuit(start)) {
    sayBye(match);
    return;
  }

  while (!match.finished) {
    const next = beginTurn(match);
    if (next === null) break;
    match = next;

    const active = match.players[match.turnIndex];
    const view = renderTurn({
      player: active,
      movie: match.turn.movie,
      width: currentWidth(),
      round: match.round,
    });

    const slot = await askSlot(lines, view, active.timeline.length + 1);
    if (slot === null) {
      sayBye(match);
      return;
    }
    match = setPlacement(match, slot);

    const title = await nextLine(lines, "Guess the movie name? (Press Enter to skip): ");
    if (title === null || isQuit(title)) {
      sayBye(match);
      return;
    }
    match = setTitleGuess(match, title);

    const contested = await runContests(lines, match);
    if (contested === null) {
      sayBye(match);
      return;
    }
    match = contested;

    const { match: resolved, outcome } = resolveTurn(match);
    match = resolved;
    console.log(`\n${renderResolution({ match, outcome, width: currentWidth() })}\n`);
  }

  console.log(`${renderGameOver({ match, width: currentWidth() })}\n`);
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
