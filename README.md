# App releases

Installers and update packages for my apps. No source code is kept here.

## Install an app

1. Install **Node.js** (LTS) from https://nodejs.org if it isn't installed yet.
2. Click the app's install link below: the browser downloads `Install-<App>.cmd`. Run it (if Windows SmartScreen warns,
   choose More info > Run anyway).
   The app is installed for your Windows user (no admin rights), with Start menu and desktop shortcuts.

Apps:

| App | Install |
|---|---|
| AMT Advisor | [Install-AMT-Advisor.cmd](https://github.com/rmedhurs/app-releases/releases/download/installer/Install-AMT-Advisor.cmd) |

## Updates

Installed apps check for updates themselves and show a small "Update" marker next to the version. Nothing is installed
until you choose "Update now". The previous version is kept, and "Go back" returns to it.

Each app has a **stable** and a **beta** channel (beta = pre-releases). `channels.json` lists the current version of each.
