pub mod nfo;
pub mod plex_api;
pub mod sqlite_direct;

use std::path::PathBuf;
use serde::{Deserialize, Serialize};
use crate::config::PlexPaths;
use crate::error::{PlexMetaForgeError, Result};

#[derive(Debug, Serialize, Deserialize, Clone)]
pub struct MetadataPayload {
    pub title: String,
    pub year: Option<i32>,
    pub plot: Option<String>,
    pub poster_url: Option<String>,
    pub fanart_url: Option<String>,
    pub tmdb_id: Option<String>,
    pub imdb_id: Option<String>,
    pub tagline: Option<String>,
    pub studio: Option<String>,
    pub rating: Option<f64>,
    pub media_path: String,
}

#[derive(Debug, Serialize, Deserialize)]
pub struct InjectionReport {
    pub nfo_written: bool,
    pub poster_saved: bool,
    pub fanart_saved: bool,
    pub plex_api_refreshed: bool,
    pub sqlite_updated: bool,
    pub errors: Vec<String>,
}

pub async fn inject(
    payload: MetadataPayload,
    plex_paths: Option<PlexPaths>,
    plex_url: String,
    plex_token: Option<String>,
) -> Result<InjectionReport> {
    let media_path = PathBuf::from(&payload.media_path);
    let mut report = InjectionReport {
        nfo_written: false,
        poster_saved: false,
        fanart_saved: false,
        plex_api_refreshed: false,
        sqlite_updated: false,
        errors: Vec::new(),
    };

    // Axe Passif 1 — NFO
    match nfo::write_nfo(&media_path, &payload) {
        Ok(_) => report.nfo_written = true,
        Err(e) => report.errors.push(format!("NFO: {}", e)),
    }

    // Axe Passif 2 — Poster
    if let Some(ref url) = payload.poster_url {
        if !url.is_empty() {
            match download_image(url, &media_path.join("poster.jpg")).await {
                Ok(_) => report.poster_saved = true,
                Err(e) => report.errors.push(format!("Poster: {}", e)),
            }
        }
    }

    // Axe Passif 3 — Fanart
    if let Some(ref url) = payload.fanart_url {
        if !url.is_empty() {
            match download_image(url, &media_path.join("fanart.jpg")).await {
                Ok(_) => report.fanart_saved = true,
                Err(e) => report.errors.push(format!("Fanart: {}", e)),
            }
        }
    }

    // Axe Actif — API Plex, fallback SQLite
    if let Some(ref token) = plex_token {
        match plex_api::refresh_section(&plex_url, &payload.media_path, token).await {
            Ok(_) => report.plex_api_refreshed = true,
            Err(e) => {
                report.errors.push(format!("Plex API: {}", e));
                try_sqlite_update(&plex_paths, &payload, &mut report);
            }
        }
    } else {
        // Pas de token → SQLite direct
        try_sqlite_update(&plex_paths, &payload, &mut report);
    }

    Ok(report)
}

fn try_sqlite_update(
    plex_paths: &Option<PlexPaths>,
    payload: &MetadataPayload,
    report: &mut InjectionReport,
) {
    match plex_paths {
        Some(paths) => match sqlite_direct::update_metadata(paths, payload) {
            Ok(n) if n > 0 => report.sqlite_updated = true,
            Ok(_) => report
                .errors
                .push("SQLite: aucun enregistrement correspondant".to_string()),
            Err(e) => report.errors.push(format!("SQLite: {}", e)),
        },
        None => report
            .errors
            .push("SQLite: chemin DB indisponible".to_string()),
    }
}

fn ip_interne(ip: std::net::IpAddr) -> bool {
    match ip {
        std::net::IpAddr::V4(a) => a.is_private() || a.is_loopback() || a.is_link_local() || a.is_unspecified()
            || a.is_broadcast() || a.is_multicast() || (a.octets()[0] == 100 && (a.octets()[1] & 0xC0) == 64),
        std::net::IpAddr::V6(a) => a.is_loopback() || a.is_unspecified() || a.is_multicast()
            || (a.segments()[0] & 0xfe00) == 0xfc00 || (a.segments()[0] & 0xffc0) == 0xfe80
            || a.to_ipv4_mapped().is_some_and(|v4| ip_interne(std::net::IpAddr::V4(v4))),
    }
}

/// Valide qu'une URL est HTTPS vers un hôte public et renvoie l'adresse résolue à utiliser (anti-SSRF : la
/// résolution est vérifiée puis épinglée dans le client, pas de second lookup ; aucune redirection suivie).
async fn validate_image_url(url: &str) -> Result<(String, Vec<std::net::SocketAddr>)> {
    let refus = |m: &str| PlexMetaForgeError::PlexApi(format!("URL refusée ({m}) : {url}"));
    let u = reqwest::Url::parse(url).map_err(|_| refus("invalide"))?;
    if u.scheme() != "https" { return Err(refus("HTTPS requis")); }
    let host = u.host_str().ok_or_else(|| refus("sans hôte"))?.trim_matches(['[', ']']).to_string();
    let addrs: Vec<std::net::SocketAddr> = tokio::net::lookup_host((host.as_str(), u.port_or_known_default().unwrap_or(443)))
        .await.map_err(|_| refus("hôte introuvable"))?.collect();
    if addrs.is_empty() || addrs.iter().any(|a| ip_interne(a.ip())) { return Err(refus("cible interne interdite")); }
    Ok((host, addrs))
}

/// Une requête vers une URL validée, adresse épinglée, sans suivi automatique des redirections.
async fn get_image_once(url: &str) -> Result<reqwest::Response> {
    let (host, addrs) = validate_image_url(url).await?;
    let client = reqwest::Client::builder()
        .redirect(reqwest::redirect::Policy::none())
        .resolve_to_addrs(&host, &addrs) // toutes les adresses vérifiées (repli IPv4 si IPv6 injoignable)
        .timeout(std::time::Duration::from_secs(30))
        .build().map_err(PlexMetaForgeError::Http)?;
    client.get(url).send().await.map_err(PlexMetaForgeError::Http)
}

/// Cible d'une redirection 30x, résolue par rapport à l'URL courante (None : pas une redirection exploitable).
fn redirect_target(current: &str, status: u16, location: Option<&str>) -> Option<String> {
    if !matches!(status, 301 | 302 | 303 | 307 | 308) { return None; }
    reqwest::Url::parse(current).ok()?.join(location?).ok().map(|u| u.to_string())
}

async fn download_image(url: &str, dest: &PathBuf) -> Result<()> {
    // Redirections suivies à la main (CDN, http vers https) : 3 au plus, chaque saut repasse par validate_image_url.
    let mut current = url.to_string();
    let mut resp = get_image_once(&current).await?;
    for _ in 0..3 {
        let location = resp.headers().get(reqwest::header::LOCATION).and_then(|v| v.to_str().ok());
        let Some(next) = redirect_target(&current, resp.status().as_u16(), location) else { break };
        current = next;
        resp = get_image_once(&current).await?;
    }
    if !resp.status().is_success() {
        return Err(PlexMetaForgeError::PlexApi(format!(
            "HTTP {} — {}",
            resp.status(),
            url
        )));
    }
    const MAX: u64 = 30 * 1024 * 1024;
    if resp.content_length().is_some_and(|n| n > MAX) {
        return Err(PlexMetaForgeError::PlexApi(format!("Image trop lourde (> 30 Mo) : {}", url)));
    }
    let bytes = resp.bytes().await.map_err(PlexMetaForgeError::Http)?;
    if bytes.is_empty() || bytes.len() as u64 > MAX {
        return Err(PlexMetaForgeError::PlexApi(format!("Image vide ou trop lourde depuis : {}", url)));
    }
    std::fs::write(dest, bytes)?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn redirect_target_resolves_relative_and_ignores_non_redirects() {
        assert_eq!(redirect_target("https://a.example/x/y.jpg", 302, Some("/z.jpg")).as_deref(), Some("https://a.example/z.jpg"));
        assert_eq!(redirect_target("https://a.example/x.jpg", 301, Some("https://cdn.example/x.jpg")).as_deref(), Some("https://cdn.example/x.jpg"));
        assert_eq!(redirect_target("https://a.example/x.jpg", 200, Some("/z.jpg")), None);
        assert_eq!(redirect_target("https://a.example/x.jpg", 302, None), None);
    }
    use rusqlite::Connection;

    fn make_fixture_db(dir: &PathBuf) -> PathBuf {
        let db_path = dir.join("com.plexapp.plugins.library.db");
        let conn = Connection::open(&db_path).unwrap();
        conn.execute(
            "CREATE TABLE metadata_items (
                id INTEGER PRIMARY KEY,
                title TEXT, year INTEGER, summary TEXT, user_thumb_url TEXT,
                metadata_type INTEGER, library_section_id INTEGER, duration INTEGER,
                rating REAL, tagline TEXT, studio TEXT, originally_available_at TEXT
            )",
            [],
        ).unwrap();
        conn.execute(
            "INSERT INTO metadata_items (id, title, year, summary, metadata_type)
             VALUES (1, 'Test Movie', 2020, 'old summary', 1)",
            [],
        ).unwrap();
        db_path
    }

    #[test]
    fn inject_writes_nfo_and_full_sqlite_row_when_no_plex_token() {
        let base = std::env::temp_dir().join(format!("pmf_test_{}", std::process::id()));
        let media_dir = base.join("Test Movie (2020)");
        std::fs::create_dir_all(&media_dir).unwrap();
        let db_path = make_fixture_db(&base);

        let payload = MetadataPayload {
            title: "Test Movie".to_string(),
            year: Some(2020),
            plot: Some("A new summary".to_string()),
            poster_url: None,
            fanart_url: None,
            tmdb_id: Some("550".to_string()),
            imdb_id: None,
            tagline: Some("Rien n'est impossible.".to_string()),
            studio: Some("Test Studio".to_string()),
            rating: Some(7.5),
            media_path: media_dir.to_string_lossy().to_string(),
        };

        let plex_paths = PlexPaths {
            plugins_dir: base.clone(),
            database_path: db_path.clone(),
        };

        let rt = tokio::runtime::Runtime::new().unwrap();
        let report = rt.block_on(inject(payload, Some(plex_paths), String::new(), None)).unwrap();

        assert!(report.nfo_written, "NFO devrait être écrit: {:?}", report.errors);
        assert!(report.sqlite_updated, "SQLite devrait être mis à jour: {:?}", report.errors);

        // Vérifie le contenu NFO réel sur disque
        let nfo_content = std::fs::read_to_string(media_dir.join("Test Movie (2020).nfo")).unwrap();
        assert!(nfo_content.contains("<tagline>Rien n&apos;est impossible.</tagline>"));
        assert!(nfo_content.contains("<studio>Test Studio</studio>"));
        assert!(nfo_content.contains("<rating>7.5</rating>"));

        // Vérifie la ligne SQLite réellement persistée
        let conn = Connection::open(&db_path).unwrap();
        let (summary, tagline, studio, rating): (String, String, String, f64) = conn.query_row(
            "SELECT summary, tagline, studio, rating FROM metadata_items WHERE id = 1",
            [],
            |row| Ok((row.get(0)?, row.get(1)?, row.get(2)?, row.get(3)?)),
        ).unwrap();
        assert_eq!(summary, "A new summary");
        assert_eq!(tagline, "Rien n'est impossible.");
        assert_eq!(studio, "Test Studio");
        assert_eq!(rating, 7.5);

        std::fs::remove_dir_all(&base).ok();
    }
}

#[cfg(test)]
mod tests_ssrf {
    #[test]
    fn ip_interne_detecte_les_plages_privees() {
        for ip in ["127.0.0.1", "10.1.2.3", "192.168.1.5", "172.20.0.1", "169.254.169.254", "100.64.0.1", "::1", "fd00::1", "::ffff:10.0.0.1"] {
            assert!(super::ip_interne(ip.parse().unwrap()), "{ip}");
        }
        for ip in ["8.8.8.8", "104.18.2.3", "2606:4700::1111"] {
            assert!(!super::ip_interne(ip.parse().unwrap()), "{ip}");
        }
    }
}
