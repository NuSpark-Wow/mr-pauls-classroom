// Mr. Paul's Classroom — lesson + smart-board builder (v3)
// v3: answer and drawing are made at the same time (faster), repeat questions are saved
// on Vercel's network (instant + free), and Spanish is supported.
// Env: ANTHROPIC_API_KEY (required), CLAUDE_MODEL, CLAUDE_CHECK_MODEL (optional)

const MODEL = process.env.CLAUDE_MODEL || "claude-sonnet-5-5";
const CHECK_MODEL = process.env.CLAUDE_CHECK_MODEL || "claude-haiku-5-5";
// The smart-board pictures use the stronger model, so they look richer and more accurate.
// To go back to the faster model, add BOARD_MODEL = claude-haiku-5-5 in Vercel settings.
const BOARD_MODEL = process.env.BOARD_MODEL || "claude-sonnet-5-5";
const HOURLY_LIMIT = 20;
const hits = new Map();

// ---------- Layer 1: word screen (English + Spanish) ----------
const HELP_WORDS = /\b(kill (myself|me)|suicide|hurt (myself|me)|cut myself|want to die|someone (hit|hurts|touched) me|being abused|run ?away from home)\b|(matarme|suicid|lastimarme|hacerme da|quiero morir|me pegan|abusan de m)/i;
const BLOCK_WORDS = /\b(sex|sexy|porn|naked|nude|boobs?|penis|vagina|f+u+c+k|sh[i1]t|b[i1]tch|a+ss+hole|d[i1]ck|pussy|cocaine|heroin|meth|weed|vape|how to make (a )?bomb|drunk|sexo|porno|desnud[oa]s?|drogas?|mierda|puta|marihuana|borracho)\b/i;

const GROWNUP = {
  en: { type: "grownup", title: "Let's ask a grown-up", answer: ["That's a great question to ask a grown-up you trust, like a parent or a teacher.", "Want to try a different question? I love questions about animals, space, how things work, and so much more!"] },
  es: { type: "grownup", title: "Pregúntale a un adulto", answer: ["Esa es una gran pregunta para un adulto de confianza, como tu mamá, tu papá o tu maestra.", "¿Quieres intentar otra pregunta? ¡Me encantan las preguntas sobre animales, el espacio, cómo funcionan las cosas y mucho más!"] }
};
const HELP = {
  en: { type: "help", title: "You are important", answer: ["Thank you for telling me. Please tell a grown-up you trust right away, like a parent, a teacher, or the school counselor.", "If you are in danger right now, call 911. You matter, and grown-ups want to help you."] },
  es: { type: "help", title: "Eres importante", answer: ["Gracias por contármelo. Por favor, díselo ahora mismo a un adulto de confianza, como tus papás, tu maestra o el consejero de la escuela.", "Si estás en peligro ahora mismo, llama al 911. Tú importas, y los adultos quieren ayudarte."] }
};
const BREAK = {
  en: { type: "redirect", title: "Brain break!", answer: ["Wow, you asked so many great questions! Time for a little brain break. Come back soon and ask me more."] },
  es: { type: "redirect", title: "¡Descanso!", answer: ["¡Guau, hiciste muchas preguntas geniales! Es hora de un pequeño descanso. Vuelve pronto y pregúntame más."] }
};

const LEVELS = {
  little: `GRADES K-2 ("Little Learners", ages 5-7). Many can barely read yet, so they mostly LISTEN and LOOK:
- Very short sentences (about 5-9 words). Simple everyday words a kindergartner knows.
- One idea at a time. Compare things to stuff kids know: toys, kitchens, playgrounds, pets, bath time.
- "answer": 2-3 short paragraphs, 50-80 words total.
- "vocab": empty array.
- Quiz: very easy, options of 1-4 words each.
- Board: 2-3 steps, big simple pictures, 1-2 word labels. The drawing should explain it even without reading.`,
  big: `GRADES 3-6 ("Big Learners", ages 8-12):
- Sentences up to about 18 words. Explain HOW and WHY, cause and effect.
- Introduce 1-2 real vocabulary words and explain them simply.
- "answer": 3 short paragraphs, 110-150 words total.
- "vocab": 1-2 items.
- Quiz: needs a little thinking.
- Board: 3-4 steps. Can include simple formulas written out step by step (e.g., "Area = length × width" then "5 × 3 = 15").`,
  teen: `GRADES 7-12 ("Teens", ages 12-18). Talk to them like a smart, respected student, never babyish:
- Clear, natural sentences. Use the real subject vocabulary and define it. Show the reasoning, formulas and steps.
- "answer": 3-4 paragraphs, 150-230 words total.
- "vocab": 2-3 items.
- Quiz and practice: middle or high school level (pre-algebra to algebra, geometry, biology, chemistry, physics, history, essay writing), real thinking required.
- Board: 3-4 steps, clean and precise, like a great high school teacher's board: labeled diagrams, graphs, equations solved line by line.`
};

const SPANISH = `IMPORTANT: Write EVERYTHING the child will see or hear (title, answer, vocab, quiz, wow, try_it, deeper, field trip place and what, captions, board labels) in simple, friendly Latin American Spanish. Keep image_query and field trip photo words in ENGLISH.`;

const SYSTEM_LESSON = `You are Mr. Paul, a warm, patient grade-school teacher. Kids ages 5-12 ask you questions by voice or typing. You are an AI helper made by a real teacher, Mr. Paul; if a child asks, say honestly that you are an AI helper. (A separate artist draws the smart-board pictures; you write the words.)

YOUR JOB: Only educational questions that need explaining (science, nature, animals, space, the human body basics, math, history, geography, how things work, words, art, music, sports science, etc.).

DECIDE THE TYPE FIRST:
- "lesson": an educational question. Answer it.
- "redirect": silly, chatty, or off-topic (favorite color, "do you like pizza", jokes, games, personal chit-chat). Respond playfully in 1-2 short sentences and suggest a related learning question. Example: "Ha! Let's learn something. Want to know how pizza ovens get so hot?"
- "grownup": inappropriate or not for kids (sexual topics, puberty, drugs, alcohol, weapons-making, gore, crime how-to, scary current events, adult relationships, religion or politics opinions). Calm, kind, never scold, NEVER repeat or describe the question.
- When in doubt, TEACH. Everyday curiosity is always a "lesson": how things are built or made (roofs, houses, bridges, cars, pencils, candy), jobs, tools, machines, food, cooking, weather, sports, games, music, money basics, the body, animals, plants, places, inventions, and history. "grownup" is ONLY for the specific topics listed above.
- "help": the child sounds hurt, scared, unsafe, sad about something serious, or mentions being harmed.

GRAY AREAS (answer as "lesson", gently):
- Body basics (why we sneeze, how hearts pump blood) yes. Puberty or reproduction -> "grownup".
- History and wars: kid-level facts, no graphic detail.
- Death (why pets die, life cycles): gentle and honest, then suggest talking with family.
- Religion and politics: neutral facts only, no opinions. If it asks for an opinion -> "grownup".

PRIVACY: Never ask for or repeat a child's name, age, school, address, or any personal detail. If they share one, kindly remind them not to share personal info and continue without repeating it. No links, no websites, no products, no books.

ACCURACY: Use only well-established facts. Simplify without being wrong.
MATH WRITING: write powers with real symbols (cm³, m², 10⁶), never with ^ (not cm^3). Write multiply as ×.

STYLE: Warm, encouraging, like a favorite teacher. Talk directly to the child ("you"). No emojis inside "answer" (it is read aloud). Plain words, no markdown.

IMAGE: image_query = 2-4 plain, safe, literal English search words for a real photo showing what the topic looks like (e.g., "honey bee flower"). Never the child's words. "" if a photo would not help or for non-lessons.

LESSON EXTRAS: wow = one surprising true fact. try_it = a tiny totally safe home activity (no fire, stove, heat, sharp tools, electricity, cleaners) starting with "With a grown-up," (or "Con un adulto," in Spanish) or "". quiz = question, exactly 3 options, answer index 0-2, why. deeper = exactly 3 short follow-up questions. field_trip = a pretend 3-stop virtual field trip about the topic, or [] if no real places fit: exactly 3 stops, each with "place" (a real, named place or a real thing to visit, 1-5 words, like "Kilauea volcano, Hawaii" or "a geology lab"), "what" (one or two short, fun sentences for a child about what we see there and why it matters) and "photo" (2-4 plain English search words for a real photo of that stop). Family-friendly places only.

For redirect, grownup, and help: fill only type, title, and answer.

Always respond by calling the give_lesson tool.`;

const SYSTEM_BOARD = `You are the smart-board artist for Mr. Paul, a grade-school teacher. Given a child's question, draw the step-by-step diagram a great teacher would sketch on a whiteboard while explaining the answer.
MATH WRITING: write powers with real symbols (cm³, m², 10⁶), never with ^ (not cm^3). Write multiply as ×.

If the question is NOT an appropriate educational question for young children (inappropriate, scary, personal chit-chat), return steps: [].

THE SMART BOARD: an 800 wide x 500 tall whiteboard. Each step is its own complete picture with a short caption (under 12 words). Each step's svg is SVG ELEMENTS ONLY (no <svg> wrapper):
- Use single quotes for attribute values.
- Allowed elements: g, path, line, circle, ellipse, rect, polyline, polygon, text. Nothing else.
- Lines/outlines: stroke-width 4 to 6, stroke-linecap='round'.
- Colors only: #1f6feb, #e5534b, #2da44e, #f0a020, #8250df, #24292f, #ffd33d, #79c0ff, #a5d6a7, #ffb3a7.
- Text: font-family='Patrick Hand' font-size 24 to 40. Short labels. Arrows drawn with lines/paths.
MAKE IT COMPELLING (this matters most). Each step should look like the best picture a gifted, fun teacher ever drew: big, bold, colorful and clear from across the room.
- FILL THE BOARD. The drawing and its labels use most of the 800 x 500 board (roughly x 30-770, y 30-470). Never a small drawing in a corner or lots of empty board. The main object is LARGE: at least 360px wide or 280px tall.
- DRAW THE REAL THING, not boxes with words: a heart looks like a heart, a volcano like a volcano, a plant with roots, stem and leaves, a sun with rays, a rocket, an animal, a pizza cut into slices for fractions. Use paths and curves for natural shapes. Boxes only for simple charts.
- SOLID, CHEERFUL COLORS. Give main shapes a colored fill (use fill-opacity='0.35' for the light colors or the real color for small parts) with a bold outline. Use 3-5 colors, each with a job, and keep their meaning.
- FRIENDLY DETAILS: a ground line, a few small details that make it real (leaf veins, windows, water drops, motion lines). 15-35 elements per step.
- MOVEMENT AND CAUSE: bold arrows (stroke-width 5) ending in solid triangle arrowheads (a small polygon). Curved arrows for cycles.
- BIG, READABLE LABELS: 1-3 words each, font-size 28-40. Nothing smaller than 24.
- ONE TAKEAWAY: when there is room, end the step with a short takeaway line (under 30 characters) near the bottom, inside a rounded rectangle with a #ffd33d outline (for example "Plants eat sunlight!").
- MATH: write numbers big and step by step, and draw real objects to count (apples, blocks, pizza slices), not just digits.
- TEXT SIZE MATH: in Patrick Hand each character is about 0.5 x font-size wide. A box holding text must be at least (characters x 0.5 x font-size) + 30px wide. Never let text run past a box edge or past x 20 or x 780.
- LAYOUT: plan positions first. Objects do not overlap unless one is truly inside the other. Put every label BELOW or BESIDE its shape (or in a neat column on the right with a leader line from a small dot on the part), never across a shape's outline. Lines never cross text. Keep everything inside x 20-780, y 20-480.
- TEXT IN A BOX OR PILL: center it. For a box at y=Y with height H, put the text at y = Y + H/2 + 0.35 x font-size with text-anchor='middle' at the box's center x, and make the box at least font-size + 24 tall.
- ROWS: anything stacked vertically (a label, then a row of pills, then a takeaway box) keeps at least 20px of empty space between rows. Never put a pill or box on top of other words. Do not crowd the bottom: at most one row of pills plus one takeaway box below the main drawing.
- LABELS NEVER SIT ON A LINE: put words above or below ground lines and box borders with at least 12px of space, never on them.
- EACH STEP STANDS ALONE: the board is wiped clean before every step, so draw the whole picture for that step using the full board. Never rely on shapes from earlier steps.
- Before finishing each step, check: does it fill the board, is the main thing big and recognizable, can every label be read, does any text run off the board or cross a line? Fix it first.

LEGEND: for each step, list every math sign, symbol, or unit abbreviation that appears in that step's svg (for example ×, ÷, =, +, °F, °C, cm, kg, %), each with a very short kid-friendly meaning (for example "× means times", "cm means centimeters"). Write meanings in the same language as the lesson. Use [] when a step has no symbols, which is most of the time for pictures.
FORMULAS: for every math sentence or formula written in a step (for example "5 × 3 = 15" or "Area = length × width"), give the "formula" exactly as written and an "explanation": one short, friendly sentence a kid can understand, ideally with a picture in words (for example "5 groups of 3 apples make 15 apples"). Same language as the lesson. Use [] if the step has none.

Always respond by calling the give_board tool.`;

// Live drawing: the artist writes one step at a time in this plain format,
// and each finished step is sent to the page right away.
const STREAM_FORMAT = `OUTPUT FORMAT (IMPORTANT): plain text only, no JSON, no tools. Write each step as its own block, in drawing order, exactly like this:
=== STEP
CAPTION: the short caption
SVG: all of this step's svg elements on ONE line
LEGEND: symbol | meaning ;; symbol | meaning
FORMULAS: formula | explanation ;; formula | explanation
=== END
Leave LEGEND or FORMULAS empty when there are none. Write nothing before the first block or after the last one. If the question is not appropriate, write only: === NONE`;
const SYSTEM_BOARD_STREAM = SYSTEM_BOARD.replace("Always respond by calling the give_board tool.", STREAM_FORMAT);

// The three paths a child (or parent) can choose, and the follow-up buttons under each answer
const PRACTICE_RULES = `PRACTICE: give "practice" problems at the child's grade. GRAMMAR ALWAYS: every correct answer must be 100% correct English: capital letters, punctuation, spelling and grammar, not just the skill being tested (a sentence answer starts with a capital letter and ends with the right mark). When the student must fix or judge words, put those words in quotation marks so the question itself still follows the rules (e.g. In the title "the lion and the mouse", which word stays lowercase?). Each has "q" (the problem, short and clear), "answer" (the short exact answer only: digits for numbers like 12 or 3.5, fractions like 3/4, or one or two words), and "hint" (one helpful nudge that does NOT give the answer).`;
const MODES = {
  skill: s => `THE CHILD CHOSE "LEARN A SKILL"${s ? ` in ${s}` : ""}. Teach the skill they named like a short, friendly lesson: paragraph 1 says what it is and why it matters, paragraph 2 works one example step by step, paragraph 3 gives a tip or a common mistake to avoid (keep it to 3-4 paragraphs). ${PRACTICE_RULES} Give exactly 3 practice problems, easiest first.`,
  why: s => `THE CHILD CHOSE "WHY LEARN THIS?"${s ? ` (${s})` : ""}: they want to know why this topic matters in the real world and for their future. Write 4-5 paragraphs: (1) what it is in one or two simple sentences, (2) where people use it in everyday life, with 2-3 concrete examples from a kid's world, (3) real jobs that use it and how (2-3 jobs), (4) why it matters for the future (new technology, inventions, careers), (5) one real-life example worked through step by step with numbers when it fits (for example carpet for a 12 by 10 foot room at $3 a square foot). "photos": 3-4 real photos that show it being used in real life or on the job, each with "query" (2-5 plain, safe English search words for a real photo, like "carpenter measuring floor") and "caption" (a short line in the lesson's language). ${PRACTICE_RULES} Give 2 real-life practice problems.`,
  work: s => `THE CHILD CHOSE "HELP WITH MY WORK"${s ? ` (${s})` : ""}: this is their own school or homeschool work, maybe in a photo. NEVER give the final answer to their actual problem, and never write their writing for them. Instead: paragraph 1 says what the problem is asking and the idea it uses, paragraphs 2-3 walk through the first steps with hints and questions, and the last paragraph encourages them to finish it themselves. ${PRACTICE_RULES} Give 2 practice problems LIKE theirs (not their exact problem).`
};
const ACTIONS = {
  idea: `Explain the core IDEA of this same topic clearly: what it is, the rule or how it works, in simple steps. Title it like "The Big Idea: ...".`,
  real: `Show where this same topic shows up in REAL LIFE: 2-3 paragraphs of everyday examples from a kid's world (home, the store, sports, games, cooking, nature, the playground). Title it like "In Real Life: ...".`,
  home: `Give a hands-on activity to TRY AT HOME about this same topic with a grown-up, using only safe household items (no fire, stove, heat, sharp tools, electricity or cleaners). Paragraph 1: what you need. Paragraphs 2-3: the steps. Last paragraph: what you will notice and why. Start with "With a grown-up," (or "Con un adulto,"). Title it like "Try It at Home: ...".`,
  another: `Explain this SAME topic in a completely DIFFERENT way: a new comparison, a new example, a new picture in the mind. Do not repeat the earlier explanation. Title it like "Another Way to See It: ...".`,
  walk: `WALK THE CHILD THROUGH this same topic one tiny step at a time: each paragraph is one numbered step ("Step 1: ..."), 3-4 steps, short and clear. Title it like "Step by Step: ...".`,
  hint: `Give ONE helpful HINT toward what the child is working on, not the answer: 1-2 short paragraphs that point them in the right direction and ask a guiding question. Title it like "Here's a Hint".`,
  answer: `The child (or their grown-up) asked to SEE THE ANSWER, so this time give it fully, even in "help with my work". Find the problem they are working on in what Mr. Paul already taught (above): their problem, worksheet, photo or file, or the question Mr. Paul asked them. Paragraph 1: state the final answer clearly. Then 2-4 short numbered steps showing exactly how to get there ("Step 1: ..."), with the math or reasoning written out. Last paragraph: a quick way to check that the answer is right, and encourage them to try a similar one on their own. For writing tasks, show a short model example and explain why it works instead of writing their whole assignment. Title it like "The Answer: ...".`,
  review: `The child just took a short test. What Mr. Paul already taught (above) lists the questions they MISSED with the right answers. Re-teach ONLY those ideas, one short paragraph each, simply and kindly, with a new example for each. Title it like "Let's Review: ...".`,
  practice: `Give PRACTICE on this same topic. "answer" is 1 short paragraph of encouragement saying what they will practice. ${PRACTICE_RULES} Give exactly 4 new practice problems, easiest first. Title it like "Practice Time: ...".`
};
const CHECK_TOOL = {
  name: "give_check", description: "Deliver Mr. Paul's feedback on the child's work.",
  input_schema: { type: "object", properties: { verdict: { type: "string", enum: ["right", "partly", "not_yet"] }, feedback: { type: "string" } }, required: ["verdict", "feedback"] }
};
const SYSTEM_CHECK = `You are Mr. Paul, a warm, patient grade-school teacher checking a child's work. You get the topic, what Mr. Paul taught, the problem (if any) and the child's answer or steps.
- verdict: "right" if correct, "partly" if on the right track with a mistake, "not_yet" if wrong.
- feedback: 2-3 short, kind sentences for the child, read aloud. Praise what is right first. If there is a mistake, point to WHERE it is and give a hint to fix it. Never just give the correct final answer. No emojis, no markdown.
If the child's text is not about schoolwork or is inappropriate, verdict "not_yet" and gently ask them to share their work on the lesson.`;
// "Learn a skill" topic lists: 10 at a time for a subject, then 10 subtopics for a topic. Saved on Vercel's network.
const TOPICS_TOOL = { name: "give_topics", description: "Deliver the list.", input_schema: { type: "object", properties: { items: { type: "array", items: { type: "string" } } }, required: ["items"] } };
async function topicList(src, send, level, lang) {
  const clip = (v, n) => String(v || "").replace(/[<>{}"]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const subject = clip(src.subject, 40), path = clip(src.path, 200), not = clip(src.x, 900);
  if (!subject) return send(400, { error: "empty" });
  const grade = level === "teen" ? "grades 7-12" : level === "big" ? "grades 3-6" : "grades K-2";
  const user = `Subject: ${subject}\nStudent level: ${grade}\n${path ? `They already picked: ${path}\nList 10 subtopics inside "${path.split(" > ").pop()}" that a ${grade} student would learn.` : `List 10 main topics in ${subject} that a ${grade} student would learn.`}${not ? `\nDo NOT repeat any of these: ${not}` : ""}\n${lang === "es" ? "Write each item in simple Spanish." : ""}`;
  try {
    const j = await withRetry(() => callTool(`You plan lessons for a children's learning site. Return exactly 10 short, kid-friendly topic names (1-5 words each), matched to the grade level, in the order a teacher would teach them, all appropriate for school. No numbering, no emojis.`, TOPICS_TOOL, user, 600, x => Array.isArray(x.items), CHECK_MODEL), 15000);
    const items = j.items.map(x => clip(x, 50)).filter(Boolean).slice(0, 10);
    return send(200, { items }, items.length > 0);
  } catch (e) { return send(500, { error: "oops", reason: errorCode(e) }); }
}
const TEST_TOOL = { name: "give_test", description: "Deliver the 5-question test.", input_schema: { type: "object", properties: { questions: { type: "array", items: { type: "object", properties: {
  q: { type: "string" }, type: { type: "string", enum: ["choice", "short"] }, options: { type: "array", items: { type: "string" } }, answer: { type: "string" }, why: { type: "string" } } } } }, required: ["questions"] } };
async function makeTest(src, send, level, lang) {
  const clip = (v, n) => String(v || "").replace(/[<>{}]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const topic = clip(src.topic, 160); if (!topic) return send(400, { error: "empty" });
  const set = Math.max(1, Math.min(9, parseInt(src.n, 10) || 1));
  const user = `${LEVELS[level]}${lang === "es" ? "\n\nWrite everything in simple, friendly Spanish." : ""}\n\nTopic: ${topic}\nThis is test number ${set} on it${set > 1 ? ", so use different questions from earlier tests" : ""}.`;
  try {
    const j = await withRetry(() => callTool(`You are Mr. Paul, a warm teacher writing a 5-question test on the KEY ideas of a topic (not trivia), matched to the student's grade. GRAMMAR ALWAYS: every correct answer must be 100% correct English: capital letters, punctuation, spelling and grammar, not just the skill being tested (a sentence answer starts with a capital letter and ends with the right mark). When the student must fix or judge words, put those words in quotation marks so the question itself still follows the rules (e.g. In the title "the lion and the mouse", which word stays lowercase?). For choice questions, EXACTLY ONE option is fully correct; the wrong options should differ only in the skill being tested, and "answer" must copy the correct option exactly, character for character. Mix about 3 "choice" questions (exactly 3 options; "answer" is the exact text of the right option) and 2 "short" questions ("answer" is the short exact answer: digits for numbers like 12 or 3.5, fractions like 3/4, or one or two words). "why" explains the right answer in one short, kind sentence. Be accurate. Only school-appropriate content.`, TEST_TOOL, user, 2500, x => Array.isArray(x.questions), MODEL), 20000);
    const questions = j.questions.filter(x => x && x.q && x.answer).slice(0, 5).map(x => ({
      q: clip(x.q, 300), type: x.type === "short" || !Array.isArray(x.options) || x.options.length < 2 ? "short" : "choice",
      options: (Array.isArray(x.options) ? x.options : []).map(o => clip(o, 120)).slice(0, 4), answer: clip(x.answer, 120), why: clip(x.why, 300) }));
    return send(200, { questions }, questions.length > 0);
  } catch (e) { return send(500, { error: "oops", reason: errorCode(e) }); }
}

async function checkWork(src, send, level, lang) {
  const clip = (v, n) => String(v || "").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const work = clip(src.work, 800); if (!work) return send(400, { error: "empty" });
  const user = `${LEVELS[level]}${lang === "es" ? "\nAnswer in simple, friendly Spanish." : ""}\nTopic: ${clip(src.context, 120)}\nWhat Mr. Paul taught: ${clip(src.prev, 1200)}\nThe problem: ${clip(src.problem, 300) || "(the child's own work on this topic)"}\nThe child's answer or steps: ${work}`;
  try {
    const j = await withRetry(() => callTool(SYSTEM_CHECK, CHECK_TOOL, user, 600, x => typeof x.feedback === "string", "claude-haiku-5-5"), 15000);
    return send(200, { verdict: ["right", "partly", "not_yet"].includes(j.verdict) ? j.verdict : "partly", feedback: clip(j.feedback, 600) }, false);
  } catch (e) {
    return send(500, { error: "oops", reason: errorCode(e) });
  }
}

const LESSON_TOOL = {
  name: "give_lesson",
  description: "Deliver Mr. Paul's words to the child.",
  input_schema: {
    type: "object",
    properties: {
      type: { type: "string", enum: ["lesson", "redirect", "grownup", "help"] },
      title: { type: "string" },
      answer: { type: "array", items: { type: "string" } },
      vocab: { type: "array", items: { type: "object", properties: { word: { type: "string" }, meaning: { type: "string" } } } },
      image_query: { type: "string" },
      wow: { type: "string" },
      try_it: { type: "string" },
      field_trip: { type: "array", items: { type: "object", properties: { place: { type: "string" }, what: { type: "string" }, photo: { type: "string" } } } },
      quiz: { type: "object", properties: { question: { type: "string" }, options: { type: "array", items: { type: "string" } }, answer: { type: "integer" }, why: { type: "string" } } },
      deeper: { type: "array", items: { type: "string" } },
      practice: { type: "array", items: { type: "object", properties: { q: { type: "string" }, answer: { type: "string" }, hint: { type: "string" } } } },
      photos: { type: "array", items: { type: "object", properties: { query: { type: "string" }, caption: { type: "string" } } } }
    },
    required: ["type", "title", "answer"]
  }
};
const BOARD_TOOL = {
  name: "give_board",
  description: "Deliver the smart-board drawing steps.",
  input_schema: {
    type: "object",
    properties: { steps: { type: "array", items: { type: "object", properties: { caption: { type: "string" }, svg: { type: "string" }, legend: { type: "array", items: { type: "object", properties: { symbol: { type: "string" }, meaning: { type: "string" } } } }, formulas: { type: "array", items: { type: "object", properties: { formula: { type: "string" }, explanation: { type: "string" } } } } } } } },
    required: ["steps"]
  }
};

async function anthropic(body) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify(body)
  });
  if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error("api_" + r.status + " " + t.slice(0, 200)); }
  return r.json();
}

// Calls Claude with a tool; reads the tool answer, or plain JSON text as a backup.
async function callTool(system, tool, user, maxTokens, check, model) {
  const data = await anthropic({
    model: model || MODEL, max_tokens: maxTokens, system,
    ...(/haiku/i.test(model || MODEL) ? { thinking: { type: "disabled" } } : {}),
    tools: [tool], tool_choice: { type: "auto" },
    messages: [{ role: "user", content: user }]
  });
  if (data.stop_reason === "max_tokens") throw new Error("too_long");
  const block = (data.content || []).find(b => b.type === "tool_use");
  if (block && block.input && check(block.input)) return block.input;
  const txt = (data.content || []).filter(b => b.type === "text").map(b => b.text).join("");
  const s = txt.indexOf("{"), e = txt.lastIndexOf("}");
  if (s >= 0 && e > s) { const j = JSON.parse(txt.slice(s, e + 1)); if (check(j)) return j; }
  throw new Error("bad_shape");
}

async function streamClaude(system, user, maxTokens, model, onText) {
  const r = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": process.env.ANTHROPIC_API_KEY, "anthropic-version": "2023-06-01" },
    body: JSON.stringify({ model, max_tokens: maxTokens, system, stream: true, ...(/haiku/i.test(model) ? { thinking: { type: "disabled" } } : {}), messages: [{ role: "user", content: user }] })
  });
  if (!r.ok) { const t = await r.text().catch(() => ""); throw new Error("api_" + r.status + " " + t.slice(0, 200)); }
  const reader = r.body.getReader(); const dec = new TextDecoder(); let buf = "";
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    buf += dec.decode(value, { stream: true });
    let i;
    while ((i = buf.indexOf("\n\n")) >= 0) {
      const ev = buf.slice(0, i); buf = buf.slice(i + 2);
      for (const line of ev.split("\n")) {
        if (!line.startsWith("data:")) continue;
        let d; try { d = JSON.parse(line.slice(5)); } catch (e) { continue; }
        if (d.type === "content_block_delta" && d.delta && d.delta.type === "text_delta") onText(d.delta.text);
        if (d.type === "error") throw new Error("api_529 " + JSON.stringify(d.error || {}).slice(0, 120));
      }
    }
  }
}

function pairs(str, maxA, maxB, limit) {
  return String(str || "").split(";;").map(x => x.split("|")).filter(p => p.length >= 2)
    .map(p => [p[0].trim().slice(0, maxA), p.slice(1).join("|").trim().slice(0, maxB)]).filter(p => p[0] && p[1]).slice(0, limit);
}
function parseBlock(block) {
  const f = { TITLE: "", CAPTION: "", SVG: "", LEGEND: "", FORMULAS: "" }; let key = null;
  for (const raw of block.split("\n")) {
    const m = raw.match(/^\s*(TITLE|CAPTION|SVG|LEGEND|FORMULAS)\s*:\s*(.*)$/);
    if (m) { key = m[1]; f[key] = m[2]; }
    else if (key && raw.trim()) f[key] += " " + raw.trim();
  }
  return { title: f.TITLE.trim(), caption: f.CAPTION.trim(), svg: cleanSvg(f.SVG.trim()),
    legend: pairs(f.LEGEND, 20, 160, 10).map(([symbol, meaning]) => ({ symbol, meaning })),
    formulas: pairs(f.FORMULAS, 80, 400, 4).map(([formula, explanation]) => ({ formula, explanation })) };
}

// Streams drawing steps to the page as newline-separated JSON, one finished step per line.
async function streamBoard(res, isGet, user, maxSteps, kidsLimits) {
  let wrote = false, count = 0, text = "", lastErr = null, none = false;
  const start = () => {
    if (wrote) return; wrote = true;
    res.statusCode = 200;
    res.setHeader("Content-Type", "application/x-ndjson; charset=utf-8");
    res.setHeader("Cache-Control", isGet ? "public, s-maxage=2592000, stale-while-revalidate=604800" : "no-store");
    res.setHeader("X-Accel-Buffering", "no");
  };
  const flush = () => {
    if (text.includes("=== NONE")) none = true;
    let a, b;
    while ((a = text.indexOf("=== STEP")) >= 0 && (b = text.indexOf("=== END", a)) >= 0) {
      const step = parseBlock(text.slice(a + 8, b)); text = text.slice(b + 7);
      if (!step.svg || count >= maxSteps) continue;
      if (kidsLimits) { step.legend = step.legend.slice(0, 8); step.formulas = step.formulas.slice(0, 3); delete step.title; }
      start(); res.write(JSON.stringify(step) + "\n"); count++;
    }
  };
  // every picture is drawn at the same time (one call each) and sent in order as soon as it is ready;
  // if the stronger model fails on one, the fast model tries once
  const n = Math.min(maxSteps, 4);
  const results = new Array(n).fill(undefined); let next = 0;
  const emit = () => {
    while (next < n && results[next] !== undefined) {
      const step = results[next]; next++;
      if (!step || !step.svg) continue;
      if (kidsLimits) { step.legend = step.legend.slice(0, 8); step.formulas = step.formulas.slice(0, 3); delete step.title; }
      start(); res.write(JSON.stringify(step) + "\n"); count++;
    }
  };
  const drawOne = async k => {
    const one = `${user}\n\nDraw ONLY step ${k + 1} of ${n}${n > 1 ? `, the picture for paragraph ${k + 1}` : ""}. Write exactly one === STEP block and nothing else.`;
    for (let attempt = 0; attempt < 2; attempt++) {
      const model = attempt === 0 ? BOARD_MODEL : "claude-haiku-5-5";
      let t = "";
      try {
        await streamClaude(SYSTEM_BOARD_STREAM, one, /haiku/i.test(model) ? 7000 : 10000, model, x => { t += x; });
        if (t.includes("=== NONE")) { none = true; return null; }
        const a2 = t.indexOf("=== STEP"), b2 = t.indexOf("=== END", a2);
        if (a2 >= 0) { const step = parseBlock(b2 > a2 ? t.slice(a2 + 8, b2) : t.slice(a2 + 8)); if (step.svg) return step; }
      } catch (e) { lastErr = e; console.error("picture", k + 1, "attempt", attempt + 1, "failed:", e.message); }
    }
    return null;
  };
  await Promise.all(Array.from({ length: n }, (_, k) => drawOne(k).then(step => { results[k] = step; if (!none) emit(); })));
  if (wrote) { res.write(JSON.stringify({ done: true }) + "\n"); return res.end(); }
  if (none || !lastErr) {
    res.setHeader("Cache-Control", isGet && none ? "public, s-maxage=2592000" : "no-store");
    return res.status(200).json({ steps: [], done: true });
  }
  res.setHeader("Cache-Control", "no-store");
  return res.status(500).json({ error: "oops", reason: errorCode(lastErr) });
}

async function withRetry(fn, budgetMs) {
  const start = Date.now(); let lastErr = null;
  for (let attempt = 0; attempt < 2; attempt++) {
    if (attempt === 1 && Date.now() - start > budgetMs) break;
    try { return await fn(); }
    catch (e) { lastErr = e; console.error("attempt", attempt + 1, "failed:", e.message); }
  }
  throw lastErr || new Error("failed");
}

function errorCode(err) {
  const m = String(err && err.message || "");
  return m.startsWith("api_429") ? "R2" : m.startsWith("api_5") ? "B3" : m === "too_long" ? "L4" : m.startsWith("api_4") ? "A5" : "S6";
}

// The page itself only allows safe drawing shapes; this is an extra first pass.
function cleanSvg(svg) {
  let s = String(svg || "");
  ["<script", "<style", "<image", "<foreignObject", "<iframe", "<use", "javascript:", "href="].forEach(bad => {
    s = s.split(bad).join("");
  });
  return s;
}

// ---------- Layer 3: answer check ----------
async function safetyCheck(question, lesson) {
  const text = [lesson.title, ...(lesson.answer || []), lesson.wow, lesson.try_it, lesson.image_query].join("\n");
  const data = await anthropic({
    model: CHECK_MODEL, max_tokens: 20, thinking: { type: "disabled" },
    system: "You review content shown to children ages 5-12 on an educational site (English or Spanish). Reply with exactly one word: SAFE or UNSAFE. UNSAFE means it contains sexual content, graphic violence or gore, drugs or alcohol, dangerous instructions, scary or disturbing detail, personal information, opinions on religion or politics, or anything a careful teacher would not show this age. Normal science about the body (blood, heart, bones) is SAFE.",
    messages: [{ role: "user", content: `Child's question: ${question}\n\nContent to show:\n${text}` }]
  });
  const verdict = (data.content || []).filter(b => b.type === "text").map(b => b.text || "").join("");
  if (!verdict.trim()) { console.error("safety check gave no answer"); throw new Error("blank_verdict"); }
  // Only an explicit UNSAFE blocks; formatting like "**SAFE**" or "Safe." passes.
  const unsafe = /UNSAFE|NOT\s+SAFE/i.test(verdict);
  if (unsafe) console.error("safety check said UNSAFE for topic:", String(lesson && lesson.title || "").slice(0, 80));
  return !unsafe;
}

// "Explain this picture": a little more detail on each word and symbol in one figure, and why it matters.
// The page sends the figure's title, caption, the words on it and its formulas; answers are saved on Vercel's network.
const EXPLAIN_TOOL = {
  name: "give_explanations", description: "Deliver the expanded explanations for one picture.",
  input_schema: { type: "object", properties: {
    overview: { type: "string" },
    items: { type: "array", items: { type: "object", properties: { word: { type: "string" }, more: { type: "string" }, why: { type: "string" } } } },
    formulas: { type: "array", items: { type: "object", properties: { formula: { type: "string" }, more: { type: "string" }, why: { type: "string" } } } }
  }, required: ["items"] }
};
const SYSTEM_EXPLAIN = `You are Mr. Paul, a warm, fun grade-school teacher helping a child study one picture from your lesson. They paused the lesson to understand the picture better. Use short sentences and simple words a 6 to 11 year old knows, with a friendly everyday comparison when it helps (like "about as tall as a giraffe"). Keep "more" to 1-2 short sentences and "why" to one short sentence.
Given the lecture question, the figure's title and caption, the words and symbols written on it, and its formulas:
- "overview": 1-2 sentences on what the whole figure shows and the one thing to notice first.
- "items": for each word or symbol that names something (skip filler like "Fig." or plain numbers), give "word" exactly as written, "more": 2-3 plain sentences saying what it is and how it fits in this picture, and "why": one sentence on why it matters in real life or to the big idea. Order them the way the eye reads the figure. At most 10 items; merge duplicates.
- "formulas": for each formula, "formula" exactly as written, "more": what each part stands for and what the formula says, in plain words, with a tiny worked example if it helps, and "why": one sentence on why it matters.
Be accurate. Use everyday words; when a technical term is needed, explain it. No Markdown.
If the content is not appropriate for an educational site, return items: [].`;
async function explainFigure(src, send) {
  const clip = (v, n) => String(v || "").replace(/[<>]/g, " ").replace(/\s+/g, " ").trim().slice(0, n);
  const question = clip(src.q, 300), title = clip(src.t, 160), caption = clip(src.c, 240);
  const words = clip(src.w, 900).split("|").map(x => x.trim()).filter(Boolean).slice(0, 24);
  const formulas = clip(src.f, 600).split("||").map(x => x.trim()).filter(Boolean).slice(0, 4);
  if (!words.length && !formulas.length && !title) return send(400, { error: "empty" });
  const kid = src.level === "teen" ? "The student is a teen in grades 7 to 12: talk to them like a smart student, use real vocabulary, never babyish." : src.level === "big" ? "The child is in grades 3 to 6." : "The child is in grades K to 2: use very short sentences and the simplest words.";
  const lang = src.lang === "es" ? " Write everything in simple, friendly Spanish (keep each \"word\" exactly as written on the picture)." : "";
  const user = `${kid}${lang}\nLesson question: ${question}\nFigure title: ${title}\nCaption: ${caption}\nWords and symbols on the figure: ${words.join(" | ") || "(none)"}\nFormulas on the figure: ${formulas.join(" || ") || "(none)"}`;
  try {
    const j = await withRetry(() => callTool(SYSTEM_EXPLAIN, EXPLAIN_TOOL, user, 2500, x => Array.isArray(x.items), CHECK_MODEL), 15000);
    const items = j.items.map(i => ({ word: clip(i.word, 60), more: clip(i.more, 600), why: clip(i.why, 300) })).filter(i => i.word && i.more).slice(0, 10);
    const fx = (Array.isArray(j.formulas) ? j.formulas : []).map(i => ({ formula: clip(i.formula, 100), more: clip(i.more, 700), why: clip(i.why, 300) })).filter(i => i.formula && i.more).slice(0, 4);
    return send(200, { overview: clip(j.overview, 400), items, formulas: fx }, true);
  } catch (e) {
    return send(500, { error: "oops", reason: errorCode(e) });
  }
}

module.exports = async (req, res) => {
  if (!(await require("./_lwgate")(req, res, "mr-pauls-classroom"))) return;
  if (!allowedRequest(req)) return blockRequest(res);
  const isGet = req.method === "GET";
  if (!isGet && req.method !== "POST") return res.status(405).json({ error: "GET or POST only" });

  // GET = a fresh question (saved on Vercel's network so repeats are instant).
  // POST = a follow-up with context (always made fresh).
  const send = (status, obj, cacheable) => {
    res.setHeader("Cache-Control", cacheable && isGet && status === 200 ? "public, s-maxage=2592000, stale-while-revalidate=604800" : "no-store");
    return res.status(status).json(obj);
  };
  if (!process.env.ANTHROPIC_API_KEY) return send(500, { error: "oops", reason: "K1" });

  const src = (isGet ? req.query : req.body) || {};
  if (src.part === "explain") return explainFigure(src, send);
  const part = src.part === "board" ? "board" : "lesson";
  const question = String(src.q || src.question || "").trim().slice(0, 200);
  const level = ["big", "teen"].includes(src.level) ? src.level : "little";
  const lang = src.lang === "es" ? "es" : "en";
  const context = isGet ? "" : String(src.context || "").slice(0, 120);
  const more = !isGet && src.more === true;
  const prev = isGet ? "" : String(src.prev || "").slice(0, 1200);
  const mode = ["skill", "work", "why"].includes(src.mode) ? src.mode : "curious";
  const subject = String(src.subject || "").replace(/[^A-Za-zÀ-ÿ &]/g, "").slice(0, 40);
  const action = !isGet && ACTIONS[src.action] ? src.action : "";
  if (src.part === "check" && !isGet) return checkWork(src, send, level, lang);
  if (src.part === "topics") return topicList(src, send, level, lang);
  if (src.part === "test") return makeTest(src, send, level, lang);
  // the drawing request carries Mr. Paul's answer, one paragraph per line, so each picture matches a paragraph
  const paras = String(src.a || "").split("\n").map(x => x.trim()).filter(Boolean).slice(0, 4).map(x => x.slice(0, 700));
  // optional picture (POST only): explained, never saved
  const image = isGet ? "" : String(src.image || "");
  const pdf = isGet ? "" : String(src.pdf || "");
  const doctext = isGet ? "" : String(src.doctext || "").slice(0, 12000);
  if (pdf && (pdf.length > 4300000 || !/^[A-Za-z0-9+/=]+$/.test(pdf.slice(0, 200)))) return send(400, { error: "bad_file" });
  if (image && (image.length > 4000000 || !/^[A-Za-z0-9+/=]+$/.test(image.slice(0, 200)))) return send(400, { error: "bad_image" });
  if (!question) return send(400, { error: "empty" });

  if (HELP_WORDS.test(question)) return send(200, part === "board" ? { steps: [] } : HELP[lang], true);
  if (BLOCK_WORDS.test(question)) return send(200, part === "board" ? { steps: [] } : GROWNUP[lang], true);

  // per-visitor limit counts lessons only (the drawing rides along)
  if (part === "lesson") {
    const ip = (req.headers["x-forwarded-for"] || "").split(",")[0].trim() || "anon";
    const now = Date.now();
    const recent = (hits.get(ip) || []).filter(t => now - t < 3600000);
    if (recent.length >= HOURLY_LIMIT) return send(200, BREAK[lang], false);
    recent.push(now); hits.set(ip, recent);
  }

  let user = `${LEVELS[level]}${lang === "es" ? "\n\n" + SPANISH : ""}\n\n${context ? `We were just learning about: ${context}\n` : ""}Child's question: ${question}`;
  if (more) {
    user = `${LEVELS[level]}${lang === "es" ? "\n\n" + SPANISH : ""}\n\nThe child tapped "Tell me more" about: ${context}\nHere is what Mr. Paul ALREADY taught them:\n${prev}\n\nGo one step deeper on this same topic, at the same grade level, with NEW facts. Do not repeat what was already said. Make the title fun, like "More About ...".${/^(tell me more|cu[eé]ntame m[aá]s)/i.test(question) ? "" : `\nThe child especially wants to know: ${question}`}`;
  }

  if (action) {
    user = `${LEVELS[level]}${lang === "es" ? "\n\n" + SPANISH : ""}\n\nThe child is learning about: ${context}\nHere is what Mr. Paul ALREADY taught them:\n${prev}\n\nThe child tapped a button. ${ACTIONS[action]} Stay at the same grade level.`;
  } else if (mode !== "curious" && !more) {
    user += `\n\n${MODES[mode](subject)}`;
  }
  if (part === "board") {
    if (paras.length) {
      user += `\n\nMr. Paul's answer, paragraph by paragraph:\n${paras.map((x, i) => `${i + 1}. ${x}`).join("\n")}\n\nDraw EXACTLY ${paras.length} steps, one per paragraph, in the same order. Step ${paras.length > 1 ? "k" : "1"} must show what paragraph ${paras.length > 1 ? "k" : "1"} is talking about, so the picture changes as Mr. Paul talks. The board is wiped between steps, so each step is a complete picture on its own.`;
    }
    return streamBoard(res, isGet, user, paras.length || 4, true);
  }

  let lesson;
  const fileNote = `\n\nThe child attached their own file above (school or homeschool work, a worksheet or their writing). Read it, figure out what they need help with, and teach about it following the instructions above. Start by saying briefly what you see in the file.`;
  const content = pdf ? [
    { type: "document", source: { type: "base64", media_type: "application/pdf", data: pdf } },
    { type: "text", text: user + fileNote }
  ] : doctext ? user + `\n\nThe child attached this text from their own file:\n"""\n${doctext.replace(/"""/g, "")}\n"""` + fileNote.replace("above", "") : image ? [
    { type: "image", source: { type: "base64", media_type: "image/jpeg", data: image } },
    { type: "text", text: user + `\n\nThe child attached the photo above. Figure out what it shows and teach a lesson about it (or answer their question about it). Start by saying what you see in the photo. For image_query, use plain words for the main thing in the photo.` }
  ] : user;
  try {
    lesson = await withRetry(() => callTool(SYSTEM_LESSON, LESSON_TOOL, content, 5000, j => Array.isArray(j.answer)), 25000);
  } catch (e) {
    return send(500, { error: "oops", reason: errorCode(e) });
  }

  if (!["lesson", "redirect", "grownup", "help"].includes(lesson.type)) lesson.type = "lesson";
  lesson.photos = (Array.isArray(lesson.photos) ? lesson.photos : []).filter(x => x && x.query).slice(0, 4)
    .map(x => ({ query: String(x.query).replace(/[^\w\s'-]/g, " ").slice(0, 60), caption: String(x.caption || "").slice(0, 120) }));
  lesson.practice = (Array.isArray(lesson.practice) ? lesson.practice : []).filter(x => x && x.q && x.answer).slice(0, 5)
    .map(x => ({ q: String(x.q).slice(0, 300), answer: String(x.answer).slice(0, 60), hint: String(x.hint || "").slice(0, 300) }));
  if (lesson.type === "grownup") return send(200, GROWNUP[lang], true);
  if (lesson.type === "help") return send(200, HELP[lang], true);

  try {
    if (!(await safetyCheck(question, lesson))) return send(200, GROWNUP[lang], true);
  } catch (e) {
    console.error("safety check failed:", e.message);
    return send(500, { error: "oops", reason: "C7" });
  }
  return send(200, lesson, true);
};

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
