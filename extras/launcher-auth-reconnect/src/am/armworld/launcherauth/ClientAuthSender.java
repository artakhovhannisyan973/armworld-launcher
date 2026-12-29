package am.armworld.launcherauth;

import cpw.mods.fml.common.FMLCommonHandler;
import cpw.mods.fml.common.eventhandler.SubscribeEvent;
import cpw.mods.fml.common.gameevent.TickEvent;
import cpw.mods.fml.common.network.FMLNetworkEvent;
import cpw.mods.fml.common.network.internal.FMLProxyPacket;
import io.netty.buffer.ByteBuf;
import io.netty.buffer.Unpooled;
import java.lang.reflect.Field;
import java.nio.charset.Charset;

public final class ClientAuthSender {
    public static volatile String ticket = System.getProperty("armworld.launcher.token", "");
    private boolean sent;

    @SubscribeEvent
    public void onDisconnect(FMLNetworkEvent.ClientDisconnectionFromServerEvent event) {
        sent = false;
    }

    @SubscribeEvent
    public void onClientTick(TickEvent.ClientTickEvent event) {
        if (sent || event.phase != TickEvent.Phase.END) return;
        String token = ticket;
        if (!token.matches("[a-fA-F0-9]{64}")) {
            sent = true;
            System.err.println("[ArmWorldLauncherAuth] Launcher ticket is missing or malformed.");
            return;
        }
        try {
            Object client = Class.forName("cpw.mods.fml.client.FMLClientHandler").getMethod("instance").invoke(null);
            client = client.getClass().getMethod("getClient").invoke(client);
            Object player = getField(client, "thePlayer", "field_71439_g");
            Object world = getField(client, "theWorld", "field_71441_e");
            if (player == null || world == null) return;

            ByteBuf payload = Unpooled.buffer(64);
            payload.writeBytes(token.getBytes(Charset.forName("US-ASCII")));
            FMLProxyPacket packet = new FMLProxyPacket(payload, ArmWorldLauncherAuth.CHANNEL);
            ArmWorldLauncherAuth.channel.sendToServer(packet);
            sent = true;
            System.out.println("[ArmWorldLauncherAuth] Sent launcher ticket to the server.");
        } catch (Throwable error) {
            System.err.println("[ArmWorldLauncherAuth] Could not send launcher ticket: " + error.getClass().getSimpleName() + ".");
        }
    }

    private Object getField(Object target, String... names) throws Exception {
        Class<?> type = target.getClass();
        while (type != null) {
            for (String name : names) {
                try {
                    Field field = type.getDeclaredField(name);
                    field.setAccessible(true);
                    return field.get(target);
                } catch (NoSuchFieldException ignored) { }
            }
            type = type.getSuperclass();
        }
        return null;
    }
}
