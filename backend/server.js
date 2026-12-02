const express = require("express");
const helmet = require("helmet");
const rateLimit = require("express-rate-limit");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");
const crypto = require("crypto");
const fs = require("fs");
const path = require("path");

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
    res.setHeader("Access-Control-Allow-Methods", "GET, POST, PATCH, OPTIONS");
  }
  if (req.method === "OPTIONS") return res.sendStatus(204);
  next();
});

let snapshot = { online: false, players: [], maxPlayers: 0, serverName: "810Waters", lastSeen: 0 };
const queue = [];
const audit = [];
const dataDir = process.env.ADMIN_DATA_DIR || path.join(__dirname, "data");
const pinsFile = path.join(dataDir, "admin-pins.json");
let pinAccounts = [];
try { fs.mkdirSync(dataDir, { recursive: true }); if (fs.existsSync(pinsFile)) pinAccounts = JSON.parse(fs.readFileSync(pinsFile, "utf8")); } catch (e) { console.error("Could not load admin PIN store:", e.message); }
function savePins() { fs.mkdirSync(dataDir, { recursive: true }); fs.writeFileSync(pinsFile, JSON.stringify(pinAccounts, null, 2), { mode: 0o600 }); }
const staffRoles = new Set(["HELPER", "JRADMIN", "ADMIN", "DEV"]);
function requireAdmin(req, res, next) {
  const token = (req.headers.authorization || "").replace(/^Bearer\\s+/i, "");
  try {
    const payload = jwt.verify(token, JWT_SECRET);
    if (payload.role === "OWNER") { req.owner = payload; req.adminRole = "OWNER"; return next(); }
    const account = pinAccounts.find(a => a.id === payload.uid && a.active);
    if (!account || account.role !== payload.role) throw new Error("revoked");
    req.owner = payload; req.adminRole = account.role; req.adminAccount = account; next();
  } catch { res.status(401).json({ error: "PIN account inactive or session expired. Sign in again." }); }
}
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
app.post("/api/auth/pin-login", rateLimit({ windowMs: 15 * 60_000, limit: 8 }), async (req, res) => {
  const username = typeof req.body.username === "string" ? req.body.username.trim().toLowerCase() : "";
  const pin = typeof req.body.pin === "string" ? req.body.pin : "";
  const account = pinAccounts.find(a => a.username === username && a.active);
  if (!account || pin.length > 12 || !await bcrypt.compare(pin, account.pinHash)) {
    addAudit("PIN_LOGIN_FAILED", username || "unknown");
    return res.status(401).json({ error: "Incorrect username or PIN." });
  }
  const token = jwt.sign({ role: account.role, uid: account.id }, JWT_SECRET, { expiresIn: "8h", issuer: "810waters" });
  addAudit("PIN_LOGIN", account.username + " (" + account.role + ")");
  res.json({ token, expiresIn: 28800, role: account.role, username: account.username });
});
app.get("/api/admin/pins", requireOwner, (req, res) => res.json({ accounts: pinAccounts.map(({ id, username, role, active, createdAt }) => ({ id, username, role, active, createdAt })) }));
app.post("/api/admin/pins", requireOwner, async (req, res) => {
  const username = typeof req.body.username === "string" ? req.body.username.trim().toLowerCase() : "";
  const pin = typeof req.body.pin === "string" ? req.body.pin : "";
  const role = typeof req.body.role === "string" ? req.body.role.toUpperCase() : "";
  if (!/^[a-z0-9_]{3,16}$/.test(username) || !/^\\d{6,12}$/.test(pin) || !staffRoles.has(role)) return res.status(400).json({ error: "Use a 3–16 character username, a 6–12 digit PIN, and a staff role." });
  if (pinAccounts.some(a => a.username === username)) return res.status(409).json({ error: "That admin username already exists." });
  const account = { id: crypto.randomUUID(), username, role, pinHash: await bcrypt.hash(pin, 12), active: true, createdAt: new Date().toISOString() };
  pinAccounts.push(account); savePins(); addAudit("PIN_CREATED", username + " (" + role + ")");
  res.status(201).json({ ok: true, account: { id: account.id, username, role, active: true } });
});
app.patch("/api/admin/pins/:id", requireOwner, async (req, res) => {
  const account = pinAccounts.find(a => a.id === req.params.id);
  if (!account) return res.status(404).json({ error: "Admin account not found." });
  if (typeof req.body.active === "boolean") account.active = req.body.active;
  if (typeof req.body.pin === "string") {
    if (!/^\\d{6,12}$/.test(req.body.pin)) return res.status(400).json({ error: "PIN must be 6–12 digits." });
    account.pinHash = await bcrypt.hash(req.body.pin, 12);
  }
  if (typeof req.body.role === "string") {
    const role = req.body.role.toUpperCase(); if (!staffRoles.has(role)) return res.status(400).json({ error: "Invalid staff role." }); account.role = role;
  }
  savePins(); addAudit("PIN_UPDATED", account.username + " (" + account.role + ")");
  res.json({ ok: true });
});
app.get("/api/admin/me", requireAdmin, (req, res) => res.json({ role: req.adminRole, username: req.adminAccount?.username || "Owner" }));
app.get("/api/admin/status", requireAdmin, (req, res) => {
  const live = Date.now() - snapshot.lastSeen < 15_000;
  res.json({ ...snapshot, online: live && snapshot.online, connected: live, audit });
});
app.post("/api/admin/action", requireAdmin, (req, res) => {
  const { type, player, rank } = req.body || {};
  const allowed = new Set(["disguise", "undisguise", "kick", "ban", "unban", "rank"]);
  if (!allowed.has(type) || (typeof player !== "string") || !/^[A-Za-z0-9_]{1,16}$/.test(player)) {
    return res.status(400).json({ error: "Invalid action or Minecraft username." });
  }
  if (type === "rank" && !["NOOB", "VIP", "VIP+", "VETERAN", "BUGHUNTER", "BOOSTER", "BUILDER", "CHAMPION", "CONTENTCREATOR", "HELPER", "JRADMIN", "ADMIN", "DEV", "OWNER", "FAKEADMIN", "GIVEAWAYWINNER"].includes(rank)) {
    return res.status(400).json({ error: "Unknown rank." });
  }
  const role = req.adminRole;
  if (role !== "OWNER") {
    const allowedTypes = role === "HELPER" ? ["kick"] : role === "JRADMIN" ? ["kick", "unban", "rank"] : role === "ADMIN" ? ["kick", "ban", "unban", "rank"] : ["kick"];
    if (!allowedTypes.includes(type)) return res.status(403).json({ error: "Your PIN role cannot perform that action." });
    if (type === "rank" && ["ADMIN", "OWNER", "DEV"].includes(rank)) return res.status(403).json({ error: "Your role cannot assign that rank." });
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
