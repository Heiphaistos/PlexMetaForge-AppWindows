# -*- coding: utf-8 -*-
# ================================================================
# __NAME__ - Agent Universel pour Plex (films, series, dessins animes,
# animes, musique). Python 2.7 / Plex Plugin Framework 2.
# Genere par PlexMetaForge.
#
# Sources (la premiere qui repond gagne, les suivantes completent) :
#   Films   : TMDB (cle gratuite) -> AniList (anime) -> iTunes (sans cle)
#   Series  : TMDB (cle gratuite) -> AniList (anime) -> TVMaze (sans cle)
#   Musique : MusicBrainz + Cover Art Archive + Deezer + Wikipedia (sans cle)
# Sans aucune cle l'agent fonctionne quand meme (iTunes, TVMaze, AniList,
# MusicBrainz, Deezer, Wikipedia). La cle TMDB donne les meilleurs resultats.
# ================================================================

import re
import time
import json as _json
import unicodedata
from difflib import SequenceMatcher

AGENT_VERSION = "2.0.0"
TMDB      = "https://api.themoviedb.org/3"
TMDB_IMG  = "https://image.tmdb.org/t/p/"
ANILIST   = "https://graphql.anilist.co"
TVMAZE    = "https://api.tvmaze.com"
ITUNES    = "https://itunes.apple.com"
MBRAINZ   = "https://musicbrainz.org/ws/2"
COVERART  = "https://coverartarchive.org"
DEEZER    = "https://api.deezer.com"
WIKIDATA  = "https://www.wikidata.org/wiki/Special:EntityData"
UA        = {"User-Agent": "PlexMetaForge-Agent/2.0 ( https://github.com/Heiphaistos )"}

LANGS = {"fr": "fr-FR", "en": "en-US", "ja": "ja-JP", "es": "es-ES", "de": "de-DE",
         "it": "it-IT", "pt": "pt-PT", "ko": "ko-KR", "zh": "zh-CN", "ru": "ru-RU"}


# ----------------------------------------------------------------- utilitaires

def Start():
    HTTP.CacheTime = CACHE_1DAY
    Log.Info("[__NAME__] v%s demarre" % AGENT_VERSION)


def ValidatePrefs():
    return MessageContainer("OK", "Agent universel pret.")


def _pref(key, default=""):
    try:
        v = Prefs[key]
    except Exception:
        return default
    if v is None:
        return default
    if isinstance(v, basestring_t()):
        return v.strip()
    return v


def basestring_t():
    try:
        return basestring  # noqa (Python 2)
    except NameError:
        return str


def _lang(lang):
    code = (lang or "")[:2].lower()
    if code in LANGS:
        return LANGS[code]
    return LANGS.get(_pref("langue_defaut", "fr"), "fr-FR")


def _norm(s):
    if s is None:
        return ""
    if isinstance(s, bytes):
        try:
            s = s.decode("utf-8")
        except Exception:
            s = s.decode("latin-1")
    s = unicodedata.normalize("NFKD", s)
    s = "".join(c for c in s if not unicodedata.combining(c)).lower()
    return re.sub(r"[^a-z0-9]+", " ", s).strip()


def _score(want, want_year, names, year, rank):
    """0-100. Titre exact = 100, annee compatible = bonus, annee incoherente = malus."""
    w = _norm(want)
    best = 0.0
    for n in names:
        n = _norm(n)
        if not n:
            continue
        if n == w:
            best = 1.0
            break
        best = max(best, SequenceMatcher(None, w, n).ratio() * 0.95)
    sc = int(best * 100) - rank * 3
    if want_year and year:
        try:
            d = abs(int(want_year) - int(year))
            sc += 5 if d == 0 else (2 if d == 1 else -(min(d, 10) * 3))
        except Exception:
            pass
    return max(1, min(100, sc))


def _get(url, headers=None, sleep=0.25, cache=86400):
    for attempt in (1, 2):
        try:
            return HTTP.Request(url, headers=headers, cacheTime=cache, sleep=sleep).content
        except Exception as e:
            Log.Warn("[__NAME__] GET %s (essai %d) : %s" % (url[:120], attempt, e))
            if attempt == 1:
                time.sleep(2.0)  # MusicBrainz / TVMaze : 503 et 429 passagers
    return None


def _json_get(url, headers=None, sleep=0.25):
    raw = _get(url, headers, sleep)
    if not raw:
        return None
    try:
        return _json.loads(raw)
    except Exception as e:
        Log.Warn("[__NAME__] JSON %s : %s" % (url[:120], e))
        return None


def _post_json(url, payload):
    try:
        raw = HTTP.Request(url, method="POST", data=_json.dumps(payload),
                           headers={"Content-Type": "application/json", "Accept": "application/json"},
                           cacheTime=86400, sleep=0.6).content
        return _json.loads(raw)
    except Exception as e:
        Log.Warn("[__NAME__] POST %s : %s" % (url[:120], e))
        return None


def _q(s):
    if hasattr(s, "encode") and not isinstance(s, str):  # unicode Python 2
        s = s.encode("utf-8")
    return String.Quote(s, usePlus=True)


def _tkey():
    return _pref("tmdb_api_key")


def _tmdb(path, lang, extra=""):
    key = _tkey()
    if not key:
        return None
    sep = "&" if "?" in path else "?"
    return _json_get("%s%s%sapi_key=%s&language=%s%s" % (TMDB, path, sep, key, lang, extra), sleep=0.2)


def _year(date):
    m = re.match(r"(\d{4})", date or "")
    return int(m.group(1)) if m else None


def _date(date):
    try:
        from datetime import datetime
        return datetime.strptime(date[:10], "%Y-%m-%d").date()
    except Exception:
        return None


def _clean(html):
    t = re.sub(r"<br\s*/?>", "\n", html or "", flags=re.I)
    t = re.sub(r"<[^>]+>", "", t)
    for a, b in (("&amp;", "&"), ("&quot;", '"'), ("&#039;", "'"), ("&lt;", "<"), ("&gt;", ">"), ("&nbsp;", " ")):
        t = t.replace(a, b)
    return t.strip()


def _image(container, url, preview_url=None, order=1):
    """Ajoute une image (poster/art/thumb). Renvoie la cle ajoutee ou None."""
    if not url or url in container:
        return url if url in container else None
    try:
        data = HTTP.Request(preview_url or url, cacheTime=CACHE_1MONTH, sleep=0).content
        container[url] = Proxy.Preview(data, sort_order=order)
        return url
    except Exception as e:
        Log.Warn("[__NAME__] image %s : %s" % (url[:100], e))
        return None


def _set_images(container, urls):
    kept = []
    for i, (full, prev) in enumerate(urls):
        k = _image(container, full, prev, i + 1)
        if k:
            kept.append(k)
    container.validate_keys(kept)


def _people(coll, rows):
    coll.clear()
    for name, extra in rows:
        if name:
            coll.new().name = name


def _roles(metadata, cast):
    metadata.roles.clear()
    for name, role, photo in cast:
        if not name:
            continue
        r = metadata.roles.new()
        r.name = name
        r.role = role or ""
        if photo:
            r.photo = photo


def _genres(metadata, names):
    metadata.genres.clear()
    for g in names:
        if g:
            metadata.genres.add(g)


def _tmdb_images(d, lang, with_logos=False):
    langs = ["fr", "en"] if lang[:2] not in ("fr", "en") else [lang[:2], "en"]
    posters, backs = [], []
    imgs = d.get("images") or {}
    pl = sorted(imgs.get("posters", []), key=lambda p: (0 if p.get("iso_639_1") in langs else 1, -(p.get("vote_average") or 0)))
    for p in pl[:6]:
        posters.append((TMDB_IMG + "original" + p["file_path"], TMDB_IMG + "w342" + p["file_path"]))
    if not posters and d.get("poster_path"):
        posters.append((TMDB_IMG + "original" + d["poster_path"], TMDB_IMG + "w342" + d["poster_path"]))
    for a in (imgs.get("backdrops") or [])[:4]:
        backs.append((TMDB_IMG + "original" + a["file_path"], TMDB_IMG + "w780" + a["file_path"]))
    if not backs and d.get("backdrop_path"):
        backs.append((TMDB_IMG + "original" + d["backdrop_path"], TMDB_IMG + "w780" + d["backdrop_path"]))
    return posters, backs


def _cast(d):
    out = []
    for c in (d.get("credits") or {}).get("cast", [])[:15]:
        out.append((c.get("name"), c.get("character"), (TMDB_IMG + "w185" + c["profile_path"]) if c.get("profile_path") else None))
    return out


# ----------------------------------------------------------------- AniList

_ANI_Q = ("query ($search: String, $id: Int, $type: MediaType, $format_in: [MediaFormat]) {"
          " Page(perPage: 6) { media(search: $search, id: $id, type: $type, format_in: $format_in, sort: SEARCH_MATCH) {"
          " id format title { romaji english native } synonyms startDate { year month day } episodes duration"
          " averageScore genres description(asHtml: false) coverImage { extraLarge large } bannerImage"
          " studios(isMain: true) { nodes { name } }"
          " characters(sort: ROLE, perPage: 12) { edges { role node { name { full } image { large } } } }"
          " staff(sort: RELEVANCE, perPage: 6) { edges { role node { name { full } } } } } } }")


def _ani(search=None, ani_id=None, movie=None):
    v = {"type": "ANIME"}
    if search:
        v["search"] = search
    if ani_id:
        v["id"] = ani_id
    if movie is True:
        v["format_in"] = ["MOVIE", "SPECIAL", "OVA", "ONA"]
    elif movie is False:
        v["format_in"] = ["TV", "TV_SHORT", "ONA", "OVA", "SPECIAL"]
    d = _post_json(ANILIST, {"query": _ANI_Q, "variables": v})
    try:
        return d["data"]["Page"]["media"]
    except Exception:
        return []


def _ani_title(t, lang):
    c = (lang or "en")[:2]
    return (t.get("english") if c != "ja" else t.get("native")) or t.get("romaji") or t.get("english") or t.get("native") or ""


def _ani_search(results, title, year, lang, movie, prefix):
    for i, it in enumerate(_ani(search=title, movie=movie)):
        t = it.get("title") or {}
        names = [t.get("english"), t.get("romaji"), t.get("native")] + (it.get("synonyms") or [])
        yr = (it.get("startDate") or {}).get("year")
        results.Append(MetadataSearchResult(id="ani_%s" % it["id"], name=_ani_title(t, lang), year=yr,
                                            score=min(_score(title, year, names, yr, i), 94), lang=lang))


def _ani_apply(metadata, it, lang, movie):
    t = it.get("title") or {}
    metadata.title = _ani_title(t, lang)
    if t.get("romaji") and hasattr(metadata, "original_title"):
        metadata.original_title = t["romaji"]
    metadata.summary = _clean(it.get("description"))
    sd = it.get("startDate") or {}
    if sd.get("year"):
        metadata.year = sd["year"]
        if sd.get("month") and sd.get("day"):
            metadata.originally_available_at = _date("%04d-%02d-%02d" % (sd["year"], sd["month"], sd["day"]))
    if it.get("averageScore"):
        metadata.rating = float(it["averageScore"]) / 10.0
    _genres(metadata, it.get("genres") or [])
    st = ((it.get("studios") or {}).get("nodes") or [])
    if st:
        metadata.studio = st[0].get("name")
    cover = it.get("coverImage") or {}
    _set_images(metadata.posters, [(cover.get("extraLarge") or cover.get("large"), cover.get("large"))] if (cover.get("extraLarge") or cover.get("large")) else [])
    if it.get("bannerImage"):
        _set_images(metadata.art, [(it["bannerImage"], it["bannerImage"])])
    _roles(metadata, [((e.get("node") or {}).get("name", {}).get("full"), e.get("role"),
                       (e.get("node") or {}).get("image", {}).get("large")) for e in (it.get("characters") or {}).get("edges", [])])
    dirs = [((e.get("node") or {}).get("name", {}).get("full"), None) for e in (it.get("staff") or {}).get("edges", [])
            if "Director" in (e.get("role") or "")]
    if hasattr(metadata, "directors"):
        _people(metadata.directors, dirs[:3])
    if not movie and it.get("duration") and hasattr(metadata, "duration"):
        metadata.duration = int(it["duration"]) * 60000


# ----------------------------------------------------------------- Films

class UniversalMovies(Agent.Movies):
    name = "__NAME__ - Films"
    languages = [Locale.Language.French, Locale.Language.English, Locale.Language.Japanese,
                 Locale.Language.Spanish, Locale.Language.German, Locale.Language.Italian,
                 Locale.Language.NoLanguage]
    primary_provider = True
    accepts_from = ["com.plexapp.agents.localmedia"]

    def search(self, results, media, lang, manual):
        title = media.name
        year = getattr(media, "year", None)
        tl = _lang(lang)
        found = False
        data = _tmdb("/search/movie?query=%s%s" % (_q(title), ("&year=%s" % year) if year else ""), tl)
        rows = (data or {}).get("results", [])
        if not rows and year:
            rows = (_tmdb("/search/movie?query=%s" % _q(title), tl) or {}).get("results", [])
        for i, r in enumerate(rows[:6]):
            yr = _year(r.get("release_date"))
            sc = _score(title, year, [r.get("title"), r.get("original_title")], yr, i)
            results.Append(MetadataSearchResult(id="tm_%s" % r["id"], name=r.get("title"), year=yr, score=sc, lang=lang))
            found = True
        if not found:
            _ani_search(results, title, year, lang, True, "ani")
            found = len(results) > 0
        if not found:
            d = _json_get("%s/search?term=%s&media=movie&entity=movie&limit=5&country=fr" % (ITUNES, _q(title)))
            for i, r in enumerate((d or {}).get("results", [])):
                yr = _year(r.get("releaseDate"))
                results.Append(MetadataSearchResult(id="itm_%s" % r["trackId"], name=r.get("trackName"), year=yr,
                                                    score=min(_score(title, year, [r.get("trackName")], yr, i), 90), lang=lang))

    def update(self, metadata, media, lang, force):
        mid = metadata.id
        tl = _lang(lang)
        if mid.startswith("tm_"):
            d = _tmdb("/movie/%s" % mid[3:], tl, "&append_to_response=credits,images,release_dates&include_image_language=%s,en,null" % tl[:2])
            if not d:
                return
            metadata.title = d.get("title")
            metadata.original_title = d.get("original_title")
            metadata.summary = d.get("overview") or ""
            if not metadata.summary and tl != "en-US":
                metadata.summary = (_tmdb("/movie/%s" % mid[3:], "en-US") or {}).get("overview", "")
            metadata.tagline = d.get("tagline") or ""
            if d.get("vote_average"):
                metadata.rating = float(d["vote_average"])
            if d.get("runtime"):
                metadata.duration = int(d["runtime"]) * 60000
            dt = _date(d.get("release_date"))
            if dt:
                metadata.originally_available_at = dt
                metadata.year = dt.year
            comp = d.get("production_companies") or []
            if comp:
                metadata.studio = comp[0].get("name")
            _genres(metadata, [g["name"] for g in d.get("genres", [])])
            _roles(metadata, _cast(d))
            crew = (d.get("credits") or {}).get("crew", [])
            _people(metadata.directors, [(c["name"], None) for c in crew if c.get("job") == "Director"][:3])
            _people(metadata.writers, [(c["name"], None) for c in crew if c.get("department") == "Writing"][:4])
            try:
                for rel in (d.get("release_dates") or {}).get("results", []):
                    if rel.get("iso_3166_1") == ("FR" if tl[:2] == "fr" else "US"):
                        for x in rel.get("release_dates", []):
                            if x.get("certification"):
                                metadata.content_rating = x["certification"]
                                break
            except Exception:
                pass
            posters, backs = _tmdb_images(d, tl)
            _set_images(metadata.posters, posters)
            _set_images(metadata.art, backs)
            Log.Info("[__NAME__] film : %s" % metadata.title)
        elif mid.startswith("ani_"):
            items = _ani(ani_id=int(mid[4:]))
            if items:
                _ani_apply(metadata, items[0], lang, True)
        elif mid.startswith("itm_"):
            d = _json_get("%s/lookup?id=%s&country=fr" % (ITUNES, mid[4:]))
            r = ((d or {}).get("results") or [None])[0]
            if r:
                metadata.title = r.get("trackName")
                metadata.summary = r.get("longDescription") or r.get("shortDescription") or ""
                dt = _date(r.get("releaseDate"))
                if dt:
                    metadata.originally_available_at = dt
                    metadata.year = dt.year
                if r.get("primaryGenreName"):
                    _genres(metadata, [r["primaryGenreName"]])
                if r.get("contentAdvisoryRating"):
                    metadata.content_rating = r["contentAdvisoryRating"]
                if r.get("artistName"):
                    _people(metadata.directors, [(r["artistName"], None)])
                art = r.get("artworkUrl100", "")
                if art:
                    _set_images(metadata.posters, [(art.replace("100x100bb", "600x900bb"), art.replace("100x100bb", "300x450bb"))])


# ----------------------------------------------------------------- Series / dessins animes / animes

def _tvm_get(show_id):
    return _json_get("%s/shows/%s?embed[]=episodes&embed[]=cast" % (TVMAZE, show_id))


class UniversalShows(Agent.TV_Shows):
    name = "__NAME__ - Series, dessins animes et animes"
    languages = [Locale.Language.French, Locale.Language.English, Locale.Language.Japanese,
                 Locale.Language.Spanish, Locale.Language.German, Locale.Language.Italian,
                 Locale.Language.NoLanguage]
    primary_provider = True
    accepts_from = ["com.plexapp.agents.localmedia"]

    def search(self, results, media, lang, manual):
        title = media.show
        year = getattr(media, "year", None)
        tl = _lang(lang)
        rows = (_tmdb("/search/tv?query=%s%s" % (_q(title), ("&first_air_date_year=%s" % year) if year else ""), tl) or {}).get("results", [])
        if not rows and year:
            rows = (_tmdb("/search/tv?query=%s" % _q(title), tl) or {}).get("results", [])
        for i, r in enumerate(rows[:6]):
            yr = _year(r.get("first_air_date"))
            results.Append(MetadataSearchResult(id="tm_%s" % r["id"], name=r.get("name"), year=yr,
                                                score=_score(title, year, [r.get("name"), r.get("original_name")], yr, i), lang=lang))
        if len(results) == 0:
            _ani_search(results, title, year, lang, False, "ani")
        if len(results) == 0:
            for i, r in enumerate(_json_get("%s/search/shows?q=%s" % (TVMAZE, _q(title))) or []):
                s = r.get("show") or {}
                yr = _year(s.get("premiered"))
                results.Append(MetadataSearchResult(id="tvm_%s" % s["id"], name=s.get("name"), year=yr,
                                                    score=min(_score(title, year, [s.get("name")], yr, i), 92), lang=lang))

    def update(self, metadata, media, lang, force):
        mid = metadata.id
        tl = _lang(lang)
        if mid.startswith("tm_"):
            self._tmdb_show(metadata, media, mid[3:], tl)
        elif mid.startswith("ani_"):
            items = _ani(ani_id=int(mid[4:]))
            if items:
                _ani_apply(metadata, items[0], lang, False)
        elif mid.startswith("tvm_"):
            self._tvm_show(metadata, media, mid[4:])

    def _tmdb_show(self, metadata, media, tid, tl):
        d = _tmdb("/tv/%s" % tid, tl, "&append_to_response=credits,images,content_ratings&include_image_language=%s,en,null" % tl[:2])
        if not d:
            return
        metadata.title = d.get("name")
        metadata.original_title = d.get("original_name")
        metadata.summary = d.get("overview") or (_tmdb("/tv/%s" % tid, "en-US") or {}).get("overview", "")
        if d.get("vote_average"):
            metadata.rating = float(d["vote_average"])
        dt = _date(d.get("first_air_date"))
        if dt:
            metadata.originally_available_at = dt
            metadata.year = dt.year
        nets = d.get("networks") or []
        if nets:
            metadata.studio = nets[0].get("name")
        _genres(metadata, [g["name"] for g in d.get("genres", [])])
        _roles(metadata, _cast(d))
        try:
            want = "FR" if tl[:2] == "fr" else "US"
            for c in (d.get("content_ratings") or {}).get("results", []):
                if c.get("iso_3166_1") == want and c.get("rating"):
                    metadata.content_rating = c["rating"]
                    break
        except Exception:
            pass
        posters, backs = _tmdb_images(d, tl)
        _set_images(metadata.posters, posters)
        _set_images(metadata.art, backs)
        # Saisons et episodes presents dans la bibliotheque
        for snum in media.seasons:
            try:
                n = int(snum)
            except Exception:
                continue
            sd = _tmdb("/tv/%s/season/%d" % (tid, n), tl)
            if not sd:
                continue
            meta_season = metadata.seasons[snum]
            meta_season.summary = sd.get("overview") or ""
            if sd.get("poster_path"):
                _set_images(meta_season.posters, [(TMDB_IMG + "original" + sd["poster_path"], TMDB_IMG + "w342" + sd["poster_path"])])
            eps = dict((e.get("episode_number"), e) for e in sd.get("episodes", []))
            for enum in media.seasons[snum].episodes:
                try:
                    e = eps.get(int(enum))
                except Exception:
                    e = None
                if not e:
                    continue
                me = meta_season.episodes[enum]
                me.title = e.get("name")
                me.summary = e.get("overview") or ""
                if e.get("vote_average"):
                    me.rating = float(e["vote_average"])
                if e.get("runtime"):
                    me.duration = int(e["runtime"]) * 60000
                ed = _date(e.get("air_date"))
                if ed:
                    me.originally_available_at = ed
                if e.get("still_path"):
                    _set_images(me.thumbs, [(TMDB_IMG + "original" + e["still_path"], TMDB_IMG + "w300" + e["still_path"])])
        Log.Info("[__NAME__] serie : %s" % metadata.title)

    def _tvm_show(self, metadata, media, sid):
        d = _tvm_get(sid)
        if not d:
            return
        metadata.title = d.get("name")
        metadata.summary = _clean(d.get("summary"))
        dt = _date(d.get("premiered"))
        if dt:
            metadata.originally_available_at = dt
            metadata.year = dt.year
        if (d.get("rating") or {}).get("average"):
            metadata.rating = float(d["rating"]["average"])
        net = d.get("network") or d.get("webChannel") or {}
        if net.get("name"):
            metadata.studio = net["name"]
        _genres(metadata, d.get("genres") or [])
        emb = d.get("_embedded") or {}
        _roles(metadata, [((c.get("person") or {}).get("name"), (c.get("character") or {}).get("name"),
                           ((c.get("person") or {}).get("image") or {}).get("original")) for c in emb.get("cast", [])[:15]])
        im = d.get("image") or {}
        if im.get("original"):
            _set_images(metadata.posters, [(im["original"], im.get("medium") or im["original"])])
        eps = dict(((e.get("season"), e.get("number")), e) for e in emb.get("episodes", []))
        for snum in media.seasons:
            for enum in media.seasons[snum].episodes:
                try:
                    e = eps.get((int(snum), int(enum)))
                except Exception:
                    e = None
                if not e:
                    continue
                me = metadata.seasons[snum].episodes[enum]
                me.title = e.get("name")
                me.summary = _clean(e.get("summary"))
                dt = _date(e.get("airdate"))
                if dt:
                    me.originally_available_at = dt
                if e.get("runtime"):
                    me.duration = int(e["runtime"]) * 60000
                if (e.get("image") or {}).get("original"):
                    _set_images(me.thumbs, [(e["image"]["original"], e["image"].get("medium") or e["image"]["original"])])


# ----------------------------------------------------------------- Musique

def _mb(path, sleep=1.1):
    return _json_get("%s%s%sfmt=json" % (MBRAINZ, path, "&" if "?" in path else "?"), headers=UA, sleep=sleep)


def _wikipedia(mb_obj, lang):
    """Resume Wikipedia via le lien Wikidata de MusicBrainz."""
    try:
        wd = None
        for rel in mb_obj.get("relations", []):
            if rel.get("type") == "wikidata":
                wd = rel["url"]["resource"].rsplit("/", 1)[-1]
                break
        if not wd:
            return ""
        ent = _json_get("%s/%s.json" % (WIKIDATA, wd), headers=UA, sleep=0.3)
        sl = ent["entities"][wd]["sitelinks"]
        code = (lang or "fr")[:2]
        for wiki in (code + "wiki", "enwiki"):
            if wiki in sl:
                title = sl[wiki]["title"].replace(" ", "_")
                s = _json_get("https://%s.wikipedia.org/api/rest_v1/page/summary/%s" % (wiki[:-4], _q(title)), headers=UA, sleep=0.3)
                if s and s.get("extract"):
                    return s["extract"]
    except Exception as e:
        Log.Warn("[__NAME__] wikipedia : %s" % e)
    return ""


def _deezer_artist(name):
    d = _json_get("%s/search/artist?q=%s&limit=5" % (DEEZER, _q(name)))
    for a in (d or {}).get("data", []):
        if _norm(a.get("name")) == _norm(name) and a.get("picture_xl"):
            return a
    return None


class UniversalArtist(Agent.Artist):
    name = "__NAME__ - Artistes"
    languages = [Locale.Language.French, Locale.Language.English, Locale.Language.NoLanguage]
    primary_provider = True
    accepts_from = ["com.plexapp.agents.localmedia"]

    def search(self, results, media, lang, manual):
        name = media.artist
        d = _mb('/artist?query=artist:%s&limit=6' % _q('"%s"' % name))
        for i, a in enumerate((d or {}).get("artists", [])):
            names = [a.get("name"), a.get("sort-name")] + [x.get("name") for x in a.get("aliases", [])]
            sc = _score(name, None, names, None, i)
            sc = min(100, max(sc, int(a.get("score", 0) * 0.9)) if _norm(a.get("name")) == _norm(name) else sc)
            results.Append(MetadataSearchResult(id="mb_%s" % a["id"], name=a.get("name"), score=sc, lang=lang))
        if len(results) == 0:
            results.Append(MetadataSearchResult(id="raw_%s" % name, name=name, score=70, lang=lang))

    def update(self, metadata, media, lang, force):
        mid = metadata.id
        name = media.title if hasattr(media, "title") and media.title else getattr(media, "artist", "")
        mb = None
        if mid.startswith("mb_"):
            mb = _mb("/artist/%s?inc=url-rels+tags+genres" % mid[3:])
            if mb:
                name = mb.get("name") or name
                metadata.title = name
                _genres(metadata, [g["name"] for g in (mb.get("genres") or [])][:6] or [t["name"] for t in (mb.get("tags") or [])][:6])
                summ = _wikipedia(mb, lang)
                if summ:
                    metadata.summary = summ
        elif mid.startswith("raw_"):
            name = mid[4:]
            metadata.title = name
        dz = _deezer_artist(name)
        if dz:
            _set_images(metadata.posters, [(dz["picture_xl"], dz.get("picture_big") or dz["picture_xl"])])
            _set_images(metadata.art, [(dz["picture_xl"], dz.get("picture_big") or dz["picture_xl"])])
        key = _pref("lastfm_api_key")
        if key and not metadata.summary:
            d = _json_get("https://ws.audioscrobbler.com/2.0/?method=artist.getinfo&artist=%s&api_key=%s&lang=%s&format=json" % (_q(name), key, (lang or "en")[:2]))
            bio = (((d or {}).get("artist") or {}).get("bio") or {}).get("summary", "")
            metadata.summary = _clean(bio.split("<a href")[0])


class UniversalAlbum(Agent.Album):
    name = "__NAME__ - Albums"
    languages = [Locale.Language.French, Locale.Language.English, Locale.Language.NoLanguage]
    primary_provider = True
    accepts_from = ["com.plexapp.agents.localmedia"]

    def search(self, results, media, lang, manual):
        album = getattr(media, "title", None) or getattr(media, "album", "")
        artist = getattr(media, "artist", "") or ""
        q = 'releasegroup:%s' % _q('"%s"' % album)
        if artist and artist.lower() not in ("various artists", "compilation"):
            q += "%%20AND%%20artist:%s" % _q('"%s"' % artist)
        d = _mb("/release-group?query=%s&limit=6" % q)
        for i, r in enumerate((d or {}).get("release-groups", [])):
            yr = _year(r.get("first-release-date"))
            results.Append(MetadataSearchResult(id="mb_%s" % r["id"], name=r.get("title"), year=yr,
                                                score=_score(album, None, [r.get("title")], None, i), lang=lang))
        if len(results) == 0:
            results.Append(MetadataSearchResult(id="raw_%s" % album, name=album, score=70, lang=lang))

    def update(self, metadata, media, lang, force):
        mid = metadata.id
        album = getattr(media, "title", None) or ""
        artist = getattr(media, "artist", "") or ""
        cover = None
        if mid.startswith("mb_"):
            mb = _mb("/release-group/%s?inc=url-rels+genres+tags+artist-credits" % mid[3:])
            if mb:
                metadata.title = mb.get("title") or album
                album = metadata.title
                fd = mb.get("first-release-date") or ""
                fd = fd + "-01-01"[len(fd) - 4:] if len(fd) in (4, 7) else fd
                dt = _date(fd)
                if dt:
                    metadata.originally_available_at = dt
                _genres(metadata, [g["name"] for g in (mb.get("genres") or [])][:6] or [t["name"] for t in (mb.get("tags") or [])][:6])
                summ = _wikipedia(mb, lang)
                if summ:
                    metadata.summary = summ
                cover = "%s/release-group/%s/front-500" % (COVERART, mid[3:])
                if not artist and mb.get("artist-credit"):
                    artist = mb["artist-credit"][0].get("name", "")
        if cover:
            _set_images(metadata.posters, [(cover, cover)])
        if len(metadata.posters) == 0:
            d = _json_get("%s/search/album?q=%s&limit=5" % (DEEZER, _q((artist + " " + album).strip())))
            for a in (d or {}).get("data", []):
                if _norm(a.get("title")) == _norm(album) and a.get("cover_xl"):
                    _set_images(metadata.posters, [(a["cover_xl"], a.get("cover_big") or a["cover_xl"])])
                    break
        if len(metadata.posters) == 0:
            d = _json_get("%s/search?term=%s&entity=album&limit=3" % (ITUNES, _q((artist + " " + album).strip())))
            for a in (d or {}).get("results", []):
                art = a.get("artworkUrl100", "")
                if art and _norm(a.get("collectionName")) == _norm(album):
                    _set_images(metadata.posters, [(art.replace("100x100bb", "600x600bb"), art.replace("100x100bb", "300x300bb"))])
                    break
