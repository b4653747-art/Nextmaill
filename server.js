const express = require("express");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
const PORT = process.env.PORT || 3000;
const DATA_FILE = process.env.DATA_FILE || path.join(__dirname, "data.json");
const SESSION_SECRET = process.env.SESSION_SECRET || crypto.randomBytes(32).toString("hex");

app.use(express.json({ limit: "1mb" }));
app.use(express.static(path.join(__dirname, "public")));

function loadData() {
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, "utf8"));
  } catch {
    return { users: [], messages: [], sessions: {} };
  }
}

function saveData(data) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(data, null, 2));
}

function hashPassword(password, salt) {
  return crypto.scryptSync(password, salt, 64).toString("hex");
}

function createSession(userId) {
  const token = crypto.randomBytes(32).toString("hex");
  const signature = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(token)
    .digest("hex");

  const data = loadData();
  data.sessions[token] = userId;
  saveData(data);

  return `${token}.${signature}`;
}

function getUser(req) {
  const cookie = req.headers.cookie || "";
  const match = cookie.match(/nexmail_session=([^;]+)/);

  if (!match) return null;

  const [token, signature] = decodeURIComponent(match[1]).split(".");
  if (!token || !signature) return null;

  const expected = crypto
    .createHmac("sha256", SESSION_SECRET)
    .update(token)
    .digest("hex");

  if (signature.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(Buffer.from(signature), Buffer.from(expected))) {
    return null;
  }

  const data = loadData();
  const userId = data.sessions[token];

  return data.users.find(user => user.id === userId) || null;
}

function requireLogin(req, res, next) {
  const user = getUser(req);

  if (!user) {
    return res.status(401).json({ error: "Please log in first." });
  }

  req.user = user;
  next();
}

app.get("/api/status", (req, res) => {
  res.json({
    name: "NexMail",
    online: true,
    realEmailEnabled: false,
    message: "NexMail is running. External email delivery is not enabled yet."
  });
});

app.post("/api/register", (req, res) => {
  const username = String(req.body.username || "").trim().toLowerCase();
  const password = String(req.body.password || "");

  if (!/^[a-z0-9._-]{3,24}$/.test(username)) {
    return res.status(400).json({
      error: "Username must be 3–24 characters and use letters or numbers."
    });
  }

  if (password.length < 8) {
    return res.status(400).json({
      error: "Password must be at least 8 characters."
    });
  }

  const data = loadData();

  if (data.users.some(user => user.username === username)) {
    return res.status(409).json({ error: "That username is already taken." });
  }

  const salt = crypto.randomBytes(16).toString("hex");
  const user = {
    id: crypto.randomUUID(),
    username,
    email: `${username}@nexmail.local`,
    salt,
    passwordHash: hashPassword(password, salt),
    createdAt: new Date().toISOString()
  };

  data.users.push(user);
  saveData(data);

  const session = createSession(user.id);

  res.setHeader(
    "Set-Cookie",
    `nexmail_session=${encodeURIComponent(session)}; HttpOnly; SameSite=Lax; Path=/; Secure`
  );

  res.json({
    success: true,
    user: { username: user.username, email: user.email }
  });
});

app.post("/api/login", (req, res) => {
  const username = String(req.body.username || "").trim().toLowerCase();
  const password = String(req.body.password || "");
  const data = loadData();

  const user = data.users.find(item => item.username === username);

  if (!user || hashPassword(password, user.salt) !== user.passwordHash) {
    return res.status(401).json({ error: "Incorrect username or password." });
  }

  const session = createSession(user.id);

  res.setHeader(
    "Set-Cookie",
    `nexmail_session=${encodeURIComponent(session)}; HttpOnly; SameSite=Lax; Path=/; Secure`
  );

  res.json({
    success: true,
    user: { username: user.username, email: user.email }
  });
});

app.post("/api/logout", (req, res) => {
  const cookie = req.headers.cookie || "";
  const match = cookie.match(/nexmail_session=([^;]+)/);

  if (match) {
    const [token] = decodeURIComponent(match[1]).split(".");
    const data = loadData();
    delete data.sessions[token];
    saveData(data);
  }

  res.setHeader(
    "Set-Cookie",
    "nexmail_session=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0; Secure"
  );

  res.json({ success: true });
});

app.get("/api/me", requireLogin, (req, res) => {
  res.json({
    user: {
      username: req.user.username,
      email: req.user.email
    }
  });
});

app.get("/api/messages", requireLogin, (req, res) => {
  const data = loadData();

  const messages = data.messages
    .filter(message =>
      message.from === req.user.id || message.to === req.user.id
    )
    .map(message => ({
      id: message.id,
      from: data.users.find(user => user.id === message.from)?.username,
      to: data.users.find(user => user.id === message.to)?.username,
      subject: message.subject,
      body: message.body,
      date: message.date
    }));

  res.json({ messages });
});

app.post("/api/messages", requireLogin, (req, res) => {
  const toUsername = String(req.body.to || "").trim().toLowerCase();
  const subject = String(req.body.subject || "").trim();
  const body = String(req.body.body || "").trim();

  if (!toUsername || !body) {
    return res.status(400).json({ error: "Recipient and message are required." });
  }

  const data = loadData();
  const recipient = data.users.find(user => user.username === toUsername);

  if (!recipient) {
    return res.status(404).json({ error: "Recipient not found." });
  }

  const message = {
    id: crypto.randomUUID(),
    from: req.user.id,
    to: recipient.id,
    subject: subject.slice(0, 150),
    body: body.slice(0, 10000),
    date: new Date().toISOString()
  };

  data.messages.push(message);
  saveData(data);

  res.json({ success: true, message: "Message sent." });
});

app.get("*", (req, res) => {
  res.sendFile(path.join(__dirname, "public", "index.html"));
});

app.listen(PORT, () => {
  console.log(`NexMail running on port ${PORT}`);
});
