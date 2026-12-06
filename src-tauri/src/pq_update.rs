//! Couche post-quantique de la mise à jour (modèle commun, copié dans chaque appli Tauri).
//!
//! Le plugin Tauri vérifie l'installeur avec minisign (Ed25519). On ajoute une SECONDE signature, ML-DSA-65 (FIPS 204) :
//! `latest.json` porte un champ `pq_signature` = signature ML-DSA du message canonique ci-dessous (version, et pour chaque
//! plateforme : url + signature minisign de l'installeur). Une mise à jour n'est acceptée que si les DEUX tiennent : un
//! ordinateur quantique qui casserait Ed25519 ne peut pas forger de mise à jour (il changerait la signature minisign du
//! manifeste, donc invaliderait la signature ML-DSA). Signature faite en CI (scripts/sign-update-pq.mjs).
use base64::Engine;
use fips204::ml_dsa_65;
use fips204::traits::{SerDes, Verifier};
use serde_json::Value;

/// Clé publique ML-DSA-65 de cette appli (base64). La clé privée est le secret CI `UPDATE_SIGNING_KEY_PQ`.
const PUBLIC_KEY_B64: &str = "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";
/// Séparation de domaine : une signature d'une autre appli ou d'un autre usage ne passe pas.
const DOMAIN: &str = "forge update pq1|plexmetaforge\n";

/// Message canonique signé : identique à scripts/sign-update-pq.mjs.
pub fn canonical_message(manifest: &Value) -> Option<String> {
    let version = manifest.get("version")?.as_str()?;
    let mut lines: Vec<String> = Vec::new();
    for (platform, entry) in manifest.get("platforms")?.as_object()? {
        lines.push(format!("{platform}|{}|{}", entry.get("url")?.as_str()?, entry.get("signature")?.as_str()?));
    }
    if lines.is_empty() {
        return None;
    }
    lines.sort();
    Some(format!("{DOMAIN}version:{version}\n{}\n", lines.join("\n")))
}

fn verify_with(public_key_b64: &str, message: &[u8], signature_b64: &str) -> Result<(), String> {
    let b64 = base64::engine::general_purpose::STANDARD;
    let pk_bytes: [u8; ml_dsa_65::PK_LEN] = b64
        .decode(public_key_b64.trim())
        .map_err(|_| "clé publique post-quantique illisible".to_string())?
        .try_into()
        .map_err(|_| "clé publique post-quantique de mauvaise taille".to_string())?;
    let sig: [u8; ml_dsa_65::SIG_LEN] = b64
        .decode(signature_b64.trim())
        .map_err(|_| "signature post-quantique illisible".to_string())?
        .try_into()
        .map_err(|_| "signature post-quantique de mauvaise taille".to_string())?;
    let pk = ml_dsa_65::PublicKey::try_from_bytes(pk_bytes).map_err(|_| "clé publique post-quantique invalide".to_string())?;
    if pk.verify(message, &sig, &[]) { Ok(()) } else { Err("signature post-quantique invalide".to_string()) }
}

/// Vérifie le manifeste de mise à jour (tel que le plugin l'a reçu : `update.rawJson`) avec la clé embarquée.
pub fn verify_manifest(manifest: &Value) -> Result<(), String> {
    verify_manifest_with(PUBLIC_KEY_B64, manifest)
}

fn verify_manifest_with(public_key_b64: &str, manifest: &Value) -> Result<(), String> {
    let sig = manifest.get("pq_signature").and_then(Value::as_str).ok_or("signature post-quantique absente : mise à jour refusée")?;
    let message = canonical_message(manifest).ok_or("manifeste de mise à jour incomplet")?;
    verify_with(public_key_b64, message.as_bytes(), sig)
}

/// Vérifie un fichier isolé (ex. exe portable) : la signature couvre `DOMAIN + nom + SHA-256` (hex minuscule).
pub fn verify_file(name: &str, sha256_hex: &str, signature_b64: &str) -> Result<(), String> {
    let message = format!("{DOMAIN}file:{name}\nsha256:{}\n", sha256_hex.to_ascii_lowercase());
    verify_with(PUBLIC_KEY_B64, message.as_bytes(), signature_b64)
}

/// Commande Tauri : à appeler depuis le front AVANT de proposer ou de télécharger la mise à jour.
#[tauri::command]
pub fn update_verify_pq(raw: Value) -> Result<(), String> {
    verify_manifest(&raw)
}

#[cfg(test)]
mod tests {
    use super::*;
    use fips204::traits::Signer;
    use serde_json::json;

    fn signed(manifest: &mut Value) -> String {
        let (pk, sk) = ml_dsa_65::try_keygen().unwrap();
        let msg = canonical_message(manifest).unwrap();
        let sig = sk.try_sign(msg.as_bytes(), &[]).unwrap();
        let b64 = base64::engine::general_purpose::STANDARD;
        manifest["pq_signature"] = json!(b64.encode(sig));
        b64.encode(pk.into_bytes())
    }

    fn sample() -> Value {
        json!({ "version": "1.2.3", "notes": "x", "platforms": {
            "windows-x86_64": { "url": "https://example.test/a.exe", "signature": "SIGA" },
            "linux-x86_64": { "url": "https://example.test/a.AppImage", "signature": "SIGB" } } })
    }

    #[test]
    fn accepts_a_signed_manifest_and_ignores_extra_fields() {
        let mut m = sample();
        let pk = signed(&mut m);
        m["notes"] = json!("changed notes are not covered");
        assert!(verify_manifest_with(&pk, &m).is_ok());
    }

    #[test]
    fn refuses_tampering() {
        let mut m = sample();
        let pk = signed(&mut m);
        for edit in [
            |v: &mut Value| v["version"] = json!("9.9.9"),
            |v: &mut Value| v["platforms"]["windows-x86_64"]["url"] = json!("https://evil.test/a.exe"),
            |v: &mut Value| v["platforms"]["windows-x86_64"]["signature"] = json!("EVIL"),
            |v: &mut Value| { v["platforms"]["mac"] = json!({"url": "u", "signature": "s"}); },
        ] {
            let mut t = m.clone();
            edit(&mut t);
            assert!(verify_manifest_with(&pk, &t).is_err());
        }
    }

    #[test]
    fn refuses_missing_wrong_or_garbage_signature() {
        let mut m = sample();
        let pk = signed(&mut m);
        let mut none = m.clone();
        none.as_object_mut().unwrap().remove("pq_signature");
        assert!(verify_manifest_with(&pk, &none).is_err());
        let mut junk = m.clone();
        junk["pq_signature"] = json!("not base64 !!");
        assert!(verify_manifest_with(&pk, &junk).is_err());
        let mut other = sample();
        let other_pk = signed(&mut other);
        assert!(verify_manifest_with(&other_pk, &m).is_err(), "signature d'une autre clé");
    }

    #[test]
    fn shipped_key_rejects_a_test_signature() {
        let mut m = sample();
        signed(&mut m);
        assert!(verify_manifest(&m).is_err());
    }
}
