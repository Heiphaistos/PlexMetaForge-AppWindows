# Journal des modifications

## 1.13.0

- Affiches : les redirections (CDN, http vers https) sont de nouveau suivies, 3 au plus, chaque adresse étant revérifiée.

## 1.9.2

- PlexMetaForge Provider 1.1.0 : plusieurs fournisseurs par catégorie. Films : TMDB, AniList, Kitsu, MyAnimeList, iTunes. Séries, dessins animés et animes : TMDB, TVMaze, AniList, Kitsu, MyAnimeList. En option : notes IMDb et Rotten Tomatoes (OMDb) et images supplémentaires (Fanart.tv). Les sources secondaires n'interviennent que si TMDB n'est pas sûr, 7 s maximum chacune. 13 tests.
- Les installeurs Windows et Linux du fournisseur acceptent les clés OMDb et Fanart.tv (facultatives).
- Limite de Plex : un fournisseur personnalisé ne peut servir ni la musique ni les livres pour l'instant.

## 1.9.1

- Nouveau : **PlexMetaForge Provider** (`PlexMetaForge-Provider.zip`), fournisseur de métadonnées personnalisé pour Plex 1.43+ (films, séries, saisons, épisodes, dessins animés, animes ; TMDB, TVMaze, AniList). Il fonctionne avec les scanners normaux de Plex, contrairement aux anciens agents `.bundle`, que Plex déclare obsolètes et refuse avec le scanner « Plex Movie ». Réseau privé uniquement, 8 tests.
- Correction : le catalogue renvoyait une erreur 404 à l'installation. 44 des 53 dépôts listés n'existaient plus ; il ne garde que les 9 plugins qui s'installent vraiment (test réseau `cargo test -- --ignored` ajouté), le dépôt Audnexus a changé de propriétaire.

## 1.9.0

- Nouvel agent Plex « Universel » (modèle Universel et bundle autonome `PlexMetaForgeUniversel.bundle.zip`) : films, séries, dessins animés, animes et musique. Sources TMDB, AniList, TVMaze, iTunes, MusicBrainz, Cover Art Archive, Deezer et Wikipedia ; fonctionne sans clé TMDB, avec saisons et épisodes, scores de correspondance par titre et année.
- Correction : `DefaultPrefs.json` généré est maintenant un tableau, comme Plex l'attend (l'ancien objet `{"prefs": [...]}` n'était pas lu).
- Correction : un nom de plugin avec espaces, accents ou guillemets ne produit plus de classe Python invalide ni de chaîne cassée ; `Info.plist` est échappé ; déclaration d'encodage UTF-8 ajoutée (Python 2).
- Correction : les clés API injectées dans les anciens modèles sont filtrées (caractères sûrs uniquement).
- Version portable `.exe` de nouveau publiée avec chaque release.

## 1.8.0

- Mises à jour post-quantiques : le manifeste `latest.json` porte une signature ML-DSA-65 en plus de la signature minisign ; l'appli refuse une mise à jour sans les deux. Les anciennes versions continuent de se mettre à jour.

## 1.7.0

- Sécurité : tauri-plugin-updater 2.14.1, qui retire l'ancienne dépendance zip 4.6.1 (RUSTSEC-2026-0367/0368/0369/0429).

## 1.6.0

- Sécurité : le Store installe uniquement les plugins du catalogue (l'URL envoyée par l'interface est ignorée, hôtes GitHub seulement).
- Sécurité : le token Plex est stocké dans le Gestionnaire d'identifiants (migration automatique depuis settings.json) et n'est plus renvoyé à l'interface.
- Dépendances mises à jour (next, sharp, rustls, quinn-proto), zip 9.

## 1.5.0

- Mise à jour automatique (Tauri updater) : signature minisign vérifiée, installation silencieuse, relance.
- Vérification silencieuse au démarrage, désactivable (Paramètres, « Vérifier les mises à jour automatiquement »).
- Bouton « Rechercher une mise à jour » dans les paramètres, avec dialogue (version, notes) et progression.
- Version portable : pas de mise à jour automatique, l'application renvoie vers la page des versions.
- Workflow `release.yml` (tag `v*`) : installeur, signature et `latest.json` joints à la release.
