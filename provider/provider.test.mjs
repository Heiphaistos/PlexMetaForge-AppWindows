// node --test provider/provider.test.mjs   (TMDB simulé ; TVMaze/AniList réels si LIVE=1)
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { handle, net, score, IDENTIFIER } from './plexmetaforge-provider.mjs';

process.env.TMDB_API_KEY = 'FAKE';
const FIX = {
  '/search/movie': { results: [{ id: 1, title: 'Cendrillon', original_title: 'Cinderella', release_date: '1950-02-15' }, { id: 2, title: 'Cendrillon 2', original_title: 'Cinderella II', release_date: '2002-02-26' }] },
  '/movie/1': { id: 1, title: 'Cendrillon', original_title: 'Cinderella', overview: 'Résumé', tagline: 't', vote_average: 7.1, runtime: 74, release_date: '1950-02-15', poster_path: '/p.jpg', backdrop_path: '/b.jpg', production_companies: [{ name: 'Disney' }], genres: [{ name: 'Animation' }], credits: { cast: [{ name: 'A', character: 'B', profile_path: '/x.jpg' }], crew: [{ name: 'Clyde', job: 'Director', department: 'Directing' }] }, images: { posters: [{ file_path: '/p.jpg', iso_639_1: 'fr' }], backdrops: [{ file_path: '/b.jpg' }] }, release_dates: { results: [{ iso_3166_1: 'FR', release_dates: [{ certification: 'TP' }] }] }, external_ids: { imdb_id: 'tt0042332' } },
  '/search/tv': { results: [{ id: 9, name: 'Percy Jackson et les Olympiens', original_name: 'Percy Jackson and the Olympians', first_air_date: '2023-12-20' }] },
  '/tv/9': { id: 9, name: 'Percy Jackson et les Olympiens', original_name: 'X', overview: 'Série', vote_average: 7, first_air_date: '2023-12-20', poster_path: '/s.jpg', networks: [{ name: 'Disney+' }], genres: [{ name: 'Fantastique' }], credits: { cast: [] }, images: { posters: [], backdrops: [] }, content_ratings: { results: [{ iso_3166_1: 'FR', rating: '10' }] }, external_ids: { tvdb_id: 1 }, seasons: [{ season_number: 1, name: 'Saison 1', air_date: '2023-12-20', poster_path: '/sp.jpg' }, { season_number: 2, name: 'Saison 2', air_date: '2026-01-01' }] },
  '/tv/9/season/1': { name: 'Saison 1', overview: 'S1', air_date: '2023-12-20', poster_path: '/sp.jpg', episodes: Array.from({ length: 25 }, (_, i) => ({ episode_number: i + 1, name: 'Ep ' + (i + 1), overview: 'o', air_date: '2023-12-20', runtime: 45, still_path: '/st.jpg' })) },
  '/tv/9/season/2': { name: 'Saison 2', air_date: '2026-01-01', episodes: [{ episode_number: 1, name: 'Ep un', air_date: '2026-01-01' }] },
};
net.fetch = async (url) => {
  const u = new URL(url);
  if (u.host !== 'api.themoviedb.org') throw new Error('réseau bloqué en test : ' + url);
  const p = u.pathname.replace('/3', '');
  return { status: FIX[p] ? 200 : 404, ok: !!FIX[p], json: async () => FIX[p] };
};

const server = http.createServer(handle);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const get = async (p, h = {}) => { const r = await fetch(base + p, { headers: h }); return { status: r.status, h: r.headers, j: await r.json().catch(() => null) }; };
const post = async (b) => { const r = await fetch(base + '/library/metadata/matches', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(b) }); return { status: r.status, j: await r.json() }; };
test.after(() => server.close());

const RK = /^[a-zA-Z0-9_-]+$/;
const checkBase = (m, type) => {
  assert.equal(m.type, type);
  assert.match(m.ratingKey, RK);
  assert.equal(m.key, `/library/metadata/${m.ratingKey}`);
  assert.equal(m.guid, `${IDENTIFIER}://${type}/${m.ratingKey}`);
  assert.ok(m.title);
};

test('racine : identifiant, 4 types, fonctionnalités metadata et match', async () => {
  const { j } = await get('/');
  assert.match(j.MediaProvider.identifier, /^tv\.plex\.agents\.custom\.[a-zA-Z0-9.]+$/);
  assert.deepEqual(j.MediaProvider.Types.map((t) => t.type), [1, 2, 3, 4]);
  assert.deepEqual(j.MediaProvider.Feature.map((f) => f.type).sort(), ['match', 'metadata']);
});

test('match film : meilleur résultat unique (non manuel), titres proches classés', async () => {
  const { j } = await post({ type: 1, title: 'Cendrillon', year: 1950 });
  assert.equal(j.MediaContainer.size, 1);
  checkBase(j.MediaContainer.Metadata[0], 'movie');
  assert.equal(j.MediaContainer.Metadata[0].year, 1950);
  const man = await post({ type: 1, title: 'Cendrillon', year: 1950, manual: 1 });
  assert.equal(man.j.MediaContainer.size, 2);
});

test('fiche film complète', async () => {
  const { j } = await get('/library/metadata/tm-1');
  const m = j.MediaContainer.Metadata[0];
  checkBase(m, 'movie');
  assert.equal(m.originallyAvailableAt, '1950-02-15');
  assert.equal(m.duration, 74 * 60000);
  assert.equal(m.contentRating, 'TP');
  assert.ok(m.Image.some((i) => i.type === 'coverPoster') && m.Image.some((i) => i.type === 'background'));
  assert.ok(m.Guid.some((g) => g.id === 'imdb://tt0042332'));
});

test('série : match, includeChildren, saisons, épisodes paginés (25 > 20)', async () => {
  const { j } = await post({ type: 2, title: 'Percy Jackson et les Olympiens', year: 2023, includeChildren: 1 });
  const s = j.MediaContainer.Metadata[0];
  checkBase(s, 'show');
  const full = await get('/library/metadata/tv-9?includeChildren=1');
  assert.equal(full.j.MediaContainer.Metadata[0].Children.size, 2);
  const seasons = await get('/library/metadata/tv-9/children');
  assert.equal(seasons.j.MediaContainer.size, 2);
  const eps = await get('/library/metadata/tv-9-1/children');
  assert.equal(eps.j.MediaContainer.size, 20);
  assert.equal(eps.h.get('x-plex-container-total-size'), '25');
  const p2 = await get('/library/metadata/tv-9-1/children', { 'X-Plex-Container-Start': '20', 'X-Plex-Container-Size': '20' });
  assert.equal(p2.j.MediaContainer.size, 5);
  assert.equal(p2.j.MediaContainer.Metadata[0].index, 21);
  const all = await get('/library/metadata/tv-9/grandchildren', { 'X-Plex-Container-Size': '100' });
  assert.equal(all.j.MediaContainer.totalSize, 26);
});

test('saison et épisode : champs parent / grandparent obligatoires', async () => {
  const season = (await post({ type: 3, parentTitle: 'Percy Jackson et les Olympiens', index: 1, includeChildren: 1 })).j.MediaContainer.Metadata[0];
  checkBase(season, 'season');
  const ep = (await post({ type: 4, grandparentTitle: 'Percy Jackson et les Olympiens', parentIndex: 1, index: 5 })).j.MediaContainer.Metadata[0];
  checkBase(ep, 'episode');
  const full = (await get('/library/metadata/' + ep.ratingKey)).j.MediaContainer.Metadata[0];
  for (const k of ['parentRatingKey', 'parentKey', 'parentGuid', 'parentType', 'parentTitle', 'grandparentRatingKey', 'grandparentKey', 'grandparentGuid', 'grandparentType', 'grandparentTitle', 'index', 'parentIndex']) assert.ok(full[k] !== undefined, k);
  assert.equal(full.grandparentType, 'show');
  assert.equal(full.index, 5);
});

test('erreurs propres : inconnu 404, type manquant 400, clé invalide, traversée refusée', async () => {
  assert.equal((await get('/library/metadata/tm-999999')).status, 404);
  assert.equal((await get('/library/metadata/..%2F..%2Fetc')).status, 404);
  assert.equal((await get('/library/metadata/abc')).status, 404);
  const r = await fetch(base + '/library/metadata/matches', { method: 'POST', body: '{}' });
  assert.equal(r.status, 400);
  assert.equal((await get('/nimporte')).status, 404);
});

test('corps trop gros refusé sans planter', async () => {
  const r = await fetch(base + '/library/metadata/matches', { method: 'POST', body: 'x'.repeat(70000) });
  assert.ok([400, 413, 500].includes(r.status));
  assert.equal((await get('/')).status, 200);
});

test('score : exact > proche > éloigné, année incohérente pénalisée', () => {
  assert.ok(score('Cendrillon', 1950, ['Cendrillon'], 1950, 0) > score('Cendrillon', 1950, ['Cendrillon 2'], 2002, 1));
  assert.ok(score('Cendrillon', 1950, ['Cendrillon'], 1950, 0) > score('Cendrillon', 1950, ['Cendrillon'], 1990, 0));
  assert.ok(score('Le dîner de cons', null, ['Le diner de cons'], null, 0) >= 95);
});
