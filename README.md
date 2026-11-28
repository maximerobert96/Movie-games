# Movie Timeline

A terminal party game about guessing where a film's release year belongs on a
timeline. One player at a time reads a plot summary with the title and year
hidden, picks a slot on their own timeline, and may try to name the movie.
Everyone else can spend a token to contest the placement. The first correct
guess wins the card.

```
  1  ────────────────────────────────────────
     2001   Harry Potter and the Sorcerer's Stone
  2  ────────────────────────────────────────
     2004   Spider-Man 2
  3  ────────────────────────────────────────
```

A correct placement adds the card. A wrong one reveals the answer and discards
the card, unless a contestant got it right. First player to **10 cards** wins.
The same game works solo; contests simply never happen.

## Requirements

- Node.js **20.6 or newer** (built-in `fetch` and `--env-file`; no dependencies)
- A TMDB account with a v4 **API Read Access Token**

There is no `npm install` step.

## Setup

1. Sign in at [themoviedb.org](https://www.themoviedb.org/), then go to
   **Settings → API** and copy the **API Read Access Token** (the long `eyJ…`
   value, not the short API key).
2. Create a `.env` file in the project root:

   ```
   API_READ_ACCESS_TOKEN=your_token_here
   ```

3. Run `npm start`.

`npm start` loads the file with `node --env-file=.env timeline.js`. `.env` is
git-ignored, so your token stays out of the repository. The short `API_KEY` is
not used by the game.

## Rules

### Players and tokens

- **1 to 8 players.** Each player enters a name and keeps a fixed player
  number. Everyone starts with one **distinct random** movie on their own
  timeline and **2 tokens**.
- Timelines are personal: your cards only help you. Starting cards are shown to
  everyone before play begins.
- All timelines stay sorted by release year. A movie that shares a year with an
  existing card may sit on either side of it, so a slot next to a same-year card
  is always correct.

### A turn

1. **Placement.** The active player sees the plot summary, with title and year
   hidden, and picks one of the numbered slots on their own timeline. A timeline
   of *n* cards has *n + 1* slots.
2. **Title guess (optional).** The player may type the movie's title. The verdict
   is hidden until the turn resolves. Case, accents, punctuation and leading
   articles (`the`, `a`, `an`) are ignored; the localized title, the original
   title, or the part before a colon are all accepted. Typos are not matched
   fuzzily.
3. **Contests.** Other players may contest the active player's placement by
   spending one token and choosing a still-free slot on the active player's
   timeline. Slots already used this turn are locked, and contest guesses are
   made on the active player's board. Each player gets at most one contest per
   turn, and a player with no tokens cannot contest. A token is only charged once
   a valid slot is submitted. Cancelling at either the player menu or the board
   costs nothing, returns to the "Does anyone want to contest …?" prompt, and
   leaves that player eligible to try again. If nobody can contest, or no free
   slots remain, the contest phase is skipped.

### Resolving the turn

Guesses are checked in order: the active player first, then contesters in the
order they volunteered.

- The **first correct guess wins the card**. If the active player wins, the card
  goes into their timeline at the chosen slot. If a contester wins, the card is
  inserted at the correct position on the contester's own timeline.
- Every **other correct contester gets their token back**. A wrong contester
  loses the token.
- The active player earns **+1 token only if both their placement and title
  guess were right**.
- If nobody is correct, the card is discarded.

There is no token cap.

### Winning

The first player to reach **10 cards** in their timeline wins immediately. The
starting card counts, so it takes nine successful additions after setup. If the
deck runs out first, the player with the most cards wins; ties go to the most
tokens, and if both are tied the game is a draw. Player number only orders the
table.

## Playing

```
npm start
```

The game asks for the number of players (1–8) and their names (blank becomes
"Player 1", "Player 2", and so on), then fetches the deck and shows everyone's
starting movie. Press Enter to begin. With one player, contest prompts are
skipped; tokens are still tracked but cannot be spent.

Each turn shows the active player's cards, tokens and round number, followed by
the plot and their timeline. Prompts accept:

| Input | Meaning |
| --- | --- |
| A slot number | Place the movie in that slot |
| Enter at the title prompt | Skip the title guess |
| `y` / `n` at the contest prompt | Open or skip the contest phase |
| A player number, then a slot number | Spend a token and contest |
| `c` or Enter while contesting | Cancel; no token is spent |
| `q` or `quit` | Quit and print the current standings |

The game is text-only and keeps no save file.

## Deck sizing

The deck for a match is **`CARDS_PER_PLAYER` × players**, where
`CARDS_PER_PLAYER` is `25` at the top of `timeline.js`. The deck is fetched after
setup, once the player count and names are known. A five-player game asks TMDB
for 125 cards. Each player draws one starting card from that pool, so a game has
plenty of turns before the deck (or the 10-card target) ends it. Lower
`CARDS_PER_PLAYER` for a shorter session.

`POOL_SIZE` in `tmdb.js` (`25`) is only the default for the `npm run deck`
sample. It does not cap a real match. More players mean more TMDB pages, so the
first load takes a little longer.

## How the deck is built

Movies come from TMDB's `discover` endpoint: 70% from random pages of the
top-rated list, 30% from random pages of the popular list. Pages are drawn from
the first 100 of each list (2000 movies per source), which keeps recognizable
films in and filler out.

A candidate must have:

- a release date in the past,
- at least 500 votes (1000 for the top-rated source),
- a runtime of at least 60 minutes,
- an overview of at least 80 characters,
- a genre other than documentary or TV movie.

The pool is deduplicated by TMDB id and shuffled. The thresholds and page ranges
live next to `POOL_SIZE` at the top of `tmdb.js`.

## Commands

| Command | What it does |
| --- | --- |
| `npm start` | Play a match |
| `npm test` | Run the unit tests (`node:test`, no dependencies) |
| `npm run deck` | Fetch a sample deck and print five cards, for checking deck quality |
| `npm run search -- inception` | Search TMDB and show which results would be usable in a deck |
| `npm run ui` | Render every UI screen from hardcoded data, no network |

`npm run deck` and `npm run search` need a valid token in `.env`. `npm run ui`
does not.

## Files

| File | Role |
| --- | --- |
| `timeline.js` | Entry point, deck loading and the multiplayer game loop |
| `match.js` | Pure multiplayer rules: players, tokens, contests, turn resolution, standings |
| `game.js` | Pure card logic: slot correctness, ties, insertion, deck draw |
| `ui.js` | Pure string rendering: setup, turns, contests, resolution, game over |
| `tmdb.js` | TMDB client, deck builder and debug CLI |
| `game.test.js`, `match.test.js`, `ui.test.js` | Unit tests |

No I/O happens in `game.js`, `match.js` or `ui.js`, so the rules and layout can
be tested without a token or a terminal.

## Notes

- A wrong guess never ends the game by itself; you just lose the card (and a
  contest token, if you spent one).
- Timelines stay sorted by year. When a year already exists, the slot you
  picked decides the order inside that year's block.
- Tested with Node 22.
- Deferred for a v3: finish the current round after someone reaches 10 cards
  instead of stopping the instant the tenth card lands.

## AI disclaimer

**DeepSeek V4.1 Flash 1017** (model ID `deepseek/deepseek-v4.1-flash-1017`), an
AI assistant running in the OpenCode coding harness was used for this project. 
I (Max) have been reviewing the code for each submit, and I take responsibility for any
mistakes in the code, I just wanted to make it clear that AI was used for this project.
This is also not just AI, I've been making changes as well, and all the ideas are mine
(even though the game is inspired by the board game Hitster), but I know that with AI use,
this can sound like a "trust me bro."
Movie data comes from TMDB and can be incomplete or wrong.

---

This product uses the TMDB API but is not endorsed or certified by TMDB.
