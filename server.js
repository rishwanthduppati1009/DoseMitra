// DoseMitra web server: serves the app, sends Web Push reminders, proxies the AI helper.
// Run: npm install && npm start   (HTTPS is required in production; Render/Railway/etc. provide it)
const http = require("http"), fs = require("fs"), path = require("path");
let webpush; try { webpush = require("web-push"); } catch (e) { console.error("Run `npm install` first."); process.exit(1); }
const PORT = process.env.PORT || 8787, DATA = process.env.DATA_DIR || path.join(__dirname, "data"), PUB = path.join(__dirname, "public");
const TICK = +process.env.TICK_MS || 20000, KEY = process.env.ANTHROPIC_API_KEY, MODEL = process.env.MODEL || "claude-sonnet-5-5";
fs.mkdirSync(DATA, { recursive: true });
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(path.join(DATA, f), "utf8")); } catch (e) { return d; } };
let vapid = rd("vapid.json", null);
if (process.env.VAPID_PUBLIC && process.env.VAPID_PRIVATE) vapid = { publicKey: process.env.VAPID_PUBLIC, privateKey: process.env.VAPID_PRIVATE };
if (!vapid) { vapid = webpush.generateVAPIDKeys(); fs.writeFileSync(path.join(DATA, "vapid.json"), JSON.stringify(vapid)); }
webpush.setVapidDetails(process.env.VAPID_SUBJECT || "mailto:admin@example.com", vapid.publicKey, vapid.privateKey);
let subs = rd("subs.json", {}), dirty = false;
setInterval(() => { if (dirty) { dirty = false; fs.writeFile(path.join(DATA, "subs.json"), JSON.stringify(subs), () => {}); } }, 3000);
const str = (v, n) => typeof v === "string" && v.length <= n;
const json = (res, code, o) => { res.writeHead(code, { "Content-Type": "application/json" }); res.end(JSON.stringify(o)); };
const SYSTEM = `You are DoseMitra AI, a medicine-information and app-help assistant. Reply in the user's language (en, te or hi), simply and briefly.
Rules: never diagnose; never prescribe; never give personal doses; never tell anyone to stop or change prescribed medicine; never invent interactions or facts, say "I am not sure" instead; for medical decisions send the user to their doctor or pharmacist. You give general AI-generated explanations, not verified drug data.`;
const routes = {
  "GET /api/vapid": async () => [200, { key: vapid.publicKey }],
  "POST /api/sync": async b => {
    const sub = b.subscription; if (!sub || !str(sub.endpoint, 1000) || !sub.endpoint.startsWith("https://") || !sub.keys) return [400, { error: "bad subscription" }];
    if (!Array.isArray(b.schedule) || b.schedule.length > 600) return [400, { error: "bad schedule" }];
    const old = subs[sub.endpoint], sentBefore = new Set(((old && old.schedule) || []).filter(i => i.sent && !i.snz).map(i => i.key));
    const list = b.schedule.filter(i => str(i.key, 120) && Number.isFinite(i.due) && str(i.title, 200) && str(i.body, 300)).map(i => ({ key: i.key, due: i.due, title: i.title, body: i.body, sent: sentBefore.has(i.key) }));
    const snz = ((old && old.schedule) || []).filter(i => i.snz && !i.sent && i.due > Date.now());
    subs[sub.endpoint] = { subscription: sub, schedule: list.concat(snz), pending: (old && old.pending) || [], updated: Date.now() }; dirty = true;
    return [200, { ok: true, count: list.length }];
  },
  "POST /api/action": async b => {
    const s = subs[b.endpoint]; if (!s || !str(b.key, 120)) return [404, { error: "unknown" }];
    const base = s.schedule.find(i => i.key === b.key);
    if (b.action === "taken") { s.schedule = s.schedule.filter(i => !(i.key === b.key && i.snz)); s.schedule.forEach(i => { if (i.key === b.key) i.sent = true; }); s.pending.push({ key: b.key, action: "taken", at: Date.now() }); }
    else if (b.action === "snooze" && base) { s.schedule.push({ key: b.key, due: Date.now() + 5 * 6e4, title: base.title, body: base.body, sent: false, snz: true }); s.pending.push({ key: b.key, action: "snooze", at: Date.now() }); }
    else return [400, { error: "bad action" }];
    dirty = true; return [200, { ok: true }];
  },
  "POST /api/pending": async b => { const s = subs[b.endpoint]; if (!s) return [200, { items: [] }]; const items = s.pending; s.pending = []; dirty = true; return [200, { items }]; },
  "POST /api/unsubscribe": async b => { delete subs[b.endpoint]; dirty = true; return [200, { ok: true }]; },
  "POST /api/chat": async b => {
    if (!KEY) return [503, { error: "AI not configured" }];
    const msgs = (Array.isArray(b.history) ? b.history : []).slice(-6).map(h => ({ role: h.r === "me" ? "user" : "assistant", content: String(h.t).slice(0, 2000) }));
    msgs.push({ role: "user", content: String(b.message || "").slice(0, 2000) });
    const meds = Array.isArray(b.meds) ? b.meds.slice(0, 40).map(m => String(m).slice(0, 120)) : [];
    const sys = SYSTEM + `\nUser language: ${String(b.lang).slice(0, 5)}.` + (meds.length ? `\nUser's medicine list (shared with consent): ${meds.join("; ")}` : "");
    const r = await fetch("https://api.anthropic.com/v1/messages", { method: "POST", headers: { "content-type": "application/json", "x-api-key": KEY, "anthropic-version": "2023-06-01" }, body: JSON.stringify({ model: MODEL, max_tokens: 600, system: sys, messages: msgs }) });
    const j = await r.json(); if (!r.ok) throw new Error(JSON.stringify(j));
    return [200, { reply: j.content.map(c => c.text || "").join("") }];
  }
};
const MIME = { ".html": "text/html; charset=utf-8", ".js": "text/javascript", ".json": "application/json", ".webmanifest": "application/manifest+json", ".png": "image/png", ".svg": "image/svg+xml" };
http.createServer((req, res) => {
  res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "no-referrer");
  const url = req.url.split("?")[0], h = routes[req.method + " " + url];
  if (h) { let body = ""; req.on("data", c => { body += c; if (body.length > 3e5) req.destroy(); });
    req.on("end", async () => { try { const [c, o] = await h(body ? JSON.parse(body) : {}); json(res, c, o); } catch (e) { console.error(e.message); json(res, 500, { error: "failed" }); } }); return; }
  if (req.method !== "GET") { res.statusCode = 405; return res.end(); }
  let f = path.normalize(path.join(PUB, url === "/" ? "index.html" : url)); if (!f.startsWith(PUB)) { res.statusCode = 403; return res.end(); }
  fs.readFile(f, (e, d) => { if (e) { res.statusCode = 404; return res.end("Not found"); }
    res.writeHead(200, { "Content-Type": MIME[path.extname(f)] || "application/octet-stream", "Cache-Control": f.endsWith("sw.js") ? "no-cache" : "public, max-age=300" }); res.end(d); });
}).listen(PORT, () => console.log("DoseMitra web on :" + PORT));
async function tick() {
  const now = Date.now();
  for (const [ep, s] of Object.entries(subs)) {
    s.schedule = s.schedule.filter(i => now - i.due < 2 * 864e5);
    for (const it of s.schedule) {
      if (it.sent || it.due > now || now - it.due > 30 * 6e4) continue; it.sent = true; dirty = true;
      try { await webpush.sendNotification(s.subscription, JSON.stringify({ key: it.key, title: it.title, body: it.body }), { TTL: 3600, urgency: "high" }); }
      catch (e) { if (e.statusCode === 404 || e.statusCode === 410) { delete subs[ep]; break; } console.error("push failed", e.statusCode || e.message); }
    }
  }
}
setInterval(() => tick().catch(e => console.error(e.message)), TICK);
