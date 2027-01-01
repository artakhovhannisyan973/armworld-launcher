const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');
const { execFile } = require('node:child_process');
const { promisify } = require('node:util');
const run = promisify(execFile);
const offlinePack = require('./offline-pack');

async function java8At(executable) {
  if (!executable) return null;
  try {
    const { stderr, stdout } = await run(executable, ['-version'], { timeout: 8000, windowsHide: true });
    if (!/version\s+"1\.8(?:[._]|")/i.test(stderr + '\n' + stdout)) return null;
    const javaw = path.join(path.dirname(executable), 'javaw.exe');
    await fs.promises.access(javaw);
    return javaw;
  } catch { return null; }
}

async function findJava8(runtimeDir) {
  const candidates = [];
  const addHome = home => { if (home) candidates.push(path.join(home, 'bin', 'java.exe')); };
  addHome(process.env.JAVA_HOME);
  for (const root of [runtimeDir, 'C:\\Program Files\\Java', 'C:\\Program Files\\Eclipse Adoptium',
    'C:\\Program Files\\AdoptOpenJDK', 'C:\\Program Files (x86)\\Java']) {
    if (!root) continue;
    addHome(root);
    try {
      for (const item of await fs.promises.readdir(root, { withFileTypes: true })) {
        if (item.isDirectory()) addHome(path.join(root, item.name));
      }
    } catch {}
  }
  try {
    const { stdout } = await run('where.exe', ['java.exe'], { timeout: 8000, windowsHide: true });
    candidates.push(...stdout.split(/\r?\n/).map(s => s.trim()).filter(Boolean));
  } catch {}
  for (const exe of [...new Set(candidates)]) {
    const found = await java8At(exe);
    if (found) return found;
  }
  return null;
}

async function ensureJava8(runtimeDir, progress) {
  const existing = await findJava8(runtimeDir);
  if (existing) return existing;
  const bundled = await offlinePack.read('java8.zip');
  if (bundled) {
    if (crypto.createHash('sha256').update(bundled).digest('hex') !== 'c26f8d03fdebd096851fd1affedf1bffea065073931caa898ea4af64d06e8a47') throw new Error('Java 8-ի ստուգումը չանցավ։');
    return installJava8(runtimeDir, bundled);
  }
  progress('Ներբեռնում ենք Java 8-ը Eclipse Temurin-ից…');
  const response = await fetch('https://api.adoptium.net/v3/assets/latest/8/hotspot?architecture=x64&image_type=jre&os=windows&vendor=eclipse',
    { headers: { 'User-Agent': 'ARM-WORLD-Launcher', Accept: 'application/json' }, signal: AbortSignal.timeout(45000) });
  if (!response.ok) throw new Error('Java 8-ի տվյալները հասանելի չեն։');
  const assets = await response.json();
  const pkg = assets[0]?.binary?.package;
  const url = new URL(pkg?.link || 'https://invalid.invalid');
  if (url.protocol !== 'https:' || url.hostname !== 'github.com' ||
      !url.pathname.startsWith('/adoptium/temurin8-binaries/releases/download/') ||
      !/^[a-f0-9]{64}$/i.test(pkg?.checksum || '') || !pkg.name?.endsWith('.zip')) {
    throw new Error('Java 8-ի ներբեռնման տվյալներն անվավեր են։');
  }
  const download = await fetch(url, { signal: AbortSignal.timeout(180000) });
  if (!download.ok) throw new Error('Java 8-ի ներբեռնումը չհաջողվեց։');
  const bytes = Buffer.from(await download.arrayBuffer());
  if (crypto.createHash('sha256').update(bytes).digest('hex').toLowerCase() !== pkg.checksum.toLowerCase()) {
    throw new Error('Java 8-ի SHA-256 ստուգումը չանցավ։');
  }
  return installJava8(runtimeDir, bytes);
}

async function installJava8(runtimeDir, bytes) {
  await fs.promises.mkdir(path.dirname(runtimeDir), { recursive: true });
  const staging = await fs.promises.mkdtemp(path.join(path.dirname(runtimeDir), 'java8-stage-'));
  try {
    const zip = path.join(staging, 'runtime.zip');
    const extracted = path.join(staging, 'runtime');
    await fs.promises.writeFile(zip, bytes);
    const quote = s => "'" + s.replace(/'/g, "''") + "'";
    await run('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command',
      'Expand-Archive -LiteralPath ' + quote(zip) + ' -DestinationPath ' + quote(extracted) + ' -Force'],
      { timeout: 120000, windowsHide: true });
    const verified = await findJava8(extracted);
    if (!verified || !verified.startsWith(extracted + path.sep)) throw new Error('Java 8-ի արխիվը անվավեր է։');
    await fs.promises.rm(runtimeDir, { recursive: true, force: true });
    await fs.promises.rename(extracted, runtimeDir);
    const installed = await findJava8(runtimeDir);
    if (!installed) throw new Error('Java 8-ը չհաջողվեց կարգավորել։');
    return installed;
  } finally {
    await fs.promises.rm(staging, { recursive: true, force: true });
  }
}

module.exports = { findJava8, ensureJava8 };
