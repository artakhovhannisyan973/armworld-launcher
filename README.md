# ARM WORLD Launcher — AW-TechnoMagicRPG 1.7.10

The launcher signs in with the ARM WORLD website account and opens the AW-TechnoMagicRPG 1.7.10 Forge game. Its Play action verifies and downloads the official Minecraft/Forge runtime plus the pinned client-side modpack into `%APPDATA%\.ArmWorld\mods` before launching; mod JARs are downloaded from their official GitHub or CurseForge release URLs and verified by SHA-256.

The synchronized modpack contains Thaumcraft and the Thaumic Tinkerer, Automagy, Thaumic Energistics, Thaumic Bases, DummyCore, Thaumic Dyes, Alchemy Grate, Thaumic Horizons, Forbidden Magic, and Thaumic Exploration addons, plus Baubles, Botania, Blood Magic, IndustrialCraft 2, Applied Energistics 2, Avaritia, Draconic Evolution, MineFactory Reloaded, Immersive Engineering, BetterQuesting, Thermal Foundation/Expansion, CoFH Core, Mantle, Tinkers' Construct, DivineRPG, Forestry, Netherlicious, Twilight Forest, AWSolarPanel, and their required mod dependencies. SkinsAndCapes and UniMixins remain installed for website skins. Mod list, CurseForge IDs, sources, and checksums: `../minecraft-server/downloads/AW-TechnoMagicRPG/modpack-manifest.json`.

Use the new build at `release-thaumic-config-0.2.33/ARM-WORLD-Launcher-0.2.33-setup.exe` from its folder so its companion Electron files remain available. The launcher also applies the server-matched Thaumic Bases enchantment IDs (tainted 117 and vaporising 118) to the client config before starting the game. The game directory is `%APPDATA%\.ArmWorld`.

The Minecraft server is at `25.3.9.105:25565` over Hamachi. This Minecraft 1.7.10 setup uses offline mode; only trusted players should join because offline-name authentication does not verify official Minecraft accounts.

