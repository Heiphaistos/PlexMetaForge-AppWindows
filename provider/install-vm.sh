#!/usr/bin/env bash
# Installe PlexMetaForge Provider comme service systemd sur la machine (ou VM) qui fait tourner Plex.
# Usage (root) :  TMDB_API_KEY=ta_cle bash install-vm.sh      (ou sans variable : la cle est demandee)
# Rien ne tourne sur ton PC : le service demarre avec la VM, ecoute en local (127.0.0.1) et redemarre seul.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Lance ce script en root (sudo bash install-vm.sh)."; exit 1; }

TAG="v1.9.2"
SHA256="4604f8874e7b0a5f7950cec7e3c62601b945a1622e74cb3c6c809dc9e2a5c326"
URL="https://raw.githubusercontent.com/Heiphaistos/PlexMetaForge-AppWindows/$TAG/provider/plexmetaforge-provider.mjs"
DIR=/opt/plexmetaforge-provider
HOST_BIND="${HOST_BIND:-127.0.0.1}"   # 0.0.0.0 si Plex est dans un conteneur Docker de cette machine

command -v curl >/dev/null || { echo "curl manquant : apt install -y curl"; exit 1; }

# Node 18+ : celui du systeme s'il convient, sinon la version officielle verifiee (SHA256 de nodejs.org) dans $DIR/node
NODE=""
if command -v node >/dev/null && [ "$(node -p 'process.versions.node.split(".")[0]')" -ge 18 ]; then
  NODE="$(command -v node)"
else
  case "$(uname -m)" in x86_64) A=x64;; aarch64|arm64) A=arm64;; *) echo "Architecture non geree : $(uname -m)"; exit 1;; esac
  command -v xz >/dev/null || { echo "xz manquant : apt install -y xz-utils"; exit 1; }
  mkdir -p "$DIR" && cd "$DIR"
  curl -fsSL https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt -o SHASUMS256.txt
  LINE="$(grep -E " node-v[0-9.]+-linux-$A\.tar\.xz\$" SHASUMS256.txt)"
  F="${LINE##* }"
  curl -fsSL "https://nodejs.org/dist/latest-v22.x/$F" -o "$F"
  echo "$LINE" | sha256sum -c - >/dev/null || { echo "Somme de controle de Node incorrecte : arret."; rm -f "$F"; exit 1; }
  rm -rf node && mkdir node && tar -xJf "$F" -C node --strip-components=1 && rm -f "$F" SHASUMS256.txt
  NODE="$DIR/node/bin/node"
fi

mkdir -p "$DIR"
curl -fsSL "$URL" -o "$DIR/plexmetaforge-provider.mjs.tmp"
echo "$SHA256  $DIR/plexmetaforge-provider.mjs.tmp" | sha256sum -c - >/dev/null || { echo "Somme de controle du fournisseur incorrecte : arret."; rm -f "$DIR/plexmetaforge-provider.mjs.tmp"; exit 1; }
mv "$DIR/plexmetaforge-provider.mjs.tmp" "$DIR/plexmetaforge-provider.mjs"

KEY="${TMDB_API_KEY:-}"
if [ -z "$KEY" ] && [ -t 0 ]; then read -rsp "Cle TMDB (gratuite ; Entree pour continuer sans) : " KEY; echo; fi
KEY="$(printf '%s' "$KEY" | tr -cd 'A-Za-z0-9')"
OMDB="$(printf '%s' "${OMDB_API_KEY:-}" | tr -cd 'A-Za-z0-9')"      # facultatif : notes IMDb / Rotten Tomatoes
FANART="$(printf '%s' "${FANART_API_KEY:-}" | tr -cd 'A-Za-z0-9')"  # facultatif : images fanart.tv
umask 077
printf 'TMDB_API_KEY=%s\nHOST=%s\nPORT=8787\nLANGUE=fr-FR\n' "$KEY" "$HOST_BIND" > /etc/plexmetaforge-provider.env
chmod 600 /etc/plexmetaforge-provider.env

id plexmetaforge >/dev/null 2>&1 || useradd --system --no-create-home --shell /usr/sbin/nologin plexmetaforge
chown -R root:root "$DIR"; chmod -R go+rX "$DIR"

cat > /etc/systemd/system/plexmetaforge-provider.service <<UNIT
[Unit]
Description=PlexMetaForge Provider (fournisseur de metadonnees Plex)
After=network-online.target
Wants=network-online.target

[Service]
User=plexmetaforge
EnvironmentFile=/etc/plexmetaforge-provider.env
ExecStart=$NODE $DIR/plexmetaforge-provider.mjs
Restart=always
RestartSec=5
NoNewPrivileges=true
ProtectSystem=strict
ProtectHome=true
PrivateTmp=true
PrivateDevices=true
MemoryMax=256M

[Install]
WantedBy=multi-user.target
UNIT

if [ "${PMF_NO_SYSTEMD:-0}" = 1 ]; then echo "Installe sans systemd (test)."; exit 0; fi
systemctl daemon-reload
systemctl enable --now plexmetaforge-provider
sleep 2
if curl -fsS "http://127.0.0.1:8787/" | grep -q plexmetaforge; then
  echo "OK : le fournisseur repond sur http://127.0.0.1:8787  (journal : journalctl -u plexmetaforge-provider -f)"
else
  echo "Le service ne repond pas : journalctl -u plexmetaforge-provider -n 30"; exit 1
fi
