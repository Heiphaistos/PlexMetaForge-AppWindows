#!/usr/bin/env node
// Assemble le plugin Plex universel autonome (meme code que le modele « Universel » de l'application)
// dans dist/PlexMetaForgeUniversel.bundle puis l'archive en .zip. Aucune dependance.
import fs from 'fs';
import path from 'path';
import { execFileSync } from 'child_process';
import { fileURLToPath } from 'url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const src = path.join(root, 'src-tauri', 'src', 'generator', 'universal_agent.py');
const out = path.join(root, 'dist', 'PlexMetaForgeUniversel.bundle');
const NAME = 'PlexMetaForge Universel';

fs.rmSync(out, { recursive: true, force: true });
fs.mkdirSync(path.join(out, 'Contents', 'Code'), { recursive: true });
fs.mkdirSync(path.join(out, 'Contents', 'Resources'), { recursive: true });

const code = fs.readFileSync(src, 'utf8').replace(/\r\n/g, '\n').replaceAll('__NAME__', NAME);
fs.writeFileSync(path.join(out, 'Contents', 'Code', '__init__.py'), code);

fs.writeFileSync(path.join(out, 'Contents', 'Info.plist'), `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>CFBundleIdentifier</key>
    <string>com.plexapp.agents.plexmetaforge_universel</string>
    <key>CFBundleName</key>
    <string>${NAME}</string>
    <key>CFBundleVersion</key>
    <string>2.0.0</string>
    <key>PlexClientPlatforms</key>
    <string>*</string>
    <key>PlexFrameworkVersion</key>
    <string>2</string>
    <key>PlexPluginClass</key>
    <string>Agent</string>
    <key>PlexPluginMode</key>
    <string>Resident</string>
</dict>
</plist>
`);

fs.writeFileSync(path.join(out, 'Contents', 'DefaultPrefs.json'), `[
  {"id": "tmdb_api_key", "label": "Clé API TMDB (themoviedb.org, gratuite)", "type": "text", "default": "", "secure": "false"},
  {"id": "lastfm_api_key", "label": "Clé API Last.fm (facultative)", "type": "text", "default": "", "secure": "false"},
  {"id": "langue_defaut", "label": "Langue par défaut (fr, en, ja...)", "type": "text", "default": "fr", "secure": "false"}
]
`);

fs.writeFileSync(path.join(out, 'Contents', 'Resources', 'README.txt'), `${NAME} 2.0.0

Agent Plex unique : films, séries, dessins animés, animes, musique.

ATTENTION : les agents « .bundle » sont obsolètes chez Plex et ne se combinent pas avec le scanner « Plex Movie ».
Pour les films et séries, préfère PlexMetaForge-Provider.zip (Plex 1.43+). Ce bundle reste utile pour la musique et les anciens serveurs
(bibliothèque en agents hérités : activer « Afficher les agents hérités » dans les réglages du serveur).

Installation
1. Copier le dossier PlexMetaForgeUniversel.bundle dans
   %LOCALAPPDATA%\Plex Media Server\Plug-ins\
2. Redémarrer Plex Media Server.
3. Bibliothèque > Gérer > Modifier > Avancé > Agent : choisir « ${NAME} ».
4. (Recommandé) Paramètres > Agents > ${NAME} : coller une clé TMDB gratuite.
5. Actualiser les métadonnées de la bibliothèque.

Sources : TMDB, AniList, TVMaze, iTunes, MusicBrainz, Cover Art Archive, Deezer, Wikipedia.
Sans clé TMDB l'agent fonctionne avec les sources libres, mais les titres français sont moins bien reconnus.
`);

const zip = path.join(root, 'dist', 'PlexMetaForgeUniversel.bundle.zip');
fs.rmSync(zip, { force: true });
if (process.platform === 'win32') {
  execFileSync('powershell', ['-NoProfile', '-Command',
    `Compress-Archive -Path '${out}' -DestinationPath '${zip}' -Force`]);
} else {
  execFileSync('zip', ['-qr', zip, 'PlexMetaForgeUniversel.bundle'], { cwd: path.join(root, 'dist') });
}
console.log('OK', out, '\n   ', zip, fs.statSync(zip).size, 'octets');
