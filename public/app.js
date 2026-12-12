const $ = (id) => document.getElementById(id);

let currentUser = null;
let currentView = "inbox";
let isRegistering = false;

async function api(url, options = {}) {
  const response = await fetch("/api" + url, {
    credentials: "same-origin",
    headers: { "Content-Type": "application/json" },
    ...options
  });
  const data = await response.json();
  if (!response.ok) throw new Error(data.error || "Something went wrong.");
  return data;
}

function showMessage(id, message) {
  $(id).textContent = message;
}

function showAuth() {
  $("auth").hidden = false;
  $("mail").hidden = true;
}

function showMail() {
  $("auth").hidden = true;
  $("mail").hidden = false;
  $("accountName").textContent = currentUser.username;
  $("accountEmail").textContent = currentUser.email || currentUser.username;
  $("avatar").textContent = currentUser.username.charAt(0).toUpperCase();
}

$("loginTab").addEventListener("click", () => {
  isRegistering = false;
  $("authTitle").textContent = "Welcome back";
  $("authSubtitle").textContent = "Sign in to your NexMail account.";
  $("authSubmit").textContent = "Sign in →";
  showMessage("authMessage", "");
});

$("registerTab").addEventListener("click", () => {
  isRegistering = true;
  $("authTitle").textContent = "Create your account";
  $("authSubtitle").textContent = "Join NexMail today.";
  $("authSubmit").textContent = "Create account →";
  showMessage("authMessage", "");
});

$("authForm").addEventListener("submit", async (event) => {
  event.preventDefault();
  const username = $("username").value.trim();
  const password = $("password").value;

  try {
    const result = await api(isRegistering ? "/register" : "/login", {
      method: "POST",
      body: JSON.stringify({ username, password })
    });
    currentUser = result.user;
    showMail();
    await loadMessages();
  } catch (error) {
    showMessage("authMessage", error.message);
  }
});

async function loadMessages() {
  try {
    const result = await api("/messages?folder=" + currentView);
    const messages = result.messages || [];
    const list = $("messageList");
    list.replaceChildren();

    if (messages.length === 0) {
      list.textContent = "Your messages will appear here.";
      return;
    }

    messages.forEach((message) => {
      const card = document.createElement("article");
      const heading = document.createElement("h3");
      const sender = document.createElement("p");
      const body = document.createElement("p");

      heading.textContent = message.subject || "(No subject)";
      sender.textContent = "From: " + (message.from || "Unknown");
      body.textContent = message.body || "";

      card.append(heading, sender, body);
      list.appendChild(card);
    });
  } catch (error) {
    $("messageList").textContent = error.message;
  }
}

$("composeButton").addEventListener("click", () => {
  $("composePanel").hidden = false;
});

$("cancelCompose").addEventListener("click", () => {
  $("composePanel").hidden = true;
});

$("composeForm").addEventListener("submit", async (event) => {
  event.preventDefault();

  try {
    await api("/messages", {
      method: "POST",
      body: JSON.stringify({
        recipient: $("recipient").value.trim(),
        subject: $("subject").value.trim(),
        body: $("body").value.trim()
      })
    });

    showMessage("composeMessage", "Message sent!");
    $("composeForm").reset();
    $("composePanel").hidden = true;
    await loadMessages();
  } catch (error) {
    showMessage("composeMessage", error.message);
  }
});

$("inboxButton").addEventListener("click", async () => {
  currentView = "inbox";
  $("mailTitle").textContent = "Inbox";
  await loadMessages();
});

$("sentButton").addEventListener("click", async () => {
  currentView = "sent";
  $("mailTitle").textContent = "Sent";
  await loadMessages();
});

$("refreshButton").addEventListener("click", loadMessages);

$("logoutButton").addEventListener("click", async () => {
  try {
    await api("/logout", { method: "POST" });
  } catch (error) {
    console.error(error);
  }
  currentUser = null;
  $("authForm").reset();
  showAuth();
});

async function start() {
  try {
    const result = await api("/me");
    currentUser = result.user;
    showMail();
    await loadMessages();
  } catch {
    showAuth();
  }
}

start();
