# Journal des modifications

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
