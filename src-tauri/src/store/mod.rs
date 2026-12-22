use serde::{Deserialize, Serialize};
use std::io::Read;
use std::path::PathBuf;
use crate::error::{PlexMetaForgeError, Result};

// ─── Catalogue ────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct StorePlugin {
    pub id: &'static str,
    pub name: &'static str,
    pub author: &'static str,
    pub description: &'static str,
    pub category: &'static str,
    pub subcategory: &'static str,
    pub tags: Vec<&'static str>,
    pub license: &'static str,
    pub stars: &'static str,
    pub github_url: &'static str,
    pub zip_url: &'static str,
    pub bundle_name: &'static str,
    pub verified: bool,
}

pub fn categories() -> Vec<(&'static str, Vec<&'static str>)> {
    vec![
        ("Métadonnées", vec![
            "Films", "Séries TV", "Anime / Manga",
            "Musique", "Concerts & Lives", "Audiobooks", "Podcasts",
            "Comics & BD", "Jeux Vidéo", "Sports",
        ]),
        ("Sous-titres", vec!["Multi-langues", "Français", "Autre langue"]),
        ("Outils", vec!["Utilitaires", "Scanners", "IPTV", "Sync"]),
    ]
}

pub fn catalog() -> Vec<StorePlugin> {
    vec![
        StorePlugin {
            id: "xbmc-nfo-movies",
            name: "XBMC NFO Movies Importer",
            author: "gboudreau",
            description: "Importe les métadonnées films depuis les fichiers .nfo au format XBMC/Kodi. Idéal si tu migres depuis Kodi ou utilises MediaElch pour générer des NFO.",
            category: "Métadonnées",
            subcategory: "Films",
            tags: vec!["kodi", "xbmc", "nfo", "import", "migration"],
            license: "MIT",
            stars: "320",
            github_url: "https://github.com/gboudreau/XBMCnfoMoviesImporter.bundle",
            zip_url: "https://github.com/gboudreau/XBMCnfoMoviesImporter.bundle/archive/d81d1f8768cf3874787016126f9d3fca70e87593.zip",
            bundle_name: "XBMCnfoMoviesImporter.bundle",
            verified: true,
        },
        StorePlugin {
            id: "xbmc-nfo-tv",
            name: "XBMC NFO TV Importer",
            author: "gboudreau",
            description: "Version séries TV de l'agent NFO XBMC/Kodi. Importe métadonnées épisodes depuis les .nfo Kodi, MediaElch ou Tiny Media Manager.",
            category: "Métadonnées",
            subcategory: "Séries TV",
            tags: vec!["kodi", "xbmc", "nfo", "séries", "migration"],
            license: "MIT",
            stars: "280",
            github_url: "https://github.com/gboudreau/XBMCnfoTVImporter.bundle",
            zip_url: "https://github.com/gboudreau/XBMCnfoTVImporter.bundle/archive/534e7737886135b2d0b43d8ae9ee394f1a116051.zip",
            bundle_name: "XBMCnfoTVImporter.bundle",
            verified: true,
        },
        StorePlugin {
            id: "hama",
            name: "Hama",
            author: "ZeroQI",
            description: "Agent anime ultra-complet. Supporte AniDB, TVDB, TMDB, MAL, AniList. Le standard absolu pour l'anime sur Plex. Gère OVA, films, specials.",
            category: "Métadonnées",
            subcategory: "Anime / Manga",
            tags: vec!["anime", "AniDB", "TVDB", "populaire", "référence"],
            license: "MIT",
            stars: "2.1k",
            github_url: "https://github.com/ZeroQI/Hama.bundle",
            zip_url: "https://github.com/ZeroQI/Hama.bundle/archive/8b73b8a18f73bf5b0f64b603eada3f8f8c015fb1.zip",
            bundle_name: "Hama.bundle",
            verified: true,
        },
        StorePlugin {
            id: "audnexus",
            name: "Audnexus — Audiobooks",
            author: "djdembeck",
            description: "Agent métadonnées pour livres audio. Auteurs, narrateurs, résumés, jaquettes depuis Audible/Amazon. Parfait pour organiser ta bibliothèque audio.",
            category: "Métadonnées",
            subcategory: "Audiobooks",
            tags: vec!["audiobooks", "livres audio", "audible", "narrateurs"],
            license: "MIT",
            stars: "380",
            github_url: "https://github.com/laxamentumtech/Audnexus.bundle",
            zip_url: "https://github.com/laxamentumtech/Audnexus.bundle/archive/4d204bf387e1a6ae844ebd2cc73b61db7540c11e.zip",
            bundle_name: "Audnexus.bundle",
            verified: true,
        },
        StorePlugin {
            id: "webtools",
            name: "WebTools",
            author: "ukdtom",
            description: "Suite d'outils Plex : gestionnaire de plugins graphique, nettoyage de bundles, synchronisation, statistiques. Interface web intégrée à Plex.",
            category: "Outils",
            subcategory: "Utilitaires",
            tags: vec!["outils", "gestion", "interface", "populaire"],
            license: "MIT",
            stars: "950",
            github_url: "https://github.com/ukdtom/WebTools.bundle",
            zip_url: "https://github.com/ukdtom/WebTools.bundle/archive/980f652a08cb14b3749cbfce7682ac755dac15f0.zip",
            bundle_name: "WebTools.bundle",
            verified: true,
        },
        StorePlugin {
            id: "absolute-series-scanner",
            name: "Absolute Series Scanner",
            author: "ZeroQI",
            description: "Scanner de séries TV avancé. Indispensable avec Hama pour l'anime. Gère les numérotations absolues et les arcs d'épisodes complexes.",
            category: "Outils",
            subcategory: "Scanners",
            tags: vec!["anime", "scanner", "séries", "populaire"],
            license: "MIT",
            stars: "850",
            github_url: "https://github.com/ZeroQI/Absolute-Series-Scanner",
            zip_url: "https://github.com/ZeroQI/Absolute-Series-Scanner/archive/02fe3e5c4c317bb962eea7c51531b7490d83579d.zip",
            bundle_name: "Absolute-Series-Scanner",
            verified: true,
        },
        StorePlugin {
            id: "iptv",
            name: "IPTV",
            author: "Cigaras",
            description: "Lecteur IPTV pour Plex. Lit des listes M3U de chaînes TV en direct. Supporte les EPG (guides des programmes électroniques). Compatible avec la plupart des fournisseurs.",
            category: "Outils",
            subcategory: "IPTV",
            tags: vec!["iptv", "tv live", "m3u", "epg", "streaming"],
            license: "LGPL-3.0",
            stars: "680",
            github_url: "https://github.com/Cigaras/IPTV.bundle",
            zip_url: "https://github.com/Cigaras/IPTV.bundle/archive/606fa218e7a79393d2c347b60545d5a670a490f5.zip",
            bundle_name: "IPTV.bundle",
            verified: true,
        },
        StorePlugin {
            id: "audiobook-personal",
            name: "Audiobook Agent",
            author: "seanap",
            description: "Agent livres audio complet. Récupère depuis Audible, OpenLibrary et Google Books. Auteurs, narrateurs, séries, résumés, couvertures. Scanner audiobooks inclus.",
            category: "Métadonnées",
            subcategory: "Audiobooks",
            tags: vec!["audiobooks", "livres audio", "audible", "openlibrary", "google books"],
            license: "MIT",
            stars: "320",
            github_url: "https://github.com/seanap/Audiobooks.bundle",
            zip_url: "https://github.com/seanap/Audiobooks.bundle/archive/2dad6991d98aaf81f3e3cf8714ff4ff8231bf7a2.zip",
            bundle_name: "Audiobooks.bundle",
            verified: true,
        },
        StorePlugin {
            id: "myanimelist",
            name: "MyAnimeList (MAL) Agent",
            author: "Fribb",
            description: "Agent anime depuis MyAnimeList.net. Plus de 14 000 animes référencés. Titres en japonais/anglais/romaji, synopsis, genres, studios, scores communauté. Supporte films OVA et specials.",
            category: "Métadonnées",
            subcategory: "Anime / Manga",
            tags: vec!["anime", "myanimelist", "MAL", "OVA", "spécials"],
            license: "GPL-3.0",
            stars: "195",
            github_url: "https://github.com/Fribb/MyAnimeList.bundle",
            zip_url: "https://github.com/Fribb/MyAnimeList.bundle/archive/bd9b79d4629c0aae214026991bc8819977c55e7c.zip",
            bundle_name: "MyAnimeList.bundle",
            verified: true,
        },
    ]
}

// ─── Install ──────────────────────────────────────────────────

#[derive(Debug, Serialize, Deserialize)]
pub struct InstallResult {
    pub bundle_path: String,
    pub bundle_name: String,
    pub already_existed: bool,
}

/// Refuse tout nom de bundle capable de sortir du dossier des plugins.
/// Seuls les caractères alphanumériques, `-`, `_` et `.` sont acceptés.
fn sanitize_bundle_name(name: &str) -> Result<String> {
    let trimmed = name.trim();
    let invalid = trimmed.is_empty()
        || trimmed == "."
        || trimmed == ".."
        || trimmed.contains("..")
        || !trimmed
            .chars()
            .all(|c| c.is_alphanumeric() || matches!(c, '-' | '_' | '.'));

    if invalid {
        return Err(crate::error::PlexMetaForgeError::PlexApi(format!(
            "Nom de bundle invalide : {name}"
        )));
    }
    Ok(trimmed.to_string())
}

const ALLOWED_HOSTS: [&str; 2] = ["github.com", "codeload.github.com"];

fn is_allowed_url(url: &reqwest::Url) -> bool {
    url.scheme() == "https" && url.host_str().is_some_and(|h| ALLOWED_HOSTS.contains(&h))
}

/// URL du ZIP d'un plugin du catalogue (jamais fournie par l'interface), hote verifie.
fn catalog_zip_url(bundle_name: &str) -> Result<&'static str> {
    let url = catalog()
        .into_iter()
        .find(|p| p.bundle_name == bundle_name)
        .map(|p| p.zip_url)
        .ok_or_else(|| PlexMetaForgeError::PluginNotFound(bundle_name.to_string()))?;
    let parsed = reqwest::Url::parse(url).map_err(|e| PlexMetaForgeError::PlexApi(e.to_string()))?;
    if !is_allowed_url(&parsed) {
        return Err(PlexMetaForgeError::PermissionDenied(format!("hote non autorise : {url}")));
    }
    Ok(url)
}

pub async fn download_and_install(
    bundle_name: &str,
    plugins_dir: &PathBuf,
) -> Result<InstallResult> {
    // `bundle_name` arrive brut d'une commande Tauri. `PathBuf::join` avec un chemin
    // absolu REMPLACE la base : sans ce garde, un nom absolu ou contenant `..` ferait
    // porter le `remove_dir_all` ci-dessous sur un dossier arbitraire du disque.
    let bundle_name = sanitize_bundle_name(bundle_name)?;
    let zip_url = catalog_zip_url(&bundle_name)?;

    // Cible finale : plugins_dir / bundle_name
    let target = plugins_dir.join(&bundle_name);
    let already_existed = target.exists();

    // Backup si déjà installé
    if already_existed {
        crate::scanner::backup_plugin(&target).ok();
        std::fs::remove_dir_all(&target)?;
    }

    std::fs::create_dir_all(plugins_dir)?;

    // Télécharger le ZIP — fallback master → main → HEAD
    let client = reqwest::Client::builder()
        .timeout(std::time::Duration::from_secs(60))
        .user_agent("PlexMetaForge/1.0")
        .redirect(reqwest::redirect::Policy::custom(|attempt| {
            if attempt.previous().len() >= 10 {
                attempt.error("trop de redirections")
            } else if is_allowed_url(attempt.url()) {
                attempt.follow()
            } else {
                attempt.error("redirection vers un hote non autorise")
            }
        }))
        .build()
        .map_err(PlexMetaForgeError::Http)?;

    // Archive épinglée sur un commit (contenu immuable) : pas de repli vers master/main/HEAD,
    // qui installerait du code non relu poussé depuis sur une branche mobile.
    // Mettre à jour un greffon = changer son commit dans le catalogue ci-dessus après relecture.
    let candidates: Vec<String> = vec![zip_url.to_string()];

    let mut last_status = reqwest::StatusCode::NOT_FOUND;
    let mut success_resp: Option<reqwest::Response> = None;
    let mut used_url = zip_url.to_string();

    for url in &candidates {
        match client.get(url).send().await {
            Err(_) => continue, // Erreur réseau → essaie l'URL suivante
            Ok(resp) => {
                last_status = resp.status();
                if resp.status().is_success() {
                    used_url = url.clone();
                    success_resp = Some(resp);
                    break;
                }
            }
        }
    }

    let resp = match success_resp {
        Some(r) => r,
        None => return Err(PlexMetaForgeError::PlexApi(format!(
            "Téléchargement échoué ({}) pour {} — essayé : {}",
            last_status,
            bundle_name,
            candidates.join(", ")
        ))),
    };
    let _ = used_url; // utilisé pour le debug si besoin

    let bytes = resp.bytes().await.map_err(PlexMetaForgeError::Http)?.to_vec();

    // Extraire le ZIP
    let cursor = std::io::Cursor::new(bytes);
    let mut archive = zip::ZipArchive::new(cursor)?;

    // Trouve le dossier racine dans le ZIP (ex: "Hama.bundle-master/")
    let zip_root = find_zip_root(&mut archive, &bundle_name)?;

    for i in 0..archive.len() {
        let mut file = archive.by_index(i)?;
        let raw_path = file.name()?.to_string();

        // Retire le préfixe racine du ZIP
        let relative = match raw_path.strip_prefix(&zip_root) {
            Some(r) => r,
            None => continue,
        };

        if relative.is_empty() {
            continue;
        }

        // FIX C11 — Zip Slip: rejeter toute entrée contenant ".." ou NUL
        if relative.contains("..") || relative.contains('\0') {
            log::warn!("Zip Slip détecté, entrée ignorée : {}", raw_path);
            continue;
        }

        let dest = target.join(relative.replace('/', std::path::MAIN_SEPARATOR_STR));

        // Vérifier que dest reste à l'intérieur de target
        if !dest.starts_with(&target) {
            log::warn!("Zip Slip (path escape) détecté, entrée ignorée : {}", raw_path);
            continue;
        }

        if raw_path.ends_with('/') {
            std::fs::create_dir_all(&dest)?;
        } else {
            if let Some(parent) = dest.parent() {
                std::fs::create_dir_all(parent)?;
            }
            let mut data = Vec::new();
            file.read_to_end(&mut data)?;
            std::fs::write(&dest, data)?;
        }
    }

    Ok(InstallResult {
        bundle_path: target.to_string_lossy().to_string(),
        bundle_name: bundle_name.to_string(),
        already_existed,
    })
}

fn find_zip_root(archive: &mut zip::ZipArchive<std::io::Cursor<Vec<u8>>>, bundle_name: &str) -> Result<String> {
    let stem = bundle_name
        .trim_end_matches(".bundle")
        .to_lowercase()
        .replace(['-', '_'], "");

    // Collect all top-level directory entries (no '/' in name except trailing)
    let mut top_dirs: Vec<String> = Vec::new();
    for i in 0..archive.len() {
        let file = archive.by_index(i)?;
        let name = file.name()?.to_string();
        if name.ends_with('/') {
            // Top-level: no slash before the trailing slash
            let trimmed = name.trim_end_matches('/');
            if !trimmed.contains('/') {
                top_dirs.push(name.clone());
            }
        }
    }

    // Priority 1: exact stem match
    for dir in &top_dirs {
        let folder_norm = dir.trim_end_matches('/').to_lowercase().replace(['-', '_'], "");
        if folder_norm.contains(&stem) {
            return Ok(dir.clone());
        }
    }

    // Priority 2: GitHub archive suffix patterns (e.g. Hama.bundle-master/, repo-main/ ; archive épinglée : repo-<commit>/ couvert par la priorité 1 ou le repli)
    for dir in &top_dirs {
        let lower = dir.to_lowercase();
        if lower.contains("-master/") || lower.contains("-main/") || lower.ends_with("-master/") {
            return Ok(dir.clone());
        }
    }

    // Fallback: first top-level dir
    if let Some(first) = top_dirs.into_iter().next() {
        return Ok(first);
    }

    Err(PlexMetaForgeError::PlexApi(
        "Impossible de trouver le dossier racine dans le ZIP".to_string()
    ))
}

#[cfg(test)]
mod catalog_url_tests {
    use super::*;

    #[test]
    fn every_catalog_url_is_on_an_allowed_host() {
        for p in catalog() {
            assert!(catalog_zip_url(p.bundle_name).is_ok(), "{}", p.bundle_name);
        }
    }

    #[test]
    fn unknown_bundle_has_no_url() {
        assert!(catalog_zip_url("Evil.bundle").is_err());
        assert!(catalog_zip_url("https://evil.example/x.zip").is_err());
    }

    #[test]
    fn only_https_github_hosts_are_allowed() {
        let ok = |u: &str| is_allowed_url(&reqwest::Url::parse(u).unwrap());
        assert!(ok("https://codeload.github.com/a/b/zip/HEAD"));
        assert!(!ok("http://github.com/a/b.zip"));
        assert!(!ok("https://github.com.evil.example/a.zip"));
        assert!(!ok("https://127.0.0.1/a.zip"));
    }

    #[test]
    fn catalog_ids_and_zip_urls_are_unique() {
        let c = catalog();
        let mut ids: Vec<_> = c.iter().map(|p| p.id).collect();
        let mut zips: Vec<_> = c.iter().map(|p| p.zip_url).collect();
        ids.sort(); ids.dedup(); zips.sort(); zips.dedup();
        assert_eq!(ids.len(), c.len(), "id en double");
        assert_eq!(zips.len(), c.len(), "meme depot liste deux fois");
    }

    #[test]
    fn every_catalog_url_is_pinned_to_a_commit() {
        for p in catalog() {
            let sha = p.zip_url.rsplit('/').next().unwrap().trim_end_matches(".zip");
            assert!(sha.len() == 40 && sha.bytes().all(|b| b.is_ascii_hexdigit()), "branche mobile : {}", p.zip_url);
        }
    }

    /// Reseau requis : `cargo test -- --ignored`. Installe chaque entree du catalogue pour de vrai
    /// (c'est ce test qui aurait attrape les 404 de la 1.8.0).
    #[test]
    #[ignore]
    fn every_catalog_entry_really_installs() {
        let rt = tokio::runtime::Runtime::new().unwrap();
        for p in catalog() {
            let dir = tempfile::tempdir().unwrap();
            let r = rt.block_on(download_and_install(p.bundle_name, &dir.path().to_path_buf()));
            assert!(r.is_ok(), "{} : {:?}", p.bundle_name, r.err());
        }
    }
}
