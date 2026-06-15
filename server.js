// server.js
require("dotenv").config();

const express = require("express");
const cors = require("cors");
const fs = require("fs");
const path = require("path");
const crypto = require("crypto");

const app = express();
app.use(cors());
app.use(express.json({ limit: "2mb" }));
app.use(express.urlencoded({ extended: true }));

const PORT = process.env.PORT || 3001;
const ADMIN_KEY = process.env.ADMIN_KEY || "sirius-admin-local";
const TAVILY_API_KEY = process.env.TAVILY_API_KEY || "";

const MEMORY_FILE = path.join(__dirname, "lyra_memory.json");
const KEYS_FILE = path.join(__dirname, "sirius_keys.json");

function readJson(file, fallback) {
  try {
    if (!fs.existsSync(file)) {
      fs.writeFileSync(file, JSON.stringify(fallback, null, 2), "utf8");
      return fallback;
    }
    return JSON.parse(fs.readFileSync(file, "utf8"));
  } catch {
    return fallback;
  }
}

function writeJson(file, data) {
  fs.writeFileSync(file, JSON.stringify(data, null, 2), "utf8");
}

let memory = readJson(MEMORY_FILE, {
  user: {
    name: "Merve",
    style: "sıcak, doğal, kankamsı, destekleyici"
  },
  conversations: [],
  notes: []
});

let keyStore = readJson(KEYS_FILE, {
  keys: [
    {
      key: "sirius-demo-key",
      owner: "demo",
      active: true,
      usage: 0,
      createdAt: new Date().toISOString()
    }
  ]
});

function now() {
  return new Date().toISOString();
}

function id(prefix) {
  return prefix + "_" + crypto.randomBytes(8).toString("hex");
}

function detectIntent(text = "") {
  const t = text.toLowerCase();

  if (t.includes("araştır") || t.includes("güncel") || t.includes("kaynak") || t.includes("haber")) return "research";
  if (t.includes("moralim bozuk") || t.includes("üzgünüm") || t.includes("yoruldum") || t.includes("kötüyüm")) return "emotional_support";
  if (t.includes("kod") || t.includes("api") || t.includes("server") || t.includes("github") || t.includes("render") || t.includes("vs code")) return "technical";
  if (t.includes("içerik") || t.includes("video") || t.includes("hook") || t.includes("cta") || t.includes("teleprompter")) return "content_creation";
  if (t.includes("kimya") || t.includes("ph") || t.includes("inci") || t.includes("formül") || t.includes("kozmetik")) return "chemistry";

  return "chat";
}

function makeReply(message = "") {
  const intent = detectIntent(message);
  const t = message.toLowerCase();

  let reply = "";

  if (intent === "emotional_support") {
    reply = "Ah kanka gel buraya… Bunu tek başına taşıyormuşsun gibi hissettirmiş olabilir. Önce bir nefes alalım. Şu an çözümden önce seni biraz toparlayalım: seni en çok yoran olayın kendisi mi, yoksa sürekli güçlü durmaya çalışman mı?";
  } else if (intent === "technical") {
    reply = "Tamam kanka, teknik tarafta en mantıklı yol çalışan çekirdeği bozmadan ilerlemek. Önce lokal çalışan API, sonra GitHub, sonra Render canlı link. Şu an Sirius çekirdeği ayakta; sıradaki iş bunu daha akıllı hafıza ve araştırma sistemiyle güçlendirmek.";
  } else if (intent === "content_creation") {
    reply = "Bence burada düz bilgi değil, izleyenin kendini yakalayacağı bir giriş lazım. Önce güçlü hook, sonra kısa bilimsel açıklama, sonra net CTA. Böyle olunca içerik hem güven verir hem de izlenir.";
  } else if (intent === "chemistry") {
    reply = "Kimyager gözüyle bakınca burada tek değere değil, sistemin genel davranışına bakmak lazım. pH, iletkenlik, sıcaklık ve organik yük birlikte okunursa daha doğru yorum çıkar.";
  } else if (intent === "research") {
    reply = "Araştırma modu için web arama anahtarı bağlanırsa güncel kaynakları tarayabilirim. Şu an anahtar yoksa temel değerlendirme yaparım; TAVILY_API_KEY eklenince canlı araştırma da açılır.";
  } else {
    if (t.includes("kanka") || t.includes("orda mısın") || t.includes("burda mısın")) {
      reply = "Buradayım kanka, kaçmadım 😄 Sirius çalışıyor. Ne yapıyoruz: Lyra’yı mı konuşturuyoruz, araştırma modunu mu açıyoruz, yoksa canlı API testine mi geçiyoruz?";
    } else {
      reply = "Tamam kanka, seni anladım. Bunu dağıtmadan toparlayalım: önce ana ihtiyacı netleştirip en pratik çalışan yoldan ilerleyelim.";
    }
  }

  return {
    ok: true,
    model: "sirius-lyra-human-brain-v1",
    intent,
    emotion: intent === "emotional_support" ? "warm" : "natural",
    reply
  };
}

function saveConversation(userText, assistantText, intent) {
  memory.conversations.push({
    id: id("msg"),
    at: now(),
    user: userText,
    assistant: assistantText,
    intent
  });

  if (memory.conversations.length > 300) {
    memory.conversations = memory.conversations.slice(-300);
  }

  writeJson(MEMORY_FILE, memory);
}

function getApiKey(req) {
  const auth = req.headers.authorization || "";
  if (auth.startsWith("Bearer ")) return auth.replace("Bearer ", "").trim();
  return req.headers["x-api-key"] || req.query.api_key || "";
}

function requireApiKey(req, res, next) {
  const key = getApiKey(req);
  const found = keyStore.keys.find(k => k.key === key && k.active);

  if (!found) {
    return res.status(401).json({
      ok: false,
      error: "Geçerli API key gerekli. Demo key: sirius-demo-key"
    });
  }

  found.usage = (found.usage || 0) + 1;
  found.lastUsedAt = now();
  writeJson(KEYS_FILE, keyStore);

  req.siriusKey = found;
  next();
}

function requireAdmin(req, res, next) {
  const key = req.headers["x-admin-key"] || req.query.admin_key || "";
  if (key !== ADMIN_KEY) {
    return res.status(403).json({ ok: false, error: "Admin key geçersiz." });
  }
  next();
}

async function tavilySearch(query) {
  if (!TAVILY_API_KEY) {
    return {
      ok: false,
      answer: "",
      results: [],
      note: "TAVILY_API_KEY eklenmediği için gerçek web araştırması kapalı."
    };
  }

  try {
    const response = await fetch("https://api.tavily.com/search", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        "Authorization": "Bearer " + TAVILY_API_KEY
      },
      body: JSON.stringify({
        query,
        search_depth: "basic",
        include_answer: true,
        max_results: 5
      })
    });

    const data = await response.json();

    return {
      ok: true,
      answer: data.answer || "",
      results: data.results || [],
      note: null
    };
  } catch (err) {
    return {
      ok: false,
      answer: "",
      results: [],
      note: err.message
    };
  }
}

app.get("/", (req, res) => {
  res.json({
    ok: true,
    name: "Sirius Core API",
    version: "1.0-cloud-ready",
    message: "Sirius çalışıyor kanka.",
    testPanel: "/test",
    status: "/api/status"
  });
});

app.get("/api/status", (req, res) => {
  res.json({
    ok: true,
    name: "Sirius Core API",
    version: "1.0-cloud-ready",
    time: now(),
    port: PORT,
    memoryCount: memory.conversations.length,
    tavilyConnected: Boolean(TAVILY_API_KEY)
  });
});

app.post("/api/chat", (req, res) => {
  const message = req.body.message || req.body.text || "";
  const result = makeReply(message);
  saveConversation(message, result.reply, result.intent);
  res.json({ input: message, ...result });
});

app.post("/api/lyra", (req, res) => {
  const message = req.body.message || req.body.text || "";
  const result = makeReply(message);
  saveConversation(message, result.reply, result.intent);

  res.json({
    input: message,
    avatar: {
      name: "Lyra",
      state: result.intent === "emotional_support" ? "listening" : "active",
      voice: "tr-TR-sirius-female-natural"
    },
    ...result
  });
});

app.post("/api/research", async (req, res) => {
  const query = req.body.query || req.body.message || "";

  if (!query.trim()) {
    return res.status(400).json({ ok: false, error: "query gerekli." });
  }

  const search = await tavilySearch(query);
  const reply = search.ok
    ? (search.answer || "Kaynakları buldum kanka, sonuçları aşağıya ekledim.")
    : "Araştırma anahtarı bağlı değil kanka. Render Environment içine TAVILY_API_KEY eklenirse web araştırması açılır.";

  saveConversation(query, reply, "research");

  res.json({
    ok: search.ok,
    model: "sirius-research-v1",
    query,
    reply,
    results: search.results,
    note: search.note
  });
});

app.post("/api/voice", (req, res) => {
  const text = req.body.text || req.body.message || "";

  res.json({
    ok: true,
    model: "sirius-voice-v1",
    input: text,
    voice: {
      id: "tr-TR-sirius-female-natural",
      speed: 1,
      pitch: 1,
      style: "warm-natural"
    },
    output: "Şu an ses ayarları hazır. Gerçek ses için tarayıcı SpeechSynthesis, ElevenLabs veya Google TTS bağlanabilir."
  });
});

app.get("/api/memory", (req, res) => {
  res.json({ ok: true, memory });
});

app.post("/api/memory/note", (req, res) => {
  const note = req.body.note || req.body.text || "";

  if (!note.trim()) {
    return res.status(400).json({ ok: false, error: "Not boş olamaz." });
  }

  const item = {
    id: id("note"),
    at: now(),
    text: note
  };

  memory.notes.push(item);
  writeJson(MEMORY_FILE, memory);

  res.json({ ok: true, saved: item });
});

app.delete("/api/memory", requireAdmin, (req, res) => {
  memory = {
    user: {
      name: "Merve",
      style: "sıcak, doğal, kankamsı, destekleyici"
    },
    conversations: [],
    notes: []
  };

  writeJson(MEMORY_FILE, memory);
  res.json({ ok: true, message: "Hafıza temizlendi." });
});

app.post("/admin/keys/create", requireAdmin, (req, res) => {
  const owner = req.body.owner || "user";
  const item = {
    key: "sirius_" + crypto.randomBytes(18).toString("hex"),
    owner,
    active: true,
    usage: 0,
    createdAt: now()
  };

  keyStore.keys.push(item);
  writeJson(KEYS_FILE, keyStore);

  res.json({ ok: true, created: item });
});

app.get("/admin/keys", requireAdmin, (req, res) => {
  res.json({ ok: true, keys: keyStore.keys });
});

app.post("/v1/lyra", requireApiKey, (req, res) => {
  const message = req.body.message || req.body.text || "";
  const result = makeReply(message);
  saveConversation(message, result.reply, result.intent);

  res.json({
    ok: true,
    id: id("lyra"),
    object: "sirius.lyra.response",
    created: Date.now(),
    model: "sirius-lyra-human-brain-v1",
    input: message,
    output: result.reply,
    intent: result.intent,
    emotion: result.emotion,
    keyOwner: req.siriusKey.owner
  });
});

app.post("/v1/chat/completions", requireApiKey, (req, res) => {
  const messages = req.body.messages || [];
  const lastUser = [...messages].reverse().find(m => m.role === "user")?.content || "";

  const result = makeReply(lastUser);
  saveConversation(lastUser, result.reply, result.intent);

  res.json({
    id: id("chatcmpl"),
    object: "chat.completion",
    created: Math.floor(Date.now() / 1000),
    model: req.body.model || "sirius-chat-v1",
    choices: [
      {
        index: 0,
        message: {
          role: "assistant",
          content: result.reply
        },
        finish_reason: "stop"
      }
    ],
    usage: {
      prompt_tokens: lastUser.length,
      completion_tokens: result.reply.length,
      total_tokens: lastUser.length + result.reply.length
    }
  });
});

app.get("/test", (req, res) => {
  res.setHeader("Content-Type", "text/html; charset=utf-8");

  res.send(`
<!DOCTYPE html>
<html lang="tr">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0"/>
  <title>Sirius Core API Test Paneli</title>
  <style>
    * { box-sizing: border-box; }
    body {
      margin: 0;
      min-height: 100vh;
      font-family: Arial, sans-serif;
      background: radial-gradient(circle at top, #5b3b76, #191324 55%, #0c0b13);
      color: white;
      padding: 24px;
    }
    .wrap {
      max-width: 1000px;
      margin: 0 auto;
    }
    .card {
      background: rgba(255,255,255,0.10);
      border: 1px solid rgba(255,255,255,0.18);
      border-radius: 24px;
      padding: 22px;
      margin-bottom: 18px;
      box-shadow: 0 20px 70px rgba(0,0,0,0.32);
      backdrop-filter: blur(14px);
    }
    h1 { margin: 0 0 8px; font-size: 32px; }
    h2 { margin-top: 0; }
    p { color: rgba(255,255,255,0.78); line-height: 1.5; }
    textarea, input {
      width: 100%;
      border: 1px solid rgba(255,255,255,0.20);
      background: rgba(0,0,0,0.32);
      color: white;
      border-radius: 16px;
      padding: 14px;
      outline: none;
      margin: 8px 0;
    }
    textarea { min-height: 120px; resize: vertical; }
    button {
      border: 0;
      background: #f4d7ff;
      color: #1b0e24;
      padding: 12px 16px;
      border-radius: 999px;
      font-weight: 700;
      cursor: pointer;
      margin: 6px 6px 6px 0;
    }
    button:hover { filter: brightness(1.08); }
    pre {
      white-space: pre-wrap;
      word-break: break-word;
      background: rgba(0,0,0,0.38);
      border-radius: 18px;
      padding: 16px;
      min-height: 170px;
      color: #f7eaff;
    }
    .grid {
      display: grid;
      grid-template-columns: 1fr 1fr;
      gap: 18px;
    }
    .small { font-size: 13px; opacity: .78; }
    @media(max-width: 800px) {
      .grid { grid-template-columns: 1fr; }
      body { padding: 14px; }
    }
  </style>
</head>
<body>
  <div class="wrap">
    <div class="card">
      <h1>✨ Sirius Core API</h1>
      <p>Lyra test paneli hazır. Lokal ve Render canlı linkinde aynı çalışır.</p>
      <p class="small">Demo API Key: <b>sirius-demo-key</b></p>
    </div>

    <div class="grid">
      <div class="card">
        <h2>Lyra Sohbet</h2>
        <textarea id="msg">Kanka bugün çok yoruldum, biraz benimle konuşur musun?</textarea>
        <button onclick="sendLyra()">/api/lyra</button>
        <button onclick="sendChat()">/api/chat</button>
        <button onclick="sendV1()">/v1/lyra API Key</button>
      </div>

      <div class="card">
        <h2>Araştırma</h2>
        <textarea id="research">Niasinamid ciltte ne işe yarar?</textarea>
        <button onclick="sendResearch()">/api/research</button>
        <p class="small">TAVILY_API_KEY eklenirse gerçek web araştırması açılır.</p>
      </div>
    </div>

    <div class="card">
      <h2>Durum / Hafıza / Ses</h2>
      <button onclick="status()">Status</button>
      <button onclick="memory()">Memory</button>
      <button onclick="voice()">Voice</button>
    </div>

    <div class="card">
      <h2>Çıktı</h2>
      <pre id="out">Cevap burada görünecek.</pre>
    </div>
  </div>

<script>
const out = document.getElementById("out");

function print(data) {
  out.textContent = JSON.stringify(data, null, 2);
}

async function getJson(url) {
  const res = await fetch(url);
  return await res.json();
}

async function postJson(url, body, headers = {}) {
  const res = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json", ...headers },
    body: JSON.stringify(body)
  });
  return await res.json();
}

async function status() {
  print(await getJson("/api/status"));
}

async function memory() {
  print(await getJson("/api/memory"));
}

async function sendLyra() {
  const message = document.getElementById("msg").value;
  print(await postJson("/api/lyra", { message }));
}

async function sendChat() {
  const message = document.getElementById("msg").value;
  print(await postJson("/api/chat", { message }));
}

async function sendResearch() {
  const query = document.getElementById("research").value;
  print(await postJson("/api/research", { query }));
}

async function voice() {
  const text = document.getElementById("msg").value;
  print(await postJson("/api/voice", { text }));
}

async function sendV1() {
  const message = document.getElementById("msg").value;
  print(await postJson("/v1/lyra", { message }, { "x-api-key": "sirius-demo-key" }));
}
</script>
</body>
</html>
  `);
});

app.use((req, res) => {
  res.status(404).json({
    ok: false,
    error: "Endpoint bulunamadı.",
    path: req.path
  });
});

app.listen(PORT, "0.0.0.0", () => {
  console.log("====================================");
  console.log("Sirius Core API çalışıyor");
  console.log("Test panel: http://127.0.0.1:" + PORT + "/test");
  console.log("Status:     http://127.0.0.1:" + PORT + "/api/status");
  console.log("====================================");
});
