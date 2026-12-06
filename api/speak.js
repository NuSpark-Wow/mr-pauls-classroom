// Mr. Paul's voice — ElevenLabs text-to-speech with word timing (for read-along)
// Env: ELEVENLABS_API_KEY (required for the voice; without it the page uses the browser voice)
// Optional: ELEVENLABS_VOICE_ID (Man) and ELEVENLABS_VOICE_ID_WOMAN (Woman) to swap in different voices
// Only Mr. Paul's own words are sent here. No child audio ever reaches this server.

const DEFAULT_MAN = "nzFihrBIvB34imQBuxub";   // Josh - Teacher for Kids
const DEFAULT_WOMAN = "oClOrzqamOXmtcB8iqTj"; // Emma - Bright Kids Educator
const cache = new Map(); // repeat answers don't cost twice (resets when the server sleeps)

module.exports = async (req, res) => {
  if (!(await require("./_lwgate")(req, res, "mr-pauls-classroom"))) return;
  if (!allowedRequest(req)) return blockRequest(res);
  const key = process.env.ELEVENLABS_API_KEY;
  // Health check you can open in a browser: /api/speak  (never shows the key)
  if (req.method === "GET") {
    const out = { api_key_set: !!key, man_voice_id: process.env.ELEVENLABS_VOICE_ID || DEFAULT_MAN, woman_voice_id: process.env.ELEVENLABS_VOICE_ID_WOMAN || DEFAULT_WOMAN };
    if (key) {
      for (const who of ["man", "woman"]) {
        try {
          const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${out[who + "_voice_id"]}?output_format=mp3_22050_32`, {
            method: "POST", headers: { "xi-api-key": key, "content-type": "application/json" },
            body: JSON.stringify({ text: "Hi.", model_id: process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5" })
          });
          out[who] = r.ok ? "working" : `error ${r.status}: ${(await r.text()).slice(0, 200)}`;
        } catch (e) { out[who] = "error: " + e.message; }
      }
    }
    return res.json(out);
  }
  if (req.method !== "POST") return res.status(405).json({ error: "POST only" });
  if (!key) return res.status(501).json({ error: "voice_off" });
  const who = (req.body || {}).voice === "woman" ? "woman" : "man";
  const voice = who === "woman"
    ? (process.env.ELEVENLABS_VOICE_ID_WOMAN || DEFAULT_WOMAN)
    : (process.env.ELEVENLABS_VOICE_ID || DEFAULT_MAN);

  const text = String((req.body || {}).text || "").trim().slice(0, 1500);
  if (!text) return res.status(400).json({ error: "empty" });
  const speed = ({ slow: 0.75, fast: 1.2 })[(req.body || {}).speed] || 1.0;   // Slower, Normal, Faster
  const lang = (req.body || {}).lang === "es" ? "es" : "en";
  const ck = who + "|" + speed + "|" + lang + "|" + text;
  if (cache.has(ck)) return res.json(cache.get(ck));

  try {
    const r = await fetch(`https://api.elevenlabs.io/v1/text-to-speech/${voice}/with-timestamps?output_format=mp3_44100_128`, {
      method: "POST",
      headers: { "xi-api-key": key, "content-type": "application/json" },
      body: JSON.stringify({
        text: speakable(text, lang).out,
        model_id: process.env.ELEVENLABS_MODEL || "eleven_flash_v2_5",
        voice_settings: { stability: 0.65, similarity_boost: 0.8, style: 0.1, speed }
      })
    });
    if (!r.ok) return res.status(502).json({ error: "voice_failed" });
    const d = await r.json();
    const out = { audio: d.audio_base64, alignment: remapAlign(d.alignment || d.normalized_alignment || null, text, lang) };
    if (cache.size > 200) cache.clear();
    cache.set(ck, out);
    return res.json(out);
  } catch (e) {
    return res.status(502).json({ error: "voice_failed" });
  }
};

// ---------- read math and units out loud ----------
// D = m / V -> "D equals m divided by V", 2.7 g/cm³ -> "2.7 grams per cubic centimeter", 20 cm³ -> "20 cubic centimeters",
// 3 x 4 -> "3 times 4", π -> "pie", √ -> "the square root of", ^2 -> "squared". The read-along timing is mapped back to the
// original letters, so the word highlighting on screen still lines up.
const SAY = {
  en: { eq: "equals", approx: "is about", ne: "does not equal", le: "is less than or equal to", ge: "is greater than or equal to", lt: "is less than", gt: "is greater than",
        plus: "plus", minus: "minus", div: "divided by", per: "per", times: "times", pi: "pie", sq: "squared", cu: "cubed", root: "the square root of", pow: "to the power of",
        deg: "degrees", C: "degrees Celsius", F: "degrees Fahrenheit", square: u => "square " + u, cubic: u => "cubic " + u },
  es: { eq: "es igual a", approx: "es aproximadamente", ne: "no es igual a", le: "es menor o igual que", ge: "es mayor o igual que", lt: "es menor que", gt: "es mayor que",
        plus: "más", minus: "menos", div: "dividido entre", per: "por", times: "por", pi: "pi", sq: "al cuadrado", cu: "al cubo", root: "la raíz cuadrada de", pow: "elevado a",
        deg: "grados", C: "grados Celsius", F: "grados Fahrenheit", square: (u, one) => u + (one ? " cuadrado" : " cuadrados"), cubic: (u, one) => u + (one ? " cúbico" : " cúbicos") }
};
const UNITS = {   // [English one, English many, Spanish one, Spanish many, is it a length (so ² = square, ³ = cubic)]
  mg: ["milligram", "milligrams", "miligramo", "miligramos"], kg: ["kilogram", "kilograms", "kilogramo", "kilogramos"], g: ["gram", "grams", "gramo", "gramos"],
  mm: ["millimeter", "millimeters", "milímetro", "milímetros", 1], cm: ["centimeter", "centimeters", "centímetro", "centímetros", 1],
  km: ["kilometer", "kilometers", "kilómetro", "kilómetros", 1], m: ["meter", "meters", "metro", "metros", 1],
  ft: ["foot", "feet", "pie", "pies", 1], yd: ["yard", "yards", "yarda", "yardas", 1], mi: ["mile", "miles", "milla", "millas", 1], in: ["inch", "inches", "pulgada", "pulgadas", 1],
  mL: ["milliliter", "milliliters", "mililitro", "mililitros"], ml: ["milliliter", "milliliters", "mililitro", "mililitros"], L: ["liter", "liters", "litro", "litros"],
  s: ["second", "seconds", "segundo", "segundos"], ms: ["millisecond", "milliseconds", "milisegundo", "milisegundos"], min: ["minute", "minutes", "minuto", "minutos"],
  h: ["hour", "hours", "hora", "horas"], hr: ["hour", "hours", "hora", "horas"], mph: ["mile per hour", "miles per hour", "milla por hora", "millas por hora"],
  N: ["newton", "newtons", "newton", "newtons"], J: ["joule", "joules", "julio", "julios"], kJ: ["kilojoule", "kilojoules", "kilojulio", "kilojulios"],
  W: ["watt", "watts", "vatio", "vatios"], kW: ["kilowatt", "kilowatts", "kilovatio", "kilovatios"], V: ["volt", "volts", "voltio", "voltios"],
  Pa: ["pascal", "pascals", "pascal", "pascales"], kPa: ["kilopascal", "kilopascals", "kilopascal", "kilopascales"], Hz: ["hertz", "hertz", "hercio", "hercios"],
  mol: ["mole", "moles", "mol", "moles"], lb: ["pound", "pounds", "libra", "libras"], lbs: ["pound", "pounds", "libra", "libras"], oz: ["ounce", "ounces", "onza", "onzas"]
};
const UNIT_RE = "(?:" + Object.keys(UNITS).sort((a, b) => b.length - a.length).join("|") + ")";
const POW = "(?:²|³|\\^\\s?[23])";
function unitWords(u, p, many, lang) {
  const d = UNITS[u], es = lang === "es", W = SAY[lang];
  const word = es ? (many ? d[3] : d[2]) : (many ? d[1] : d[0]);
  const n = p ? (/[²2]/.test(p) ? 2 : 3) : 0;
  if (!n) return word;
  if (d[4]) return n === 2 ? W.square(word, !many) : W.cubic(word, !many);
  return word + " " + (n === 2 ? W.sq : W.cu);
}
function speakable(text, lang) {
  lang = lang === "es" ? "es" : "en";
  const W = SAY[lang];
  const opnd = "[\\w)²³]", opndR = "[\\w(√π]";
  const rules = [
    // compound units with no spaces: g/cm³, m/s², km/h, g/mL
    [new RegExp("(?<![\\w/])(" + UNIT_RE + ")(" + POW + ")?/(" + UNIT_RE + ")(" + POW + ")?(?![\\w/&])", "y"),
      (m, before) => unitWords(m[1], m[2], !/(^|[^\d.,])1\s?$/.test(before), lang) + " " + W.per + " " + unitWords(m[3], m[4], false, lang)],
    // a unit right after a number: 20 cm³, 54 g, 9.8 m
    // ("in" is skipped so "5 in the box" stays as is; "s" needs a space so "1990s" stays as is)
    [new RegExp("(?<=\\d\\s?)(" + UNIT_RE + ")(" + POW + ")?(?![\\w/&])", "y"),
      (m, before) => (m[1] === "in" && !m[2]) || (m[1] === "s" && !/\s$/.test(before)) ? null : unitWords(m[1], m[2], !/(^|[^\d.,])1\s?$/.test(before), lang)],
    [/(?<=\d\s?)°\s?C\b/y, () => W.C], [/(?<=\d\s?)°\s?F\b/y, () => W.F], [/°/y, () => " " + W.deg],
    // number^power and letter^power: 10^6, x^2
    [/\^\s?2(?!\d)/y, () => " " + W.sq], [/\^\s?3(?!\d)/y, () => " " + W.cu], [/\^\s?\(?(-?\d+)\)?/y, m => " " + W.pow + " " + m[1]],
    [/≈/y, () => W.approx], [/≠/y, () => W.ne], [/≤/y, () => W.le], [/≥/y, () => W.ge], [/=/y, () => W.eq],
    [new RegExp("(?<=" + opnd + "\\s)<(?=\\s" + opndR + ")", "y"), () => W.lt], [new RegExp("(?<=" + opnd + "\\s)>(?=\\s" + opndR + ")", "y"), () => W.gt],
    [/÷/y, () => W.div], [new RegExp("(?<=" + opnd + "\\s)/(?=\\s" + opndR + ")", "y"), () => W.div],
    [new RegExp("(?<=" + opnd + "\\s?)\\+(?=\\s?" + opndR + ")", "y"), () => W.plus],
    [new RegExp("(?<=(?:\\d|\\b[A-Za-z]|[)²³])\\s)[−–-](?=\\s(?:\\d|[A-Za-z]\\b|\\())", "y"), () => W.minus], [/−/y, () => W.minus],
    // "3 x 4", "C1 x V1" -> times (not "ex")
    [/(?<=(?:\d[\d.,]*\s?(?:cm|mm|km|m|in|ft|yd|inches|feet|meters|units)?|\b[A-Za-z]{1,3}\d+[A-Za-z]?|\))\s*)x(?=\s*(?:\d|\(|[A-Za-z]{1,3}\d))/y, () => W.times],
    [/[×·]/y, () => W.times], [/π/y, () => W.pi], [/²/y, () => " " + W.sq], [/³/y, () => " " + W.cu], [/√/y, () => W.root]
  ];
  let out = "", i = 0;
  const map = new Array(text.length);
  outer: while (i < text.length) {
    for (const [re, say] of rules) {
      re.lastIndex = i;
      const m = re.exec(text);
      if (!m || !m[0]) continue;
      const said = say(m, text.slice(Math.max(0, i - 12), i));
      if (said == null) continue;
      const w = String(said).trim();
      const prev = out.slice(-1), next = text[i + m[0].length] || "";
      const padL = (!prev || /\s|\(/.test(prev)) ? "" : " ";
      const padR = (!next || /[\s.,;:!?)]/.test(next)) ? "" : " ";
      for (let k = 0; k < m[0].length; k++) map[i + k] = out.length + padL.length;
      out += padL + w + padR;
      i += m[0].length;
      continue outer;
    }
    map[i] = out.length; out += text[i]; i++;
  }
  return { out, map };
}

function remapAlign(al, text, lang) {
  const { out, map } = speakable(text, lang);
  if (!al || out === text || !Array.isArray(al.character_start_times_seconds) || al.character_start_times_seconds.length !== out.length) return al;
  const s = al.character_start_times_seconds, e = al.character_end_times_seconds || s;
  return { characters: text.split(""), character_start_times_seconds: map.map(j => s[j]), character_end_times_seconds: map.map(j => e[j]) };
}

// ---------- website lock ----------
// Only answer this tool's own pages and Paul's websites, so nobody else can run the tool on his credits.
// Add more sites in Vercel with an ALLOWED_SITES setting (comma separated); set LOCK_OFF to 1 to switch the lock off.
function allowedRequest(req) {
  if (String(process.env.LOCK_OFF || "") === "1") return true;
  const sites = ["nusparkpublishing.com", "nusparkmarketing.com", "nusparklearnwow.com"]
    .concat(String(process.env.ALLOWED_SITES || "").split(",").map(s => s.trim().toLowerCase().replace(/^https?:\/\//, "").replace(/\/.*$/, "")).filter(Boolean));
  const host = String(req.headers["x-forwarded-host"] || req.headers.host || "").toLowerCase().split(":")[0];
  const ok = u => {
    try {
      const h = new URL(u).hostname.toLowerCase();
      return h === host || h === "localhost" || h === "127.0.0.1" || sites.some(d => h === d || h.endsWith("." + d));
    } catch (e) { return false; }
  };
  const origin = req.headers.origin, ref = req.headers.referer || req.headers.referrer;
  if (origin && origin !== "null") return ok(origin);
  if (ref) return ok(ref);
  return req.method === "GET"; // quick status checks; browsers always say where a POST comes from
}
function blockRequest(res) {
  res.statusCode = 403;
  res.setHeader("content-type", "application/json");
  res.end(JSON.stringify({ error: "not_allowed", message: "This tool only works on NuSpark websites." }));
}
