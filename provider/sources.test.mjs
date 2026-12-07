// node --test provider/sources.test.mjs : sources secondaires (Kitsu, Jikan, iTunes) et enrichissements (OMDb, Fanart) simulés
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';

process.env.TMDB_API_KEY = 'FAKE'; process.env.OMDB_API_KEY = 'OM'; process.env.FANART_API_KEY = 'FA';
const { handle, net } = await import('./plexmetaforge-provider.mjs');

const calls = [];
const R = (j) => ({ status: 200, ok: true, json: async () => j });
net.fetch = async (url, opts = {}) => {
  const u = new URL(url); calls.push(u.host + u.pathname);
  if (u.host === 'api.themoviedb.org') {
    if (u.pathname === '/3/search/movie') return R({ results: [] });
    if (u.pathname === '/3/search/tv') return R({ results: [{ id: 5, name: 'Naruto Shippuden', original_name: 'Naruto Shippuden', first_air_date: '2007-02-15' }] });
    if (u.pathname === '/3/movie/7') return R({ id: 7, title: 'Le Voyage de Chihiro', release_date: '2001-07-20', poster_path: '/c.jpg', overview: 'x', genres: [], credits: {}, images: {}, external_ids: { imdb_id: 'tt0245429' } });
    return { status: 404, ok: false, json: async () => null };
  }
  if (u.host === 'kitsu.io') {
    if (u.pathname === '/api/edge/anime') return R({ data: [{ id: '42', attributes: { canonicalTitle: 'Sen to Chihiro no Kamikakushi', titles: { en: 'Spirited Away', ja_jp: '千と千尋の神隠し' }, subtype: 'movie', startDate: '2001-07-20', synopsis: 'Résumé kitsu', posterImage: { original: 'https://media.kitsu.io/p.jpg' }, averageRating: '85.5' } }] });
    if (u.pathname === '/api/edge/anime/42') return R({ data: { id: '42', attributes: { canonicalTitle: 'Spirited Away', subtype: 'movie', startDate: '2001-07-20', posterImage: { original: 'https://media.kitsu.io/p.jpg' } } } });
  }
  if (u.host === 'api.jikan.moe') return R({ data: (u.pathname.endsWith('/full') ? (x) => x[0] : (x) => x)([{ mal_id: 199, title: 'Sen to Chihiro no Kamikakushi', title_english: 'Spirited Away', type: 'Movie', year: 2001, score: 8.77, synopsis: 's', images: { jpg: { large_image_url: 'https://cdn.myanimelist.net/i.jpg' } }, genres: [{ name: 'Fantasy' }] }]) });
  if (u.host === 'graphql.anilist.co') return R({ data: { Page: { media: [] } } });
  if (u.host === 'itunes.apple.com') return R({ results: [{ trackId: 99, trackName: 'Le Dîner de cons', releaseDate: '1998-04-15T07:00:00Z', artworkUrl100: 'https://is1.mzstatic.com/a/100x100bb.jpg', primaryGenreName: 'Comédie' }] });
  if (u.host === 'www.omdbapi.com') return R({ Response: 'True', imdbRating: '8.6', Rated: 'PG', Ratings: [{ Source: 'Rotten Tomatoes', Value: '97%' }] });
  if (u.host === 'webservice.fanart.tv') return R({ movieposter: [{ url: 'https://assets.fanart.tv/p.jpg', lang: 'fr', likes: '3' }, { url: 'https://assets.fanart.tv/x.jpg', lang: 'de', likes: '9' }], hdmovielogo: [{ url: 'https://assets.fanart.tv/l.png', lang: 'en', likes: '1' }] });
  return { status: 404, ok: false, json: async () => null };
};

const server = http.createServer(handle);
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const base = `http://127.0.0.1:${server.address().port}`;
const post = async (b) => (await (await fetch(base + '/library/metadata/matches', { method: 'POST', body: JSON.stringify(b) })).json()).MediaContainer;
const get = async (p) => (await (await fetch(base + p)).json()).MediaContainer;
test.after(() => server.close());

test('film d\'animation introuvable sur TMDB : Kitsu / MyAnimeList le trouvent', async () => {
  const m = await post({ type: 1, title: 'Spirited Away', year: 2001 });
  assert.equal(m.size, 1);
  assert.match(m.Metadata[0].ratingKey, /^(kit|mal)-/);
  assert.equal(m.Metadata[0].type, 'movie');
});

test('film français sans TMDB : repli iTunes, jamais un faux score élevé', async () => {
  const m = await post({ type: 1, title: 'Le diner de cons', year: 1998 });
  assert.equal(m.Metadata[0].ratingKey, 'itm-99');
  const full = await get('/library/metadata/itm-99');
  assert.equal(full.Metadata[0].Image[0].type, 'coverPoster');
});

test('fiches Kitsu et Jikan lisibles', async () => {
  const k = await get('/library/metadata/kit-42');
  assert.equal(k.Metadata[0].title, 'Spirited Away');
  const j = await get('/library/metadata/mal-199');
  assert.equal(j.Metadata[0].Rating[0].value, 8.77);
});

test('enrichissement : notes IMDb + Rotten Tomatoes (OMDb) et images Fanart.tv filtrées par langue', async () => {
  const m = (await get('/library/metadata/tm-7')).Metadata[0];
  const imgs = m.Rating.map((r) => r.image);
  assert.ok(imgs.includes('imdb://image.rating') && imgs.includes('rottentomatoes://image.rating.ripe'));
  assert.equal(m.Rating.find((r) => r.image.startsWith('rotten')).value, 9.7);
  assert.equal(m.contentRating, 'PG');
  assert.ok(m.Image.some((i) => i.url.endsWith('/p.jpg') && i.type === 'coverPoster'));
  assert.ok(!m.Image.some((i) => i.url.endsWith('/x.jpg')), 'image allemande ignorée');
  assert.ok(m.Image.some((i) => i.type === 'clearLogo'));
});

test('série TMDB trouvée : aucune source secondaire interrogée', async () => {
  calls.length = 0;
  const m = await post({ type: 2, title: 'Naruto Shippuden', year: 2007 });
  assert.equal(m.Metadata[0].ratingKey, 'tv-5');
  assert.ok(!calls.some((c) => c.startsWith('kitsu') || c.startsWith('api.jikan') || c.startsWith('graphql')), calls.join());
});
