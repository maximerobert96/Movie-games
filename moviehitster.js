require("dotenv").config();

const TMDB_READ_ACCESS_TOKEN = process.env.API_READ_ACCESS_TOKEN;



// v1

// async function tmdb(path) {
//   const res = await fetch(
//     `https://api.themoviedb.org/3${path}`,
//     {
//     headers: {
//       Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`,
//       accept: "application/json",
//     },
//   }
//   );

//   if (!res.ok) {
//     throw new Error(`TMDB error ${res.status}`);
//   }

//   return res.json();
// }

// const movie = await tmdb("/movie/27205");
// const search = await tmdb("/search/movie?query=Inception");

// console.log(movie.overview);
// console.log(search.results[0]);


// v2

// const url = 'https://api.themoviedb.org/3/discover/movie?include_adult=false&include_video=false&language=en-US&page=1&sort_by=popularity.desc';
// const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

// fetch(url, options)
//   .then(res => res.json())
//   .then(json => console.log(json))
//   .catch(err => console.error(err));



// const url = 'https://api.themoviedb.org/3/search/tv?query=Re:Zero"&include_adult=false&include_video=false&language=fr-FR&page=1&sort_by=popularity.desc';














  // random between TV show and movie (higher weight to movies, like 85-15 in favour of movies)
  // random between popularity search or top rated
  // only show the overview. After an input for result, show the year and the title of the movie (and the original title)
  // show the overview in french if we ask for input
  // skip if it's an id we've already seen (go to the next result)


  // top rated tv show - 100 pages
  // top rated movie - 400 pages
  // popular movie - 400 pages
  // popular tv show - 400 pages

// console.log(Math.random()*100);


// getRandomTvShow();

function getRandomPopularMovie() {
  let randomPage = Math.floor(Math.random() * 200);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/movie?include_adult=false&language=en-US&page=${randomPage}&sort_by=popularity.desc`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

  fetch(url, options)
    .then(res => res.json())
    .then(json => {
      let result = json.results[randomEntry];
      let id = result.id;

      fetch(`https://api.themoviedb.org/3/movie/${id}?language=fr-FR`, options)
      .then(res2 => res2.json())
      .then((fr) => console.log(".\nRandom Popular Movie\n\n", result.title, "-", result.original_title, "-", result.release_date, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n", fr.overview, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n", result.overview))
      .catch(err => console.error(err));
    })
    .catch(err => console.error(err));

}

function getRandomTopRatedMovie() {
  let randomPage = Math.floor(Math.random() * 200);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/movie?include_adult=false&language=en-US&page=${randomPage}&sort_by=vote_average.desc&without_genres=99,10755&vote_count.gte=200`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

  fetch(url, options)
    .then(res => res.json())
    .then(json => {
      let result = json.results[randomEntry];
      let id = result.id;

      fetch(`https://api.themoviedb.org/3/movie/${id}?language=fr-FR`, options)
      .then(res2 => res2.json())
      .then((fr) => console.log(".\nRandom Top Rated Movie\n\n", result.title, "-", result.original_title, "-", result.release_date, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n", fr.overview, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n", result.overview))
      .catch(err => console.error(err));
    })
    .catch(err => console.error(err));

}

function getRandomPopularTvShow() {
  let randomPage = Math.floor(Math.random() * 200);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/tv?include_adult=false&language=en-US&page=${randomPage}&sort_by=popularity.desc`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

  fetch(url, options)
    .then(res => res.json())
    .then(json => {
      let result = json.results[randomEntry];
      let id = result.id;

      fetch(`https://api.themoviedb.org/3/tv/${id}?language=fr-FR`, options)
      .then(res2 => res2.json())
      .then((fr) => console.log(".\nRandom Popular TV Show\n\n", result.name, "-", result.original_name, "-", result.first_air_date, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n", fr.overview, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n", result.overview))
      .catch(err => console.error(err));

      

      
    })
    .catch(err => console.error(err));

}


function getRandomTopRatedTvShow() {
  let randomPage = Math.floor(Math.random() * 50);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/tv?include_adult=false&language=en-US&page=${randomPage}&sort_by=vote_average.desc&vote_count.gte=200`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

  fetch(url, options)
    .then(res => res.json())
    .then(json => {
      let result = json.results[randomEntry];
      let id = result.id;

      fetch(`https://api.themoviedb.org/3/tv/${id}?language=fr-FR`, options)
      .then(res2 => res2.json())
      .then((fr) => console.log(".\nRandom Top Rated TV Show\n\n", result.name, "-", result.original_name, "-", result.first_air_date, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n", fr.overview, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n", result.overview))
      .catch(err => console.error(err));

      

      
    })
    .catch(err => console.error(err));

}


function castOfHighestGrossingMovies() {
  let randomPage = Math.floor(Math.random() * 20);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/movie?include_adult=false&language=en-US&page=${randomPage}&sort_by=revenue.desc`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

  fetch(url, options)
    .then(res => res.json())
    .then(json => {
      let result = json.results[randomEntry];
      let id = result.id;

      fetch(`https://api.themoviedb.org/3/movie/${id}/credits`, options)
      .then(res2 => res2.json())
      .then((fr) => {
        let cast = fr.cast;
        let i = 0;
        console.log(".\nCast of high grossing movie\n\n", result.title, "-", result.release_date, "\n.\n.\n.\n.\n.\n.\n.\n.\n.", result.overview, "\n.\n.\n.\n.\n.\n.\n");
        while(i < 10 && i < cast.length) {
          console.log(cast[i].name);
          ++i;
        }

      })
      .catch(err => console.error(err));

      

      
    })
    .catch(err => console.error(err));

}






function getNameOfRandomPopularMovie() {
  let randomPage = Math.floor(Math.random() * 500);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/movie?include_adult=false&language=en-US&page=${randomPage}&sort_by=popularity.desc`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

  fetch(url, options)
      .then(res => res.json())
      .then(json => {
        let result = json.results[randomEntry];
        let id = result.id;
        console.log(".\nRandom Popular Movie\n\n", result.original_language, "-", result.release_date,"-", result.overview, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\nMovie -", result.title);
      })
        .catch(err => console.error(err));

}

function getNameOfRandomTopRatedMovie() {
  let randomPage = Math.floor(Math.random() * 500);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/movie?include_adult=false&language=en-US&page=${randomPage}&sort_by=vote_average.desc&without_genres=99,10755&vote_count.gte=200`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

    fetch(url, options)
      .then(res => res.json())
      .then(json => {
        let result = json.results[randomEntry];
        let id = result.id;
        console.log(".\nRandom Top Rated Movie\n\n", result.original_language, "-", result.release_date,"-", result.overview, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.Movie -", result.title);
      })
        .catch(err => console.error(err));

  

}

function getNameOfRandomPopularTvShow() {
  let randomPage = Math.floor(Math.random() * 500);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/tv?include_adult=false&language=en-US&page=${randomPage}&sort_by=popularity.desc`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

 fetch(url, options)
    .then(res => res.json())
    .then(json => {
      let result = json.results[randomEntry];
      let id = result.id;
      console.log(".\nRandom Popular TV Show\n\n", result.original_language, "-", result.first_air_date,"-", result.overview, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.TV Show -", result.name);
    })
      .catch(err => console.error(err));

}


function getNameOfRandomTopRatedTvShow() {
  let randomPage = Math.floor(Math.random() * 123);
  let randomEntry = Math.floor(Math.random() * 20);
  
  const url = `https://api.themoviedb.org/3/discover/tv?include_adult=false&language=en-US&page=${randomPage}&sort_by=vote_average.desc&vote_count.gte=200`;
  const options = {method: 'GET', headers: {Authorization: `Bearer ${TMDB_READ_ACCESS_TOKEN}`, accept: 'application/json'}};

  fetch(url, options)
    .then(res => res.json())
    .then(json => {
      let result = json.results[randomEntry];
      let id = result.id;
      console.log(".\nRandom Top Rated TV Show\n\n", result.original_language, "-", result.first_air_date, "-", result.overview, "\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.\n.TV Show -", result.name);
    })
      .catch(err => console.error(err));

}



// let isMovie = Math.random() < 0.85;
// if(isMovie) {
//   Math.random() <= 0.5 ? getNameOfRandomPopularMovie() : getNameOfRandomTopRatedMovie();
// } else {
//   Math.random() <= 0.5 ? getNameOfRandomPopularTvShow() : getNameOfRandomTopRatedTvShow();
// }

castOfHighestGrossingMovies();

// let isMovie = Math.random() < 0.85;
// if(isMovie) {
//   Math.random() <= 0.5 ? getRandomPopularMovie() : getRandomTopRatedMovie();
// } else {
//   Math.random() <= 0.5 ? getRandomPopularTvShow() : getRandomTopRatedTvShow();
// }