const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

function root() {
  return process.resourcesPath && fs.existsSync(path.join(process.resourcesPath, 'offline-pack', 'manifest.json'))
    ? path.join(process.resourcesPath, 'offline-pack') : path.join(__dirname, '..', 'offline-pack');
}
let manifest;
function entry(relative) {
  const base = root();
  if (!manifest) {
    try { manifest = JSON.parse(fs.readFileSync(path.join(base, 'manifest.json'), 'utf8')); }
    catch { manifest = {}; }
  }
  const key = relative.replace(/\\/g, '/');
  if (!Object.prototype.hasOwnProperty.call(manifest, key)) return null;
  const file = path.join(base, ...key.split('/'));
  if (!file.startsWith(base + path.sep)) throw new Error('Invalid offline file path.');
  return { file, sha256: manifest[key] };
}
async function read(relative) {
  const item = entry(relative);
  if (!item) return null;
  const bytes = await fs.promises.readFile(item.file);
  if (crypto.createHash('sha256').update(bytes).digest('hex') !== item.sha256) {
    throw new Error('Տեղադրիչի ներառված ֆայլի ստուգումը չանցավ՝ ' + relative);
  }
  return bytes;
}
const pendingRestores = new Map();
function restore(relative, destination, expectedHash, algorithm = 'sha1') {
  const key = path.resolve(destination).toLowerCase();
  const signature = JSON.stringify([relative, expectedHash, algorithm]);
  const existing = pendingRestores.get(key);
  if (existing) {
    if (existing.signature !== signature) return Promise.reject(new Error('Conflicting offline file requests.'));
    return existing.promise;
  }
  const promise = restoreOnce(relative, destination, expectedHash, algorithm)
    .finally(() => { if (pendingRestores.get(key)?.promise === promise) pendingRestores.delete(key); });
  pendingRestores.set(key, { signature, promise });
  return promise;
}
async function restoreOnce(relative, destination, expectedHash, algorithm) {
  const bytes = await read(relative);
  if (!bytes) return false;
  if (expectedHash && crypto.createHash(algorithm).update(bytes).digest('hex').toLowerCase() !== expectedHash.toLowerCase()) {
    throw new Error('Ներառված ֆայլի ստուգումը չանցավ՝ ' + relative);
  }
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + '.' + crypto.randomBytes(12).toString('hex') + '.offline-tmp';
  try {
    await fs.promises.writeFile(temporary, bytes);
    await fs.promises.rename(temporary, destination);
  } finally {
    await fs.promises.rm(temporary, { force: true });
  }
  return true;
}
module.exports = { read, restore };
