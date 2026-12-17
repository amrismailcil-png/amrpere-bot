// Amrpere WhatsApp bot (Node 18+). Env: TWILIO_SID, TWILIO_TOKEN, TWILIO_WA_FROM, SYNC_KEY, TZ
const fs = require("fs"), express = require("express"), cron = require("node-cron");
const tw = require("twilio")(process.env.TWILIO_SID, process.env.TWILIO_TOKEN);
const FROM = "whatsapp:" + process.env.TWILIO_WA_FROM, FILE = "tasks.json", STATE = "state.json", HOUR = 3600e3;
const rd = (f, d) => { try { return JSON.parse(fs.readFileSync(f, "utf8")); } catch (e) { return d; } };
const wr = (f, v) => fs.writeFileSync(f, JSON.stringify(v, null, 1));
const send = (to, body) => tw.messages.create({ from: FROM, to: "whatsapp:+" + to, body }).catch(e => console.error("send:", e.message));
const dueTs = t => t.due ? new Date(`${t.due}T${t.tm || "09:00"}:00`).getTime() : null; // uses TZ env
const label = (t, i) => `⚡ ${i + 1}. ${t.kind ? t.kind + " — " : ""}${t.title}${t.ref ? " (" + t.ref + ")" : ""}${t.due ? " 📅 " + t.due + (t.tm ? " " + t.tm : "") : ""}`;
const pad = n => String(n).padStart(2, "0");

cron.schedule("* * * * *", () => {
  const d = rd(FILE, null); if (!d || !d.wa || !d.wa.phone) return;
  const st = rd(STATE, { next: {}, last: null, day: "" }), now = new Date(), ts = now.getTime(), to = d.wa.phone;
  const today = `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
  if (`${pad(now.getHours())}:${pad(now.getMinutes())}` === d.wa.hour && st.day !== today) {
    st.day = today;
    const L = d.tasks.map((t, i) => [t, i]).filter(([t]) => !t.done && t.due && t.due <= today);
    send(to, L.length ? "🌅 مهام النهارده والمتأخرة:\n" + L.map(([t, i]) => label(t, i)).join("\n") : "🌅 مفيش مهام النهارده ✨");
  }
  d.tasks.forEach((t, i) => {
    const due = dueTs(t);
    if (t.done || !due || ts < due || (st.next[t.id] || 0) > ts) return;
    send(to, `${label(t, i)}\nرد بـ «تم ${i + 1}» لما تخلصها، أو «فكرني بعدين». لو مردتش هفكرك كمان ساعة.`);
    st.next[t.id] = ts + HOUR; st.last = t.id;
  });
  wr(STATE, st);
});

const app = express();
app.use(express.urlencoded({ extended: false, limit: "5mb" }));
app.get("/", (q, r) => r.send("Amrpere bot OK ⚡"));

// page to paste the app backup (no file editing needed)
app.get("/sync", (q, r) => r.send(`<meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;max-width:600px;margin:20px auto;padding:0 12px" dir=rtl><h2>Amrpere ⚡ Sync</h2><form method=post><input name=key type=password placeholder="SYNC_KEY" style="width:100%;padding:10px;margin:6px 0"><textarea name=data rows=12 style="width:100%;padding:10px" placeholder="الصق النسخة الاحتياطية من الأبلكيشن هنا"></textarea><button style="padding:12px 20px;margin-top:8px">حفظ</button></form></body>`));
app.post("/sync", (q, r) => {
  if (!process.env.SYNC_KEY || q.body.key !== process.env.SYNC_KEY) return r.status(403).send("❌ SYNC_KEY غلط");
  try {
    const d = JSON.parse(q.body.data);
    if (!Array.isArray(d.tasks)) throw 0;
    wr(FILE, d);
    r.send(`✅ تم الحفظ: ${d.tasks.length} مهمة. الرقم: ${(d.wa && d.wa.phone) || "⚠️ مش مكتوب في الأبلكيشن"}`);
  } catch (e) { r.status(400).send("❌ النص مش نسخة صحيحة من الأبلكيشن"); }
});

// WhatsApp replies
app.post("/wa", (q, r) => {
  const txt = (q.body.Body || "").trim(), d = rd(FILE, { tasks: [] }), st = rd(STATE, { next: {}, last: null });
  let reply, m;
  if ((m = txt.match(/^تم\s*(\d+)?/))) {
    const t = m[1] ? d.tasks[m[1] - 1] : d.tasks.find(x => x.id === st.last);
    if (t) { t.done = true; (t.subs || []).forEach(s => s.d = true); wr(FILE, d); reply = "✅ تمام، اتقفلت: " + t.title; }
    else reply = "مش لاقي المهمة دي";
  } else if (/فكرني\s*بعدين/.test(txt)) {
    if (st.last) { st.next[st.last] = Date.now() + HOUR; wr(STATE, st); }
    reply = "⏰ ماشي، هفكرك كمان ساعة";
  } else reply = "الأوامر: «تم» أو «تم 3» أو «فكرني بعدين»";
  r.type("text/xml").send(`<Response><Message>${reply.replace(/[<&]/g, "")}</Message></Response>`);
});
app.listen(process.env.PORT || 3000);
