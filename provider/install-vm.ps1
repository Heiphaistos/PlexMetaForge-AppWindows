# Installe PlexMetaForge Provider sur le Windows qui fait tourner Plex (PowerShell 5.1, en Administrateur).
# Usage :  .\install-vm.ps1 -TmdbKey TA_CLE        (sans -TmdbKey : la cle est demandee)
# Rien ne tourne sur ton PC : une tache planifiee de CETTE machine demarre le service au boot, en local (127.0.0.1).
param(
  [string]$TmdbKey = '',
  [string]$OmdbKey = '',              # facultatif : notes IMDb et Rotten Tomatoes (omdbapi.com)
  [string]$FanartKey = '',            # facultatif : posters, fonds et logos supplementaires (fanart.tv)
  [string]$Dossier = 'C:\PlexMetaForge-Provider',
  [string]$HostBind = '127.0.0.1',   # 0.0.0.0 si Plex est dans un conteneur/VM separee de celle-ci
  [switch]$SansTache                 # test : installe les fichiers sans creer la tache
)
$ErrorActionPreference = 'Stop'
[Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12
$Tag = 'v1.9.2'
$Sha = '4604f8874e7b0a5f7950cec7e3c62601b945a1622e74cb3c6c809dc9e2a5c326'
$Url = "https://raw.githubusercontent.com/Heiphaistos/PlexMetaForge-AppWindows/$Tag/provider/plexmetaforge-provider.mjs"

if (-not $SansTache) {
  $admin = ([Security.Principal.WindowsPrincipal][Security.Principal.WindowsIdentity]::GetCurrent()).IsInRole([Security.Principal.WindowsBuiltInRole]::Administrator)
  if (-not $admin) { throw "Lance PowerShell en tant qu'Administrateur." }
}
if (-not $TmdbKey -and -not $SansTache) { $TmdbKey = Read-Host 'Cle TMDB (gratuite ; Entree pour continuer sans)' }
$TmdbKey = ($TmdbKey -replace '[^A-Za-z0-9]', '')
$OmdbKey = ($OmdbKey -replace '[^A-Za-z0-9]', '')
$FanartKey = ($FanartKey -replace '[^A-Za-z0-9]', '')

New-Item -ItemType Directory -Force $Dossier | Out-Null
$tmp = Join-Path $Dossier 'tmp'; New-Item -ItemType Directory -Force $tmp | Out-Null

# Node 22 portable officiel, verifie par la somme de controle publiee par nodejs.org
$node = Join-Path $Dossier 'node\node.exe'
if (-not (Test-Path $node)) {
  $sums = (Invoke-WebRequest -UseBasicParsing 'https://nodejs.org/dist/latest-v22.x/SHASUMS256.txt').Content -split "`n"
  $line = $sums | Where-Object { $_ -match ' node-v[\d.]+-win-x64\.zip\s*$' } | Select-Object -First 1
  if (-not $line) { throw 'Version de Node introuvable sur nodejs.org' }
  $expected, $file = $line.Trim() -split '\s+'
  $zip = Join-Path $tmp $file
  Invoke-WebRequest -UseBasicParsing "https://nodejs.org/dist/latest-v22.x/$file" -OutFile $zip
  if ((Get-FileHash $zip -Algorithm SHA256).Hash.ToLower() -ne $expected.ToLower()) { Remove-Item $zip; throw 'Somme de controle de Node incorrecte : arret.' }
  Expand-Archive $zip -DestinationPath $tmp -Force
  $extrait = Get-ChildItem $tmp -Directory | Where-Object { $_.Name -like 'node-v*-win-x64' } | Select-Object -First 1
  if (Test-Path (Join-Path $Dossier 'node')) { Remove-Item (Join-Path $Dossier 'node') -Recurse -Force }
  Move-Item $extrait.FullName (Join-Path $Dossier 'node')
  Remove-Item $zip -Force
}

# Fournisseur verifie contre la somme de controle de la release
$mjs = Join-Path $Dossier 'plexmetaforge-provider.mjs'
$mjsTmp = "$mjs.tmp"
Invoke-WebRequest -UseBasicParsing $Url -OutFile $mjsTmp
if ((Get-FileHash $mjsTmp -Algorithm SHA256).Hash.ToLower() -ne $Sha) { Remove-Item $mjsTmp; throw 'Somme de controle du fournisseur incorrecte : arret.' }
Move-Item $mjsTmp $mjs -Force
Remove-Item $tmp -Recurse -Force -ErrorAction SilentlyContinue

# Lanceur (la cle reste dans ce fichier, lisible par SYSTEM et Administrateurs uniquement)
$lanceur = Join-Path $Dossier 'lancer.cmd'
@"
@echo off
cd /d "$Dossier"
set TMDB_API_KEY=$TmdbKey
set OMDB_API_KEY=$OmdbKey
set FANART_API_KEY=$FanartKey
set HOST=$HostBind
set PORT=8787
set LANGUE=fr-FR
"$node" "$mjs" >> "$Dossier\provider.log" 2>&1
"@ | Set-Content -Encoding ASCII $lanceur
if (-not $SansTache) { icacls $Dossier /inheritance:r /grant:r 'SYSTEM:(OI)(CI)F' 'Administrators:(OI)(CI)F' | Out-Null }

if ($SansTache) { Write-Host "Fichiers installes dans $Dossier (sans tache planifiee)."; return }

$nom = 'PlexMetaForge-Provider'
Unregister-ScheduledTask -TaskName $nom -Confirm:$false -ErrorAction SilentlyContinue
$action = New-ScheduledTaskAction -Execute 'cmd.exe' -Argument "/c `"$lanceur`""
$decl = New-ScheduledTaskTrigger -AtStartup
$param = New-ScheduledTaskSettingsSet -RestartCount 999 -RestartInterval (New-TimeSpan -Minutes 1) -ExecutionTimeLimit ([TimeSpan]::Zero) -StartWhenAvailable -AllowStartIfOnBatteries -DontStopIfGoingOnBatteries
Register-ScheduledTask -TaskName $nom -Action $action -Trigger $decl -Settings $param -User 'SYSTEM' -RunLevel Highest | Out-Null
Start-ScheduledTask -TaskName $nom
Start-Sleep 4
try {
  $r = Invoke-WebRequest -UseBasicParsing "http://127.0.0.1:8787/" -TimeoutSec 8
  if ($r.Content -match 'plexmetaforge') { Write-Host "OK : le fournisseur repond sur http://127.0.0.1:8787 (journal : $Dossier\provider.log)" -ForegroundColor Green }
  else { throw 'reponse inattendue' }
} catch { Write-Host "Le service ne repond pas : regarde $Dossier\provider.log" -ForegroundColor Red; exit 1 }
