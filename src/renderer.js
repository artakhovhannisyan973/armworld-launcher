const loginView = document.getElementById('loginView');
const welcomeView = document.getElementById('welcomeView');
const form = document.getElementById('loginForm');
const message = document.getElementById('message');
const submitButton = document.getElementById('submitButton');
const passwordInput = document.getElementById('password');
const GAME_SERVER_ADDRESS = 'cheerleader-kona.tun.ply.gg';

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  message.textContent = '';
  submitButton.disabled = true;
  submitButton.querySelector('span').textContent = 'ՍՏՈՒԳՈՒՄ ԵՆՔ…';
  try {
    const rememberMe = document.getElementById('rememberMe').checked;
    const profile = await window.launcher.login(
      document.getElementById('username').value.trim(),
      passwordInput.value,
      rememberMe
    );
    document.getElementById('profileName').textContent = profile.username;
    document.getElementById('sessionNote').textContent = rememberMe
      ? 'Հիշել ինձը միացված է․ ավտոմատ մուտքը կգործի մինչև 30 օր։'
      : 'Հիշել ինձը անջատված է․ հաջորդ անգամ նորից մուտք գործիր։';
    passwordInput.value = '';
    loginView.classList.add('hidden');
    welcomeView.classList.remove('hidden');
    await refreshGameStatus();
    await refreshServerStatus();
  } catch (error) {
    message.textContent = error.message || 'Չհաջողվեց կապվել կայքի հետ։';
  } finally {
    submitButton.disabled = false;
    submitButton.querySelector('span').textContent = 'ՄՈՒՏՔ ԳՈՐԾԵԼ';
  }
});

document.getElementById('togglePassword').addEventListener('click', () => {
  passwordInput.type = passwordInput.type === 'password' ? 'text' : 'password';
});

document.getElementById('logoutButton').addEventListener('click', async () => {
  await window.launcher.logout();
  welcomeView.classList.add('hidden');
  loginView.classList.remove('hidden');
});

document.getElementById('websiteButton').addEventListener('click', () => window.launcher.openSite());

async function refreshGameStatus() {
  const statusLabel = document.getElementById('gameStatus');
  const hint = document.getElementById('gameHint');
  statusLabel.textContent = 'ՍՏՈՒԳՈՒՄ…';
  try {
    const status = await window.launcher.gameStatus();
    statusLabel.textContent = status.installed ? 'ՏԵՂԱԴՐՎԱԾ Է' : 'ՏԵՂԱԴՐՎԱԾ ՉԷ';
    if (status.installed) {
      hint.textContent = `Պատրաստ է ${status.version}։ «Խաղալ»-ը կգործարկի խաղը անմիջապես։`;
    } else if (!status.vanillaInstalled) {
      hint.textContent = `Պակասող Minecraft և Forge ֆայլերը կներբեռնվեն «Խաղալ»-ը սեղմելիս։ Տեղադրման պանակը՝ ${status.gameDir}`;
    } else if (!status.java8Available) {
      hint.textContent = 'Forge 1.7.10-ի տեղադրման համար պետք է Java 8։ Տեղադրիր Java 8-ը։';
    } else {
      hint.textContent = 'Պատրաստ է Forge 1.7.10-ի ավտոմատ տեղադրմանը։';
    }
  } catch {
    statusLabel.textContent = 'ՍՏՈՒԳՈՒՄԸ ՁԱԽՈՂՎԵՑ';
    hint.textContent = 'Չհաջողվեց ստուգել Minecraft-ի թղթապանակը։';
  }
}

let playInProgress = false;
let launcherUpdateBlocksPlay = true;
let launcherUpdateState = 'checking';
let playProgressMessage = '';
function renderPlayButtonState() {
  const button = document.getElementById('playButton');
  button.disabled = playInProgress || launcherUpdateBlocksPlay;
  if (launcherUpdateBlocksPlay) {
    button.querySelector('span').textContent = launcherUpdateState === 'downloading'
      ? 'ԹԱՐՄԱՑՈՒՄԸ ՆԵՐԲԵՌՆՎՈՒՄ Է…'
      : 'ՍՏՈՒԳՈՒՄ ԵՆՔ ԹԱՐՄԱՑՈՒՄԸ…';
  } else if (playInProgress) {
    button.querySelector('span').textContent = /ներբեռնում|տեղադրում|download|install/i.test(playProgressMessage)
      ? 'ՆԵՐԲԵՌՆՎՈՒՄ Է…'
      : 'ՊԱՏՐԱՍՏՈՒՄ ԵՆՔ ԽԱՂԸ…';
  } else {
    button.querySelector('span').textContent = 'ԽԱՂԱԼ';
  }
}
function applyLauncherUpdateStatus({ message: status, state }) {
  const updateStatus = document.getElementById('launcherUpdateStatus');
  updateStatus.textContent = status;
  updateStatus.dataset.state = state || 'info';
  updateStatus.classList.remove('hidden');
  launcherUpdateState = state || 'info';
  launcherUpdateBlocksPlay = ['checking', 'downloading', 'ready'].includes(state);
  renderPlayButtonState();
}

document.getElementById('playButton').addEventListener('click', async () => {
  if (playInProgress || launcherUpdateBlocksPlay) return;
  playInProgress = true;
  const hint = document.getElementById('gameHint');
  let playNotice = '';
  playProgressMessage = '';
  renderPlayButtonState();
  hint.textContent = 'Ստուգում և ներբեռնում ենք պակասող պաշտոնական ֆայլերը…';
  try {
    const result = await window.launcher.play();
    if (result.action === 'game-launch') {
      playNotice = `${result.username} անունով AW-TechnoMagicRPG 1.7.10-ը գործարկվում է։`;
    } else if (result.action === 'already-running') {
      playNotice = 'Minecraft-ն արդեն բաց է։ Փակիր խաղը և նորից սեղմիր «Խաղալ»։';
    } else {
      playNotice = `Գտնվեց ${result.version}։`;
    }
  } catch (error) {
    playNotice = error.message || 'Խաղը պատրաստել չհաջողվեց։';
  } finally {
    playInProgress = false;
    playProgressMessage = '';
    renderPlayButtonState();
    await refreshGameStatus();
    if (playNotice) hint.textContent = playNotice;
  }
});

window.launcher.onForgeProgress(({ message: progress }) => {
  document.getElementById('gameHint').textContent = progress;
});

window.launcher.onPlayProgress(({ message: progress }) => {
  playProgressMessage = progress || '';
  renderPlayButtonState();
  document.getElementById('gameHint').textContent = progress;
});

window.launcher.onLauncherUpdateStatus(applyLauncherUpdateStatus);
window.launcher.getLauncherUpdateStatus().then(applyLauncherUpdateStatus).catch(() => {
  applyLauncherUpdateStatus({ message: 'Թարմացման վիճակը հասանելի չէ։', state: 'error' });
});

window.launcher.onGameExit(({ code, logPath }) => {
  document.getElementById('gameHint').textContent = `Խաղը փակվեց (${code ?? 'սխալ'})։ Պատճառը՝ ${logPath}`;
});

async function refreshServerStatus() {
  const state = document.getElementById('serverState');
  const label = document.getElementById('serverLabel');
  const dot = document.getElementById('serverDot');
  const count = document.getElementById('playerCount');
  state.textContent = 'ՍՏՈՒԳՈՒՄ…';
  try {
    const status = await window.launcher.serverStatus();
    state.textContent = status.online ? 'ԱՇԽԱՏՈՒՄ Է' : 'ԱՆՑԱՆՑ';
    label.textContent = status.online ? 'ՍԵՐՎԵՐԸ ԱՌՑԱՆՑ Է' : 'ՍԵՐՎԵՐԸ ԱՆՑԱՆՑ Է';
    dot.classList.toggle('server-offline', !status.online);
    count.textContent = status.online ? `${status.playersOnline} / ${status.playersMax} խաղացող` : GAME_SERVER_ADDRESS;
  } catch {
    state.textContent = 'ԱՆՑԱՆՑ';
    label.textContent = 'ՍԵՐՎԵՐԸ ԱՆՑԱՆՑ Է';
    dot.classList.add('server-offline');
    count.textContent = GAME_SERVER_ADDRESS;
  }
}

document.getElementById('refreshServer').addEventListener('click', refreshServerStatus);

for (const id of ['forgotLink', 'signupLink', 'rulesLink', 'siteLink']) {
  document.getElementById(id).addEventListener('click', (event) => event.preventDefault());
}

window.addEventListener('DOMContentLoaded', async () => {
  const checkbox = document.getElementById('rememberMe');
  const button = document.getElementById('submitButton');
  try {
    const profile = await window.launcher.restoreSession();
    if (!profile) return;
    checkbox.checked = true;
    document.getElementById('profileName').textContent = profile.username;
    document.getElementById('sessionNote').textContent = 'Մուտքը վերականգնվեց ավտոմատ։';
    loginView.classList.add('hidden');
    welcomeView.classList.remove('hidden');
    await refreshGameStatus();
    await refreshServerStatus();
  } catch (error) {
    message.textContent = 'Կայքի հետ կապը չհաջողվեց։ Ստուգիր ինտերնետը և փորձիր կրկին։';
  } finally {
    button.disabled = false;
  }
});
