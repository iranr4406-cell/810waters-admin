package com.810waters.bridge;

import java.util.HashMap;
import java.util.Map;
import java.util.UUID;

import org.bukkit.Bukkit;
import org.bukkit.ChatColor;
import org.bukkit.command.Command;
import org.bukkit.command.CommandSender;
import org.bukkit.entity.Player;
import org.bukkit.plugin.java.JavaPlugin;

public final class WatersBridgePlugin extends JavaPlugin {
    private final Map<UUID, String> originalDisplayNames = new HashMap<>();
    private final Map<UUID, String> originalListNames = new HashMap<>();

    @Override
    public void onEnable() {
        getLogger().info("810WatersBridge enabled. This plugin does not change permissions or account identity.");
    }

    @Override
    public void onDisable() {
        for (Player player : Bukkit.getOnlinePlayers()) {
            restore(player);
        }
    }

    @Override
    public boolean onCommand(CommandSender sender, Command command, String label, String[] args) {
        if (!command.getName().equalsIgnoreCase("810bridge")) return false;
        if (!sender.hasPermission("810bridge.use")) {
            sender.sendMessage(ChatColor.RED + "You do not have permission.");
            return true;
        }

        if (args.length == 1 && args[0].equalsIgnoreCase("status")) {
            sender.sendMessage(ChatColor.AQUA + "810WatersBridge " + ChatColor.GREEN + "enabled");
            sender.sendMessage(ChatColor.GRAY + "Online: " + Bukkit.getOnlinePlayers().size()
                    + "/" + Bukkit.getMaxPlayers());
            sender.sendMessage(ChatColor.GRAY + "Disguise changes display names only; permissions are unchanged.");
            return true;
        }

        if (args.length >= 1 && args[0].equalsIgnoreCase("disguise")) {
            Player target = getTarget(sender, args);
            if (target == null) return true;
            disguise(target);
            sender.sendMessage(ChatColor.GREEN + target.getName() + " now displays as NOOB.");
            return true;
        }

        if (args.length >= 1 && args[0].equalsIgnoreCase("undisguise")) {
            Player target = getTarget(sender, args);
            if (target == null) return true;
            restore(target);
            sender.sendMessage(ChatColor.GREEN + target.getName() + " display name restored.");
            return true;
        }

        sender.sendMessage(ChatColor.YELLOW + "Usage: /810bridge status");
        sender.sendMessage(ChatColor.YELLOW + "Usage: /810bridge disguise [player]");
        sender.sendMessage(ChatColor.YELLOW + "Usage: /810bridge undisguise [player]");
        return true;
    }

    private Player getTarget(CommandSender sender, String[] args) {
        if (args.length == 1) {
            if (sender instanceof Player player) return player;
            sender.sendMessage(ChatColor.RED + "From console, specify a player name.");
            return null;
        }
        if (!sender.hasPermission("810bridge.disguise.others")) {
            sender.sendMessage(ChatColor.RED + "You cannot change another player's display.");
            return null;
        }
        Player target = Bukkit.getPlayerExact(args[1]);
        if (target == null) sender.sendMessage(ChatColor.RED + "That player is not online.");
        return target;
    }

    private void disguise(Player player) {
        originalDisplayNames.putIfAbsent(player.getUniqueId(), player.getDisplayName());
        originalListNames.putIfAbsent(player.getUniqueId(), player.getPlayerListName());
        player.setDisplayName(ChatColor.GRAY + "NOOB");
        player.setPlayerListName(ChatColor.GRAY + "NOOB");
    }

    private void restore(Player player) {
        String display = originalDisplayNames.remove(player.getUniqueId());
        String list = originalListNames.remove(player.getUniqueId());
        if (display != null) player.setDisplayName(display);
        if (list != null) player.setPlayerListName(list);
    }
}
