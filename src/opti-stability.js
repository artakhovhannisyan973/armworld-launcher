const fs = require('node:fs/promises');
const path = require('node:path');

// Apply once per profile so players can subsequently choose their own settings.
async function ensureStableOptiFineDefaults(gameDir) {
  const marker = path.join(gameDir, '.armworld-opti-stability-v1');
  try { await fs.access(marker); return; }
  catch (error) { if (error.code !== 'ENOENT') throw error; }

  const optionsPath = path.join(gameDir, 'optionsof.txt');
  let original = '';
  try { original = await fs.readFile(optionsPath, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }

  const settings = {
    ofChunkLoading: '0',
    ofFastRender: 'false',
    ofFastMath: 'false',
    ofLoadFar: 'false'
  };
  const lines = original.split(/\r?\n/).filter(Boolean);
  for (const [key, value] of Object.entries(settings)) {
    const index = lines.findIndex(line => line.startsWith(key + ':'));
    if (index < 0) lines.push(key + ':' + value);
    else lines[index] = key + ':' + value;
  }
  await fs.mkdir(gameDir, { recursive: true });
  if (original) await fs.writeFile(optionsPath + '.before-armworld-stability', original, { flag: 'wx' }).catch(error => {
    if (error.code !== 'EEXIST') throw error;
  });
  await fs.writeFile(optionsPath, lines.join('\n') + '\n', 'utf8');
  await fs.writeFile(marker, '1\n', 'utf8');
}

module.exports = { ensureStableOptiFineDefaults };
