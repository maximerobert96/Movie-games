# Movie Timeline

A terminal game about guessing where a film's release year belongs on your
timeline. Each turn shows a plot summary with the title and year hidden; you
pick one of the numbered slots, and only then find out what the movie was and
whether it joined your timeline.

```
  1  ────────────────────────────────────────
     2001   Harry Potter and the Sorcerer's Stone
  2  ────────────────────────────────────────
     2004   Spider-Man 2
  3  ────────────────────────────────────────
```

A correct guess adds the card. A wrong guess reveals the answer and discards
it. Movies that share a year can sit on either side of each other, so a slot
next to a same-year card is always correct.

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

`.env` is git-ignored.

## Playing

```
npm start
```

The game opens with a starting movie already on the timeline and the rules.
Press Enter, read the plot, and type the number of the slot where you think the
movie belongs. `q` (or `quit`) at any prompt ends the session and prints your
score.

The deck size is set by `POOL_SIZE` in `tmdb.js` (25 cards right now). Raise
it for longer sessions. Score is per-session only; nothing is written to disk.

## Commands

| Command | What it does |
| --- | --- |
| `npm start` | Play |
| `npm test` | Run the unit tests (`node:test`, no dependencies) |
| `npm run deck` | Fetch a sample deck and print five cards, for checking deck quality |
| `npm run search -- inception` | Search TMDB and show which results would be usable in a deck |
| `npm run ui` | Render every UI screen from hardcoded data, no network |

The last two need a valid token in `.env` as well.

## How the deck is built

Movies come from TMDB's `discover` endpoint: 70% from random pages of the
top-rated list, 30% from random pages of the popular list. The random page is
drawn from the first 100 pages of each list (2000 movies per source), which
keeps recognizable films in and filler out.

A candidate must have:

- a release date in the past,
- at least 500 votes (1000 for the top-rated source),
- a runtime of at least 60 minutes,
- an overview of at least 80 characters,
- a genre other than documentary or TV movie.

The pool is deduplicated by TMDB id and shuffled. The deck size lives in
`POOL_SIZE` at the top of `tmdb.js`, next to the thresholds and page ranges, if
you want a different mix.

## Files

| File | Role |
| --- | --- |
| `timeline.js` | Entry point, deck loading and the game loop |
| `game.js` | Pure logic: slot correctness, ties, insertion, deck draw |
| `ui.js` | Pure string rendering: round, timeline and result screens |
| `tmdb.js` | TMDB client, deck builder and debug CLI |
| `game.test.js`, `ui.test.js` | Unit tests |
| `moviehitster.js` | Unrelated earlier scratch script |

No I/O happens in `game.js` or `ui.js`, so the rules and layout can be tested
without a token or a terminal.

## Notes

- A wrong guess never ends the game; you just lose the card.
- Timelines stay sorted by year. When a year already exists, the slot you
  picked decides the order inside that year's block.
- Tested with Node 22.

---

This product uses the TMDB API but is not endorsed or certified by TMDB.
