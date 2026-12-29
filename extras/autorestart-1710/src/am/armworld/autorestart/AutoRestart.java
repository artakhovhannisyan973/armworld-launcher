package am.armworld.autorestart;

import java.io.File;
import java.io.IOException;
import java.text.SimpleDateFormat;
import java.util.Date;
import org.bukkit.Bukkit;
import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.plugin.java.JavaPlugin;
import org.bukkit.scheduler.BukkitTask;

public final class AutoRestart extends JavaPlugin {
    private BukkitTask timer;
    private long deadline;
    private long nextInterval;
    private String lastSchedule;
    private int lastAnnounced = -1;
    private boolean shuttingDown;

    public void onEnable() {
        saveDefaultConfig();
        resetInterval();
        timer = Bukkit.getScheduler().runTaskTimer(this, new Runnable() {
            public void run() { tick(); }
        }, 20L, 20L);
    }
    private void resetInterval() {
        nextInterval = System.currentTimeMillis() + Math.max(60, getConfig().getInt("automatic.interval-seconds", 86400)) * 1000L;
        lastSchedule = "";
    }
    private void tick() {
        long now = System.currentTimeMillis();
        if (deadline == 0) {
            if (getConfig().getBoolean("automatic.enabled", true) && now >= nextInterval) start(getConfig().getInt("countdown-seconds", 60));
            if (deadline == 0 && getConfig().getBoolean("schedule.enabled", false)) {
                String key = new SimpleDateFormat("yyyy-MM-dd HH:mm").format(new Date(now));
                String time = key.substring(11);
                if (!key.equals(lastSchedule) && getConfig().getStringList("schedule.times").contains(time)) {
                    lastSchedule = key;
                    start(getConfig().getInt("countdown-seconds", 60));
                }
            }
        }
        if (deadline == 0) return;
        int seconds = (int)Math.max(0, (deadline - now + 999) / 1000);
        if (seconds == 10 && getConfig().getBoolean("save-before-restart", true)) Bukkit.dispatchCommand(Bukkit.getConsoleSender(), "save-all");
        if (seconds <= 0) {
            if (shuttingDown) return;
            try {
                File dir = new File("plugins/SimpleRestart");
                if (!dir.isDirectory() && !dir.mkdirs()) throw new IOException("Cannot create marker directory");
                File marker = new File(dir, "restart.txt");
                if (!marker.exists() && !marker.createNewFile()) throw new IOException("Cannot create restart marker");
            } catch (IOException e) {
                getLogger().severe("Перезапуск отменён: " + e.getMessage());
                deadline = 0; resetInterval(); return;
            }
            shuttingDown = true;
            Bukkit.broadcastMessage(color("&cСервер перезапускается..."));
            if (getConfig().getBoolean("save-before-restart", true)) Bukkit.dispatchCommand(Bukkit.getConsoleSender(), "save-all");
            Bukkit.shutdown();
            return;
        }
        if (seconds != lastAnnounced && (seconds == 60 || seconds == 30 || seconds == 10 || seconds <= 5)) {
            lastAnnounced = seconds;
            Bukkit.broadcastMessage(color(getConfig().getString("message", "&eПерезапуск через &c{seconds} &eсек.") .replace("{seconds}", String.valueOf(seconds))));
        }
    }
    private String color(String s) { return ChatColor.translateAlternateColorCodes('&', s); }
    private void start(int seconds) { deadline = System.currentTimeMillis() + Math.max(1, Math.min(86400, seconds)) * 1000L; lastAnnounced = -1; }
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        String action = args.length == 0 ? "help" : args[0].toLowerCase(java.util.Locale.ROOT);
        if (action.equals("status")) { if (!sender.hasPermission("autorestart.status")) return denied(sender); sender.sendMessage(deadline == 0 ? "Перезапуск не запущен." : "До перезапуска: " + Math.max(0,(deadline-System.currentTimeMillis()+999)/1000) + " сек."); return true; }
        if (action.equals("restart")) {
            if (!sender.hasPermission("autorestart.restart")) return denied(sender);
            if (deadline != 0) { sender.sendMessage("Обратный отсчёт уже запущен."); return true; }
            int seconds = getConfig().getInt("countdown-seconds", 60);
            try { if (args.length > 1) seconds = Integer.parseInt(args[1]); } catch (NumberFormatException e) { sender.sendMessage("Укажите число секунд."); return true; }
            if (seconds < 1 || seconds > 86400) { sender.sendMessage("Допустимо 1–86400 секунд."); return true; }
            start(seconds); sender.sendMessage("Обратный отсчёт запущен."); return true;
        }
        if (action.equals("cancel")) { if (!sender.hasPermission("autorestart.cancel")) return denied(sender); deadline = 0; resetInterval(); Bukkit.broadcastMessage(color("&aПерезапуск отменён.")); return true; }
        if (action.equals("reload")) { if (!sender.hasPermission("autorestart.reload")) return denied(sender); reloadConfig(); resetInterval(); sender.sendMessage("Конфигурация обновлена."); return true; }
        sender.sendMessage("/autorestart <restart [секунды]|cancel|status|reload|help>"); return true;
    }
    private boolean denied(CommandSender sender) { sender.sendMessage("Недостаточно прав."); return true; }
    public void onDisable() { if (timer != null) timer.cancel(); }
}
