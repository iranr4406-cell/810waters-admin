const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");

const app = express();
app.set("trust proxy", 1);
app.use(helmet({ crossOriginResourcePolicy: false }));
app.use(express.json({ limit: "32kb" }));
app.use(rateLimit({ windowMs: 60_000, limit: 120, standardHeaders: true, legacyHeaders: false }));

const PORT = process.env.PORT || 3000;
const OWNER_PASSWORD_HASH = process.env.OWNER_PASSWORD_HASH;
const JWT_SECRET = process.env.JWT_SECRET;
const BRIDGE_TOKEN = process.env.BRIDGE_TOKEN;
const ALLOWED_ORIGIN = process.env.ALLOWED_ORIGIN || "https://iranr4406-cell.github.io";
if (!OWNER_PASSWORD_HASH || !JWT_SECRET || !BRIDGE_TOKEN) {
  console.error("Missing OWNER_PASSWORD_HASH, JWT_SECRET, or BRIDGE_TOKEN environment variable.");
  process.exit(1);
}
app.use((req, res, next) => {
  const origin = req.headers.origin;
  if (origin === ALLOWED_ORIGIN) {
    res.setHeader("Access-Control-Allow-Origin", origin);
    res.setHeader("Vary", "Origin");
    res.setHeader("Access-Control-Allow-Headers", "Content-Type, Authorization, X-Bridge-Token");
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, OPTIONS");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

let snapshot = { online: false, players: [], maxPlayers: 0, serverName: "810Waters", lastSeen: 0 };
const queue = [];
const audit = [];
const addAudit = (action, detail) => {
  audit.unshift({ at: new Date().toISOString(), action, detail: String(detail).slice(0, 180) });
  if (audit.length > 100) audit.pop();
};
function requireOwner(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\s+/i, "");
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role !== "OWNER") throw new Error("role");
    req.owner = payload;
    next();
  } catch { res.status(401).json({ error: "Please sign in again." }); }
}
function requireBridge(req, res, next) {
  const supplied = req.headers["x-bridge-token"] || "";
  const a = Buffer.from(supplied), b = Buffer.from(BRIDGE_TOKEN);
  if (a.length !== b.length || !crypto.timingSafeEqual(a, b)) return res.sendStatus(401);
  next();
}
app.post("/api/auth/login", rateLimit({ windowMs: 15 * 60_000, limit: 8 }), async (req, res) => {
  const password = typeof req.body.password === "string" ? req.body.password : "";
  if (password.length > 200 || !await bcrypt.compare(password, OWNER_PASSWORD_HASH)) {
    addAudit("LOGIN_FAILED", "Owner login rejected");
    return res.status(401).json({ error: "Incorrect password." });
  }
  const token = jwt.sign({ role: "OWNER" }, JWT_SECRET, { expiresIn: "8h", issuer: "810waters" });
  addAudit("LOGIN", "Owner signed in");
  res.json({ token, expiresIn: 28800 });
});
app.get("/api/admin/me", requireOwner, (req, res) => res.json({ role: "OWNER" }));
app.get("/api/admin/status", requireOwner, (req, res) => {
  const live = Date.now() - snapshot.lastSeen < 15_000;
  res.json({ ...snapshot, online: live && snapshot.online, connected: live, audit });
});
app.post("/api/admin/action", requireOwner, (req, res) => {
  const { type, player, rank } = req.body || {};
  const allowed = new Set(["disguise", "undisguise", "kick", "ban", "unban", "rank"]);
  if (!allowed.has(type) || (typeof player !== "string") || !/^[A-Za-z0-9_]{1,16}$/.test(player)) {
    return res.status(400).json({ error: "Invalid action or Minecraft username." });
  }
  if (type === "rank" && !["NOOB", "VIP", "VIP+", "VETERAN", "BUGHUNTER", "BOOSTER", "BUILDER", "CHAMPION", "CONTENTCREATOR", "HELPER", "JRADMIN", "ADMIN", "DEV", "OWNER", "FAKEADMIN", "GIVEAWAYWINNER"].includes(rank)) {
    return res.status(400).json({ error: "Unknown rank." });
  }
  const id = crypto.randomUUID();
  queue.push({ id, type, player, rank: rank || "", createdAt: Date.now() });
  addAudit(type.toUpperCase(), player + (rank ? " → " + rank : ""));
  res.json({ accepted: true, id, message: "Action queued. It will run when the bridge is connected." });
});
app.get("/api/bridge/poll", requireBridge, (req, res) => {
  const command = queue.shift() || null;
  res.json({ command });
});
app.post("/api/bridge/heartbeat", requireBridge, (req, res) => {
  const body = req.body || {};
  snapshot = {
    online: !!body.online,
    players: Array.isArray(body.players) ? body.players.slice(0, 200).filter(p => typeof p === "string").map(p => p.slice(0, 16)) : [],
    maxPlayers: Number.isInteger(body.maxPlayers) ? body.maxPlayers : 0,
    serverName: "810Waters",
    lastSeen: Date.now()
  };
  res.json({ ok: true });
});
app.get("/health", (_req, res) => res.json({ ok: true }));
app.listen(PORT, () => console.log("810Waters secure bridge listening on " + PORT));
