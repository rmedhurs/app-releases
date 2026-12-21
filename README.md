# App releases

Installers and update packages for my apps. No source code is kept here.

## Install an app

1. Install **Node.js** (LTS) from https://nodejs.org if it isn't installed yet.
2. Open the app's latest release below, download `Install-<App>.cmd` and run it.
   The app is installed for your Windows user (no admin rights), with Start menu and desktop shortcuts.

Apps:

| App | Install |
|---|---|
| AMT Advisor | [Install-AMT-Advisor.cmd](https://raw.githubusercontent.com/rmedhurs/app-releases/main/installer/Install-AMT-Advisor.cmd) (right-click > Save link as) |

## Updates

Installed apps check for updates themselves and show a small "Update" marker next to the version. Nothing is installed
until you choose "Update now". The previous version is kept, and "Go back" returns to it.

Each app has a **stable** and a **beta** channel (beta = pre-releases). `channels.json` lists the current version of each.
