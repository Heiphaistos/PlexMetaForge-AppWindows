@echo off
chcp 65001 >nul
cd /d "%~dp0"
if "%TMDB_API_KEY%"=="" set /p TMDB_API_KEY=Cle TMDB (gratuite, Entree pour continuer sans) : 
echo Demarrage sur le port 8787. Laisse cette fenetre ouverte.
node plexmetaforge-provider.mjs
pause
