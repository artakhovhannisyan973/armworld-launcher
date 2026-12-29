package am.armworld.launcherauth;

import cpw.mods.fml.common.FMLCommonHandler;
import cpw.mods.fml.common.Mod;
import cpw.mods.fml.common.event.FMLInitializationEvent;
import cpw.mods.fml.common.network.NetworkRegistry;
import cpw.mods.fml.common.network.FMLEventChannel;
import cpw.mods.fml.relauncher.Side;
import cpw.mods.fml.relauncher.SideOnly;

@Mod(modid = "ArmWorldLauncherAuth", name = "ARM WORLD Launcher Auth", version = "1.0.2", acceptableRemoteVersions = "*")
public final class ArmWorldLauncherAuth {
    public static final String CHANNEL = "ARMAuth";
    public static FMLEventChannel channel;

    @Mod.EventHandler
    public void initialize(FMLInitializationEvent event) {
        channel = NetworkRegistry.INSTANCE.newEventDrivenChannel(CHANNEL);
        if (FMLCommonHandler.instance().getSide() == Side.CLIENT) registerClient();
    }

    @SideOnly(Side.CLIENT)
    private void registerClient() {
        FMLCommonHandler.instance().bus().register(new ClientAuthSender());
        FMLCommonHandler.instance().bus().register(new ReconnectController());
    }
}
