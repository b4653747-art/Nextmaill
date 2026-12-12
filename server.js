
const express = require("express");
const path = require("path");

const app = express();
const PORT = process.env.PORT || 3000;

const publicFolder = path.join(__dirname, "public");
console.log("PUBLIC FOLDER:", publicFolder);
console.log("FILES FOUND:", require("fs").readdirSync(publicFolder));
app.use(express.json());
app.use(express.static(publicFolder));

app.get("/", (req, res) => {
  res.sendFile(path.join(publicFolder, "index.html"));
});

app.get("/api/status", (req, res) => {
  res.json({
    name: "NexMail",
    online: true,
    realEmailEnabled: false,
    message: "NexMail is running. External email delivery is not enabled yet."
  });
});

app.listen(PORT, () => {
  console.log(`NexMail running on port ${PORT}`);
});
