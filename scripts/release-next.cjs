const fs = require('fs');
const path = require('path');
const { execSync } = require('child_process');

const rootDir = path.resolve(__dirname, '..');
const pkgPath = path.join(rootDir, 'package.json');
const verPath = path.join(rootDir, 'version.json');
const releaseDir = path.join(rootDir, 'release');

const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
const parts = (pkg.version || '2.5.0').split('.').map((n) => parseInt(n, 10) || 0);
parts[2] = (parts[2] || 0) + 1;
const nextVersion = parts.join('.');

pkg.version = nextVersion;
fs.writeFileSync(pkgPath, JSON.stringify(pkg, null, 2), 'utf8');

if (fs.existsSync(verPath)) {
  const verObj = JSON.parse(fs.readFileSync(verPath, 'utf8'));
  verObj.version = nextVersion;
  verObj.releasedAt = new Date().toISOString().slice(0, 10);
  verObj.assetName = `Aurex Setup ${nextVersion}.exe`;
  verObj.androidAssetName = `Aurex_v${nextVersion}.apk`;
  fs.writeFileSync(verPath, JSON.stringify(verObj, null, 2), 'utf8');
}

// Clean all old releases so ONLY the latest build remains!
if (fs.existsSync(releaseDir)) {
  for (const item of fs.readdirSync(releaseDir)) {
    fs.rmSync(path.join(releaseDir, item), { recursive: true, force: true });
  }
}

execSync('npm.cmd run build', { cwd: rootDir, stdio: 'inherit' });
execSync('powershell -NoProfile -ExecutionPolicy Bypass -File scripts/build-android-apk.ps1', {
  cwd: rootDir,
  stdio: 'inherit',
});
execSync('npx.cmd --yes electron-builder --win --publish never', { cwd: rootDir, stdio: 'inherit' });

// Remove only icon cache folder; KEEP win-unpacked for direct execution!
const iconTmp = path.join(releaseDir, '.icon-ico');
if (fs.existsSync(iconTmp)) fs.rmSync(iconTmp, { recursive: true, force: true });

console.log(`✅ Aurex v${nextVersion} packaged cleanly (Desktop + Android APK only)!`);
