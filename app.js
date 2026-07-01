// ── State ──────────────────────────────────────────────────────────────────
const state = {
  playerName: '',
  category: 'General',
  difficulty: 'Easy',
  questions: [],
  currentQ: 0,
  score: 0,
  correctCount: 0,
  partialCount: 0,
  wrongCount: 0,
  timerInterval: null,
  timerMax: 30,
  timerLeft: 30,
};

const LETTERS = ['A', 'B', 'C', 'D'];
const API_URL        = '/api/groq';        // serverless proxy — keeps the Groq key server-side
const LB_API          = '/api/leaderboard'; // shared leaderboard (Vercel KV)
const SETTINGS_API    = '/api/settings';    // shared settings (Vercel KV)

const DEFAULT_SETTINGS = {
  mcqTimer: 30,
  openTimer: 60,
  numQuestions: 10,
  quizLocked: false,
  lockMessage: 'The quiz is temporarily closed. Please check back soon.',
};

// ── Settings (shared, via API) ──────────────────────────────────────────────
async function loadSettings() {
  try {
    const res = await fetch(SETTINGS_API);
    if (!res.ok) throw new Error();
    const data = await res.json();
    return { ...DEFAULT_SETTINGS, ...data.settings };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

// ── Leaderboard (shared, via API) ───────────────────────────────────────────
async function loadLeaderboard() {
  try {
    const res = await fetch(LB_API);
    if (!res.ok) throw new Error();
    const data = await res.json();
    return data.leaderboard || [];
  } catch {
    return [];
  }
}

async function addToLeaderboard(entry) {
  try {
    const res = await fetch(LB_API, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(entry),
    });
    if (!res.ok) throw new Error();
    const data = await res.json();
    return data.leaderboard || [];
  } catch {
    return [];
  }
}

// ── Screen navigation ──────────────────────────────────────────────────────
function show(id) {
  document.querySelectorAll('.screen').forEach(s => s.classList.remove('active'));
  document.getElementById(id).classList.add('active');
  window.scrollTo({ top: 0, behavior: 'smooth' });
}

// ── Chip toggle helper ─────────────────────────────────────────────────────
function bindChips(rowId, stateKey) {
  document.getElementById(rowId).addEventListener('click', e => {
    const chip = e.target.closest('.chip');
    if (!chip) return;
    document.querySelectorAll(`#${rowId} .chip`).forEach(c => c.classList.remove('sel'));
    chip.classList.add('sel');
    state[stateKey] = chip.dataset.val;
  });
}

// ── API call (via serverless proxy — key never touches the browser) ────────
async function callGroq(messages, wantJson = false) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ messages, wantJson }),
  });

  const data = await res.json().catch(() => ({}));

  if (!res.ok) {
    throw new Error(data.error || `HTTP ${res.status}`);
  }
  return data.content;
}

// ── Start quiz ─────────────────────────────────────────────────────────────
document.getElementById('start-btn').addEventListener('click', startQuiz);

async function startQuiz() {
  const nameEl = document.getElementById('player-name');
  const errEl  = document.getElementById('home-err');
  errEl.style.display = 'none';

  const settings = await loadSettings();
  if (settings.quizLocked) {
    errEl.textContent = '🔒 ' + settings.lockMessage;
    errEl.style.display = 'block';
    return;
  }

  state.playerName = nameEl.value.trim();

  if (!state.playerName) {
    errEl.textContent = 'Please enter your name to continue.';
    errEl.style.display = 'block';
    nameEl.focus();
    return;
  }

  show('screen-loading');
  document.getElementById('loading-msg').textContent = 'Drawing up the questions…';

  try {
    const numQ = settings.numQuestions || 10;
    const mcqCount = Math.round(numQ * 0.6);
    const openCount = numQ - mcqCount;

    const prompt = `Generate exactly ${numQ} football (soccer / association football) quiz questions.
Topic: "${state.category}"
Difficulty: ${state.difficulty}

Rules:
- Include exactly ${mcqCount} MCQ and ${openCount} open-ended questions, mixed in order.
- All questions must relate to FIFA/UEFA soccer only.
- Questions must be factual, specific, and appropriate for the chosen difficulty.
- Return ONLY a valid JSON object — no markdown, no extra text.

JSON structure:
{
  "questions": [
    {
      "id": 1,
      "type": "mcq",
      "question": "Question text here?",
      "options": ["Option A", "Option B", "Option C", "Option D"],
      "answer_index": 0,
      "explanation": "Brief one-sentence explanation of the correct answer."
    },
    {
      "id": 2,
      "type": "open",
      "question": "Question text here?",
      "sample_answer": "The ideal full answer a knowledgeable fan would give.",
      "key_points": ["key fact 1", "key fact 2", "key fact 3"]
    }
  ]
}`;

    const raw = await callGroq([{ role: 'user', content: prompt }], true);
    let parsed;
    try {
      parsed = JSON.parse(raw);
    } catch {
      const jsonMatch = raw.match(/\{[\s\S]*\}/);
      if (!jsonMatch) throw new Error('Could not parse questions from Groq response.');
      parsed = JSON.parse(jsonMatch[0]);
    }

    state.questions    = parsed.questions;
    state.currentQ     = 0;
    state.score        = 0;
    state.correctCount = 0;
    state.partialCount = 0;
    state.wrongCount   = 0;

    if (!Array.isArray(state.questions) || state.questions.length < 5) {
      throw new Error('Received invalid question data. Please try again.');
    }

    show('screen-quiz');
    renderQuestion();

  } catch (e) {
    show('screen-home');
    errEl.textContent = '⚠️ Error: ' + e.message;
    errEl.style.display = 'block';
  }
}

// ── Render question ────────────────────────────────────────────────────────
function renderQuestion() {
  const q     = state.questions[state.currentQ];
  const total = state.questions.length;

  document.getElementById('q-counter').textContent      = `Q${state.currentQ + 1} / ${total}`;
  document.getElementById('q-num').textContent           = String(state.currentQ + 1).padStart(2, '0');
  document.getElementById('player-tag').textContent     = state.playerName;
  document.getElementById('score-live').textContent     = `${state.score} pts`;
  document.getElementById('progress-fill').style.width  = `${(state.currentQ / total) * 100}%`;
  document.getElementById('q-type-tag').textContent     = q.type === 'mcq' ? 'Multiple choice' : 'Open-ended';
  document.getElementById('q-text').textContent         = q.question;

  // Reset sections
  document.getElementById('feedback-area').style.display  = 'none';
  document.getElementById('mcq-section').style.display    = 'none';
  document.getElementById('open-section').style.display   = 'none';
  document.getElementById('eval-spinner').style.display   = 'none';

  if (q.type === 'mcq') {
    renderMCQ(q);
  } else {
    renderOpen(q);
  }
}

// ── MCQ ────────────────────────────────────────────────────────────────────
async function renderMCQ(q) {
  document.getElementById('mcq-section').style.display = 'block';
  const container = document.getElementById('mcq-opts');
  container.innerHTML = '';

  q.options.forEach((opt, i) => {
    const btn = document.createElement('button');
    btn.className = 'opt-btn';
    btn.innerHTML = `<span class="opt-letter">${LETTERS[i]}</span>${opt}`;
    btn.addEventListener('click', () => handleMCQ(i, q));
    container.appendChild(btn);
  });

  const settings = await loadSettings();
  startTimer(settings.mcqTimer || 30, () => handleMCQTimeout(q));
}

function handleMCQ(idx, q) {
  clearTimer();
  const isCorrect = idx === q.answer_index;
  const pts = isCorrect ? 10 : 0;
  state.score += pts;
  if (isCorrect) state.correctCount++; else state.wrongCount++;

  document.querySelectorAll('.opt-btn').forEach((btn, i) => {
    btn.disabled = true;
    if (i === q.answer_index) btn.classList.add('correct');
    else if (i === idx)       btn.classList.add('wrong');
  });

  showFeedback(
    isCorrect ? 'correct' : 'wrong',
    isCorrect ? `✅ Correct! +10 pts` : `❌ Incorrect`,
    q.explanation || (isCorrect ? '' : `Correct answer: ${q.options[q.answer_index]}`)
  );
}

function handleMCQTimeout(q) {
  state.wrongCount++;
  document.querySelectorAll('.opt-btn').forEach((btn, i) => {
    btn.disabled = true;
    if (i === q.answer_index) btn.classList.add('correct');
  });
  showFeedback('wrong', '⏱ Time\'s up!', `Correct answer: ${q.options[q.answer_index]}`);
}

// ── Open-ended ─────────────────────────────────────────────────────────────
async function renderOpen(q) {
  document.getElementById('open-section').style.display = 'block';
  const textarea = document.getElementById('open-ans');
  const submitBtn = document.getElementById('submit-open');
  textarea.value   = '';
  submitBtn.disabled = false;

  // Remove old listener by replacing button
  const newBtn = submitBtn.cloneNode(true);
  submitBtn.parentNode.replaceChild(newBtn, submitBtn);
  newBtn.addEventListener('click', () => handleOpen(q));

  const settings = await loadSettings();
  startTimer(settings.openTimer || 60, () => handleOpenTimeout(q));
}

async function handleOpen(q) {
  clearTimer();
  const ans = document.getElementById('open-ans').value.trim();
  document.getElementById('open-section').style.display   = 'none';
  document.getElementById('eval-spinner').style.display   = 'flex';

  if (!ans) {
    state.wrongCount++;
    document.getElementById('eval-spinner').style.display = 'none';
    showFeedback('wrong', '❌ No answer', 'You didn\'t provide an answer.');
    return;
  }

  try {
    const evalPrompt = `You are a football quiz evaluator. Score the student's answer.

Question: ${q.question}
Sample answer: ${q.sample_answer}
Key points expected: ${(q.key_points || []).join(', ')}
Student's answer: "${ans}"

Grade strictly based on accuracy and key points covered.
Reply ONLY with valid JSON (no markdown):
{"score": <integer 0-10>, "verdict": "<correct|partial|wrong>", "feedback": "<one concise sentence>"}

Scoring guide: 8-10 = correct, 4-7 = partial, 0-3 = wrong`;

    const raw = await callGroq([{ role: 'user', content: evalPrompt }], true);
    let ev;
    try { ev = JSON.parse(raw); }
    catch {
      const m = raw.match(/\{[\s\S]*?\}/);
      ev = m ? JSON.parse(m[0]) : { score: 0, verdict: 'wrong', feedback: 'Could not evaluate.' };
    }

    const pts = Math.min(10, Math.max(0, parseInt(ev.score) || 0));
    state.score += pts;
    if (ev.verdict === 'correct')     state.correctCount++;
    else if (ev.verdict === 'partial') state.partialCount++;
    else                               state.wrongCount++;

    document.getElementById('eval-spinner').style.display = 'none';
    const icon = ev.verdict === 'correct' ? '✅' : ev.verdict === 'partial' ? '🟡' : '❌';
    const label = ev.verdict === 'correct'
      ? `✅ Correct! +${pts} pts`
      : ev.verdict === 'partial'
        ? `🟡 Partial credit — +${pts} pts`
        : `❌ Incorrect — +0 pts`;

    showFeedback(ev.verdict, label, ev.feedback);

  } catch (e) {
    state.wrongCount++;
    document.getElementById('eval-spinner').style.display = 'none';
    showFeedback('wrong', '❌ Evaluation failed', 'Could not evaluate your answer: ' + e.message);
  }
}

function handleOpenTimeout(q) {
  const ans = document.getElementById('open-ans').value.trim();
  if (ans) {
    handleOpen(q);
  } else {
    state.wrongCount++;
    document.getElementById('open-section').style.display = 'none';
    showFeedback('wrong', '⏱ Time\'s up!', 'You ran out of time. No answer was submitted.');
  }
}

// ── Feedback ───────────────────────────────────────────────────────────────
function showFeedback(verdict, label, body) {
  document.getElementById('score-live').textContent = `${state.score} pts`;

  const card = document.getElementById('feedback-card');
  card.className = 'feedback-card ' + verdict;
  document.getElementById('feedback-label').textContent = label;
  document.getElementById('feedback-body').textContent  = body;

  const nextBtn = document.getElementById('next-btn');
  const isLast  = state.currentQ >= state.questions.length - 1;
  nextBtn.innerHTML = isLast
    ? 'See results <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>'
    : 'Next <svg width="14" height="14" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
  nextBtn.onclick = () => advance();

  document.getElementById('feedback-area').style.display = 'block';
}

function advance() {
  state.currentQ++;
  if (state.currentQ < state.questions.length) {
    renderQuestion();
  } else {
    showResults();
  }
}

// ── Timer ──────────────────────────────────────────────────────────────────
function clearTimer() {
  clearInterval(state.timerInterval);
}

function startTimer(secs, onEnd) {
  clearTimer();
  state.timerMax  = secs;
  state.timerLeft = secs;
  const numEl  = document.getElementById('timer-num');
  const fillEl = document.getElementById('timer-fill');
  numEl.textContent     = secs;
  fillEl.style.width    = '100%';
  fillEl.style.background = '#3D7A5C';

  state.timerInterval = setInterval(() => {
    state.timerLeft--;
    const pct = Math.max(0, (state.timerLeft / state.timerMax) * 100);
    fillEl.style.width      = pct + '%';
    fillEl.style.background = pct > 50 ? '#3D7A5C' : pct > 25 ? '#C98A2E' : '#D94F3D';
    numEl.textContent = state.timerLeft;
    if (state.timerLeft <= 0) {
      clearTimer();
      onEnd();
    }
  }, 1000);
}

// ── Results ────────────────────────────────────────────────────────────────
async function showResults() {
  clearTimer();
  show('screen-results');

  const total    = state.questions.length;
  const maxScore = total * 10;
  const pct      = Math.round((state.score / maxScore) * 100);

  document.getElementById('res-pct').textContent          = pct + '%';
  document.getElementById('res-frac').textContent         = `${state.score}/${maxScore} pts`;
  document.getElementById('res-player-label').textContent = `Great game, ${state.playerName}`;
  document.getElementById('res-detail').textContent       = `${state.category} · ${state.difficulty}`;

  let msg = '';
  if (pct >= 90)      msg = 'Outstanding. World-class knowledge.';
  else if (pct >= 70) msg = 'Great performance. Champions League level.';
  else if (pct >= 50) msg = 'Decent showing. Keep training.';
  else                msg = 'Keep studying — Rome wasn\'t built in a day.';
  document.getElementById('res-msg').textContent = msg;

  document.getElementById('bk-correct').textContent = state.correctCount;
  document.getElementById('bk-partial').textContent = state.partialCount;
  document.getElementById('bk-wrong').textContent   = state.wrongCount;
  document.getElementById('bk-cat').textContent     = state.category;
  document.getElementById('bk-diff').textContent    = state.difficulty;

  // Save to shared leaderboard
  const entry = {
    name:       state.playerName,
    score:      state.score,
    pct,
    category:   state.category,
    difficulty: state.difficulty,
  };
  const lb = await addToLeaderboard(entry);
  renderLeaderboard('lb-list', lb, state.playerName, state.score);
}

// ── Render leaderboard ─────────────────────────────────────────────────────
function renderLeaderboard(containerId, lb, highlightName = null, highlightScore = null) {
  const container = document.getElementById(containerId);
  if (!lb.length) {
    container.innerHTML = '<p class="empty-lb">No results yet. Be the first name on the board.</p>';
    return;
  }

  container.innerHTML = '';

  lb.forEach((entry, i) => {
    const isHighlight = highlightName && entry.name === highlightName && entry.score === highlightScore;
    const row = document.createElement('div');
    row.className = 'lb-row' + (isHighlight ? ' lb-highlight' : '');
    row.innerHTML = `
      <span class="lb-rank${i === 0 ? ' r1' : ''}">${i + 1}</span>
      <span class="lb-name">${entry.name}</span>
      <span class="lb-cat">${entry.category} · ${entry.difficulty}</span>
      <span class="lb-pts">${entry.score} pts</span>`;
    container.appendChild(row);
  });
}

// ── Home leaderboard preview ───────────────────────────────────────────────
async function renderHomeLB() {
  const lb = await loadLeaderboard();
  renderLeaderboard('lb-preview-list', lb.slice(0, 5));
  const countEl = document.getElementById('lb-count');
  if (countEl) countEl.textContent = `${lb.length} played`;
}

// ── Navigation helpers ─────────────────────────────────────────────────────
function goHome() {
  clearTimer();
  renderHomeLB();
  show('screen-home');
}

function playAgain() {
  clearTimer();
  startQuiz();
}

// ── Init ───────────────────────────────────────────────────────────────────
bindChips('cat-row', 'category');
bindChips('diff-row', 'difficulty');
renderHomeLB();
checkLockState();

async function checkLockState() {
  const settings = await loadSettings();
  if (settings.quizLocked) {
    const errEl = document.getElementById('home-err');
    errEl.textContent = '🔒 ' + settings.lockMessage;
    errEl.style.display = 'block';
    document.getElementById('start-btn').disabled = true;
  }
}
