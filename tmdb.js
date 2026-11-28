// TMDB access for the movie timeline game.
//
// Usage (Node 20.6+, API_READ_ACCESS_TOKEN in .env):
//   node --env-file=.env tmdb.js                     print a sample deck
//   node --env-file=.env tmdb.js --search inception  search movies by title
//
// Or through npm:
//   npm run deck
//   npm run search -- inception

const TMDB_BASE_URL = "https://api.themoviedb.org/3";
const TMDB_READ_ACCESS_TOKEN = process.env.API_READ_ACCESS_TOKEN;

const LANGUAGE = "en-US";

// A card is only worth guessing if it has a real plot and has been released.
// The vote floors keep straight-to-video filler out: deep pages of either list
// are full of movies nobody at the table has heard of.
const MIN_OVERVIEW_LENGTH = 80;
const MIN_VOTE_COUNT = 500;
const TOP_RATED_MIN_VOTE_COUNT = 1000;

// Deck composition: 70% top-rated, 30% popular.
const POOL_SIZE = 25; // only 25 movies will suffice for now
const TOP_RATED_SHARE = 0.7;

// Each page holds 20 movies and roughly 70% of them survive the filters.
// Scale the number of pages to the requested deck size instead of always
// fetching the same fixed amount.
const MOVIES_PER_PAGE = 20;
const FILTER_PASS_RATE = 0.7;

// Only draw from the first 100 pages (2000 movies) of each list. Past that,
// "top rated" means obscure films with a handful of enthusiastic voters.
const TOP_RATED_PAGE_RANGE = 100;
const POPULAR_PAGE_RANGE = 100;

// Documentaries (99) and TV movies (10755) don't belong in a cinema timeline.
const EXCLUDED_GENRES = "99,10755";

function requireToken() {
  if (!TMDB_READ_ACCESS_TOKEN) {
    throw new Error(
      "API_READ_ACCESS_TOKEN is not set. Run with `node --env-file=.env`, or put the token in .env."
    );
  }
}

async function tmdb(path, params = {}) {
  requireToken();

  const url = new URL(`${TMDB_BASE_URL}${path}`);
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== null && value !== "") {
      url.searchParams.set(key, String(value));
    }
  }

  let res;
  try {
    res = await fetch(url, {
      headers: {
        Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`,
        accept: "application/json",
      },
    });
  } catch (err) {
    throw new Error(`Could not reach TMDB: ${err.message}`);
  }

  if (!res.ok) {
    let detail = "";
    try {
      const body = await res.json();
      if (body.status_message) detail = ` - ${body.status_message}`;
    } catch {
      // Leave the status code as the only detail.
    }
    throw new Error(`TMDB ${res.status} on ${path}${detail}`);
  }

  return res.json();
}

function todayIsoDate() {
  return new Date().toISOString().slice(0, 10);
}

function pagesFor(targetCards) {
  return Math.max(1, Math.ceil(targetCards / (MOVIES_PER_PAGE * FILTER_PASS_RATE)));
}

function randomPages(count, range) {
  const pages = new Set();
  const wanted = Math.min(count, range);
  while (pages.size < wanted) {
    pages.add(1 + Math.floor(Math.random() * range));
  }
  return [...pages];
}

function shuffle(items) {
  const copy = [...items];
  for (let i = copy.length - 1; i > 0; --i) {
    const j = Math.floor(Math.random() * (i + 1));
    [copy[i], copy[j]] = [copy[j], copy[i]];
  }
  return copy;
}

function isUsable(movie, today = todayIsoDate()) {
  return Boolean(
    movie &&
      !movie.adult &&
      movie.release_date &&
      movie.release_date <= today &&
      (movie.vote_count ?? 0) >= MIN_VOTE_COUNT &&
      movie.overview &&
      movie.overview.trim().length >= MIN_OVERVIEW_LENGTH
  );
}

function toCard(movie, source) {
  return {
    id: movie.id,
    title: movie.title,
    originalTitle: movie.original_title ?? movie.title,
    year: Number(movie.release_date.slice(0, 4)),
    overview: movie.overview.trim(),
    voteAverage: movie.vote_average,
    voteCount: movie.vote_count,
    source,
  };
}

async function discoverMovies(sortBy, pages, extraParams = {}) {
  const responses = await Promise.all(
    pages.map((page) =>
      tmdb("/discover/movie", {
        include_adult: false,
        include_video: false,
        language: LANGUAGE,
        page,
        sort_by: sortBy,
        "with_runtime.gte": 60,
        ...extraParams,
      })
    )
  );

  return responses.flatMap((response) => response.results ?? []);
}

// Returns a shuffled deck of cards: { id, title, originalTitle, year, overview,
// voteAverage, voteCount, source }.
async function fetchMoviePool({ size = POOL_SIZE } = {}) {
  const targetTopRated = Math.round(size * TOP_RATED_SHARE);
  const targetPopular = size - targetTopRated;

  const [topRatedRaw, popularRaw] = await Promise.all([
    discoverMovies(
      "vote_average.desc",
      randomPages(pagesFor(targetTopRated), TOP_RATED_PAGE_RANGE),
      {
        without_genres: EXCLUDED_GENRES,
        "vote_count.gte": TOP_RATED_MIN_VOTE_COUNT,
      }
    ),
    discoverMovies(
      "popularity.desc",
      randomPages(pagesFor(targetPopular), POPULAR_PAGE_RANGE),
      {
        without_genres: EXCLUDED_GENRES,
      }
    ),
  ]);

  const today = todayIsoDate();
  const topRated = topRatedRaw
    .filter((movie) => isUsable(movie, today))
    .map((movie) => toCard(movie, "top-rated"));
  const popular = popularRaw
    .filter((movie) => isUsable(movie, today))
    .map((movie) => toCard(movie, "popular"));

  const pickedTopRated = shuffle(topRated).slice(0, targetTopRated);
  const usedIds = new Set(pickedTopRated.map((card) => card.id));

  const pickedPopular = shuffle(popular.filter((card) => !usedIds.has(card.id))).slice(
    0,
    size - pickedTopRated.length
  );
  for (const card of pickedPopular) usedIds.add(card.id);

  const pool = [...pickedTopRated, ...pickedPopular];

  // If a source came up short, top the deck up from whatever is left.
  if (pool.length < size) {
    const leftovers = shuffle([
      ...topRated.filter((card) => !usedIds.has(card.id)),
      ...popular.filter((card) => !usedIds.has(card.id)),
    ]);
    const seen = new Set();
    for (const card of leftovers) {
      if (pool.length >= size) break;
      if (seen.has(card.id)) continue;
      seen.add(card.id);
      pool.push(card);
    }
  }

  return shuffle(pool);
}

async function searchMovie(query) {
  if (!query || !query.trim()) {
    throw new Error("searchMovie needs a non-empty query.");
  }

  const response = await tmdb("/search/movie", {
    include_adult: false,
    language: LANGUAGE,
    query: query.trim(),
  });

  return (response.results ?? []).map((movie) => ({
    id: movie.id,
    title: movie.title,
    originalTitle: movie.original_title ?? movie.title,
    year: movie.release_date ? Number(movie.release_date.slice(0, 4)) : null,
    overview: (movie.overview ?? "").trim(),
    voteAverage: movie.vote_average,
    voteCount: movie.vote_count ?? 0,
    usable: isUsable(movie),
    source: "search",
  }));
}

// --- Debug CLI -------------------------------------------------------------

function wrapText(text, width) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";

  for (const word of words) {
    if (line && line.length + 1 + word.length > width) {
      lines.push(line);
      line = word;
    } else {
      line = line ? `${line} ${word}` : word;
    }
  }
  if (line) lines.push(line);

  return lines;
}

function printMovie(movie, index, note = "") {
  const year = movie.year ?? "????";
  const rating = typeof movie.voteAverage === "number" ? movie.voteAverage.toFixed(1) : "?";
  const votes =
    typeof movie.voteCount === "number" ? movie.voteCount.toLocaleString("en-US") : "?";
  const source = movie.source ? ` [${movie.source}]` : "";

  console.log(`${index}. ${movie.title} (${year})${source} - ${rating}/10 (${votes} votes)${note}`);

  if (!movie.overview) {
    console.log("   (no overview)");
  } else {
    for (const line of wrapText(movie.overview, 96)) console.log(`   ${line}`);
  }
  console.log();
}

function printPoolSummary(pool, elapsedSeconds) {
  const topRatedCount = pool.filter((card) => card.source === "top-rated").length;
  const years = pool.map((card) => card.year);
  const shortestOverview = Math.min(...pool.map((card) => card.overview.length));

  console.log(`Deck: ${pool.length} cards in ${elapsedSeconds}s`);
  console.log(
    `Sources: ${topRatedCount} top-rated, ${pool.length - topRatedCount} popular (target 70/30)`
  );
  console.log(`Years: ${Math.min(...years)}-${Math.max(...years)}`);
  console.log(`Shortest overview: ${shortestOverview} chars\n`);
}

async function main() {
  const args = process.argv.slice(2);
  const searchFlag = args.indexOf("--search");

  if (searchFlag !== -1) {
    const query = args
      .slice(searchFlag + 1)
      .join(" ")
      .trim();
    if (!query) {
      throw new Error("Usage: node --env-file=.env tmdb.js --search <title>");
    }

    const results = await searchMovie(query);
    console.log(
      `\nSearch "${query}": ${results.length} result(s), 5 shown. ` +
        `"usable" means a past release date, ${MIN_VOTE_COUNT}+ votes and an ${MIN_OVERVIEW_LENGTH}+ char overview.\n`
    );

    for (const [i, movie] of results.slice(0, 5).entries()) {
      printMovie(movie, i + 1, movie.usable ? "" : "  <- filtered out of the deck");
    }
    return;
  }

  console.log("Fetching a sample deck from TMDB...\n");
  const startedAt = Date.now();
  const pool = await fetchMoviePool();
  const elapsedSeconds = ((Date.now() - startedAt) / 1000).toFixed(1);

  if (pool.length === 0) {
    throw new Error("TMDB returned no usable movies. Try again later.");
  }

  printPoolSummary(pool, elapsedSeconds);
  console.log("Five random cards from the deck:\n");
  for (const [i, card] of pool.slice(0, 5).entries()) {
    printMovie(card, i + 1);
  }
}

if (require.main === module) {
  main().catch((err) => {
    console.error(`\nError: ${err.message}\n`);
    process.exitCode = 1;
  });
}

module.exports = {
  LANGUAGE,
  fetchMoviePool,
  searchMovie,
};
