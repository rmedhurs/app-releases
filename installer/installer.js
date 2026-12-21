'use strict';
// App updater - installer (generic). "Install <App>.cmd" downloads this file (bundled with common.js by dev/release.js)
// from the public releases repo and runs:  node installer.js <app> [--beta]
// Installs the current stable release (or beta with --beta, or when there is no stable yet) for this user, without admin
// rights, in %LOCALAPPDATA%\Programs\<App name>\, adds Start menu and desktop shortcuts and starts the app.
// Already installed: nothing is changed, the app is started (updates are done from inside the app).
const fs = require('fs');
const path = require('path');
const os = require('os');
const { execFileSync, spawn } = require('child_process');
const C = (() => { const module = { exports: {} }; 
// App updater - shared helpers (no dependencies). Used by updater.js (inside the app), launcher.js (install folder) and
// installer.js (bundled with this file by dev/release.js). Generic: nothing here is specific to one app.
const fs = require('fs');
const path = require('path');
const https = require('https');
const http = require('http');
const crypto = require('crypto');
const { execFileSync } = require('child_process');

// ---------- versions: semantic versioning with pre-releases (1.14.0-beta.2 < 1.14.0 < 1.14.1-beta.1) ----------
function parseVer(v) {
  const m = String(v || '').trim().replace(/^v/, '').match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/);
  return m ? { nums: [Number(m[1]), Number(m[2]), Number(m[3])], pre: m[4] ? m[4].split('.') : [] } : null;
}
function cmpVer(a, b) {
  const x = parseVer(a), y = parseVer(b);
  if (!x || !y) return x ? 1 : y ? -1 : 0;
  for (let i = 0; i < 3; i++) if (x.nums[i] !== y.nums[i]) return x.nums[i] < y.nums[i] ? -1 : 1;
  if (!x.pre.length || !y.pre.length) return x.pre.length === y.pre.length ? 0 : (x.pre.length ? -1 : 1);
  for (let i = 0; i < Math.max(x.pre.length, y.pre.length); i++) {
    const p = x.pre[i], q = y.pre[i];
    if (p === undefined || q === undefined) return p === undefined ? -1 : 1;
    const pn = /^\d+$/.test(p), qn = /^\d+$/.test(q);
    if (pn && qn && Number(p) !== Number(q)) return Number(p) < Number(q) ? -1 : 1;
    if (pn !== qn) return pn ? -1 : 1;
    if (!pn && p !== q) return p < q ? -1 : 1;
  }
  return 0;
}
const isPre = (v) => { const p = parseVer(v); return !!(p && p.pre.length); };

// ---------- where releases are: GitHub (public releases repo), or a local mock for tests (APP_RELEASES_BASE) ----------
function urls(repo, base = process.env.APP_RELEASES_BASE) {
  const b = base ? base.replace(/\/$/, '') : null;
  return {
    channels: b ? `${b}/channels.json` : `https://raw.githubusercontent.com/${repo}/main/channels.json`,
    // release notes as a plain file next to channels.json (not the GitHub API: 60 requests/hour per IP without a login)
    release: (tag) => b ? `${b}/notes/${tag}.json` : `https://raw.githubusercontent.com/${repo}/main/notes/${tag}.json`,
    asset: (tag, name) => b ? `${b}/download/${tag}/${encodeURIComponent(name)}` : `https://github.com/${repo}/releases/download/${tag}/${encodeURIComponent(name)}`,
    page: (tag) => b ? `${b}/release/${tag}` : `https://github.com/${repo}/releases/tag/${tag}`
  };
}
const tagOf = (app, version) => `${app}-v${version}`;
const zipOf = (app, version) => `${app}-${version}.zip`;

// ---------- HTTP(S) GET with redirects ----------
function get(url, { toFile = null, timeoutMs = 30000, redirects = 5 } = {}) {
  return new Promise((resolve, reject) => {
    const lib = url.startsWith('https:') ? https : http;
    const req = lib.get(url, { headers: { 'User-Agent': 'app-updater', 'Accept': '*/*' } }, (res) => {
      if ([301, 302, 303, 307, 308].includes(res.statusCode) && res.headers.location && redirects > 0) {
        res.resume();
        return resolve(get(new URL(res.headers.location, url).toString(), { toFile, timeoutMs, redirects: redirects - 1 }));
      }
      if (res.statusCode !== 200) { res.resume(); return reject(Object.assign(new Error(`HTTP ${res.statusCode} for ${url}`), { status: res.statusCode })); }
      if (toFile) {
        const out = fs.createWriteStream(toFile);
        res.pipe(out);
        out.on('finish', () => out.close(() => resolve(toFile)));
        out.on('error', reject);
      } else {
        const chunks = [];
        res.on('data', c => chunks.push(c));
        res.on('end', () => resolve(Buffer.concat(chunks).toString('utf8')));
      }
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`timed out: ${url}`)));
    req.on('error', reject);
  });
}
const getJson = async (url, o) => JSON.parse(await get(url, o));

// ---------- files ----------
const sha256 = (file) => crypto.createHash('sha256').update(fs.readFileSync(file)).digest('hex');
const readJson = (f, dflt = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch (e) { return dflt; } };
function writeJson(f, v) { const tmp = f + '.tmp'; fs.writeFileSync(tmp, JSON.stringify(v, null, 2)); fs.renameSync(tmp, f); }
// unzip with the tar that comes with Windows 10+ (bsdtar reads zip files)
function unzip(zip, dir) {
  fs.mkdirSync(dir, { recursive: true });
  execFileSync('tar', ['-xf', zip, '-C', dir], { stdio: 'pipe', windowsHide: true });
}
// download a release zip + its .sha256, check it, unpack into versionsDir/<version>; returns the folder
async function fetchRelease({ repo, app, version, versionsDir, tmpDir, log = () => {} }) {
  const u = urls(repo), tag = tagOf(app, version), name = zipOf(app, version);
  fs.mkdirSync(tmpDir, { recursive: true });
  const zip = path.join(tmpDir, name);
  log('download');
  await get(u.asset(tag, name), { toFile: zip, timeoutMs: 120000 });
  const want = (await get(u.asset(tag, name + '.sha256'))).trim().split(/\s+/)[0].toLowerCase();
  log('verify');
  const have = sha256(zip);
  if (!/^[0-9a-f]{64}$/.test(want) || want !== have) { fs.rmSync(zip, { force: true }); throw new Error('the download is damaged (checksum does not match) - nothing was changed'); }
  log('unpack');
  const dir = path.join(versionsDir, version), tmp = dir + '.unpack';
  fs.rmSync(tmp, { recursive: true, force: true });
  unzip(zip, tmp);
  const pkg = readJson(path.join(tmp, 'package.json'));
  if (!pkg || pkg.version !== version) { fs.rmSync(tmp, { recursive: true, force: true }); throw new Error(`the package says version ${pkg && pkg.version} instead of ${version} - nothing was changed`); }
  fs.rmSync(dir, { recursive: true, force: true });
  fs.renameSync(tmp, dir);
  fs.rmSync(zip, { force: true });
  return dir;
}

// ---------- data folder: the first candidate that exists, else the last one (created by the app) ----------
// %VAR% = environment variable (a candidate with an unset variable is skipped), {install} = the install folder
function dataDir(cfg, installDir) {
  const c = (cfg.data && cfg.data.candidates || ['{install}\\data'])
    .map(s => s.replace(/%([^%]+)%/g, (m, k) => process.env[k] || '\u0000').replace('{install}', installDir));
  for (const d of c.slice(0, -1)) if (!d.includes('\u0000') && fs.existsSync(d)) return d;
  return c[c.length - 1];
}
// back up the data files (top level only) to <data>\previous, with the version that wrote them
function backupData(dir, version) {
  const prev = path.join(dir, 'previous');
  fs.rmSync(prev, { recursive: true, force: true });
  fs.mkdirSync(prev, { recursive: true });
  if (fs.existsSync(dir)) for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile()) fs.copyFileSync(p, path.join(prev, f));
  }
  fs.writeFileSync(path.join(prev, 'version.txt'), version);
}
// put <data>\previous back (top-level files: the backup's set, others removed); returns the version it was made by
function restoreData(dir) {
  const prev = path.join(dir, 'previous');
  if (!fs.existsSync(path.join(prev, 'version.txt'))) return null;
  const keep = new Set(fs.readdirSync(prev).filter(f => f !== 'version.txt'));
  for (const f of fs.readdirSync(dir)) {
    const p = path.join(dir, f);
    if (fs.statSync(p).isFile() && !keep.has(f)) fs.rmSync(p, { force: true });
  }
  for (const f of keep) fs.copyFileSync(path.join(prev, f), path.join(dir, f));
  return fs.readFileSync(path.join(prev, 'version.txt'), 'utf8').trim();
}

module.exports = { parseVer, cmpVer, isPre, urls, tagOf, zipOf, get, getJson, sha256, readJson, writeJson, unzip, fetchRelease,
  dataDir, backupData, restoreData };

 return module.exports; })();
const REPO = "rmedhurs/app-releases";

async function main() {
  const app = process.argv[2];
  const wantBeta = process.argv.includes('--beta');
  if (!app) throw new Error('usage: node installer.js <app> [--beta]');
  const major = Number(process.versions.node.split('.')[0]);
  if (major < 18) throw new Error(`Node.js ${process.versions.node} is too old - install the current LTS from https://nodejs.org (18 or later)`);

  console.log('Reading the releases ...');
  const all = await C.getJson(C.urls(REPO).channels);
  const ch = all[app];
  if (!ch) throw new Error(`no releases for "${app}"`);
  const name = ch.name || app;
  const root = process.env.APP_INSTALL_ROOT || path.join(process.env.LOCALAPPDATA || path.join(os.homedir(), 'AppData', 'Local'), 'Programs', name);
  const channel = wantBeta || !ch.stable ? 'beta' : 'stable';
  const version = channel === 'beta' ? [ch.beta, ch.stable].filter(Boolean).sort(C.cmpVer).pop() : ch.stable;
  if (!version) throw new Error(`no release of "${app}" to install`);

  if (fs.existsSync(path.join(root, 'install.json'))) {
    console.log(`${name} is already installed in ${root} - starting it. (Updates are installed from inside the app.)`);
  } else {
    console.log(`Installing ${name} ${version} (${channel}) in ${root} ...`);
    fs.mkdirSync(path.join(root, 'versions'), { recursive: true });
    await C.fetchRelease({ repo: REPO, app, version, versionsDir: path.join(root, 'versions'), tmpDir: path.join(root, 'downloads'),
      log: (s) => console.log('  ' + { download: 'downloading', verify: 'checking the download', unpack: 'unpacking' }[s] + ' ...') });
    const appDir = path.join(root, 'versions', version);
    for (const f of ['launcher.js', 'common.js']) fs.copyFileSync(path.join(appDir, 'updater', f), path.join(root, f));
    fs.writeFileSync(path.join(root, 'start.cmd'),
      `@echo off\r\ntitle ${name}\r\ncd /d "%~dp0"\r\nnode launcher.js\r\nif errorlevel 1 pause\r\n`);
    C.writeJson(path.join(root, 'install.json'), { app, name, current: version, previous: null, installed: Date.now() });
    C.writeJson(path.join(root, 'settings.json'), { channel });
    const cfg = C.readJson(path.join(appDir, 'app.json')) || {};
    const data = C.dataDir(cfg, root);
    console.log(`  data folder: ${data}${fs.existsSync(data) ? ' (existing data is used)' : ' (new)'}`);
    if (!process.env.APP_NO_SHORTCUTS) {
      const ps = (lnk) => `$s=(New-Object -ComObject WScript.Shell).CreateShortcut('${lnk.replace(/'/g, "''")}');` +
        `$s.TargetPath='${path.join(root, 'start.cmd').replace(/'/g, "''")}';$s.WorkingDirectory='${root.replace(/'/g, "''")}';$s.Save()`;
      const menu = path.join(process.env.APPDATA || '', 'Microsoft', 'Windows', 'Start Menu', 'Programs', name + '.lnk');
      const desk = path.join(os.homedir(), 'Desktop', name + '.lnk');
      for (const l of [menu, desk]) {
        try { execFileSync('powershell', ['-NoProfile', '-Command', ps(l)], { stdio: 'pipe', windowsHide: true }); }
        catch (e) { console.log(`  (shortcut not created: ${l})`); }
      }
      console.log('  shortcuts: Start menu and desktop "' + name + '"');
    }
    console.log(`Installed ${name} ${version}.`);
  }
  if (!process.env.APP_NO_START) {
    spawn('cmd', ['/c', 'start', '', path.join(root, 'start.cmd')], { detached: true, stdio: 'ignore', cwd: root }).unref();
    console.log(`Starting ${name} ...`);
  }
}
main().catch(e => { console.error('Install failed: ' + e.message); process.exit(1); });
