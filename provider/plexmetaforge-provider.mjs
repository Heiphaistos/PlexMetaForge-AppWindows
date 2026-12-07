#!/usr/bin/env node
// PlexMetaForge Provider : fournisseur de métadonnées personnalisé pour Plex Media Server 1.43+
// (remplace les anciens agents Python « .bundle », déclarés obsolètes par Plex).
// Films et séries (saisons, épisodes). Aucune dépendance : Node 18+ suffit.
//
// Sources : TMDB (clé gratuite, recommandé) ; sans clé : TVMaze (séries) et AniList (animes).
// Réglages (variables d'environnement) :
//   TMDB_API_KEY   clé TMDB (themoviedb.org, gratuite)
//   PORT           port d'écoute (défaut 8787)
//   HOST           adresse d'écoute (défaut 0.0.0.0)
//   LANGUE         langue par défaut des métadonnées (défaut fr-FR)
//   ALLOW_PUBLIC   1 pour accepter aussi les adresses non privées (déconseillé : Plex n'authentifie pas)
//
// Plex : Paramètres > Agents de métadonnées > Ajouter un fournisseur > http://<adresse>:8787
//        puis « Ajouter un agent », fournisseur principal = PlexMetaForge, et choisir l'agent
//        dans les options avancées de la bibliothèque (scanner « Plex Movie » / « Plex TV Series »).

import http from 'node:http';
import { URL } from 'node:url';

export const IDENTIFIER = 'tv.plex.agents.custom.plexmetaforge';
const VERSION = '1.1.0';
const TMDB = 'https://api.themoviedb.org/3';
const IMG = 'https://image.tmdb.org/t/p/';
const TVMAZE = 'https://api.tvmaze.com';
const ANILIST = 'https://graphql.anilist.co';
const KITSU = 'https://kitsu.io/api/edge';
const JIKAN = 'https://api.jikan.moe/v4';
const ITUNES = 'https://itunes.apple.com';
const OMDB = 'https://www.omdbapi.com/';
const FANART = 'https://webservice.fanart.tv/v3';
const T = { movie: 1, show: 2, season: 3, episode: 4 };

const cfg = () => ({
  key: (process.env.TMDB_API_KEY || '').trim(),
  omdb: (process.env.OMDB_API_KEY || '').trim(),
  fanart: (process.env.FANART_API_KEY || '').trim(),
  lang: (process.env.LANGUE || 'fr-FR').trim(),
  allowPublic: process.env.ALLOW_PUBLIC === '1',
});

// ------------------------------------------------------------------ utilitaires

const log = (...a) => console.log(new Date().toISOString(), ...a);

const norm = (s) => String(s ?? '').normalize('NFKD').replace(/[̀-ͯ]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function ratio(a, b) {
  if (!a || !b) return 0;
  if (a === b) return 1;
  const m = a.length, n = b.length;
  let prev = Array.from({ length: n + 1 }, (_, j) => j);
  for (let i = 1; i <= m; i++) {
    const cur = [i];
    for (let j = 1; j <= n; j++) cur[j] = Math.min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1));
    prev = cur;
  }
  return 1 - prev[n] / Math.max(m, n);
}

export function score(want, wantYear, names, year, rank) {
  const w = norm(want);
  let best = 0;
  for (const n of names) {
    const x = norm(n);
    if (!x) continue;
    best = Math.max(best, x === w ? 1 : ratio(w, x) * 0.95);
  }
  let sc = Math.round(best * 100) - rank * 3;
  if (wantYear && year) {
    const d = Math.abs(Number(wantYear) - Number(year));
    sc += d === 0 ? 5 : d === 1 ? 2 : -Math.min(d, 10) * 3;
  }
  return Math.max(1, Math.min(100, sc));
}

const cache = new Map();
export const net = { fetch: (...a) => fetch(...a) }; // remplaçable dans les tests
// tries / timeout : les sources secondaires (Kitsu, Jikan, iTunes...) ne doivent jamais bloquer une correspondance Plex plus de quelques secondes.
async function getJson(url, { method = 'GET', body, ttl = 3600_000, headers = {}, tries = 3, timeout = 15_000 } = {}) {
  const k = method + url + (body ?? '');
  const hit = cache.get(k);
  if (hit && hit.exp > Date.now()) return hit.v;
  for (let attempt = 1; attempt <= tries; attempt++) {
    try {
      const r = await net.fetch(url, {
        method, body, signal: AbortSignal.timeout(timeout),
        headers: { 'User-Agent': 'PlexMetaForge-Provider/' + VERSION, Accept: 'application/json', ...headers },
      });
      if (r.status === 404) return null;
      if (r.status === 429 || r.status >= 500) throw new Error('HTTP ' + r.status);
      if (!r.ok) return null;
      const v = await r.json();
      if (cache.size > 2000) cache.clear();
      cache.set(k, { v, exp: Date.now() + ttl });
      return v;
    } catch (e) {
      if (attempt === tries) { log('échec', url.replace(/api_key=[^&]+/, 'api_key=***'), e.message); return null; }
      await new Promise((r) => setTimeout(r, 700 * attempt));
    }
  }
  return null;
}

const tmdb = (path, lang, extra = '') => {
  const { key: k } = cfg();
  if (!k) return Promise.resolve(null);
  const sep = path.includes('?') ? '&' : '?';
  return getJson(`${TMDB}${path}${sep}api_key=${k}&language=${lang}${extra}`);
};

const dateOf = (s) => (/^\d{4}-\d{2}-\d{2}/.test(s || '') ? s.slice(0, 10) : undefined);
const yearOf = (s) => (/^\d{4}/.test(s || '') ? Number(s.slice(0, 4)) : undefined);
const clean = (h) => String(h ?? '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#0?39;/g, "'").trim();
const tags = (arr, f = (x) => x.name) => (arr || []).map((x) => ({ tag: f(x) })).filter((x) => x.tag);
const posterUrl = (p, size = 'w500') => (p ? IMG + size + p : undefined);

// ratingKey : tm-<id> (film TMDB) · tv-<id>[-<saison>[-<épisode>]] (série TMDB) · tvm-… (TVMaze) · ani-… (AniList)
//             kit-… (Kitsu) · mal-… (MyAnimeList via Jikan) · itm-… (film iTunes)
const key = {
  parse(rk) {
    const m = String(rk || '').match(/^(tm|tv|tvm|ani|kit|mal|itm)-(\d+)(?:-(\d+))?(?:-(\d+))?$/);
    return m ? { src: m[1], id: m[2], season: m[3] !== undefined ? Number(m[3]) : undefined, episode: m[4] !== undefined ? Number(m[4]) : undefined } : null;
  },
};
const guidOf = (type, rk) => `${IDENTIFIER}://${type}/${rk}`;
const base = (type, rk) => ({ ratingKey: rk, key: `/library/metadata/${rk}`, guid: guidOf(type, rk), type });

// ------------------------------------------------------------------ TMDB : films

async function tmdbMovie(id, lang) {
  const d = await tmdb(`/movie/${id}`, lang, `&append_to_response=credits,images,release_dates,external_ids&include_image_language=${lang.slice(0, 2)},en,null`);
  if (!d || !d.id) return null;
  const rk = `tm-${d.id}`;
  const fr = lang.startsWith('fr');
  let cert;
  for (const r of d.release_dates?.results || []) {
    if (r.iso_3166_1 === (fr ? 'FR' : 'US')) cert = r.release_dates?.find((x) => x.certification)?.certification;
  }
  const posters = [...(d.images?.posters || [])].sort((a, b) => (a.iso_639_1 === lang.slice(0, 2) ? -1 : 0) - (b.iso_639_1 === lang.slice(0, 2) ? -1 : 0)).slice(0, 5);
  const imgs = [
    ...posters.map((p) => ({ type: 'coverPoster', url: IMG + 'original' + p.file_path, alt: d.title })),
    ...(d.images?.backdrops || []).slice(0, 3).map((b) => ({ type: 'background', url: IMG + 'original' + b.file_path, alt: d.title })),
    ...(d.images?.logos || []).slice(0, 1).map((l) => ({ type: 'clearLogo', url: IMG + 'original' + l.file_path, alt: d.title })),
  ];
  if (!imgs.some((i) => i.type === 'coverPoster') && d.poster_path) imgs.unshift({ type: 'coverPoster', url: IMG + 'original' + d.poster_path, alt: d.title });
  const crew = d.credits?.crew || [];
  const date = dateOf(d.release_date);
  return {
    ...base('movie', rk), title: d.title, originalTitle: d.original_title,
    originallyAvailableAt: date, year: yearOf(date),
    duration: d.runtime ? d.runtime * 60000 : undefined, contentRating: cert, studio: d.production_companies?.[0]?.name,
    tagline: d.tagline || undefined, summary: d.overview || (lang !== 'en-US' ? ((await tmdb(`/movie/${id}`, 'en-US'))?.overview || '') : ''),
    thumb: posterUrl(d.poster_path), art: posterUrl(d.backdrop_path, 'w1280'), Image: imgs,
    Genre: tags(d.genres),
    Role: (d.credits?.cast || []).slice(0, 15).map((c, i) => ({ tag: c.name, role: c.character, thumb: posterUrl(c.profile_path, 'w185'), order: i })),
    Director: tags(crew.filter((c) => c.job === 'Director')), Writer: tags(crew.filter((c) => c.department === 'Writing').slice(0, 4)),
    Producer: tags(crew.filter((c) => c.job === 'Producer').slice(0, 3)),
    Country: tags(d.production_countries), Studio: tags(d.production_companies?.slice(0, 3)),
    Guid: [d.external_ids?.imdb_id && { id: 'imdb://' + d.external_ids.imdb_id }, { id: 'tmdb://' + d.id }].filter(Boolean),
    Rating: d.vote_average ? [{ image: 'themoviedb://image.rating', type: 'audience', value: d.vote_average }] : undefined,
  };
}

// ------------------------------------------------------------------ TMDB : séries

async function tmdbShow(id, lang, withChildren) {
  const d = await tmdb(`/tv/${id}`, lang, `&append_to_response=credits,images,content_ratings,external_ids&include_image_language=${lang.slice(0, 2)},en,null`);
  if (!d || !d.id) return null;
  const rk = `tv-${d.id}`;
  const fr = lang.startsWith('fr');
  const cert = d.content_ratings?.results?.find((r) => r.iso_3166_1 === (fr ? 'FR' : 'US'))?.rating;
  const imgs = [
    ...(d.images?.posters || []).slice(0, 5).map((p) => ({ type: 'coverPoster', url: IMG + 'original' + p.file_path, alt: d.name })),
    ...(d.images?.backdrops || []).slice(0, 3).map((b) => ({ type: 'background', url: IMG + 'original' + b.file_path, alt: d.name })),
  ];
  if (!imgs.some((i) => i.type === 'coverPoster') && d.poster_path) imgs.unshift({ type: 'coverPoster', url: IMG + 'original' + d.poster_path, alt: d.name });
  const date = dateOf(d.first_air_date);
  const out = {
    ...base('show', rk), title: d.name, originalTitle: d.original_name, originallyAvailableAt: date, year: yearOf(date),
    contentRating: cert, studio: d.networks?.[0]?.name, summary: d.overview || (lang !== 'en-US' ? ((await tmdb(`/tv/${id}`, 'en-US'))?.overview || '') : ''),
    thumb: posterUrl(d.poster_path), art: posterUrl(d.backdrop_path, 'w1280'), Image: imgs,
    Genre: tags(d.genres), Network: tags(d.networks),
    Role: (d.credits?.cast || []).slice(0, 15).map((c, i) => ({ tag: c.name, role: c.character, thumb: posterUrl(c.profile_path, 'w185'), order: i })),
    Guid: [d.external_ids?.imdb_id && { id: 'imdb://' + d.external_ids.imdb_id }, d.external_ids?.tvdb_id && { id: 'tvdb://' + d.external_ids.tvdb_id }, { id: 'tmdb://' + d.id }].filter(Boolean),
    Rating: d.vote_average ? [{ image: 'themoviedb://image.rating', type: 'audience', value: d.vote_average }] : undefined,
  };
  if (withChildren) {
    const seasons = tmdbSeasons(d, rk, out);
    out.Children = { size: seasons.length, Metadata: seasons };
  }
  return out;
}

function tmdbSeasons(d, showRk, show) {
  return (d.seasons || []).map((s) => {
    const rk = `${showRk}-${s.season_number}`;
    const date = dateOf(s.air_date);
    return {
      ...base('season', rk), index: s.season_number, title: s.name || `Saison ${s.season_number}`, summary: s.overview || undefined,
      originallyAvailableAt: date, year: yearOf(date), thumb: posterUrl(s.poster_path),
      parentRatingKey: showRk, parentKey: `/library/metadata/${showRk}`, parentGuid: guidOf('show', showRk), parentType: 'show', parentTitle: show.title,
    };
  });
}

async function tmdbSeason(id, n, lang) {
  const [show, sd] = await Promise.all([tmdbShow(id, lang, false), tmdb(`/tv/${id}/season/${n}`, lang)]);
  if (!show || !sd) return null;
  const rk = `tv-${id}-${n}`;
  const date = dateOf(sd.air_date);
  const season = {
    ...base('season', rk), index: n, title: sd.name || `Saison ${n}`, summary: sd.overview || undefined,
    originallyAvailableAt: date, year: yearOf(date), thumb: posterUrl(sd.poster_path),
    Image: sd.poster_path ? [{ type: 'coverPoster', url: IMG + 'original' + sd.poster_path, alt: sd.name }] : undefined,
    parentRatingKey: show.ratingKey, parentKey: show.key, parentGuid: show.guid, parentType: 'show', parentTitle: show.title,
  };
  const episodes = (sd.episodes || []).map((e) => tmdbEpisodeOf(show, season, e, id, n));
  return { show, season, episodes };
}

function tmdbEpisodeOf(show, season, e, id, n) {
  const rk = `tv-${id}-${n}-${e.episode_number}`;
  const date = dateOf(e.air_date);
  return {
    ...base('episode', rk), index: e.episode_number, parentIndex: n, title: e.name || `Épisode ${e.episode_number}`, summary: e.overview || undefined,
    originallyAvailableAt: date, year: yearOf(date), duration: e.runtime ? e.runtime * 60000 : undefined,
    thumb: posterUrl(e.still_path, 'w300'), Image: e.still_path ? [{ type: 'snapshot', url: IMG + 'original' + e.still_path, alt: e.name }] : undefined,
    Rating: e.vote_average ? [{ image: 'themoviedb://image.rating', type: 'audience', value: e.vote_average }] : undefined,
    Director: tags((e.crew || []).filter((c) => c.job === 'Director')), Writer: tags((e.crew || []).filter((c) => c.department === 'Writing').slice(0, 3)),
    parentRatingKey: season.ratingKey, parentKey: season.key, parentGuid: season.guid, parentType: 'season', parentTitle: season.title,
    grandparentRatingKey: show.ratingKey, grandparentKey: show.key, grandparentGuid: show.guid, grandparentType: 'show', grandparentTitle: show.title,
  };
}

// ------------------------------------------------------------------ TVMaze (séries sans clé)

async function tvmShow(id, withChildren) {
  const d = await getJson(`${TVMAZE}/shows/${id}?embed[]=episodes&embed[]=cast&embed[]=seasons`);
  if (!d || !d.id) return null;
  const rk = `tvm-${d.id}`;
  const date = dateOf(d.premiered);
  const out = {
    ...base('show', rk), title: d.name, originallyAvailableAt: date, year: yearOf(date), summary: clean(d.summary),
    studio: (d.network || d.webChannel)?.name, thumb: d.image?.original, Image: d.image?.original ? [{ type: 'coverPoster', url: d.image.original, alt: d.name }] : [],
    Genre: (d.genres || []).map((g) => ({ tag: g })), Network: tags([d.network || d.webChannel].filter(Boolean)),
    Role: (d._embedded?.cast || []).slice(0, 15).map((c, i) => ({ tag: c.person?.name, role: c.character?.name, thumb: c.person?.image?.medium, order: i })),
    Guid: [d.externals?.imdb && { id: 'imdb://' + d.externals.imdb }, d.externals?.thetvdb && { id: 'tvdb://' + d.externals.thetvdb }].filter(Boolean),
    Rating: d.rating?.average ? [{ image: 'imdb://image.rating', type: 'audience', value: d.rating.average }] : undefined,
  };
  const seasons = (d._embedded?.seasons || []).map((s) => ({
    ...base('season', `${rk}-${s.number}`), index: s.number, title: s.name || `Saison ${s.number}`, summary: clean(s.summary) || undefined,
    originallyAvailableAt: dateOf(s.premiereDate), year: yearOf(s.premiereDate), thumb: s.image?.original,
    parentRatingKey: rk, parentKey: out.key, parentGuid: out.guid, parentType: 'show', parentTitle: out.title,
  }));
  if (withChildren) out.Children = { size: seasons.length, Metadata: seasons };
  return { show: out, seasons, episodes: d._embedded?.episodes || [] };
}

// ------------------------------------------------------------------ AniList (animes sans clé)

const ANI_Q = 'query($search:String,$id:Int){Page(perPage:8){media(search:$search,id:$id,type:ANIME,sort:SEARCH_MATCH){id format title{romaji english native} synonyms startDate{year month day} episodes duration averageScore genres description(asHtml:false) coverImage{extraLarge} bannerImage studios(isMain:true){nodes{name}}}}}';
async function aniQuery(vars) {
  const r = await getJson(ANILIST, { method: 'POST', body: JSON.stringify({ query: ANI_Q, variables: vars }), headers: { 'Content-Type': 'application/json' }, tries: 2, timeout: 8000 });
  return r?.data?.Page?.media || [];
}
const aniTitle = (t) => t.english || t.romaji || t.native;
function aniMeta(m) {
  const sd = m.startDate || {};
  const date = sd.year && sd.month && sd.day ? `${sd.year}-${String(sd.month).padStart(2, '0')}-${String(sd.day).padStart(2, '0')}` : undefined;
  const movie = m.format === 'MOVIE';
  const rk = `ani-${m.id}`;
  return {
    ...base(movie ? 'movie' : 'show', rk), title: aniTitle(m.title), originalTitle: m.title.native || m.title.romaji, originallyAvailableAt: date, year: sd.year,
    summary: clean(m.description), duration: movie && m.duration ? m.duration * 60000 : undefined, studio: m.studios?.nodes?.[0]?.name,
    thumb: m.coverImage?.extraLarge, art: m.bannerImage,
    Image: [m.coverImage?.extraLarge && { type: 'coverPoster', url: m.coverImage.extraLarge, alt: aniTitle(m.title) }, m.bannerImage && { type: 'background', url: m.bannerImage, alt: aniTitle(m.title) }].filter(Boolean),
    Genre: (m.genres || []).map((g) => ({ tag: g })),
    Rating: m.averageScore ? [{ image: 'anilist://image.rating', type: 'audience', value: m.averageScore / 10 }] : undefined,
  };
}


// ------------------------------------------------------------------ Kitsu, Jikan (MyAnimeList), iTunes : sources libres

const KITSU_H = { Accept: 'application/vnd.api+json' };
async function kitsuSearch(title) {
  return ((await getJson(`${KITSU}/anime?filter[text]=${encodeURIComponent(title)}&page[limit]=6`, { headers: KITSU_H, tries: 1, timeout: 7000 }))?.data) || [];
}
function kitMeta(d) {
  const a = d.attributes || {};
  const movie = a.subtype === 'movie';
  const rk = `kit-${d.id}`;
  const title = a.titles?.en || a.canonicalTitle || a.titles?.en_jp;
  const date = dateOf(a.startDate);
  return {
    ...base(movie ? 'movie' : 'show', rk), title, originalTitle: a.titles?.ja_jp || a.titles?.en_jp, originallyAvailableAt: date, year: yearOf(date),
    summary: clean(a.synopsis), duration: a.episodeLength && movie ? a.episodeLength * 60000 : undefined, contentRating: a.ageRatingGuide ? undefined : a.ageRating || undefined,
    thumb: a.posterImage?.original, art: a.coverImage?.original,
    Image: [a.posterImage?.original && { type: 'coverPoster', url: a.posterImage.original, alt: title }, a.coverImage?.original && { type: 'background', url: a.coverImage.original, alt: title }].filter(Boolean),
    Rating: a.averageRating ? [{ image: 'kitsu://image.rating', type: 'audience', value: Number(a.averageRating) / 10 }] : undefined,
  };
}
async function jikanSearch(title) {
  return ((await getJson(`${JIKAN}/anime?q=${encodeURIComponent(title)}&limit=6&sfw=false`, { tries: 1, timeout: 7000 }))?.data) || [];
}
function malMeta(d) {
  const movie = d.type === 'Movie';
  const rk = `mal-${d.mal_id}`;
  const date = dateOf(d.aired?.from);
  const title = d.title_english || d.title;
  const img = d.images?.jpg?.large_image_url;
  return {
    ...base(movie ? 'movie' : 'show', rk), title, originalTitle: d.title_japanese || d.title, originallyAvailableAt: date, year: d.year || yearOf(date),
    summary: clean(d.synopsis), studio: d.studios?.[0]?.name, contentRating: d.rating || undefined, thumb: img,
    Image: img ? [{ type: 'coverPoster', url: img, alt: title }] : [],
    Genre: tags([...(d.genres || []), ...(d.themes || [])]),
    Rating: d.score ? [{ image: 'myanimelist://image.rating', type: 'audience', value: d.score }] : undefined,
  };
}
async function itunesMovies(title) {
  return ((await getJson(`${ITUNES}/search?term=${encodeURIComponent(title)}&media=movie&entity=movie&limit=5&country=fr`, { tries: 1, timeout: 7000 }))?.results) || [];
}
function itmMeta(r) {
  const rk = `itm-${r.trackId}`;
  const art = r.artworkUrl100;
  const date = dateOf(r.releaseDate);
  return {
    ...base('movie', rk), title: r.trackName, originallyAvailableAt: date, year: yearOf(date),
    summary: r.longDescription || r.shortDescription || undefined, duration: r.trackTimeMillis || undefined, contentRating: r.contentAdvisoryRating || undefined,
    studio: undefined, thumb: art && art.replace('100x100bb', '600x900bb'),
    Image: art ? [{ type: 'coverPoster', url: art.replace('100x100bb', '600x900bb'), alt: r.trackName }] : [],
    Genre: r.primaryGenreName ? [{ tag: r.primaryGenreName }] : [], Director: r.artistName ? [{ tag: r.artistName }] : [],
  };
}

// ------------------------------------------------------------------ enrichissement facultatif : OMDb (notes IMDb / Rotten Tomatoes), Fanart.tv (images)

async function enrich(meta) {
  if (!meta || (meta.type !== 'movie' && meta.type !== 'show')) return meta;
  const ids = Object.fromEntries((meta.Guid || []).map((g) => { const [k, v] = g.id.split('://'); return [k, v]; }));
  const { omdb, fanart } = cfg();
  const jobs = [];
  if (omdb && ids.imdb) jobs.push((async () => {
    const o = await getJson(`${OMDB}?i=${encodeURIComponent(ids.imdb)}&apikey=${omdb}`, { ttl: 86400_000 });
    if (!o || o.Response === 'False') return;
    const rt = o.Ratings?.find((r) => r.Source === 'Rotten Tomatoes')?.Value;
    meta.Rating = [...(meta.Rating || []),
      o.imdbRating && o.imdbRating !== 'N/A' && { image: 'imdb://image.rating', type: 'audience', value: Number(o.imdbRating) },
      rt && { image: 'rottentomatoes://image.rating.ripe', type: 'critic', value: parseInt(rt, 10) / 10 }].filter(Boolean);
    if (!meta.contentRating && o.Rated && !['N/A', 'Not Rated', 'Unrated'].includes(o.Rated)) meta.contentRating = o.Rated;
  })());
  const fid = meta.type === 'movie' ? ids.tmdb : ids.tvdb;
  if (fanart && fid) jobs.push((async () => {
    const f = await getJson(`${FANART}/${meta.type === 'movie' ? 'movies' : 'tv'}/${fid}?api_key=${fanart}`, { ttl: 86400_000 });
    if (!f) return;
    const pick = (arr, type, n) => (arr || []).filter((x) => !x.lang || ['fr', 'en', '00'].includes(x.lang)).sort((a, b) => Number(b.likes) - Number(a.likes)).slice(0, n).map((x) => ({ type, url: x.url, alt: meta.title }));
    const extra = meta.type === 'movie'
      ? [...pick(f.movieposter, 'coverPoster', 3), ...pick(f.moviebackground, 'background', 3), ...pick(f.hdmovielogo, 'clearLogo', 1)]
      : [...pick(f.tvposter, 'coverPoster', 3), ...pick(f.showbackground, 'background', 3), ...pick(f.hdtvlogo, 'clearLogo', 1)];
    const have = new Set((meta.Image || []).map((i) => i.url));
    meta.Image = [...(meta.Image || []), ...extra.filter((i) => !have.has(i.url))];
  })());
  await Promise.all(jobs);
  return meta;
}

// ------------------------------------------------------------------ correspondance (POST /library/metadata/matches)

// Fiche minimale tirée d'une ligne de recherche : pas d'appel de détail pendant la correspondance (Plex en enchaîne des milliers).
const searchRow = (type, rk, title, date, poster, summary) => ({ ...base(type, rk), title, originallyAvailableAt: dateOf(date), year: yearOf(date), thumb: posterUrl(poster), summary: summary || undefined });
const minimal = (m) => ({ ratingKey: m.ratingKey, key: m.key, guid: m.guid, type: m.type, title: m.title, year: m.year, originallyAvailableAt: m.originallyAvailableAt, thumb: m.thumb, summary: m.summary });

const SEUIL = 88; // en dessous, on interroge aussi les sources secondaires et on garde le meilleur candidat

async function secondaryAnime(title, year, kind) {
  const movie = kind === 'movie';
  const [ani, kit, mal] = await Promise.all([aniQuery({ search: title }), kitsuSearch(title), jikanSearch(title)]);
  const out = [];
  ani.filter((m) => (m.format === 'MOVIE') === movie).forEach((m, i) => out.push({ score: Math.min(score(title, year, [m.title.english, m.title.romaji, m.title.native, ...(m.synonyms || [])], m.startDate?.year, i), 94), rk: `ani-${m.id}`, build: async () => aniMeta(m) }));
  kit.filter((d) => (d.attributes?.subtype === 'movie') === movie).forEach((d, i) => out.push({ score: Math.min(score(title, year, [d.attributes.canonicalTitle, d.attributes.titles?.en, d.attributes.titles?.en_jp, d.attributes.titles?.ja_jp, ...(d.attributes.abbreviatedTitles || [])], yearOf(d.attributes.startDate), i), 93), rk: `kit-${d.id}`, build: async () => kitMeta(d) }));
  mal.filter((d) => (d.type === 'Movie') === movie).forEach((d, i) => out.push({ score: Math.min(score(title, year, [d.title, d.title_english, d.title_japanese, ...(d.titles || []).map((t) => t.title)], d.year || yearOf(d.aired?.from), i), 92), rk: `mal-${d.mal_id}`, build: async () => malMeta(d) }));
  return out;
}

const bestScore = (l) => l.reduce((m, x) => Math.max(m, x.score), 0);

async function findMovies(title, year, lang) {
  let out = [];
  const q = encodeURIComponent(title);
  const rows = (await tmdb(`/search/movie?query=${q}${year ? `&year=${year}` : ''}`, lang))?.results || (year ? (await tmdb(`/search/movie?query=${q}`, lang))?.results : null) || [];
  for (const [i, r] of rows.slice(0, 6).entries()) {
    out.push({ score: score(title, year, [r.title, r.original_title], yearOf(r.release_date), i), rk: `tm-${r.id}`, build: async () => searchRow('movie', `tm-${r.id}`, r.title, r.release_date, r.poster_path, r.overview) });
  }
  if (bestScore(out) < SEUIL) {
    const [anime, it] = await Promise.all([secondaryAnime(title, year, 'movie'), itunesMovies(title)]);
    out = out.concat(anime);
    it.forEach((r, i) => out.push({ score: Math.min(score(title, year, [r.trackName], yearOf(r.releaseDate), i), 90), rk: `itm-${r.trackId}`, build: async () => itmMeta(r) }));
  }
  return out;
}

async function findShows(title, year, lang) {
  let out = [];
  const q = encodeURIComponent(title);
  const rows = (await tmdb(`/search/tv?query=${q}${year ? `&first_air_date_year=${year}` : ''}`, lang))?.results || (year ? (await tmdb(`/search/tv?query=${q}`, lang))?.results : null) || [];
  for (const [i, r] of rows.slice(0, 6).entries()) out.push({ score: score(title, year, [r.name, r.original_name], yearOf(r.first_air_date), i), rk: `tv-${r.id}`, build: async () => searchRow('show', `tv-${r.id}`, r.name, r.first_air_date, r.poster_path, r.overview) });
  if (bestScore(out) < SEUIL) {
    const [tvm, anime] = await Promise.all([getJson(`${TVMAZE}/search/shows?q=${q}`, { tries: 2, timeout: 8000 }), secondaryAnime(title, year, 'show')]);
    (tvm || []).slice(0, 6).forEach((r, i) => out.push({ score: Math.min(score(title, year, [r.show.name], yearOf(r.show.premiered), i), 92), rk: `tvm-${r.show.id}`, build: async () => (await tvmShow(r.show.id, false))?.show }));
    out = out.concat(anime);
  }
  return out;
}

export async function match(req, lang) {
  const type = Number(req.type);
  const manual = String(req.manual) === '1';
  let hits = [];
  if (type === T.movie) {
    hits = await findMovies(req.title, req.year, lang);
  } else if (type === T.show) {
    hits = await findShows(req.title, req.year, lang);
  } else if (type === T.season || type === T.episode) {
    const showTitle = type === T.season ? req.parentTitle : req.grandparentTitle;
    const best = (await findShows(showTitle, req.year, lang)).sort((a, b) => b.score - a.score)[0];
    if (!best) return [];
    const k = key.parse(best.rk);
    const season = type === T.season ? Number(req.index) : Number(req.parentIndex);
    if (k?.src === 'tv' && Number.isFinite(season)) {
      const s = await tmdbSeason(k.id, season, lang);
      if (!s) return [];
      if (type === T.season) hits = [{ score: best.score, rk: s.season.ratingKey, build: async () => s.season }];
      else {
        const ep = req.index !== undefined ? s.episodes.find((e) => e.index === Number(req.index)) : s.episodes.find((e) => e.originallyAvailableAt === req.date);
        if (ep) hits = [{ score: best.score, rk: ep.ratingKey, build: async () => ep }];
      }
    }
  }
  hits.sort((a, b) => b.score - a.score);
  if (!manual) hits = hits.filter((h) => h.score >= 60).slice(0, 1);
  const metas = await Promise.all(hits.slice(0, manual ? 8 : 1).map((h) => h.build()));
  return metas.filter(Boolean).map(minimal);
}

// ------------------------------------------------------------------ lecture d'une fiche

export async function metadata(rk, lang, withChildren) {
  return enrich(await metadataBase(rk, lang, withChildren));
}

async function metadataBase(rk, lang, withChildren) {
  const k = key.parse(rk);
  if (!k) return null;
  if (k.src === 'tm') return k.season === undefined ? tmdbMovie(k.id, lang) : null;
  if (k.src === 'tv') {
    if (k.season === undefined) return tmdbShow(k.id, lang, withChildren);
    const s = await tmdbSeason(k.id, k.season, lang);
    if (!s) return null;
    return k.episode === undefined ? s.season : s.episodes.find((e) => e.index === k.episode) || null;
  }
  if (k.src === 'tvm') {
    const r = await tvmShow(k.id, withChildren);
    if (!r) return null;
    if (k.season === undefined) return r.show;
    const season = r.seasons.find((s) => s.index === k.season);
    if (!season) return null;
    if (k.episode === undefined) return season;
    const e = r.episodes.find((x) => x.season === k.season && x.number === k.episode);
    return e ? tvmEpisode(r.show, season, e, k) : null;
  }
  if (k.src === 'ani') {
    const m = (await aniQuery({ id: Number(k.id) }))[0];
    return m ? aniMeta(m) : null;
  }
  if (k.src === 'kit') {
    const d = (await getJson(`${KITSU}/anime/${k.id}`, { headers: KITSU_H }))?.data;
    return d ? kitMeta(d) : null;
  }
  if (k.src === 'mal') {
    const d = (await getJson(`${JIKAN}/anime/${k.id}/full`))?.data;
    return d ? malMeta(d) : null;
  }
  if (k.src === 'itm') {
    const r = ((await getJson(`${ITUNES}/lookup?id=${k.id}&country=fr`))?.results || [])[0];
    return r ? itmMeta(r) : null;
  }
  return null;
}

function tvmEpisode(show, season, e, k) {
  const rk = `tvm-${k.id}-${e.season}-${e.number}`;
  return {
    ...base('episode', rk), index: e.number, parentIndex: e.season, title: e.name, summary: clean(e.summary) || undefined,
    originallyAvailableAt: dateOf(e.airdate), year: yearOf(e.airdate), duration: e.runtime ? e.runtime * 60000 : undefined, thumb: e.image?.original,
    parentRatingKey: season.ratingKey, parentKey: season.key, parentGuid: season.guid, parentType: 'season', parentTitle: season.title,
    grandparentRatingKey: show.ratingKey, grandparentKey: show.key, grandparentGuid: show.guid, grandparentType: 'show', grandparentTitle: show.title,
  };
}

async function children(rk, lang) {
  const k = key.parse(rk);
  if (!k) return null;
  if (k.src === 'tv') {
    if (k.season === undefined) {
      const raw = await tmdb(`/tv/${k.id}`, lang);
      const show = raw && (await tmdbShow(k.id, lang, false));
      return show ? tmdbSeasons(raw, show.ratingKey, show) : null;
    }
    return (await tmdbSeason(k.id, k.season, lang))?.episodes ?? null;
  }
  if (k.src === 'tvm') {
    const r = await tvmShow(k.id, false);
    if (!r) return null;
    if (k.season === undefined) return r.seasons;
    const season = r.seasons.find((s) => s.index === k.season);
    return season ? r.episodes.filter((e) => e.season === k.season).map((e) => tvmEpisode(r.show, season, e, k)) : null;
  }
  return ['ani', 'kit', 'mal'].includes(k.src) ? [] : null;
}

async function grandchildren(rk, lang) {
  const k = key.parse(rk);
  if (!k || k.season !== undefined) return null;
  const seasons = await children(rk, lang);
  if (!seasons) return null;
  const all = await Promise.all(seasons.map((s) => children(s.ratingKey, lang)));
  return all.flat().filter(Boolean);
}

// ------------------------------------------------------------------ serveur HTTP

function container(items, { offset = 0, total = items.length } = {}) {
  return { MediaContainer: { offset, totalSize: total, identifier: IDENTIFIER, size: items.length, Metadata: items } };
}

export function providerRoot() {
  const scheme = [{ scheme: IDENTIFIER }];
  return {
    MediaProvider: {
      identifier: IDENTIFIER, title: 'PlexMetaForge', version: VERSION,
      Types: [{ type: 1, Scheme: scheme }, { type: 2, Scheme: scheme }, { type: 3, Scheme: scheme }, { type: 4, Scheme: scheme }],
      Feature: [{ type: 'metadata', key: '/library/metadata' }, { type: 'match', key: '/library/metadata/matches' }],
    },
  };
}

const isPrivate = (ip) => {
  ip = (ip || '').replace(/^::ffff:/, '');
  return ip === '::1' || /^127\./.test(ip) || /^10\./.test(ip) || /^192\.168\./.test(ip) || /^172\.(1[6-9]|2\d|3[01])\./.test(ip) || /^169\.254\./.test(ip) || /^f[cd][0-9a-f]{2}:/i.test(ip) || /^fe80:/i.test(ip);
};

async function readBody(req) {
  const chunks = []; let n = 0;
  for await (const c of req) { n += c.length; if (n > 65536) throw new Error('corps trop gros'); chunks.push(c); }
  return Buffer.concat(chunks).toString('utf8');
}

const LANGS = { fr: 'fr-FR', en: 'en-US', ja: 'ja-JP', es: 'es-ES', de: 'de-DE', it: 'it-IT', pt: 'pt-PT' };

export async function handle(req, res) {
  const send = (code, obj, headers = {}) => {
    const b = obj === undefined ? '' : JSON.stringify(obj);
    res.writeHead(code, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...headers });
    res.end(b);
  };
  try {
    if (!cfg().allowPublic && !isPrivate(req.socket.remoteAddress)) return send(403, { error: 'réseau privé uniquement' });
    const url = new URL(req.url, 'http://x');
    const path = url.pathname.replace(/\/+$/, '') || '/';
    const asked = String(url.searchParams.get('language') || req.headers['x-plex-language'] || '').replace('_', '-');
    const lang = asked.length === 2 ? (LANGS[asked.toLowerCase()] || cfg().lang) : asked.length === 5 ? asked : cfg().lang;
    const start = Number(req.headers['x-plex-container-start'] ?? url.searchParams.get('X-Plex-Container-Start') ?? 0) || 0;
    const size = Math.min(Number(req.headers['x-plex-container-size'] ?? url.searchParams.get('X-Plex-Container-Size') ?? 20) || 20, 200);

    if (req.method === 'GET' && path === '/') return send(200, providerRoot());

    if (req.method === 'POST' && path === '/library/metadata/matches') {
      let body = {};
      const raw = await readBody(req);
      try { body = raw ? JSON.parse(raw) : {}; } catch { body = Object.fromEntries(new URLSearchParams(raw)); }
      const q = { ...Object.fromEntries(url.searchParams), ...body };
      if (!q.type) return send(400, { error: 'type requis' });
      const found = await match(q, lang);
      log('match', JSON.stringify({ type: q.type, title: q.title || q.parentTitle || q.grandparentTitle, year: q.year }), '->', found.map((f) => f.title).join(' | ') || 'aucun');
      return send(200, container(found));
    }

    const m = path.match(/^\/library\/metadata\/([a-zA-Z0-9_-]+)(?:\/(children|grandchildren|images))?$/);
    if (req.method === 'GET' && m) {
      const [, rk, sub] = m;
      if (!sub) {
        const meta = await metadata(rk, lang, url.searchParams.get('includeChildren') === '1');
        return meta ? send(200, container([meta])) : send(404, { error: 'introuvable' });
      }
      if (sub === 'images') {
        const meta = await metadata(rk, lang, false);
        return meta ? send(200, { MediaContainer: { size: (meta.Image || []).length, Image: meta.Image || [] } }) : send(404, { error: 'introuvable' });
      }
      const list = sub === 'children' ? await children(rk, lang) : await grandchildren(rk, lang);
      if (!list) return send(404, { error: 'introuvable' });
      const page = list.slice(start, start + size);
      return send(200, container(page, { offset: start, total: list.length }), { 'X-Plex-Container-Total-Size': String(list.length), 'X-Plex-Container-Start': String(start) });
    }
    return send(404, { error: 'route inconnue' });
  } catch (e) {
    log('erreur', e.message);
    return send(500, { error: 'erreur interne' });
  }
}

if (process.argv[1] && process.argv[1].endsWith('plexmetaforge-provider.mjs')) {
  const port = Number(process.env.PORT || 8787), host = process.env.HOST || '0.0.0.0';
  if (!cfg().key) log('TMDB_API_KEY absent : seules les séries (TVMaze) et animes (AniList) seront trouvées. Une clé TMDB est gratuite.');
  http.createServer(handle).listen(port, host, () => log(`PlexMetaForge Provider ${VERSION} sur http://${host}:${port}  (réseau privé uniquement)`));
}
