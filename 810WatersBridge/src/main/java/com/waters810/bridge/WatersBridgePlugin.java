package com.waters810.bridge;

import com.google.gson.JsonObject;
import com.google.gson.JsonParser;
import org.bukkit.Bukkit;
import org.bukkit.ChatColor;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

import java.net.URI;
import java.net.http.HttpClient;
import java.net.http.HttpRequest;
import java.net.http.HttpResponse;
import java.time.Duration;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.ConcurrentHashMap;

public final class WatersBridgePlugin extends JavaPlugin {
    private final HttpClient client = HttpClient.newBuilder().connectTimeout(Duration.ofSeconds(5)).build();
    private final ConcurrentHashMap<UUID, String> oldDisplay = new ConcurrentHashMap<>();
    private final ConcurrentHashMap<UUID, String> oldList = new ConcurrentHashMap<>();
    private String baseUrl;
    private String bridgeToken;

    @Override public void onEnable() {
        saveDefaultConfig();
        baseUrl = getConfig().getString("backend-url", "").replaceAll("/+$", "");
        bridgeToken = getConfig().getString("bridge-token", "");
        if (baseUrl.isBlank() || bridgeToken.isBlank()
                || baseUrl.contains("YOUR-RENDER-SERVICE") || bridgeToken.contains("PASTE_BRIDGE_TOKEN")) {
            getLogger().warning("Backend not configured. Set backend-url and bridge-token in plugins/810WatersBridge/config.yml. Local disguise commands still work.");
        } else {
            getLogger().info("Backend heartbeat enabled for " + baseUrl);
            Bukkit.getScheduler().runTaskTimerAsynchronously(this, this::syncBackend, 40L, 40L);
        }
        getLogger().info("810WatersBridge enabled.");
    }

    @Override public void onDisable() {
        for (Player p : Bukkit.getOnlinePlayers()) restore(p);
    }

    @Override public boolean onCommand(org.bukkit.command.CommandSender sender, org.bukkit.command.Command command, String label, String[] args) {
        if (!sender.hasPermission("810bridge.use")) { sender.sendMessage(ChatColor.RED + "No permission."); return true; }
        if (args.length == 1 && args[0].equalsIgnoreCase("status")) {
            sender.sendMessage(ChatColor.AQUA + "810WatersBridge " + ChatColor.GREEN + "enabled");
            sender.sendMessage(ChatColor.GRAY + "Online: " + Bukkit.getOnlinePlayers().size() + "/" + Bukkit.getMaxPlayers());
            sender.sendMessage(ChatColor.GRAY + "Backend: " + (baseUrl.isBlank() ? "not configured" : "configured"));
            return true;
        }
        if (args.length >= 1 && args[0].equalsIgnoreCase("disguise")) {
            Player target = args.length > 1 && sender.hasPermission("810bridge.disguise.others") ? Bukkit.getPlayerExact(args[1]) : (sender instanceof Player p ? p : null);
            if (target == null) { sender.sendMessage(ChatColor.RED + "Player not found. Use /810bridge disguise [player]."); return true; }
            disguise(target); sender.sendMessage(ChatColor.GREEN + target.getName() + " now displays as NOOB."); return true;
        }
        if (args.length >= 1 && args[0].equalsIgnoreCase("undisguise")) {
            Player target = args.length > 1 && sender.hasPermission("810bridge.disguise.others") ? Bukkit.getPlayerExact(args[1]) : (sender instanceof Player p ? p : null);
            if (target == null) { sender.sendMessage(ChatColor.RED + "Player not found."); return true; }
            restore(target); sender.sendMessage(ChatColor.GREEN + target.getName() + " display restored."); return true;
        }
        sender.sendMessage(ChatColor.YELLOW + "Usage: /810bridge status|disguise [player]|undisguise [player]");
        return true;
    }

    private void disguise(Player p) {
        oldDisplay.putIfAbsent(p.getUniqueId(), p.getDisplayName());
        oldList.putIfAbsent(p.getUniqueId(), p.getPlayerListName());
        p.setDisplayName(ChatColor.GRAY + "NOOB");
        p.setPlayerListName(ChatColor.GRAY + "NOOB");
    }
    private void restore(Player p) {
        String d = oldDisplay.remove(p.getUniqueId()), l = oldList.remove(p.getUniqueId());
        if (d != null) p.setDisplayName(d);
        if (l != null) p.setPlayerListName(l);
    }

    private void syncBackend() {
        try {
            JsonObject heartbeat = new JsonObject();
            // This heartbeat only runs while the plugin is enabled. Bukkit.getOnlineMode() reports authentication mode, not server availability.
            heartbeat.addProperty("online", true);
            heartbeat.addProperty("maxPlayers", Bukkit.getMaxPlayers());
            com.google.gson.JsonArray players = new com.google.gson.JsonArray();
            for (Player p : Bukkit.getOnlinePlayers()) players.add(p.getName());
            heartbeat.add("players", players);
            post("/api/bridge/heartbeat", heartbeat.toString());
            HttpRequest poll = HttpRequest.newBuilder(URI.create(baseUrl + "/api/bridge/poll"))
                    .timeout(Duration.ofSeconds(8)).header("X-Bridge-Token", bridgeToken).GET().build();
            HttpResponse<String> response = client.send(poll, HttpResponse.BodyHandlers.ofString());
            if (response.statusCode() < 200 || response.statusCode() >= 300) {
                getLogger().warning("Backend poll returned HTTP " + response.statusCode() + ". Check backend URL and bridge token.");
                return;
            }
            JsonObject body = JsonParser.parseString(response.body()).getAsJsonObject();
            if (!body.has("command") || body.get("command").isJsonNull()) return;
            JsonObject c = body.getAsJsonObject("command");
            String type = c.get("type").getAsString();
            String name = c.get("player").getAsString();
            String rank = c.has("rank") ? c.get("rank").getAsString() : "";
            Bukkit.getScheduler().runTask(this, () -> executeAction(type, name, rank));
        } catch (Exception e) {
            getLogger().warning("Backend sync failed: " + e.getClass().getSimpleName() + ": " + e.getMessage());
        }
    }
    private void post(String path, String json) throws Exception {
        HttpRequest req = HttpRequest.newBuilder(URI.create(baseUrl + path)).timeout(Duration.ofSeconds(8))
                .header("Content-Type", "application/json").header("X-Bridge-Token", bridgeToken)
                .POST(HttpRequest.BodyPublishers.ofString(json)).build();
        HttpResponse<Void> response = client.send(req, HttpResponse.BodyHandlers.discarding());
        if (response.statusCode() < 200 || response.statusCode() >= 300) {
            throw new IllegalStateException("Heartbeat returned HTTP " + response.statusCode() + ". Check backend URL and bridge token.");
        }
    }
    private void executeAction(String type, String name, String rank) {
        Player p = Bukkit.getPlayerExact(name);
        switch (type) {
            case "disguise" -> { if (p != null) disguise(p); }
            case "undisguise" -> { if (p != null) restore(p); }
            case "kick" -> { if (p != null) p.kickPlayer("Kicked by server staff."); }
            case "ban" -> Bukkit.dispatchCommand(Bukkit.getConsoleSender(), "ban " + name + " Banned by server staff");
            case "unban" -> Bukkit.dispatchCommand(Bukkit.getConsoleSender(), "pardon " + name);
            case "rank" -> {
                if (List.of("NOOB", "VIP", "VIP+", "VETERAN", "BUGHUNTER", "BOOSTER", "BUILDER", "CHAMPION", "CONTENTCREATOR", "HELPER", "JRADMIN", "ADMIN", "DEV", "OWNER", "FAKEADMIN", "GIVEAWAYWINNER").contains(rank)) {
                    String group = rank.equals("VIP+") ? "vipplus" : rank.toLowerCase();
                    Bukkit.dispatchCommand(Bukkit.getConsoleSender(), "lp user " + name + " parent add " + group);
                }
            }
        }
    }
}