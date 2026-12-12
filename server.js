const express = require("express");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

app.use(express.json({ limit: "20kb" }));
app.use(express.static(path.join(__dirname, "public")));

const users = new Map();
const messages = [];
const sessions = new Map();

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function createSession(username, res) {
  const token = crypto.randomBytes(32).toString("hex");
  const signature = crypto.createHmac("sha256", SECRET).update(token).digest("hex");
  sessions.set(token, username);
  res.cookie("nexmail_session", token + "." + signature, {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax",
    maxAge: 7 * 24 * 60 * 60 * 1000
  });
}

function auth(req, res, next) {
  const value = req.headers.cookie || "";
  const cookie = value.split("; ").find(item => item.startsWith("nexmail_session="));
  if (!cookie) return res.status(401).json({ error: "Please sign in." });

  const parts = decodeURIComponent(cookie.split("=")[1]).split(".");
  if (parts.length !== 2) return res.status(401).json({ error: "Please sign in." });

  const [token, signature] = parts;
  const expected = crypto.createHmac("sha256", SECRET).update(token).digest("hex");

  if (signature.length !== expected.length ||
      !crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return res.status(401).json({ error: "Invalid session." });
  }

  const username = sessions.get(token);
  if (!username || !users.has(username)) {
    return res.status(401).json({ error: "Session expired. Sign in again." });
  }

  req.username = username;
  next();
}

app.post("/api/register", (req, res) => {
  const username = String(req.body.username || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!/^[a-z0-9_]{3,20}$/.test(username)) {
    return res.status(400).json({ error: "Username must be 3–20 letters, numbers or underscores." });
  }
  if (password.length < 8 || password.length > 128) {
    return res.status(400).json({ error: "Password must be at least 8 characters." });
  }
  if (users.has(username)) {
    return res.status(409).json({ error: "That username is already taken." });
  }

  const salt = crypto.randomBytes(16).toString("hex");
  users.set(username, {
    username,
    salt,
    passwordHash: hashPassword(password, salt)
  });

  createSession(username, res);
  res.json({ user: { username, email: username + "@nexmail.onrender.com" } });
});

app.post("/api/login", (req, res) => {
  const username = String(req.body.username || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const user = users.get(username);

  if (!user || hashPassword(password, user.salt) !== user.passwordHash) {
    return res.status(401).json({ error: "Incorrect username or password." });
  }

  createSession(username, res);
  res.json({ user: { username, email: username + "@nexmail.onrender.com" } });
});

app.get("/api/me", auth, (req, res) => {
  res.json({
    user: {
      username: req.username,
      email: req.username + "@nexmail.onrender.com"
    }
  });
});

app.post("/api/logout", auth, (req, res) => {
  const value = req.headers.cookie || "";
  const cookie = value.split("; ").find(item => item.startsWith("nexmail_session="));
  if (cookie) {
    const token = decodeURIComponent(cookie.split("=")[1]).split(".")[0];
    sessions.delete(token);
  }
  res.setHeader("Set-Cookie", "nexmail_session=; HttpOnly; Path=/; Max-Age=0; SameSite=Lax");
  res.json({ success: true });
});

app.get("/api/messages", auth, (req, res) => {
  const folder = req.query.folder === "sent" ? "sent" : "inbox";
  const result = messages
    .filter(message => folder === "inbox"
      ? message.recipient === req.username
      : message.sender === req.username)
    .map(message => ({
      from: message.sender,
      to: message.recipient,
      subject: message.subject,
      body: message.body
    }))
    .reverse();

  res.json({ messages: result });
});

app.post("/api/messages", auth, (req, res) => {
  const recipient = String(req.body.recipient || "").trim().toLowerCase();
  const subject = String(req.body.subject || "").trim();
  const body = String(req.body.body || "").trim();

  if (!users.has(recipient)) {
    return res.status(404).json({ error: "Recipient account not found." });
  }
  if (!subject || !body || subject.length > 150 || body.length > 5000) {
    return res.status(400).json({ error: "Please enter a subject and message. Maximum subject 150 characters and message 5000." });
  }

  messages.push({
    sender: req.username,
    recipient,
    subject,
    body,
    createdAt: Date.now()
  });

  res.json({ success: true });
});

app.get("/api/status", (req, res) => {
  res.json({
    name: "NexMail",
    online: true,
    realEmailEnabled: false,
    message: "NexMail demo messaging is running. External email delivery is not enabled."
  });
});

app.get("/", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log("NexMail running on port " + PORT);
});
