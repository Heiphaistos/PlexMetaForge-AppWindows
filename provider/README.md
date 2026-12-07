# PlexMetaForge Provider

Fournisseur de métadonnées **personnalisé** pour Plex Media Server **1.43 ou plus** : films, séries, saisons, épisodes, dessins animés et animes.
Il remplace les anciens agents Python (`.bundle`), que Plex déclare obsolètes : il fonctionne avec les scanners **normaux** de Plex (« Plex Movie », « Plex TV Series »), sans scanner spécial.

La musique n'est pas encore gérée par Plex pour les fournisseurs personnalisés.

## Lancer

Il faut Node 18 ou plus (ou Docker), sur une machine que ton serveur Plex peut joindre.

    set TMDB_API_KEY=ta_cle_tmdb      (gratuite : themoviedb.org > Paramètres > API)
    node plexmetaforge-provider.mjs

Windows : double-clic sur `lancer.bat` (il demande la clé la première fois). Docker : `docker build -t plexmetaforge-provider .` puis
`docker run -d --restart unless-stopped -p 8787:8787 -e TMDB_API_KEY=ta_cle plexmetaforge-provider`.

Sans clé TMDB : séries via TVMaze et animes via AniList seulement, films d'animation seulement.

## Brancher sur Plex

1. Plex > Paramètres > **Agents de métadonnées** > **Ajouter un fournisseur** : `http://ADRESSE_DE_LA_MACHINE:8787`
2. **Ajouter un agent**, le nommer, mettre « PlexMetaForge » en fournisseur principal (ajouter « Plex Local Media » pour les métadonnées locales).
3. Bibliothèque > Modifier > Avancé : choisir cet agent, puis **Actualiser les métadonnées**.

## Sécurité

Plex n'envoie aucune authentification à un fournisseur : le service **refuse tout ce qui n'est pas réseau privé** (127.x, 10.x, 172.16-31.x, 192.168.x). Ne l'expose jamais sur Internet.
La clé TMDB reste dans l'environnement du service, jamais dans une réponse. Le service n'appelle que TMDB, TVMaze et AniList.

## Réglages

`TMDB_API_KEY` · `PORT` (8787) · `HOST` (0.0.0.0) · `LANGUE` (fr-FR) · `ALLOW_PUBLIC=1` (déconseillé).

## Tests

    node --test provider.test.mjs
