package am.armworld.launcherauth;

import cpw.mods.fml.common.eventhandler.SubscribeEvent;
import cpw.mods.fml.common.gameevent.TickEvent;
import java.io.InputStream;
import java.net.HttpURLConnection;
import java.net.URL;
import java.lang.reflect.Field;
import java.lang.reflect.Method;
import java.lang.reflect.Constructor;
import java.util.concurrent.*;

public final class ReconnectController {
    private final ExecutorService worker = Executors.newSingleThreadExecutor(new ThreadFactory() {
        public Thread newThread(Runnable r) { Thread t = new Thread(r, "ARM WORLD reconnect"); t.setDaemon(true); return t; }
    });
    private Future<String> pending;
    private boolean requestingTicket, sawOffline;
    private long onlineSince, nextProbe, nextAttempt, worldSince;
    private int attempts;
    private final String bridge = System.getProperty("armworld.bridge.url", "");
    private final String secret = System.getProperty("armworld.bridge.secret", "");

    private String request(String endpoint) throws Exception {
        if (!bridge.startsWith("http://127.0.0.1:") || secret.length() != 64) return "";
        HttpURLConnection c = (HttpURLConnection)new URL(bridge + endpoint).openConnection();
        c.setConnectTimeout(8000); c.setReadTimeout(12000);
        c.setInstanceFollowRedirects(false);
        c.setRequestProperty("Authorization", "Bearer " + secret);
        if (endpoint.equals("/ticket")) { c.setRequestMethod("POST"); c.setDoOutput(true); c.getOutputStream().close(); }
        try {
            if (c.getResponseCode() != 200) return "";
            InputStream in = c.getInputStream();
            try {
                java.io.ByteArrayOutputStream out = new java.io.ByteArrayOutputStream();
                byte[] buf = new byte[128]; int n;
                while ((n = in.read(buf)) != -1 && out.size() < 1024) out.write(buf, 0, n);
                return new String(out.toByteArray(), "UTF-8").trim();
            } finally { in.close(); }
        } finally { c.disconnect(); }
    }
    private Object field(Object o, String... names) throws Exception {
        for (Class<?> c=o.getClass(); c!=null; c=c.getSuperclass()) for (String name:names) {
            try { Field f=c.getDeclaredField(name); f.setAccessible(true); return f.get(o); }
            catch (NoSuchFieldException ignored) {}
        }
        return null;
    }
    private Object minecraft() throws Exception {
        Class<?> h=Class.forName("cpw.mods.fml.client.FMLClientHandler");
        Object instance=h.getMethod("instance").invoke(null);
        return instance.getClass().getMethod("getClient").invoke(instance);
    }
    private void connect(Object mc, Object screen, String ticket) throws Exception {
        Class<?> gui=Class.forName("net.minecraft.client.gui.GuiScreen");
        Class<?> client=Class.forName("net.minecraft.client.Minecraft");
        Class<?> connecting=Class.forName("net.minecraft.client.multiplayer.GuiConnecting");
        Constructor<?> ctor=connecting.getConstructor(gui, client, String.class, int.class);
        Object target=ctor.newInstance(screen, mc, System.getProperty("armworld.server.host"), Integer.getInteger("armworld.server.port", 11940));
        ClientAuthSender.ticket = ticket;
        for (Method m:mc.getClass().getMethods()) {
            if ((m.getName().equals("displayGuiScreen") || m.getName().equals("func_147108_a")) && m.getParameterTypes().length==1) {
                m.invoke(mc, target); return;
            }
        }
        throw new NoSuchMethodException("displayGuiScreen");
    }
    private void reset() {
        if (pending != null) pending.cancel(true);
        pending=null; requestingTicket=false; sawOffline=false; onlineSince=0; nextAttempt=0; attempts=0; nextProbe=0;
    }
    @SubscribeEvent
    public void tick(TickEvent.ClientTickEvent event) {
        if (event.phase != TickEvent.Phase.END || bridge.length()==0) return;
        long now=System.currentTimeMillis();
        try {
            Object mc=minecraft();
            if (field(mc,"theWorld","field_71441_e") != null) {
                if (worldSince==0) worldSince=now;
                if (now-worldSince > 15000 && (sawOffline || attempts>0)) reset();
                return;
            }
            worldSince=0;
            Object screen=field(mc,"currentScreen","field_71462_r");
            String name=screen==null ? "" : screen.getClass().getName();
            if (name.endsWith("GuiConnecting")) return;
            if (!name.endsWith("GuiDisconnected")) { if (sawOffline || attempts>0) reset(); return; }
            if (pending!=null && pending.isDone()) {
                String result="";
                try { result=pending.get(); } catch (Exception ignored) {}
                pending=null;
                if (requestingTicket) {
                    requestingTicket=false;
                    if (result.matches("[a-f0-9]{64}")) {
                        try { connect(mc,screen,result); } catch (Exception e) { System.err.println("[ARM WORLD] Reconnect failed: "+e.getClass().getSimpleName()); }
                    }
                    return;
                }
                if ("online".equals(result)) {
                    if (sawOffline && onlineSince==0) onlineSince=now;
                } else { sawOffline=true; onlineSince=0; }
            }
            if (attempts>=4 || pending!=null) return;
            if (sawOffline && onlineSince>0 && now-onlineSince>=10000 && now>=nextAttempt) {
                attempts++; nextAttempt=now+30000; requestingTicket=true;
                pending=worker.submit(new Callable<String>() { public String call() throws Exception { return request("/ticket"); } });
            } else if (now>=nextProbe) {
                nextProbe=now+5000;
                pending=worker.submit(new Callable<String>() { public String call() throws Exception { return request("/status"); } });
            }
        } catch (Throwable e) { System.err.println("[ARM WORLD] Reconnect monitor: "+e.getClass().getSimpleName()); reset(); }
    }
}
