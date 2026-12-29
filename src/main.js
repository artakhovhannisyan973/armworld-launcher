const { app, BrowserWindow, ipcMain, shell, safeStorage } = require('electron');
const { autoUpdater } = require('electron-updater');
const fs = require('node:fs');
const path = require('node:path');
const dns = require('node:dns').promises;
const net = require('node:net');
const crypto = require('node:crypto');
const { startReconnectBridge } = require('./reconnect-bridge');
const { ensureStableOptiFineDefaults } = require('./opti-stability');
const zlib = require('node:zlib');
const { execFile, spawn } = require('node:child_process');

const GAME_SERVER_HOST = 'cheerleader-kona.tun.ply.gg';
const GAME_SERVER_PORT = 11940;

let launcherUpdateStatus = {
  message: app.isPackaged ? 'Ստուգում ենք լաունչերի թարմացումները…' : 'Լաունչերը թարմացված է։',
  state: app.isPackaged ? 'checking' : 'current'
};

function publishLauncherUpdateStatus(message, state = 'info') {
  launcherUpdateStatus = { message, state };
  for (const window of BrowserWindow.getAllWindows()) {
    if (!window.isDestroyed()) window.webContents.send('launcher:update-status', { message, state });
  }
}

autoUpdater.autoDownload = true;
autoUpdater.autoInstallOnAppQuit = true;
autoUpdater.allowDowngrade = false;
autoUpdater.crossOriginHeaders = () => [];
autoUpdater.on('checking-for-update', () => publishLauncherUpdateStatus('Ստուգում ենք լաունչերի թարմացումները…', 'checking'));
autoUpdater.on('update-available', (info) => publishLauncherUpdateStatus(`Գտնվեց ${info.version} թարմացումը․ ներբեռնումը սկսվեց։`, 'downloading'));
autoUpdater.on('download-progress', (progress) => publishLauncherUpdateStatus(`Ներբեռնվում է թարմացումը՝ ${Math.round(progress.percent)}%`, 'downloading'));
autoUpdater.on('update-not-available', () => publishLauncherUpdateStatus('Լաունչերը թարմացված է։', 'current'));
let launcherUpdateInstallStarted = false;
autoUpdater.on('update-downloaded', (info) => {
  publishLauncherUpdateStatus(`Թարմացումը ներբեռնվեց (${info.version})․ լաունչեռը հիմա կվերագործարկվի։`, 'ready');
  if (launcherUpdateInstallStarted) return;
  launcherUpdateInstallStarted = true;
  setTimeout(() => {
    try {
      autoUpdater.quitAndInstall(false, true);
    } catch (error) {
      launcherUpdateInstallStarted = false;
      publishLauncherUpdateStatus(`Թարմացման տեղադրումը չհաջողվեց․ ${error.message}`, 'error');
    }
  }, 1200);
});
autoUpdater.on('error', (error) => publishLauncherUpdateStatus(`Թարմացումը ստուգել չհաջողվեց․ ${error.message}`, 'error'));
ipcMain.handle('launcher:update-status', () => launcherUpdateStatus);

let accessToken = null;
let playerUsername = null;
let activeGameProcess = null;
let activeReconnectBridge = null;
const FORGE_VERSION_ID = '1.7.10-Forge10.13.4.1614-1.7.10';
const CLIENT_MODPACK = [
  {
    name: 'tabbychat-1.12.2.jar',
    url: 'https://edge.forgecdn.net/files/5105/705/tabbychat-1.12.2.jar',
    sha256: 'DBA6369FFD3E7570E2AC4D5BB34624566EC569E80B8747FBA6E6D8DFE5766F88'
  },
  {
    name: 'tabfaces-1.0.16.jar',
    bundledFile: 'tabfaces-1.0.16-armworld-chat.jar',
    sha256: '57887D0BD524AEB30DDE4CAAC54D5677B5F60588D47D99E475AB28D27906FBC6'
  },
  {
    name: 'mod_chatBubbles-1.0.0_for_1.7.10.litemod',
    url: 'https://edge.forgecdn.net/files/2254/746/mod_chatBubbles-1.0.0_for_1.7.10.litemod',
    sha256: '12C62AAABF80646CE390B6170514B610000D3350ACE5A40D87E7DE81B3D23D49'
  },
  {
    name: 'OptiFine_1.7.10_HD_U_E7.jar',
    officialOptifine: true,
    sha256: '8BCD9D83DE001A0591F498105F369F070C47D2C9192774D5A5B69F646E44FAB4'
  },
  {
    name: 'SmoothFont-1.7.10-1.15.3.jar',
    url: 'https://edge.forgecdn.net/files/2614/474/SmoothFont-1.7.10-1.15.3.jar',
    sha256: '535BB759B7D0FCD321E083043A8945B0DC60A111CAA2E0978C753CDED44DD5AC'
  },
  {
    name: 'AW-Avaritia-addon-1.2.10.jar',
    bundledFile: 'AW-Avaritia-addon-1.2.10.jar',
    sha256: 'BCE41C63BDEDD140A9B1FDE89F20003A0980DA7F8910F4FC67F1CD38845CF7ED'
  },
  {
    name: 'AW-IC2-Mekanisms-1.1.19.jar',
    bundledFile: 'AW-IC2-Mekanisms-1.1.19.jar',
    sha256: 'A9D03949469995856C8D2FC540F579BAD56FED21D8F2DAB9358BFF71877A9DBA'
  },
  {
    name: 'GraviSuite-1.7.10-2.0.3.jar',
    url: 'https://forum.industrial-craft.net/core/file-download/8999/',
    sha256: '713DC2248488934FC04D6BD62EB27BE374BDC4BAF428EEABCB2FD98257496A3B'
  },
  {
    name: "ic2additions1.7.10-0.9.9.jar",
    url: "https://www.curseforge.com/api/v1/mods/1337653/files/10023799/download",
    sha256: '72A791B990BC192D3C4EE67334764EA4F590A38D4660AA7104992AEF39D07BFB'
  },
  {
    name: "IC2NuclearControl-2.4.5a.jar",
    url: "https://www.curseforge.com/api/v1/mods/236813/files/3802063/download",
    sha256: 'D4BC664E5F71DC709D3E82F624827D19499D705D656A5C12BF34F7C7F3EA1356'
  },
  {
    name: "tcinventoryscan-mc1.7.10-1.0.11.jar",
    url: "https://www.curseforge.com/api/v1/mods/238003/files/2286894/download",
    sha256: '8F7DDF60D19903C99B6E72F7AE52FAD7484999E72AFFC6FF0559B0502EC7DFAD'
  },
  {
    name: "IndustrialExpansion-BETA-v1.1.2-var1.jar",
    url: "https://www.curseforge.com/api/v1/mods/238834/files/2325300/download",
    sha256: '87C70D78307B13348A7788BB5AF09E3BC4CD08A8444B41F9448F61B6AA879158'
  },
  {
    name: "BRCore-1.7.10-1.0.jar",
    url: "https://www.curseforge.com/api/v1/mods/237591/files/2315773/download",
    sha256: '883D9B8A2438BB1497151FD16E09D672C264D94E525EA647A3F8A328725A1626'
  },
  {
    name: "PowerUtils-1.7.10-1.0.4.jar",
    url: "https://forum.industrial-craft.net/core/file-download/9346/",
    sha256: '0C13E8ABDBF0F17713321E8F87CAF9DE7B1E90E8C973B7DAE9605451EB1289A0'
  },
  {
    name: 'SpectatorMode-1.2.4.jar',
    url: 'https://www.curseforge.com/api/v1/mods/1758898/files/10336947/download',
    sha256: 'D6A77C2D62CFB0C4CC3E1B50A7E9610658A5292CCDBB96463D1924A7944FE436'
  },
  {
    name: 'skinsandcapes-mc1.7.10-1.0.0.jar',
    url: 'https://github.com/CodeAndCubes/SkinsAndCapes/releases/download/v1.0.0/skinsandcapes-mc1.7.10-1.0.0.jar',
    sha256: '65C0BA9D315782C004FE27E58F135DC37627344BECECA19716BFCFF5C5BB95AF'
  },
  {
    name: '+unimixins-all-1.7.10-0.3.2.jar',
    url: 'https://github.com/LegacyModdingMC/UniMixins/releases/download/0.3.2/+unimixins-all-1.7.10-0.3.2.jar',
    sha256: '2687B776C8503E0B60CD8413CF70EAABB836C19F9FC726280EF61D6612257034'
  },
  {
    name: 'Baubles-1.7.10-1.0.1.10.jar',
    url: 'https://www.curseforge.com/api/v1/mods/227083/files/2224857/download',
    sha256: '05AE8F11B8F9012EBEBBF179227B010829739C6284E30DA5DD3DB220EE682F8A'
  },
  {
    name: 'Thaumcraft-1.7.10-4.2.3.5.jar',
    url: 'https://www.curseforge.com/api/v1/mods/223628/files/2227552/download',
    sha256: '3DBA9786966974701578A658D1BB369BF35BDF5F363079F5AC9C4910A39113BE'
  },
  {
    name: 'Botania r1.8-249.jar',
    url: 'https://www.curseforge.com/api/v1/mods/225643/files/2283837/download',
    sha256: '056AEF1C2971C783D7553B1B33BA411467DD2A263476B76C1325038E7ED5D079'
  },
  {
    name: 'CoFHCore-[1.7.10]3.1.4-329.jar',
    url: 'https://www.curseforge.com/api/v1/mods/69162/files/2388750/download',
    sha256: 'ACEFA71392EFF745DCFD6D6D5E49B6586E2E4E103D1260F4674F622152EF6F60'
  },
  {
    name: 'ThermalFoundation-[1.7.10]1.2.6-118.jar',
    url: 'https://www.curseforge.com/api/v1/mods/222880/files/2388752/download',
    sha256: '2E78538D2DB2E924B9455E6521C89B6633F2C3F171A3B5B8F1208CE4EACA4206'
  },
  {
    name: 'ThermalExpansion-[1.7.10]4.1.5-248.jar',
    url: 'https://www.curseforge.com/api/v1/mods/69163/files/2388758/download',
    sha256: 'CBFEEBD28C8E48AC41E88F08957DC2F99A1160A0C641BBD95EFF232071E884D0'
  },
  {
    name: 'industrialcraft-2-2.2.827-experimental.jar',
    url: 'https://www.curseforge.com/api/v1/mods/242638/files/2353971/download',
    sha256: '2C7A4D5EA98F286C84B591C0F4EFAD564B1DD74A7779D043475794884A3D1CA8'
  },
  {
    name: 'appliedenergistics2-rv3-beta-6.jar',
    url: 'https://www.curseforge.com/api/v1/mods/223794/files/2296430/download',
    sha256: '0EC8CD1EDE7F7BBBF73030EBA8B06EBCC0583045FF4CC9AEC080B1736581DA71'
  },
  {
    name: 'BloodMagic-1.7.10-1.3.3-17.jar',
    url: 'https://www.curseforge.com/api/v1/mods/224791/files/2264826/download',
    sha256: '6B6F8693AD4FB4CE4DE8DE9A2BC9F8D5433F80B3E3BBDD227A1909C8C31EE938'
  },
  {
    name: 'Avaritia-1.13.jar',
    url: 'https://www.curseforge.com/api/v1/mods/233785/files/2519595/download',
    sha256: 'D104FC45D811D6E8ECF77287DC87010137B8EAF03852F616B0A75490EE2F71BC'
  },
  {
    name: 'MineTweaker3-1.7.10-3.0.10B.jar',
    url: 'https://www.curseforge.com/api/v1/mods/224029/files/2259434/download',
    sha256: '6756B33668F0C63FD4A4B05CCBBD70E365F5E753B56CF07CC39D564E6E4FDCED'
  },
  {
    name: 'BrandonsCore-1.0.0.12.jar',
    url: 'https://www.curseforge.com/api/v1/mods/231382/files/2292125/download',
    sha256: '504117D13D75C6DD0950350585E641993BFB67D9ABBDD03E115C78416B387580'
  },
  {
    name: 'Draconic-Evolution-1.7.10-1.0.2h.jar',
    url: 'https://www.curseforge.com/api/v1/mods/223565/files/2313451/download',
    sha256: '1C52495658BD0B4D4C024D752140E0D147230E906EDA7A5B9DEB333D687C7971'
  },
  {
    name: 'MineFactoryReloaded-[1.7.10]2.8.1-174.jar',
    url: 'https://www.curseforge.com/api/v1/mods/66672/files/2277485/download',
    sha256: 'D59FB424C6FCDB312B7910691DF81E0E6D781779358AC368DDB6DA706D25ADC0'
  },
  {
    name: 'ImmersiveEngineering-0.7.7.jar',
    url: 'https://www.curseforge.com/api/v1/mods/231951/files/2299019/download',
    sha256: 'F2BC83BCCC64E0A8BE8EBCB7F14704491A701E42958CC3389C704CF8FF411F33'
  },
  {
    name: 'BetterQuesting-3.0.328.jar',
    url: 'https://github.com/artakhovhannisyan973/armworld-launcher/releases/download/v0.2.25/BetterQuesting-3.0.328.jar',
    sha256: 'C204A3ED81AC6D8B0FABF6B2BC0E57EA89703C404ABD39EECEC7EBCA72DA5A93'
  },
  {
    name: 'StandardExpansion-3.0.181.jar',
    bundledFile: 'StandardExpansion-3.0.181-ArmWorld.jar',
    sha256: '6C0BB77142CB8C45764FF175BF051EA099E8055D57EB27636B26631B7449E1E7'
  },
  {
    name: 'DivineRPG-1.4.2.3.jar',
    url: 'https://www.curseforge.com/api/v1/mods/363543/files/6330550/download',
    sha256: '90172FF7ADF94E3266F1B3579C9556A473CFA209EE5D069BAF2B59B663D4DD60'
  },
  {
    name: 'forestry_1.7.10-4.2.16.64.jar',
    url: 'https://www.curseforge.com/api/v1/mods/59751/files/2333823/download',
    sha256: 'BDEBF1569584106C11E8AB137DDAF2AB10C2B3C1C8F1BE0020B5C7DBB2CA2135'
  },
  {
    name: 'netherlicious-3.2.8.jar',
    url: 'https://www.curseforge.com/api/v1/mods/385860/files/4363437/download',
    sha256: 'BFD24EEDF6011773A215B9096FDDF034A1D7C066A6D2A30DD61DB6786EFB9497'
  },
  {
    name: 'Mantle-1.7.10-0.3.2b.jar',
    url: 'https://www.curseforge.com/api/v1/mods/74924/files/2264244/download',
    sha256: 'EDA03C0C76118094AE54DFCEC024E34B53E523ACB5C6889F091A4509471AFC04'
  },
  {
    name: 'TConstruct-1.7.10-1.8.8.jar',
    url: 'https://www.curseforge.com/api/v1/mods/74072/files/2264246/download',
    sha256: 'A718BC2C11E58CC92A8AD96D5C56B34C60B6176322B3DEE8EFF0F6E581877EC5'
  },
  {
    name: 'twilightforest-1.7.10-2.3.7.jar',
    url: 'https://www.curseforge.com/api/v1/mods/227639/files/2238492/download',
    sha256: 'A985C0712E195BEF958D94FB74E3F5132398CAA46A1B727FAEDA9BAAD6AB8784'
  },
  {
    name: 'FastLeafDecay-1.7.10-1.4.jar',
    url: 'https://www.curseforge.com/api/v1/mods/230976/files/2272838/download',
    sha256: '17CF47A96CD31DA7BD13F72D1AFE97F35DF601297446B21E30E051E9AE2107E2'
  },
  {
    name: 'Mekanism-1.7.10-8.1.9.265.jar',
    bundledFile: 'Mekanism-1.7.10-8.1.9.265.jar',
    sha256: 'B557B9F6D0C8B3B576DDF4970962A48DCEE464CD6A8E308DFA94F96F991EC12A'
  },
  {
    name: 'MekanismGenerators-1.7.10-8.1.9.265.jar',
    bundledFile: 'MekanismGenerators-1.7.10-8.1.9.265.jar',
    sha256: 'DABE7B78A30BFE5B3C99F627CEA3EFBC1CD683234F46578834AEC34FBA05CB42'
  },
  {
    name: 'MekanismTools-1.7.10-8.1.9.265.jar',
    bundledFile: 'MekanismTools-1.7.10-8.1.9.265.jar',
    sha256: '2860A101BA32FBC48259D9595AEACA8CA38596814B2E3A07338E249CD0B871FD'
  },
  {
    name: 'Aroma1997Core-1.7.10-1.0.2.16.jar',
    bundledFile: 'Aroma1997Core-1.7.10-1.0.2.16.jar',
    sha256: '18099A0FD57D57A8157CE864ACB293BF19FC5767AE39A64A167CE3D35A21F1A6'
  },
  {
    name: 'Aroma1997s-Dimensional-World-1.7.10-1.1.0.1.jar',
    bundledFile: 'Aroma1997s-Dimensional-World-1.7.10-1.1.0.1.jar',
    sha256: 'FF0C241D3963249C35A7EDA5F2769BFFD894587F82F07F097983BDFD2808556F'
  },
  {
    name: 'CodeChickenCore-1.7.10-1.0.7.47-universal.jar',
    bundledFile: 'CodeChickenCore-1.7.10-1.0.7.47-universal.jar',
    sha256: '3D1527C54E84DC8AE2F7D1109E646420E82BD3B09A811641F1F9A810C46C5F93'
  },
  {
    name: 'CodeChickenLib-1.7.10-1.1.3.138-universal.jar',
    bundledFile: 'CodeChickenLib-1.7.10-1.1.3.138-universal.jar',
    sha256: '4A0D192A34E7EF3E7AF039F64DC6426BD0A5A343AAE4DD1107B2043A616A77F7'
  },
  {
    name: 'ForgeMultipart-1.7.10-1.2.0.345-universal.jar',
    bundledFile: 'ForgeMultipart-1.7.10-1.2.0.345-universal.jar',
    sha256: '6FF759EFC10F9EA0DEABB4AED7C1F61408D9BB9BCE278949544C0A613F7AE4C8'
  },
  {
    name: 'NotEnoughItems-1.7.10-1.0.5.120-universal.jar',
    url: 'https://www.curseforge.com/api/v1/mods/222211/files/2302312/download',
    sha256: '3EBBC2F82B61812AA158375005A47DA4D450BEC870860FCBF015A64DE74CDE1C'
  },
  {
    name: 'Waila-1.5.10_1.7.10.jar',
    url: 'https://www.curseforge.com/api/v1/mods/73488/files/2230518/download',
    sha256: '44423D7C43BDE9274E1DBC1B00D6BD14EC7CB2572326EEEFA9C6DD6FAB47930B'
  },
  {
    name: 'Wawla-1.0.5.120.jar',
    url: 'https://www.curseforge.com/api/v1/mods/224712/files/2298772/download',
    sha256: '7DD1A08C97A7B453EB761A75006F56E6ACFA841D3EB723792F0EE5710BFF5829'
  },
  {
    name: 'journeymap-1.7.10-5.2.24-unlimited.jar',
    url: 'https://www.curseforge.com/api/v1/mods/32274/files/9939501/download',
    sha256: '3C4BD4824733917003C1FE0F808BAEF08CC0EB69FE9BA482B3EFC34CB9D674E2'
  },
  {
    name: 'ironchest-1.7.10-6.0.62.742-universal.jar',
    url: 'https://www.curseforge.com/api/v1/mods/228756/files/2230908/download',
    sha256: 'A300FCF2C43AB26EB1EB380A13EFDCC6C1C46F0A502DA219A4B58337DF52EF7B'
  },
  {
    name: 'EnderCore-1.7.10-0.2.0.40_beta.jar',
    url: 'https://www.curseforge.com/api/v1/mods/231868/files/4671288/download',
    sha256: '7E3F336682A90AD4C729F5BDB1AB78928CCA60AFE2AC01E963089CF730E4B484'
  },
  {
    name: 'EnderIO-1.7.10-2.3.0.430_beta.jar',
    url: 'https://www.curseforge.com/api/v1/mods/64578/files/4671445/download',
    sha256: '9F154816C9E8CA7AC1DFC0650B602DAFFF54D03F42E733944188CAE7FF89BC9E'
  },
  {
    name: 'CreativeCore_v1.3.24_mc1.7.10.jar',
    url: 'https://www.curseforge.com/api/v1/mods/257814/files/2462369/download',
    sha256: 'BCFFD76D9FB29A3B6546C319BE91E90624E54B0B5B77F53FBA88DBE955CA8373'
  },
  {
    name: 'ItemPhysic Full 1.2.5 mc1.7.10.jar',
    url: 'https://www.curseforge.com/api/v1/mods/258587/files/2498124/download',
    sha256: 'DDC90A66D590B34EACDD1040E1E8371AFE40ABCDFC3661AA6BEEC3B510EB0899'
  },
  {
    name: 'ThermalDynamics-[1.7.10]1.2.1-172.jar',
    url: 'https://www.curseforge.com/api/v1/mods/227443/files/2388756/download',
    sha256: 'F35FF1BB6D436FB37FCBCD9632107424989E1116A096F23F07C58D7EF8755A66'
  },
  {
    name: 'WorldEditCuiFe-v1.0.7-mf-1.7.10-10.13.4.1566.jar',
    bundledFile: 'WorldEditCuiFe-v1.0.7-mf-1.7.10-10.13.4.1566.jar',
    sha256: 'FAFC2DC319B50018E63712CFD087F1F32C112443E37DBDC1C09BF84BD2BC514A'
  },
  {
    name: 'Neat 1.0-1.jar',
    url: 'https://www.curseforge.com/api/v1/mods/238372/files/2268525/download',
    sha256: '40431F50A6DD02164A14E05F1422EAD34E5A7F54A44F7FEFF475C4334A1BE278'
  },
  {
    name: 'EvilCraft-1.7.10-0.9.11-ArmWorld.jar',
    bundledFile: 'EvilCraft-1.7.10-0.9.11-ArmWorld.jar',
    sha256: '42DE801F6CCC18CA195C676CB608CFFBD4C02DD92F0F75FECC93BB90B9370C25'
  },
  {
    name: 'AdvancedSolarPanel-1.7.10.jar',
    url: 'https://www.curseforge.com/api/v1/mods/391863/files/2988245/download',
    sha256: '74CA06E30611417776B30019D7689D63EC720597349D8C0FC44983C3AF87C857'
  },
  {
    name: 'AWSolarPanel-1.0.0.jar',
    bundledFile: 'AWSolarPanel-1.0.0.jar',
    sha256: '6D03BB4F640266A8224E45235431E43C2E3EEE8742FCE6E2E248453A66754F21'
  },
  {
    name: 'SSP-1.1.2-NEW-Photonic_Solar_Panel_1.7.10.jar',
    url: 'https://www.curseforge.com/api/v1/mods/266251/files/2519460/download',
    sha256: '750E03B08BD4FBFAA1105A8951AA466D898EEA622F5CC680527BE05943C661A3'
  },
  {
    name: '[1.7.10]Treecapitator-universal-2.0.4.jar',
    url: 'https://www.curseforge.com/api/v1/mods/59216/files/2218771/download',
    sha256: '88E1314554B9FB24356D6629B65512C0080C80AE98D9BB275EBDF299AB13241B'
  },
  {
    name: '[1.7.10]bspkrsCore-universal-6.16.jar',
    url: 'https://www.curseforge.com/api/v1/mods/59218/files/2227503/download',
    sha256: 'C023C00CD531887B45C8D2650559159510A192FC0F016F769B1CC492D8C47810'
  },
  {
    name: 'FpsReducer-mc1.7.10-1.10.3.jar',
    url: 'https://www.curseforge.com/api/v1/mods/280294/files/2627303/download',
    sha256: '2915EA69CC612BF045619917F678C9FB58DC1B37D7E04C932F663A58A397C516'
  },
  {
    name: 'Dynamic.Lights-1.3.9abugfix2024.jar',
    bundledFile: 'Dynamic.Lights-1.3.9abugfix2024.jar',
    sha256: 'CFD12199F98B433CFFE82A95D26D128CAFE7A38E3777A0CC76EBF2F3D695F1AB'
  },
  {
    name: 'Chisel-2.9.5.11.jar',
    url: 'https://www.curseforge.com/api/v1/mods/235279/files/2287442/download',
    sha256: '68C8A4F4C7785F939D8FA2E7DF56C76AFA37DFD2574F738A07D3DFD80D6257A6'
  },
  {
    name: 'ModTweaker2-0.9.6.jar',
    url: 'https://www.curseforge.com/api/v1/mods/220954/files/2313730/download',
    sha256: 'DEE791C989E12CDA1A32CB65081E24D40D727B9B6D99A38750FE6B9478983669'
  },
  {
    name: 'ThaumicTinkerer-2.5-1.7.10-164.jar',
    url: 'https://www.curseforge.com/api/v1/mods/75598/files/2232793/download',
    sha256: '7AEB6D77A24C96A05324BA22C34B5A682D468DAF8ADF3C8540136B417F4727F1'
  },
  {
    name: 'Automagy-1.7.10-0.28.2.jar',
    url: 'https://www.curseforge.com/api/v1/mods/222153/files/2285272/download',
    sha256: '4C1D78E0ADEE1754675D93FFBADC8C9FE205710CB77538B953E57810F9528EFC'
  },
  {
    name: 'thaumicenergistics-1.1.3.0.jar',
    url: 'https://www.curseforge.com/api/v1/mods/223666/files/2563527/download',
    sha256: '5657C17A6B8B6AD77169CBF7496D40B6ADE7A846759278DB162DFC61EE42A58F'
  },
  {
    name: 'DummyCore1.13.jar',
    url: 'https://www.curseforge.com/api/v1/mods/230103/files/2244260/download',
    sha256: '0264A91857EF350EC29C6DCCA8C7FAB87CF20819984ED8EFC99E495402350875'
  },
  {
    name: 'ThaumicBases-1.3.1710.4.jar',
    url: 'https://www.curseforge.com/api/v1/mods/232192/files/2250677/download',
    sha256: '4A1463028FE07E4997AB45C54867832C1DDB200DF34AE88BB1056E165B48193D'
  },
  {
    name: 'Thaumic-Dyes-[1.7.10]-1.10.5-0.jar',
    url: 'https://www.curseforge.com/api/v1/mods/251561/files/2623451/download',
    sha256: '9AE14C952AC4987AAE139CB1026CFDD47F52A3A0CBE1EDA5978BFF048829D65A'
  },
  {
    name: 'alchgrate-1.0.jar',
    url: 'https://www.curseforge.com/api/v1/mods/397344/files/3011853/download',
    sha256: '71E1EF0821BD1499714295A5E163C095723544CAF4E6E779736EF0D99A9C8DB3'
  },
  {
    name: 'ThaumicHorizons-1.8.27.jar',
    url: 'https://www.curseforge.com/api/v1/mods/227914/files/9055654/download',
    sha256: 'A484BE1EC5C797A5AD76AC2991D3B6B22CA85780587C5AA87AE6C2F759FD14BF'
  },
  {
    name: 'Forbidden Magic-1.7.10-0.575.jar',
    url: 'https://www.curseforge.com/api/v1/mods/224237/files/2303822/download',
    sha256: 'D6B239A05A630CFB3B6DE01FE14A8674EC14EF8FB34EA75D1AD45B79565D8636'
  },
  {
    name: 'ThaumicExploration-1.7.10-1.1-53.jar',
    url: 'https://www.curseforge.com/api/v1/mods/230969/files/2263414/download',
    sha256: 'AC85715FDF40A162D4B360B962A14D64A373535D002C04E4B24DFA51AEAA4B01'
  },
  {
    name: 'ARMSpawnerCollector-1.1.5.jar',
    bundledFile: 'ARMSpawnerCollector-1.1.5.jar',
    sha256: 'F73CA6DFC7BD8B49A71E317FD455DFEE05B0B8749BC56D15C428B0D5E5E3A797'
  },
  {
    name: 'ArmWorldLauncherAuth-1.0.2.jar',
    bundledFile: 'ArmWorldLauncherAuth-1.0.2.jar',
    sha256: '5942424A6B06D2903B9A8644EA2995B4C59AB8D0D5EFD903581859F339A4A9B1'
  },
  {
    name: 'EverlastingSkins-1.7.10-2.1.0-rc2.jar',
    bundledFile: 'EverlastingSkins-1.7.10-2.1.0-rc2.jar',
    sha256: '787D09A0F55A9D1691C1DF2732AE02220AE7E447C5049F827D38D922CDBCE22D'
  },
  {
    name: 'CoreTweaks-1.7.10-0.3.3.2.jar',
    bundledFile: 'CoreTweaks-1.7.10-0.3.3.2.jar',
    sha256: '60262B29626BBE588B2670A7CBE8FFEE8569FF84D1343F27FE7DD7CDD91FF664'
  },
  {
    name: 'BigReactors-0.4.3A.jar',
    bundledFile: 'BigReactors-0.4.3A.jar',
    sha256: '771DF443516A2356C15C8131A15530298D56FE758A549B0D5BA043230B97C27B'
  },
  {
    name: 'witchery-1.7.10-0.24.1.jar',
    bundledFile: 'witchery-1.7.10-0.24.1.jar',
    sha256: '68C331F624CEA6C0827A31E96A6DCE2E75461227C42DA70F11BA765A8C6A8CEC'
  },
  {
    name: 'InventoryTweaks-1.59-dev-152.jar',
    bundledFile: 'InventoryTweaks-1.59-dev-152.jar',
    sha256: '489272921B0BF7B679F173D7FC36CAF86992BA385B92B6878527B5BBFBDFBFDF'
  },
  {
    name: 'BotanicalAddons-r0.1.20-1.jar',
    bundledFile: 'BotanicalAddons-r0.1.20-1.jar',
    sha256: '69395A8DC28B6F3B71169765926559D26A45DAFFA0112A9DDFE0CB5358E499C7'
  },
  {
    name: 'ThaumcraftNEIPlugin-1.7.10-1.7a.jar',
    bundledFile: 'ThaumcraftNEIPlugin-1.7.10-1.7a.jar',
    sha256: 'D39E6C8FC27709B04D58EC4C1B625648776DBF01CDF7AF2D51388EE215D5D4E8'
  },
  {
    name: 'WitchingGadgets-1.7.10-1.1.10.jar',
    bundledFile: 'WitchingGadgets-1.7.10-1.1.10.jar',
    sha256: '182CBB67DB9DE205EBAEA9E2C986ECA372060AC7ACDCE593AA5FB14A1AF90A44'
  },
  {
    name: 'TravellersGear-1.7.10-1.16.6.jar',
    bundledFile: 'TravellersGear-1.7.10-1.16.6.jar',
    sha256: 'F4BC72FB618CFCB682C4D8B63CD379DAF8F3E75D784778A6B7A511AB786923DF'
  }
];

function getGameDir() {
  return path.join(app.getPath('appData'), '.ArmWorld');
}

function loadConfig() {
  const configPath = path.join(app.getPath('userData'), 'launcher.config.json');
  const defaults = { apiBaseUrl: 'https://armworld.shares.zrok.io/api/launcher', allowInsecureLocalHttp: false };
  if (!fs.existsSync(configPath)) return defaults;
  try {
    const saved = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    const merged = { ...defaults, ...saved };
    try {
      const savedUrl = new URL(merged.apiBaseUrl);
      if (['armworld.mywebcommunity.org', 'armworld.am', '25.3.9.105', 'armworld.free.nf', 'armworld.cu.ma', 'artak.taild2a9d6.ts.net', 'craft-replication-appreciation-worth.trycloudflare.com'].includes(savedUrl.hostname.toLowerCase()) ||
          (savedUrl.hostname.toLowerCase() === 'armworld.cu.ma' && savedUrl.protocol === 'http:')) {
        merged.apiBaseUrl = defaults.apiBaseUrl;
        fs.writeFileSync(configPath, JSON.stringify(merged, null, 2), { mode: 0o600 });
      }
    } catch { /* getApiUrl() will report an invalid saved URL */ }
    return merged;
  } catch {
    return defaults;
  }
}

async function getApiUrl() {
  const config = loadConfig();
  if (!config.apiBaseUrl) throw new Error('Կայքի API հասցեն դեռ կարգավորված չէ։');
  let apiUrl;
  try { apiUrl = new URL(config.apiBaseUrl); } catch { throw new Error('Կայքի API հասցեն սխալ է։'); }
  if (apiUrl.protocol === 'http:') {
    if (config.allowInsecureLocalHttp !== true) throw new Error('HTTP-ը թույլատրվում է միայն տեղական փորձարկման կարգավորմամբ։');
    let addresses;
    try { addresses = await dns.lookup(apiUrl.hostname, { all: true, verbatim: true }); }
    catch { throw new Error('Տեղական կայքի հասցեն հասանելի չէ։'); }
    const isLoopback = addresses.length > 0 && addresses.every(({ address }) => address === '127.0.0.1' || address === '::1');
    // HTTP is permitted only to the configured website endpoint or this computer. Other remote HTTP hosts remain blocked.
    const allowedHamachiHosts = new Set(['armworld.am', '25.3.9.105']);
    const isOwnerHamachiEndpoint = allowedHamachiHosts.has(apiUrl.hostname.toLowerCase()) &&
      addresses.length > 0 && addresses.every(({ address }) => address === '25.3.9.105');
    const isConfiguredPublicSite = apiUrl.hostname.toLowerCase() === 'armworld.free.nf' && addresses.length > 0;
    if (!isLoopback && !isOwnerHamachiEndpoint) {
      throw new Error('HTTP մուտքը թույլատրվում է միայն այս համակարգչի տեղական կայքի համար։');
    }
  } else if (apiUrl.protocol !== 'https:') throw new Error('Կայքի հասցեն պետք է սկսվի HTTPS-ով։');
  return apiUrl;
}

function rememberedSessionPath() {
  return path.join(app.getPath('userData'), 'remembered-session.json');
}

async function saveRememberedToken(token) {
  const file = rememberedSessionPath();
  if (!token) {
    await fs.promises.rm(file, { force: true });
    return;
  }
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Այս համակարգում գաղտնագրված մուտքը հասանելի չէ։');
  const encrypted = safeStorage.encryptString(token).toString('base64');
  await fs.promises.mkdir(path.dirname(file), { recursive: true });
  const temporary = `${file}.${process.pid}.tmp`;
  await fs.promises.writeFile(temporary, JSON.stringify({ encryptedToken: encrypted }), { mode: 0o600 });
  await fs.promises.rename(temporary, file);
}

// zrok documents this header for non-interactive clients.
function fetchArmWorldApi(url, options = {}) {
  const target = new URL(url);
  if (target.hostname === 'armworld.shares.zrok.io') {
    return fetch(target, { ...options, redirect: 'error', headers: { ...options.headers, skip_zrok_interstitial: '1' } });
  }
  return fetch(target, options);
}

async function validateAccessToken(token) {
  const apiUrl = await getApiUrl();
  const response = await fetchArmWorldApi(new URL('validate', apiUrl.toString().replace(/\/$/, '') + '/'), {
    method: 'GET', redirect: 'error', headers: { Authorization: `Bearer ${token}` },
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok) throw new Error(data.message || `Կայքի մուտքի ստուգումը չհաջողվեց (${response.status})։`);
  if (data.valid !== true || !data.profile?.username) return null;
  return data.profile;
}

function createWindow() {
  const window = new BrowserWindow({
    width: 1080,
    height: 700,
    minWidth: 900,
    minHeight: 620,
    backgroundColor: '#f6f8f2',
    icon: path.join(__dirname, 'assets', 'armworld-mark.png'),
    title: 'ARM WORLD Launcher',
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true
    }
  });
  window.loadFile(path.join(__dirname, 'index.html'));
}

async function showGameStartupLogo(gameDir) {
  const splash = new BrowserWindow({
    width: 854,
    height: 480,
    center: true,
    frame: false,
    resizable: false,
    alwaysOnTop: true,
    skipTaskbar: true,
    focusable: false,
    backgroundColor: '#f8f8f8',
    show: false,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true }
  });
  const close = () => { if (!splash.isDestroyed()) splash.close(); };
  try {
    await splash.loadFile(path.join(__dirname, 'startup-logo.html'));
    splash.showInactive();
  } catch {
    close();
    return { close, watch: () => {} };
  }
  const logPath = path.join(gameDir, 'logs', 'latest.log');
  let initialTime = 0;
  try { initialTime = (await fs.promises.stat(logPath)).mtimeMs; } catch {}
  return {
    close,
    watch: (gameProcess) => {
      const started = Date.now();
      const timer = setInterval(async () => {
        if (splash.isDestroyed()) { clearInterval(timer); return; }
        if (Date.now() - started > 90000) { clearInterval(timer); close(); return; }
        try {
          const stat = await fs.promises.stat(logPath);
          if (stat.mtimeMs <= initialTime) return;
          const file = await fs.promises.open(logPath, 'r');
          try {
            const length = Math.min(stat.size, 65536);
            const buffer = Buffer.alloc(length);
            await file.read(buffer, 0, length, stat.size - length);
            if (buffer.toString('utf8').includes('Reloading ResourceManager:')) {
              clearInterval(timer);
              setTimeout(close, 1200);
            }
          } finally { await file.close(); }
        } catch {}
      }, 500);
      gameProcess.once('exit', () => { clearInterval(timer); close(); });
      gameProcess.once('error', () => { clearInterval(timer); close(); });
      splash.once('closed', () => clearInterval(timer));
    }
  };
}

ipcMain.handle('launcher:login', async (_event, credentials) => {
  const apiUrl = await getApiUrl();

  const response = await fetchArmWorldApi(new URL('login', apiUrl.toString().replace(/\/$/, '') + '/'), {
    method: 'POST',
    redirect: 'error',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ username: credentials.username, password: credentials.password, rememberMe: credentials.rememberMe === true })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.message || 'Մուտքը չհաջողվեց։ Ստուգիր տվյալները և փորձիր կրկին։');
  }
  if (!data.accessToken || !data.profile?.username) {
    throw new Error('Կայքը վերադարձրել է մուտքի սխալ պատասխան։');
  }

  accessToken = data.accessToken;
  playerUsername = data.profile.username;
  try {
    await saveRememberedToken(credentials.rememberMe ? accessToken : null);
  } catch (error) {
    accessToken = null;
    playerUsername = null;
    throw error;
  }
  return { username: data.profile.username };
});

ipcMain.handle('launcher:restore-session', async () => {
  const file = rememberedSessionPath();
  if (!safeStorage.isEncryptionAvailable()) throw new Error('Այս համակարգում պահված մուտքի գաղտնագրումը հասանելի չէ։');
  let saved;
  try {
    saved = JSON.parse(await fs.promises.readFile(file, 'utf8'));
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    await saveRememberedToken(null).catch(() => {});
    accessToken = null;
    playerUsername = null;
    return null;
  }
  let token;
  try {
    if (typeof saved.encryptedToken !== 'string') throw new Error('Invalid session file');
    token = safeStorage.decryptString(Buffer.from(saved.encryptedToken, 'base64'));
  } catch {
    await saveRememberedToken(null).catch(() => {});
    return null;
  }

  // A network or server outage must not erase a still-valid encrypted token.
  const profile = await validateAccessToken(token);
  if (!profile) {
    await saveRememberedToken(null);
    return null;
  }
  accessToken = token;
  playerUsername = profile.username;
  return profile;
});

ipcMain.handle('launcher:logout', () => {
  accessToken = null;
  playerUsername = null;
  return saveRememberedToken(null).then(() => true);
});

function getJavaVersion() {
  return new Promise((resolve) => {
    execFile('java', ['-version'], { timeout: 8000, windowsHide: true }, (_error, stdout = '', stderr = '') => {
      const output = `${stdout}\n${stderr}`;
      const match = output.match(/version\s+"([^"]+)"/i);
      resolve(match ? match[1] : null);
    });
  });
}

async function readGameStatus() {
  const gameDir = getGameDir();
  const versionsDir = path.join(gameDir, 'versions');
  const installedVersion = fs.existsSync(path.join(versionsDir, FORGE_VERSION_ID, `${FORGE_VERSION_ID}.json`))
    ? FORGE_VERSION_ID : null;
  const vanillaDir = path.join(versionsDir, '1.7.10');
  const vanillaInstalled = fs.existsSync(path.join(vanillaDir, '1.7.10.json')) && fs.existsSync(path.join(vanillaDir, '1.7.10.jar'));
  const javaVersion = await getJavaVersion();
  return {
    installed: Boolean(installedVersion),
    version: installedVersion,
    vanillaInstalled,
    java8Available: Boolean(javaVersion && /^1\.8(?:[._]|$)/.test(javaVersion)),
    gameDir
  };
}

async function downloadVerifiedFile(url, destination, sha1, size, progressMessage, event) {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:' || ![
    'piston-meta.mojang.com', 'launcher.mojang.com', 'launchermeta.mojang.com',
    'maven.minecraftforge.net', 'libraries.minecraft.net', 'resources.download.minecraft.net', 'repo.maven.apache.org'
  ].includes(parsed.hostname)) {
    throw new Error('Ֆայլի ներբեռնման հասցեն պաշտոնական աղբյուրից չէ։');
  }
  if (fs.existsSync(destination)) {
    const existing = await fs.promises.readFile(destination);
    if (existing.length > 0 && (size == null || existing.length === size) && (!sha1 || crypto.createHash('sha1').update(existing).digest('hex') === sha1)) return;
  }
  if (progressMessage) event?.sender.send('launcher:play-progress', { message: progressMessage });
  const response = await fetch(parsed, { signal: AbortSignal.timeout(90000), redirect: 'error' });
  if (!response.ok) throw new Error(`Պաշտոնական ֆայլը ներբեռնել չհաջողվեց (${response.status})։ ${parsed.pathname}`);
  const bytes = Buffer.from(await response.arrayBuffer());
  if ((size != null && bytes.length !== size) || (sha1 && crypto.createHash('sha1').update(bytes).digest('hex') !== sha1)) {
    throw new Error('Ներբեռնված խաղային ֆայլի ստուգումը չանցավ։');
  }
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.download`;
  await fs.promises.writeFile(temporary, bytes);
  await fs.promises.rm(destination, { force: true });
  await fs.promises.rename(temporary, destination);
}

async function downloadOfficialOptifine(mod, destination, event) {
  try {
    const existing = await fs.promises.readFile(destination);
    if (crypto.createHash('sha256').update(existing).digest('hex').toUpperCase() === mod.sha256) return;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  event?.sender.send('launcher:play-progress', { message: 'Ներբեռնում ենք OptiFine-ը պաշտոնական կայքից…' });
  const landing = 'https://optifine.net/adloadx?f=OptiFine_1.7.10_HD_U_E7.jar';
  const page = await fetch(landing, { redirect: 'error', signal: AbortSignal.timeout(45000) });
  if (!page.ok) throw new Error('OptiFine-ի պաշտոնական էջը հասանելի չէ։');
  const html = await page.text();
  const match = html.match(/href=['"]((?:\/)?downloadx\?f=OptiFine_1\.7\.10_HD_U_E7\.jar&(?:amp;)?x=[a-f0-9]+)['"]/i);
  if (!match) throw new Error('OptiFine-ի ներբեռնման հղումը չի գտնվել։');
  const url = new URL(match[1].replace(/&amp;/g, '&'), landing);
  if (url.origin !== 'https://optifine.net' || url.pathname !== '/downloadx') throw new Error('OptiFine-ի հղումը անվավեր է։');
  const response = await fetch(url, { redirect: 'error', signal: AbortSignal.timeout(90000) });
  if (!response.ok) throw new Error('OptiFine-ը ներբեռնել չհաջողվեց։');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase() !== mod.sha256) throw new Error('OptiFine-ի ստուգումը չանցավ։');
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + '.download';
  await fs.promises.writeFile(temporary, bytes);
  await fs.promises.rm(destination, { force: true });
  await fs.promises.rename(temporary, destination);
}

async function downloadPinnedClientMod(mod, destination, event) {
  if (mod.officialOptifine) return downloadOfficialOptifine(mod, destination, event);
  if (mod.bundledFile) {
    const bundledPath = path.join(__dirname, 'assets', mod.bundledFile);
    const bytes = await fs.promises.readFile(bundledPath);
    if (crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase() !== mod.sha256) {
      throw new Error(`Ներառված մոդի ստուգումը չանցավ՝ ${mod.name}։`);
    }
    try {
      const existing = await fs.promises.readFile(destination);
      if (crypto.createHash('sha256').update(existing).digest('hex').toUpperCase() === mod.sha256) return;
    } catch (error) { if (error.code !== 'ENOENT') throw error; }
    event?.sender.send('launcher:play-progress', { message: `Տեղադրում ենք ներառված մոդը՝ ${mod.name}…` });
    await fs.promises.mkdir(path.dirname(destination), { recursive: true });
    const temporary = `${destination}.download`;
    await fs.promises.writeFile(temporary, bytes);
    await fs.promises.rm(destination, { force: true });
    await fs.promises.rename(temporary, destination);
    return;
  }
  const url = new URL(mod.url);
  const isGithubRelease = url.hostname === 'github.com' && url.pathname.includes('/releases/download/');
  const isGithubModArchive = url.hostname === 'media.githubusercontent.com'
    && url.pathname.startsWith('/media/JasonMcRay/InfiTech-1.7/master/mods/1.7.10/');
  const isCurseForgeFile = url.hostname === 'www.curseforge.com' && /^\/api\/v1\/mods\/\d+\/files\/\d+\/download$/.test(url.pathname);
  const isForgeCdnFile = url.hostname === 'edge.forgecdn.net' && /^\/files\/\d+\/\d+\/[^/]+\.(?:jar|litemod)$/i.test(url.pathname);
  const isModrinthAsjCore = url.origin === 'https://cdn.modrinth.com' && url.pathname === '/data/ZOxCC8DJ/versions/Q6zjwngG/1.7.10-ASJCore-1.7.0.3.jar';
  const isIndustrialCraftForumGraviSuite = url.origin === 'https://forum.industrial-craft.net' && url.pathname === '/core/file-download/8999/';
  const isIndustrialCraftForumPowerUtils = url.origin === 'https://forum.industrial-craft.net' && url.pathname === '/core/file-download/9346/';
  const isMcArchiveFile = url.hostname === 'b2.mcarchive.net'
    && /^\/file\/mcarchive\/[a-f0-9]{64}\/[^/]+\.jar$/i.test(url.pathname);
  if (url.protocol !== 'https:' || (!isGithubRelease && !isGithubModArchive && !isCurseForgeFile && !isForgeCdnFile && !isMcArchiveFile && !isModrinthAsjCore && !isIndustrialCraftForumPowerUtils && !isIndustrialCraftForumGraviSuite)) {
    throw new Error(`Մոդի ներբեռնման հասցեն հաստատված աղբյուրից չէ (${url.hostname})։`);
  }
  try {
    const existing = await fs.promises.readFile(destination);
    if (crypto.createHash('sha256').update(existing).digest('hex').toUpperCase() === mod.sha256) return;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }

  event?.sender.send('launcher:play-progress', { message: `Ստուգում և ներբեռնում ենք մոդը՝ ${mod.name}…` });
  const response = await fetch(url, { signal: AbortSignal.timeout(90000), redirect: 'follow' });
  const finalUrl = new URL(response.url);
  if (!response.ok) throw new Error(`Մոդը չհաջողվեց ներբեռնել (${response.status})՝ ${mod.name}։`);
  const allowedFinalHost = finalUrl.hostname === 'github.com'
    || finalUrl.hostname.endsWith('.githubusercontent.com')
    || finalUrl.hostname === 'edge.forgecdn.net'
    || finalUrl.hostname === 'mediafilez.forgecdn.net'
    || finalUrl.hostname === 'media.forgecdn.net'
    || finalUrl.hostname === 'www.curseforge.com'
    || finalUrl.hostname === 'api.curseforge.com'
    || finalUrl.hostname === 'b2.mcarchive.net'
    || (isModrinthAsjCore && finalUrl.origin === url.origin && finalUrl.pathname === url.pathname)
    || (isIndustrialCraftForumGraviSuite && finalUrl.origin === url.origin && finalUrl.pathname === url.pathname)
    || (isIndustrialCraftForumPowerUtils && finalUrl.origin === url.origin && finalUrl.pathname === url.pathname);
  if (finalUrl.protocol !== 'https:' || !allowedFinalHost) {
    throw new Error(`Մոդի ներբեռնման host-ը հաստատված չէ (${finalUrl.hostname})։`);
  }
  const bytes = Buffer.from(await response.arrayBuffer());
  if (crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase() !== mod.sha256) {
    throw new Error(`Մոդի ստուգումը չանցավ՝ ${mod.name}։`);
  }
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  const temporary = `${destination}.download`;
  await fs.promises.writeFile(temporary, bytes);
  await fs.promises.rm(destination, { force: true });
  await fs.promises.rename(temporary, destination);
}

async function removeMatchingFilesRecursively(directory, pattern) {
  const entries = await fs.promises.readdir(directory, { withFileTypes: true });
  for (const entry of entries) {
    const entryPath = path.join(directory, entry.name);
    if (entry.isDirectory()) {
      await removeMatchingFilesRecursively(entryPath, pattern);
    } else if (entry.isFile() && pattern.test(entry.name)) {
      await fs.promises.rm(entryPath, { force: true });
    }
  }
}

async function copyDirectoryRecursively(source, destination) {
  await fs.promises.mkdir(destination, { recursive: true });
  for (const entry of await fs.promises.readdir(source, { withFileTypes: true })) {
    const sourcePath = path.join(source, entry.name);
    const destinationPath = path.join(destination, entry.name);
    if (entry.isDirectory()) await copyDirectoryRecursively(sourcePath, destinationPath);
    else if (entry.isFile()) await fs.promises.copyFile(sourcePath, destinationPath);
  }
}

async function ensureThaumicBasesEnchantmentConfig(gameDir) {
  const configDirectory = path.join(gameDir, 'config');
  const configPath = path.join(configDirectory, 'Thaumic Bases.cfg');
  const bundledConfigPath = path.join(__dirname, 'assets', 'Thaumic Bases.cfg');
  await fs.promises.mkdir(configDirectory, { recursive: true });

  let config;
  try {
    config = await fs.promises.readFile(configPath, 'utf8');
  } catch (error) {
    if (error.code !== 'ENOENT') throw error;
    await fs.promises.copyFile(bundledConfigPath, configPath);
    return;
  }

  let updated = config;
  const enchantmentIds = { taintedEnchantmentID: 117, vaporisingEnchantmentID: 118 };
  for (const [key, id] of Object.entries(enchantmentIds)) {
    const setting = new RegExp(`^\\s*I:${key}\\s*=.*$`, 'm');
    if (setting.test(updated)) {
      updated = updated.replace(setting, `    I:${key}=${id}`);
    } else if (/^\s*enchantments\s*\{/m.test(updated)) {
      updated = updated.replace(/(^\s*enchantments\s*\{)/m, `$1\n    I:${key}=${id}`);
    } else {
      updated = await fs.promises.readFile(bundledConfigPath, 'utf8');
      break;
    }
  }

  if (updated !== config) {
    const temporaryPath = `${configPath}.${process.pid}.tmp`;
    await fs.promises.writeFile(temporaryPath, updated, 'utf8');
    await fs.promises.rename(temporaryPath, configPath);
  }
}

async function ensureClientModpack(gameDir, event) {
  const modsDirectory = path.join(gameDir, 'mods');
  await fs.promises.mkdir(modsDirectory, { recursive: true });
  // Preserve incompatible older pack files outside the Forge mods directory.
  const incompatiblePackFiles = new Set([
    'GravitationSuite.jar', 'growthcraft-1.7.10-2.7.3-complete.jar',
    'Alfheim-67.jar', 'AppleCore-mc1.7.10-3.1.1.jar', '1.7.10-ASJCore-1.7.0.3.jar'
  ]);
  async function quarantineIncompatibleMods(directory) {
    for (const entry of await fs.promises.readdir(directory, { withFileTypes: true })) {
      const source = path.join(directory, entry.name);
      if (entry.isDirectory()) await quarantineIncompatibleMods(source);
      else if (entry.isFile() && incompatiblePackFiles.has(entry.name)) {
        const disabled = path.join(gameDir, 'mods-disabled', 'thermos-compatibility');
        await fs.promises.mkdir(disabled, { recursive: true });
        await fs.promises.rename(source, path.join(disabled, Date.now() + '-' + entry.name));
      }
    }
  }
  await quarantineIncompatibleMods(modsDirectory);
  // Clean old libraries and the Reika mods that are incompatible with Thermos.
  await removeMatchingFilesRecursively(modsDirectory, /^(CodeChickenCore|CodeChickenLib|ForgeMultipart)-.*\.jar$/i);
  await removeMatchingFilesRecursively(modsDirectory, /^(DragonAPI|RotaryCraft|ReactorCraft)-.*\.jar$/i);
  await removeMatchingFilesRecursively(modsDirectory, /^EventHelper-.*\.jar$/i);
  await removeMatchingFilesRecursively(modsDirectory, /^EverlastingSkins-.*\.jar$/i);
  await removeMatchingFilesRecursively(modsDirectory, /^CoreTweaks-1\.7\.10-0\.3\.3\.2\+nomixin\.jar$/i);
  await removeMatchingFilesRecursively(modsDirectory, /^ARMSpawnerCollector-.*\.jar$/i);
  await removeMatchingFilesRecursively(modsDirectory, /^(?!(?:AW-Avaritia-addon-1\.2\.10|AW-IC2-Mekanisms-1\.1\.16)\.jar$)(?:AW-Avaritia-addon|ARM-Avaritia-Automation|AW-IC2-Mekanisms)-.*\.jar$/i);
  await removeMatchingFilesRecursively(modsDirectory, /^ArmWorldLauncherAuth-.*\.jar$/i);
  for (const name of await fs.promises.readdir(modsDirectory)) {
    if (/^worldedit-forge-mc1\.7\.10-.*\.jar$/i.test(name)) {
      await fs.promises.rm(path.join(modsDirectory, name), { force: true });
    }
    if (/^worldeditcuife.*\.jar$/i.test(name)) {
      await fs.promises.rm(path.join(modsDirectory, name), { force: true });
    }
    if ((name.startsWith('CustomMainMenu-MC1.7.10-') || name.startsWith('AW-CustomMainMenu-')) && name.endsWith('.jar')) {
      await fs.promises.rm(path.join(modsDirectory, name), { force: true });
    }
  }
  for (const mod of CLIENT_MODPACK) {
    await downloadPinnedClientMod(mod, path.join(modsDirectory, mod.name), event);
  }

  // Aroma1997Core reads this setting when Minecraft starts.
  const aromaConfigPath = path.join(gameDir, 'config', 'aroma1997', 'Aroma1997Core.cfg');
  await fs.promises.mkdir(path.dirname(aromaConfigPath), { recursive: true });
  let aromaConfig;
  try { aromaConfig = await fs.promises.readFile(aromaConfigPath, 'utf8'); }
  catch (error) {
    if (error.code !== 'ENOENT') throw error;
    aromaConfig = 'general {\n    B:checkVersion=false\n}\n';
  }
  let updatedAromaConfig = aromaConfig.replace(/(B:checkVersion=)true\b/g, '$1false');
  if (!/B:checkVersion\s*=/.test(updatedAromaConfig)) {
    if (/general\s*\{/.test(updatedAromaConfig)) {
      updatedAromaConfig = updatedAromaConfig.replace(/general\s*\{/, '$&\n    B:checkVersion=false');
    } else {
      updatedAromaConfig += '\n\ngeneral {\n    B:checkVersion=false\n}\n';
    }
  }
  await fs.promises.writeFile(aromaConfigPath, updatedAromaConfig, 'utf8');

const coreTweaksConfigPath = path.join(gameDir, 'config', 'coretweaks.cfg');
  await fs.promises.mkdir(path.dirname(coreTweaksConfigPath), { recursive: true });
  let coreTweaksConfig = '';
  try { coreTweaksConfig = await fs.promises.readFile(coreTweaksConfigPath, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const transformerCacheToggle = /(transformer_cache\s*\{[\s\S]*?S:_enabled=)(?:true|false)/;
  if (transformerCacheToggle.test(coreTweaksConfig)) coreTweaksConfig = coreTweaksConfig.replace(transformerCacheToggle, '$1false');
  else coreTweaksConfig = `${coreTweaksConfig.trimEnd()}\n\ntransformer_cache {\n    S:_enabled=false\n}\n`;
  await fs.promises.writeFile(coreTweaksConfigPath, coreTweaksConfig, 'utf8');

  await ensureQuietNotifications(gameDir);
  await ensureThaumicBasesEnchantmentConfig(gameDir);

  const questThemeSource = path.join(__dirname, 'assets', 'ArmWorldQuestTheme');
  const questThemeDestination = path.join(gameDir, 'config', 'betterquesting', 'resources', 'armworld-quest-theme');
  await copyDirectoryRecursively(questThemeSource, questThemeDestination);
  const questConfigPath = path.join(gameDir, 'config', 'betterquesting.cfg');
  try {
    const questConfig = await fs.promises.readFile(questConfigPath, 'utf8');
    let themedConfig = questConfig;
    if (/^\s*S:Theme=.*$/m.test(questConfig)) {
      themedConfig = questConfig.replace(/^\s*S:Theme=.*$/m, '    S:Theme=armworld:light');
    } else if (/general\s*\{/.test(questConfig)) {
      themedConfig = questConfig.replace(/(general\s*\{)/, '$1\n    S:Theme=armworld:light');
    } else {
      themedConfig = `${questConfig.trimEnd()}\n\ngeneral {\n    S:Theme=armworld:light\n}\n`;
    }
    if (themedConfig !== questConfig) await fs.promises.writeFile(questConfigPath, themedConfig, 'utf8');
  } catch (error) {
    if (error.code === 'ENOENT') {
      await fs.promises.mkdir(path.dirname(questConfigPath), { recursive: true });
      await fs.promises.writeFile(questConfigPath, '# Configuration file\n\ngeneral {\n    I:"Max GUI Height"=-1\n    I:"Max GUI Width"=-1\n    B:"Quest Notices"=true\n    S:Theme=armworld:light\n    B:"Use Quest Bookmark"=true\n}\n', 'utf8');
    } else throw error;
  }

  const apiUrl = await getApiUrl();
  const apiPath = apiUrl.pathname.replace(/\/launcher\/?$/, '').replace(/\/$/, '');
  if (!apiPath || apiPath === apiUrl.pathname.replace(/\/$/, '')) {
    throw new Error('Կայքի API կարգավորումից skin-ի հասցեն կազմել չհաջողվեց։');
  }
  const skinUrl = 'https://artak.taild2a9d6.ts.net/api/skin-by-username.php?nickname={nickname}';
  const config = {
    enableSkin: true,
    enableCape: false,
    enableAnimation: false,
    loadlist: [{ name: 'armworld-account-skins', type: 'direct', priority: 100, skin: skinUrl, model: 'auto' }]
  };
  const configDirectory = path.join(gameDir, 'config');
  await fs.promises.mkdir(configDirectory, { recursive: true });
  const configPath = path.join(configDirectory, 'skinsandcapes.json');
  const temporary = `${configPath}.${process.pid}.tmp`;
  await fs.promises.writeFile(temporary, JSON.stringify(config, null, 2));
  await fs.promises.rename(temporary, configPath);
}

async function removeIncompatibleLoadingScreen(gameDir) {
  await fs.promises.rm(path.join(gameDir, 'mods', 'BetterLoadingScreen-1.3.10.jar'), { force: true });
  await fs.promises.rm(path.join(gameDir, 'config', 'BetterLoadingScreen'), { recursive: true, force: true });
  const packName = 'AW-TechnoMagicRPG-LoadingScreen.zip';
  await fs.promises.rm(path.join(gameDir, 'resourcepacks', packName), { force: true });

  const optionsPath = path.join(gameDir, 'options.txt');
  let options = '';
  try { options = await fs.promises.readFile(optionsPath, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const lines = options ? options.split(/\r?\n/) : [];
  const resourcePackLine = lines.findIndex((line) => line.startsWith('resourcePacks:'));
  if (resourcePackLine >= 0) {
    try {
      const parsed = JSON.parse(lines[resourcePackLine].slice('resourcePacks:'.length));
      const selectedPacks = Array.isArray(parsed)
        ? parsed.filter((entry) => typeof entry === 'string' && entry !== `file/${packName}`)
        : ['vanilla'];
      lines[resourcePackLine] = `resourcePacks:${JSON.stringify(selectedPacks)}`;
      await fs.promises.writeFile(optionsPath, lines.join('\n'), 'utf8');
    } catch (_) {}
  }

  // Disable Forge's separate splash. LiteLoader remains enabled independently.
  const configDirectory = path.join(gameDir, 'config');
  await fs.promises.mkdir(configDirectory, { recursive: true });
  await fs.promises.writeFile(path.join(configDirectory, 'splash.properties'),
    'enabled=false\n', 'utf8');
  // Put the branded splash resource before the verified vanilla client on the
  // classpath. Keep the original Minecraft JAR intact for integrity checks.
  const brandingDirectory = path.join(gameDir, 'armworld-branding');
  const splashDirectory = path.join(brandingDirectory, 'assets', 'minecraft', 'textures', 'gui', 'title');
  await fs.promises.mkdir(splashDirectory, { recursive: true });
  await fs.promises.copyFile(path.join(__dirname, 'assets', 'armworld-loading.png'),
    path.join(splashDirectory, 'mojang.png'));

}

async function ensureNEIOverlayVisible(gameDir) {
  const configPath = path.join(gameDir, 'config', 'NEI', 'client.cfg');
  let config;
  try { config = await fs.promises.readFile(configPath, 'utf8'); }
  catch (error) { if (error.code === 'ENOENT') return; throw error; }
  if (/^inventory\.hidden=/m.test(config)) {
    config = config.replace(/^inventory\.hidden=.*$/m, 'inventory.hidden=false');
  } else {
    config = `inventory.hidden=false\n${config}`;
  }
  await fs.promises.writeFile(configPath, config, 'utf8');
}

async function ensureQuietNotifications(gameDir) {
  const configDir = path.join(gameDir, 'config');
  await fs.promises.mkdir(configDir, { recursive: true });
  const chicken = path.join(configDir, 'CodeChickenCore.cfg');
  let cfg = '';
  try { cfg = await fs.promises.readFile(chicken, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (/checkUpdates\s*=\s*(?:true|false)/.test(cfg)) cfg = cfg.replace(/checkUpdates\s*=\s*(?:true|false)/g, 'checkUpdates=false');
  else cfg += '\ncheckUpdates=false\n';
  await fs.promises.writeFile(chicken, cfg, 'utf8');
  const journeyDir = path.join(gameDir, 'journeymap', 'config', '5.2');
  await fs.promises.mkdir(journeyDir, { recursive: true });
  const journey = path.join(journeyDir, 'journeymap.core.config');
  let core = '';
  try { core = await fs.promises.readFile(journey, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!core.trim()) core = '{\n  "announceMod": false,\n  "checkUpdates": false\n}\n';
  else {
    for (const key of ['announceMod', 'checkUpdates']) {
      const pattern = new RegExp('("' + key + '"\\s*:\\s*)(?:true|false)', 'g');
      core = core.replace(pattern, '$1false');
    }
  }
  await fs.promises.writeFile(journey, core, 'utf8');
}

async function ensureCustomMainMenu(gameDir) {
  const configDirectory = path.join(gameDir, 'config', 'CustomMainMenu');
  await fs.promises.mkdir(configDirectory, { recursive: true });
  await fs.promises.copyFile(
    path.join(__dirname, 'assets', 'armworld-mainmenu.json'),
    path.join(configDirectory, 'mainmenu.json')
  );
  await fs.promises.copyFile(
    path.join(__dirname, 'assets', 'AW-CustomMainMenu-1.7.10-1.9.2.jar'),
    path.join(gameDir, 'mods', 'AW-CustomMainMenu-1.7.10-1.9.2.jar')
  );

  const optionsPath = path.join(gameDir, 'options.txt');
  let options = '';
  try { options = await fs.promises.readFile(optionsPath, 'utf8'); }
  catch (error) { if (error.code !== 'ENOENT') throw error; }
  const lines = options ? options.split(/\r?\n/) : [];
  const resourcePackLine = lines.findIndex((line) => line.startsWith('resourcePacks:'));
  if (resourcePackLine >= 0) {
    let packs = [];
    try {
      const parsed = JSON.parse(lines[resourcePackLine].slice('resourcePacks:'.length));
      if (Array.isArray(parsed)) packs = parsed.filter((entry) => typeof entry === 'string');
    } catch (_) {}
    packs = packs.filter((entry) => entry !== 'file/AW-Menu-Resources.zip' && entry !== 'file/AW-Menu-Resources');
    lines[resourcePackLine] = `resourcePacks:${JSON.stringify(packs)}`;
    await fs.promises.writeFile(optionsPath, lines.join('\n'), 'utf8');
  }
}

async function ensureVanillaFiles(gameDir, event) {
  event?.sender.send('launcher:play-progress', { message: 'Ստուգում ենք Minecraft-ի պաշտոնական տարբերակների ցանկը…' });
  const manifestResponse = await fetch('https://piston-meta.mojang.com/mc/game/version_manifest_v2.json', {
    signal: AbortSignal.timeout(30000), redirect: 'error'
  });
  if (!manifestResponse.ok) throw new Error('Minecraft-ի պաշտոնական տարբերակների ցանկը հասանելի չէ։');
  const manifest = await manifestResponse.json();
  const version = manifest.versions?.find((entry) => entry.id === '1.7.10');
  if (!version || new URL(version.url).hostname !== 'piston-meta.mojang.com') {
    throw new Error('Minecraft 1.7.10-ը չգտնվեց Mojang-ի պաշտոնական ցանկում։');
  }
  const versionResponse = await fetch(version.url, { signal: AbortSignal.timeout(30000), redirect: 'error' });
  if (!versionResponse.ok) throw new Error('Minecraft 1.7.10-ի metadata-ն ներբեռնել չհաջողվեց։');
  const metadata = Buffer.from(await versionResponse.arrayBuffer());
  if (crypto.createHash('sha1').update(metadata).digest('hex') !== version.sha1) {
    throw new Error('Minecraft 1.7.10-ի metadata-ի ստուգումը չանցավ։');
  }
  const details = JSON.parse(metadata.toString('utf8'));
  const versionDir = path.join(gameDir, 'versions', '1.7.10');
  await downloadVerifiedFile(
    version.url,
    path.join(versionDir, '1.7.10.json'),
    version.sha1,
    metadata.length,
    'Ներբեռնում ենք Minecraft 1.7.10-ի metadata-ն…',
    event
  );
  await downloadVerifiedFile(
    details.downloads.client.url,
    path.join(versionDir, '1.7.10.jar'),
    details.downloads.client.sha1,
    details.downloads.client.size,
    'Ներբեռնում ենք Minecraft 1.7.10-ի client-ը…',
    event
  );
}

ipcMain.handle('launcher:game-status', () => readGameStatus());

async function installForgeClient(event, status) {
  if (status.installed) return { action: 'ready', version: status.version };
  const installerUrl = 'https://maven.minecraftforge.net/net/minecraftforge/forge/1.7.10-10.13.4.1614-1.7.10/forge-1.7.10-10.13.4.1614-1.7.10-installer.jar';
  const installerSha1 = 'fccafccf8ad4ce6d9f008e786b48ff53172bf9de';
  const installerPath = path.join(status.gameDir, 'forge-1.7.10-10.13.4.1614-1.7.10-installer.jar');
  let actualSha1 = null;
  if (fs.existsSync(installerPath)) {
    actualSha1 = crypto.createHash('sha1').update(await fs.promises.readFile(installerPath)).digest('hex');
  }
  if (actualSha1 !== installerSha1) {
    event.sender.send('launcher:play-progress', { message: 'Ներբեռնում ենք Forge-ի պաշտոնական տեղադրիչը…' });
    const response = await fetch(installerUrl, { signal: AbortSignal.timeout(60000) });
    if (!response.ok) throw new Error('Forge-ի տեղադրիչը չհաջողվեց ներբեռնել։ Փորձիր ավելի ուշ։');
    const installer = Buffer.from(await response.arrayBuffer());
    if (installer.length > 30 * 1024 * 1024) throw new Error('Ներբեռնված ֆայլի չափը սպասվածից մեծ է։');
    actualSha1 = crypto.createHash('sha1').update(installer).digest('hex');
    if (actualSha1 !== installerSha1) throw new Error('Forge-ի տեղադրիչի ստուգումը չանցավ։ Ֆայլը չեմ գործարկի։');
    await fs.promises.writeFile(installerPath, installer);
  }

  event.sender.send('launcher:play-progress', { message: 'Կարգավորում ենք Forge 1.7.10-ի պրոֆիլը…' });
  const installer = await fs.promises.readFile(installerPath);
  const installProfile = JSON.parse(extractZipEntry(installer, 'install_profile.json').toString('utf8'));
  const versionInfo = installProfile.versionInfo;
  if (versionInfo?.id !== FORGE_VERSION_ID || versionInfo.inheritsFrom !== '1.7.10') {
    throw new Error('Forge-ի տեղադրիչի 1.7.10 տարբերակը սպասվածի հետ չի համընկնում։');
  }
  const versionDirectory = path.join(status.gameDir, 'versions', FORGE_VERSION_ID);
  await fs.promises.mkdir(versionDirectory, { recursive: true });
  await fs.promises.writeFile(path.join(versionDirectory, `${FORGE_VERSION_ID}.json`), JSON.stringify(versionInfo, null, 2));

  const coordinate = String(installProfile.install?.path || '').split(':');
  if (coordinate.length !== 3) throw new Error('Forge-ի տեղադրիչում գրադարանը գտնել չհաջողվեց։');
  const [group, artifact, version] = coordinate;
  const relativeLibraryPath = path.join('libraries', ...group.split('.'), artifact, version, `${artifact}-${version}.jar`);
  const libraryPath = path.join(status.gameDir, relativeLibraryPath);
  const universalJar = extractZipEntry(installer, installProfile.install.filePath);
  await fs.promises.mkdir(path.dirname(libraryPath), { recursive: true });
  await fs.promises.writeFile(libraryPath, universalJar);
  await selectForgeProfile(status.gameDir);
  return { action: 'ready', version: FORGE_VERSION_ID };
}

function extractZipEntry(archive, wantedName) {
  let eocd = -1;
  for (let offset = archive.length - 22; offset >= Math.max(0, archive.length - 65557); offset -= 1) {
    if (archive.readUInt32LE(offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('Ներբեռնված Forge ֆայլի կառուցվածքը սխալ է։');
  const entryCount = archive.readUInt16LE(eocd + 10);
  let cursor = archive.readUInt32LE(eocd + 16);
  for (let index = 0; index < entryCount; index += 1) {
    if (archive.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Forge ֆայլի բովանդակությունը կարդալ չհաջողվեց։');
    const method = archive.readUInt16LE(cursor + 10);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const nameLength = archive.readUInt16LE(cursor + 28);
    const extraLength = archive.readUInt16LE(cursor + 30);
    const commentLength = archive.readUInt16LE(cursor + 32);
    const localOffset = archive.readUInt32LE(cursor + 42);
    const name = archive.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    if (name === wantedName) {
      const localNameLength = archive.readUInt16LE(localOffset + 26);
      const localExtraLength = archive.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = archive.subarray(dataStart, dataStart + compressedSize);
      if (method === 0) return Buffer.from(compressed);
      if (method === 8) return zlib.inflateRawSync(compressed);
      throw new Error('Forge ֆայլի սեղմման ձևաչափը չի աջակցվում։');
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
  throw new Error(`Forge ֆայլում չգտնվեց ${wantedName} տվյալը։`);
}

async function selectForgeProfile(gameDir) {
  const profilesPath = path.join(gameDir, 'launcher_profiles.json');
  let profiles = { profiles: {}, settings: {}, version: 3 };
  try { profiles = { ...profiles, ...JSON.parse(await fs.promises.readFile(profilesPath, 'utf8')) }; }
  catch (error) { if (error.code !== 'ENOENT') throw new Error('Minecraft-ի պրոֆիլների ֆայլը կարդալ չհաջողվեց։'); }
  profiles.profiles = profiles.profiles || {};
  profiles.profiles['ARM WORLD Forge'] = {
    name: 'ARM WORLD Forge',
    type: 'custom',
    lastVersionId: FORGE_VERSION_ID,
    gameDir
  };
  profiles.selectedProfile = 'ARM WORLD Forge';
  const tempPath = `${profilesPath}.tmp`;
  await fs.promises.writeFile(tempPath, JSON.stringify(profiles, null, 2));
  await fs.promises.rename(tempPath, profilesPath);
}

function libraryApplies(library) {
  if (library.clientreq === false || library.rules == null) return library.clientreq !== false;
  let allowed = false;
  for (const rule of library.rules) {
    const osRule = rule.os;
    if (osRule && osRule.name && osRule.name !== 'windows') continue;
    if (osRule?.arch && osRule.arch !== (process.arch === 'x64' ? 'x86_64' : 'x86')) continue;
    if (rule.features && Object.values(rule.features).some(Boolean)) continue;
    allowed = rule.action === 'allow';
  }
  return allowed;
}

function getLibraryArtifact(library) {
  const artifact = library.downloads?.artifact;
  if (artifact?.path && artifact?.url) return artifact;
  if (library.natives && !artifact) return null;
  const coordinate = String(library.name || '').split('@')[0].split(':');
  if (coordinate.length < 3) return null;
  const [group, name, version, classifier] = coordinate;
  const relativePath = path.posix.join(group.replace(/\./g, '/'), name, version, `${name}-${version}${classifier ? `-${classifier}` : ''}.jar`);
  const base = String(library.url || 'https://libraries.minecraft.net/').replace(/\/?$/, '/');
  return { path: relativePath, url: new URL(relativePath, base).toString() };
}

async function ensureLiteLoader(gameDir) {
  const destination = path.join(gameDir, 'libraries', 'com', 'mumfrey', 'liteloader', '1.7.10', 'liteloader-1.7.10.jar');
  const expected = 'A30E91E7ABFCF482FD740893A207E2E00EB6A24D3909BFA2939A13B3C1703B7B';
  try {
    const bytes = await fs.promises.readFile(destination);
    if (crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase() === expected) return destination;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  const response = await fetch('https://bmclapi2.bangbang93.com/maven/com/mumfrey/liteloader/1.7.10/liteloader-1.7.10.jar', {
    redirect: 'error', signal: AbortSignal.timeout(90000)
  });
  if (!response.ok) throw new Error('LiteLoader 1.7.10-ը հասանելի չէ։');
  const bytes = Buffer.from(await response.arrayBuffer());
  if (crypto.createHash('sha256').update(bytes).digest('hex').toUpperCase() !== expected) throw new Error('LiteLoader-ի ստուգումը չանցավ։');
  await fs.promises.mkdir(path.dirname(destination), { recursive: true });
  const temporary = destination + '.download';
  await fs.promises.writeFile(temporary, bytes);
  await fs.promises.rm(destination, { force: true });
  await fs.promises.rename(temporary, destination);
  return destination;
}

async function prepareLibraries(gameDir, vanilla, forge, event) {
  // Forge may intentionally replace a vanilla dependency (for example Guava 15 with 17).
  // Put Forge's libraries first so Java resolves the versions required by Forge.
  const libraries = [...(forge.libraries || []), ...(vanilla.libraries || [])].filter(libraryApplies);
  const nativeDirectory = path.join(gameDir, 'versions', FORGE_VERSION_ID, 'natives');
  await fs.promises.mkdir(nativeDirectory, { recursive: true });
  const artifacts = [];
  const seenPaths = new Set();
  for (const library of libraries) {
    const artifact = getLibraryArtifact(library);
    if (artifact?.path && !seenPaths.has(artifact.path)) {
      seenPaths.add(artifact.path);
      artifacts.push({ ...artifact, native: false });
    }
    const nativeClassifier = library.natives?.windows?.replace('${arch}', process.arch === 'x64' ? '64' : '32');
    const nativeArtifact = nativeClassifier && library.downloads?.classifiers?.[nativeClassifier];
    if (nativeArtifact?.path && !seenPaths.has(nativeArtifact.path)) {
      seenPaths.add(nativeArtifact.path);
      artifacts.push({ ...nativeArtifact, native: true });
    }
  }

  let next = 0;
  let complete = 0;
  const workers = Array.from({ length: Math.min(8, artifacts.length) }, async () => {
    while (next < artifacts.length) {
      const artifact = artifacts[next++];
      const destination = path.join(gameDir, 'libraries', artifact.path);
      await downloadVerifiedFile(artifact.url, destination, artifact.sha1, artifact.size, '', event);
      if (artifact.native) extractNativeJar(await fs.promises.readFile(destination), nativeDirectory);
      complete += 1;
      event.sender.send('launcher:play-progress', { message: `Ստուգում ենք խաղի գրադարանները՝ ${complete}/${artifacts.length}…` });
    }
  });
  await Promise.all(workers);
  const imagineLibrary = path.join(gameDir, 'libraries', 'pw', 'prok', 'KImagine', '0.2.0', 'KImagine-0.2.0.jar');
  const bundledImagine = path.join(__dirname, 'assets', 'KImagine-0.2.0.jar');
  const imagineBytes = await fs.promises.readFile(bundledImagine);
  const imagineHash = '51C3C1C8B7B12914DD0EA4D80F02B7C3ABCD6A288B3D994A3C3BABFD06E61D92';
  if (crypto.createHash('sha256').update(imagineBytes).digest('hex').toUpperCase() !== imagineHash) {
    throw new Error('KImagine գրադարանի ստուգումը չանցավ։');
  }
  let imagineCurrent = false;
  try {
    const current = await fs.promises.readFile(imagineLibrary);
    imagineCurrent = crypto.createHash('sha256').update(current).digest('hex').toUpperCase() === imagineHash;
  } catch (error) { if (error.code !== 'ENOENT') throw error; }
  if (!imagineCurrent) {
    await fs.promises.mkdir(path.dirname(imagineLibrary), { recursive: true });
    const temporary = `${imagineLibrary}.download`;
    await fs.promises.writeFile(temporary, imagineBytes);
    await fs.promises.rm(imagineLibrary, { force: true });
    await fs.promises.rename(temporary, imagineLibrary);
  }
  const liteLoader = await ensureLiteLoader(gameDir);
  return {
    classpath: [...artifacts.filter((artifact) => !artifact.native).map((artifact) => path.join(gameDir, 'libraries', artifact.path)), imagineLibrary, liteLoader],
    nativeDirectory
  };
}

function extractNativeJar(archive, destination) {
  let eocd = -1;
  for (let offset = archive.length - 22; offset >= Math.max(0, archive.length - 65557); offset -= 1) {
    if (archive.readUInt32LE(offset) === 0x06054b50) { eocd = offset; break; }
  }
  if (eocd < 0) throw new Error('Խաղի native գրադարանի կառուցվածքը սխալ է։');
  let cursor = archive.readUInt32LE(eocd + 16);
  const entryCount = archive.readUInt16LE(eocd + 10);
  for (let index = 0; index < entryCount; index += 1) {
    if (archive.readUInt32LE(cursor) !== 0x02014b50) throw new Error('Խաղի native գրադարանը կարդալ չհաջողվեց։');
    const method = archive.readUInt16LE(cursor + 10);
    const compressedSize = archive.readUInt32LE(cursor + 20);
    const nameLength = archive.readUInt16LE(cursor + 28);
    const extraLength = archive.readUInt16LE(cursor + 30);
    const commentLength = archive.readUInt16LE(cursor + 32);
    const localOffset = archive.readUInt32LE(cursor + 42);
    const name = archive.toString('utf8', cursor + 46, cursor + 46 + nameLength);
    if (/\.dll$/i.test(name)) {
      const localNameLength = archive.readUInt16LE(localOffset + 26);
      const localExtraLength = archive.readUInt16LE(localOffset + 28);
      const dataStart = localOffset + 30 + localNameLength + localExtraLength;
      const compressed = archive.subarray(dataStart, dataStart + compressedSize);
      const contents = method === 0 ? Buffer.from(compressed) : method === 8 ? zlib.inflateRawSync(compressed) : null;
      if (!contents) throw new Error('Native գրադարանի սեղմման ձևաչափը չի աջակցվում։');
      const nativePath = path.join(destination, path.basename(name));
      try {
        if (fs.readFileSync(nativePath).equals(contents)) {
          cursor += 46 + nameLength + extraLength + commentLength;
          continue;
        }
      } catch (error) {
        if (error.code !== 'ENOENT') throw error;
      }
      try {
        fs.writeFileSync(nativePath, contents);
      } catch (error) {
        if (error.code === 'EBUSY' || error.code === 'EPERM') {
          throw new Error(`Խաղը պահում է ${path.basename(name)} ֆայլը։ Փակիր Minecraft-ը և փորձիր կրկին։`);
        }
        throw error;
      }
    }
    cursor += 46 + nameLength + extraLength + commentLength;
  }
}

async function prepareAssets(gameDir, vanilla, event) {
  const index = vanilla.assetIndex;
  if (!index?.url || !index.id) throw new Error('Minecraft-ի asset ցանկը բացակայում է։');
  const indexPath = path.join(gameDir, 'assets', 'indexes', `${index.id}.json`);
  let bytes = null;
  try {
    const existing = await fs.promises.readFile(indexPath);
    if (crypto.createHash('sha1').update(existing).digest('hex') === index.sha1) bytes = existing;
  } catch {}
  if (!bytes) {
    const indexUrl = new URL(index.url);
    if (indexUrl.protocol !== 'https:' || !['piston-meta.mojang.com', 'launchermeta.mojang.com'].includes(indexUrl.hostname)) {
      throw new Error('Խաղի asset ցանկի հասցեն պաշտոնական աղբյուրից չէ։');
    }
    const response = await fetch(indexUrl, { signal: AbortSignal.timeout(30000), redirect: 'error' });
    if (!response.ok) throw new Error('Խաղի asset ցանկը ներբեռնել չհաջողվեց։');
    bytes = Buffer.from(await response.arrayBuffer());
    if (crypto.createHash('sha1').update(bytes).digest('hex') !== index.sha1) throw new Error('Խաղի asset ցանկի ստուգումը չանցավ։');
    await fs.promises.mkdir(path.dirname(indexPath), { recursive: true });
    await fs.promises.writeFile(indexPath, bytes);
  }
  const assets = JSON.parse(bytes.toString('utf8'));
  const entries = Object.entries(assets.objects || {});
  let next = 0;
  let complete = 0;
  const workers = Array.from({ length: Math.min(10, entries.length) }, async () => {
    while (next < entries.length) {
      const [name, asset] = entries[next++];
      const hash = asset.hash;
      const url = `https://resources.download.minecraft.net/${hash.slice(0, 2)}/${hash}`;
      await downloadVerifiedFile(url, path.join(gameDir, 'assets', 'objects', hash.slice(0, 2), hash), hash, asset.size, '', event);
      complete += 1;
      if (complete % 50 === 0 || complete === entries.length) {
        event.sender.send('launcher:play-progress', { message: `Ներբեռնում ենք խաղի ռեսուրսները՝ ${complete}/${entries.length}…` });
      }
    }
  });
  await Promise.all(workers);
}

function offlineUuid(username) {
  const bytes = crypto.createHash('md5').update(`OfflinePlayer:${username}`, 'utf8').digest();
  bytes[6] = (bytes[6] & 0x0f) | 0x30;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = bytes.toString('hex');
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function buildGameArguments(version, username, gameDir, assetsDirectory, nativeDirectory, classpath, gameTicket) {
  const separator = process.platform === 'win32' ? ';' : ':';
  const jarPath = path.join(gameDir, 'versions', '1.7.10', '1.7.10.jar');
  const args = ['-Xmx2G', `-Djava.library.path=${nativeDirectory}`, `-Darmworld.launcher.token=${gameTicket || ''}`, '-cp', [path.join(gameDir, 'armworld-branding'), jarPath, ...classpath].join(separator), version.mainClass];
  const replacements = {
    '${auth_player_name}': username,
    '${version_name}': FORGE_VERSION_ID,
    '${game_directory}': gameDir,
    '${assets_root}': path.join(gameDir, 'assets'),
    '${assets_index_name}': version.assets || '1.7.10',
    '${auth_uuid}': offlineUuid(username),
    '${auth_access_token}': '0',
    '${user_type}': 'legacy',
    '${user_properties}': '{}'
  };
  const launchString = String(version.minecraftArguments || '');
  const gameArgs = launchString.match(/(?:[^\s"]+|"[^"]*")+/g)?.map((part) => part.replace(/^"|"$/g, '')) || [];
  if (!gameArgs.includes('com.mumfrey.liteloader.launch.LiteLoaderTweaker')) gameArgs.push('--tweakClass', 'com.mumfrey.liteloader.launch.LiteLoaderTweaker');
  return [...args, ...gameArgs.map((arg) => arg.replace(/\$\{[^}]+\}/g, (key) => {
    if (key === '${assets_root}') return assetsDirectory;
    return replacements[key] ?? '';
  }))];
}

function isArmWorldGameAlreadyRunning(gameDir) {
  if (activeGameProcess && activeGameProcess.exitCode == null && activeGameProcess.signalCode == null) return Promise.resolve(true);
  if (process.platform !== 'win32') return Promise.resolve(false);
  return new Promise((resolve) => {
    const command = `Get-CimInstance Win32_Process -Filter "Name='javaw.exe' OR Name='java.exe'" | ForEach-Object { $_.CommandLine }`;
    execFile('powershell.exe', ['-NoProfile', '-NonInteractive', '-Command', command], {
      windowsHide: true,
      timeout: 8000,
      maxBuffer: 1024 * 1024
    }, (error, stdout = '') => {
      if (error) {
        resolve(false);
        return;
      }
      const targetDirectory = path.resolve(gameDir).toLowerCase();
      resolve(String(stdout).toLowerCase().includes(targetDirectory));
    });
  });
}

async function createLauncherGameTicket(token, username) {
  const apiUrl = await getApiUrl();
  const response = await fetchArmWorldApi(new URL('game-ticket', apiUrl.toString().replace(/\/$/, '') + '/'), {
    method: 'POST',
    redirect: 'error',
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json', Accept: 'application/json' },
    body: '{}',
    signal: AbortSignal.timeout(15000)
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || !/^[a-f0-9]{64}$/.test(data.ticket || '') || String(data.profile?.username || '').toLowerCase() !== String(username).toLowerCase()) {
    throw new Error(data.message || 'Սերվերի մուտքի բանալին ստանալ չհաջողվեց։ Նորից մուտք գործիր լաունչերում։');
  }
  return data.ticket;
}

ipcMain.handle('launcher:play', async (event) => {
  if (!accessToken) throw new Error('Նախ մուտք գործիր ARM WORLD կայքի հաշվով։');
  if (!playerUsername || !/^[A-Za-z0-9_]{3,16}$/.test(playerUsername)) {
    throw new Error('Կայքի օգտանունը Minecraft-ի համար պետք է լինի 3–16 լատինատառ նշան՝ տառեր, թվեր կամ _։');
  }
  const gameDir = getGameDir();
  if (await isArmWorldGameAlreadyRunning(gameDir)) return { action: 'already-running' };
  await ensureVanillaFiles(gameDir, event);
  const status = await readGameStatus();
  if (!status.java8Available) throw new Error('Minecraft 1.7.10-ի համար Java 8-ը հասանելի չէ։');
  if (!status.installed) {
    const installed = await installForgeClient(event, status);
    const updatedStatus = await readGameStatus();
    if (!updatedStatus.installed) throw new Error('Forge 1.7.10-ը չտեղադրվեց ամբողջությամբ։');
    await selectForgeProfile(updatedStatus.gameDir);
    status.version = installed.version;
  } else {
    await selectForgeProfile(status.gameDir);
  }
  const vanillaPath = path.join(gameDir, 'versions', '1.7.10', '1.7.10.json');
  const forgePath = path.join(gameDir, 'versions', FORGE_VERSION_ID, `${FORGE_VERSION_ID}.json`);
  const vanilla = JSON.parse(await fs.promises.readFile(vanillaPath, 'utf8'));
  const forge = JSON.parse(await fs.promises.readFile(forgePath, 'utf8'));
  await ensureClientModpack(gameDir, event);
  await removeIncompatibleLoadingScreen(gameDir);
  await ensureNEIOverlayVisible(gameDir);
  await ensureCustomMainMenu(gameDir);
  await ensureStableOptiFineDefaults(gameDir);
  await prepareAssets(gameDir, vanilla, event);
  const prepared = await prepareLibraries(gameDir, vanilla, forge, event);
  event.sender.send('launcher:play-progress', { message: 'Ստանում ենք մեկանգամյա սերվերի մուտքի բանալին…' });
  const gameTicket = await createLauncherGameTicket(accessToken, playerUsername);
  const args = buildGameArguments(forge, playerUsername, gameDir, path.join(gameDir, 'assets'), prepared.nativeDirectory, prepared.classpath, gameTicket);
  event.sender.send('launcher:play-progress', { message: 'Գործարկում ենք AW-TechnoMagicRPG 1.7.10-ը…' });
  const bridge = await startReconnectBridge({
    getStatus: getLocalServerStatus,
    getTicket: () => createLauncherGameTicket(accessToken, playerUsername)
  });
  activeReconnectBridge = bridge;
  args.unshift(
    `-Darmworld.bridge.url=${bridge.url}`,
    `-Darmworld.bridge.secret=${bridge.secret}`,
    `-Darmworld.server.host=${GAME_SERVER_HOST}`,
    `-Darmworld.server.port=${GAME_SERVER_PORT}`
  );
  const startupLogo = await showGameStartupLogo(gameDir);
  const gameProcess = spawn('javaw', args, {
    cwd: gameDir,
    detached: true,
    stdio: 'ignore',
    windowsHide: false
  });
  startupLogo.watch(gameProcess);
  gameProcess.once('exit', (code) => {
    bridge.close();
    if (activeReconnectBridge === bridge) activeReconnectBridge = null;
    if (activeGameProcess === gameProcess) activeGameProcess = null;
    if (BrowserWindow.getAllWindows().length === 0) app.quit();
    if (code !== 0) event.sender.send('launcher:game-exit', {
      code,
      logPath: path.join(gameDir, 'logs', 'latest.log')
    });
  });
  await new Promise((resolve, reject) => {
    gameProcess.once('error', () => {
      bridge.close();
      activeReconnectBridge = null;
      reject(new Error('Չհաջողվեց գործարկել Minecraft-ը։ Համոզվիր, որ Java 8-ը տեղադրված է։'));
    });
    gameProcess.once('spawn', resolve);
  });
  activeGameProcess = gameProcess;
  if (gameProcess.exitCode != null || gameProcess.signalCode != null) activeGameProcess = null;
  gameProcess.unref();
  const launcherWindow = BrowserWindow.fromWebContents(event.sender);
  if (launcherWindow && !launcherWindow.isDestroyed()) launcherWindow.close();
  return { action: 'game-launch', username: playerUsername };
});

ipcMain.handle('launcher:open-site', async () => {
  await shell.openExternal('https://armworld.shares.zrok.io/');
});

function encodeVarInt(value) {
  const bytes = [];
  do {
    let byte = value & 0x7f;
    value >>>= 7;
    if (value !== 0) byte |= 0x80;
    bytes.push(byte);
  } while (value !== 0);
  return Buffer.from(bytes);
}

function encodeString(value) {
  const content = Buffer.from(value, 'utf8');
  return Buffer.concat([encodeVarInt(content.length), content]);
}

function readVarInt(buffer, offset = 0) {
  let value = 0;
  let position = offset;
  let byte;
  do {
    if (position >= buffer.length || position - offset > 4) return null;
    byte = buffer[position++];
    value |= (byte & 0x7f) << (7 * (position - offset - 1));
  } while (byte & 0x80);
  return { value, next: position };
}

function getLocalServerStatus() {
  return new Promise((resolve) => {
    const connect = (endpoint) => {
    const socket = net.createConnection({ host: endpoint.host, port: endpoint.port });
    let received = Buffer.alloc(0);
    let handshakeSent = false;
    let completed = false;
    const finish = (result) => {
      if (completed) return;
      completed = true;
      socket.destroy();
      resolve(result);
    };

    socket.setTimeout(2500, () => finish({ online: false }));
    socket.on('error', () => finish({ online: false }));
    socket.on('connect', () => {
      const host = encodeString(GAME_SERVER_HOST);
      const handshake = Buffer.concat([
        // Minecraft 1.7.10 uses protocol version 5 for server-list status pings.
        Buffer.from([0x00]), encodeVarInt(5), host,
        Buffer.from([(endpoint.port >> 8) & 0xff, endpoint.port & 0xff]), encodeVarInt(1)
      ]);
      socket.write(Buffer.concat([encodeVarInt(handshake.length), handshake, Buffer.from([0x01, 0x00])]));
      handshakeSent = true;
    });
    socket.on('data', (chunk) => {
      received = Buffer.concat([received, chunk]);
      if (!handshakeSent) return;
      const packetLength = readVarInt(received);
      if (!packetLength || received.length < packetLength.next + packetLength.value) return;
      const packet = received.subarray(packetLength.next, packetLength.next + packetLength.value);
      const packetId = readVarInt(packet);
      if (!packetId || packetId.value !== 0) return finish({ online: false });
      const jsonLength = readVarInt(packet, packetId.next);
      if (!jsonLength || packet.length < jsonLength.next + jsonLength.value) return finish({ online: false });
      try {
        const status = JSON.parse(packet.toString('utf8', jsonLength.next, jsonLength.next + jsonLength.value));
        finish({
          online: true,
          playersOnline: Number(status.players?.online) || 0,
          playersMax: Number(status.players?.max) || 0,
          description: typeof status.description === 'string' ? status.description : status.description?.text || ''
        });
      } catch {
        finish({ online: false });
      }
    });
    };
    dns.resolveSrv(`_minecraft._tcp.${GAME_SERVER_HOST}`).then((records) => {
      records.sort((a, b) => a.priority - b.priority || b.weight - a.weight);
      const record = records.find((entry) => entry.name && entry.port > 0);
      if (!record) throw new Error('No Minecraft SRV record.');
      connect({ host: record.name.replace(/\.$/, ''), port: record.port });
    }).catch(() => connect({ host: GAME_SERVER_HOST, port: GAME_SERVER_PORT }));
  });
}

async function getServerStatus() {
  const getPublicStatus = async () => {
    try {
      const response = await fetch(`https://api.mcsrvstat.us/3/${encodeURIComponent(GAME_SERVER_HOST)}`, {
        cache: 'no-store',
        signal: AbortSignal.timeout(8000)
      });
      if (!response.ok) return { online: false };
      const data = await response.json();
      return {
        online: data.online === true,
        playersOnline: Number(data.players?.online) || 0,
        playersMax: Number(data.players?.max) || 0
      };
    } catch {
      return { online: false };
    }
  };
  try {
    const apiUrl = await getApiUrl();
    const statusUrl = new URL('/api/server-status.php?server=armworld', apiUrl.origin);
    const response = await fetchArmWorldApi(statusUrl, { method: 'GET', cache: 'no-store', signal: AbortSignal.timeout(10000) });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || typeof data.online !== 'boolean') throw new Error('Server status endpoint returned an invalid response.');
    const websiteStatus = {
      online: data.online,
      playersOnline: Number(data.playersOnline) || 0,
      playersMax: Number(data.playersMax) || 0
    };
    if (websiteStatus.online) return websiteStatus;
    // Shared hosting can block outbound Minecraft status pings; check Playit directly from the player’s PC.
    const directStatus = await getLocalServerStatus();
    if (directStatus.online) return directStatus;
    const publicStatus = await getPublicStatus();
    return publicStatus.online ? publicStatus : websiteStatus;
  } catch {
    // Keep a direct TCP check as a fallback when the website status API is temporarily unavailable.
    const directStatus = await getLocalServerStatus();
    if (directStatus.online) return directStatus;
    return getPublicStatus();
  }
}

ipcMain.handle('launcher:server-status', () => getServerStatus());

app.whenReady().then(() => {
  createWindow();
  if (app.isPackaged) setTimeout(() => autoUpdater.checkForUpdates().catch((error) => publishLauncherUpdateStatus(`Թարմացումը ստուգել չհաջողվեց․ ${error.message}`, 'error')), 5000);
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createWindow();
  });
});

app.on('window-all-closed', () => {
  if (!activeReconnectBridge && process.platform !== 'darwin') app.quit();
});


