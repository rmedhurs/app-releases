@echo off
rem Installs AMT Advisor for this user (no admin rights): downloads the installer from the public releases repo and runs it.
rem Needs Node.js (https://nodejs.org, LTS). Add --beta to install the beta channel.
title Install AMT Advisor
where node >nul 2>nul
if errorlevel 1 (
  echo Node.js is needed first: install the LTS version from https://nodejs.org, then run this again.
  pause
  exit /b 1
)
curl.exe -fsSL -o "%TEMP%\app-installer.js" "https://raw.githubusercontent.com/rmedhurs/app-releases/main/installer/installer.js"
if errorlevel 1 (
  echo Could not download the installer - check the internet connection and try again.
  pause
  exit /b 1
)
node "%TEMP%\app-installer.js" amt-advisor %*
pause
