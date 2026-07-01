// ── Keys & constants ────────────────────────────────────────────────────────
const ADMIN_HASH_KEY     = 'football_quiz_admin_hash';
const ADMIN_SALT_KEY     = 'football_quiz_admin_salt';
const ADMIN_AUTH_KEY     = 'football_quiz_admin_auth';
const LOGIN_ATTEMPTS_KEY = 'football_quiz_login_attempts';

const DEFAULT_PASSWORD = 'test123'; // 🔑 Change via Settings tab immediately
const MAX_ATTEMPTS = 5;
const LOCKOUT_MS   = 60 * 1000;

const LB_API       = '/api/leaderboard';
const SETTINGS_API = '/api/settings';

const DEFAULT_SETTINGS = {
  mcqTimer: 30, openTimer: 60, numQuestions: 10,
  quizLocked: false,
  lockMessage: 'The quiz is temporarily closed. Please check back soon.',
};

// ── SHA-256 password hashing (Web Crypto, salted) ───────────────────────────
async function sha256Hex(text) {
  const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
  return Array.from(new Uint8Array(buf)).map(b => b.toString(16).padStart(2, '0')).join('');
}
function randomSalt() {
  const arr = new Uint8Array(16);
  crypto.getRandomValues(arr);
  return Array.from(arr).map(b => b.toString(16).padStart(2, '0')).join('');
}
async function ensurePasswordInitialized() {
  if (!localStorage.getItem(ADMIN_HASH_KEY)) {
    const salt = randomSalt();
    localStorage.setItem(ADMIN_SALT_KEY, salt);
    localStorage.setItem(ADMIN_HASH_KEY, await sha256Hex(salt + DEFAULT_PASSWORD));
  }
}
async function verifyPassword(attempt) {
  const salt = localStorage.getItem(ADMIN_SALT_KEY) || '';
  const stored = localStorage.getItem(ADMIN_HASH_KEY) || '';
  return await sha256Hex(salt + attempt) === stored;
}
async function setNewPassword(newPass) {
  const salt = randomSalt();
  localStorage.setItem(ADMIN_SALT_KEY, salt);
  localStorage.setItem(ADMIN_HASH_KEY, await sha256Hex(salt + newPass));
}

// ── Rate limiting ────────────────────────────────────────────────────────────
function getAttempts() {
  try { return JSON.parse(localStorage.getItem(LOGIN_ATTEMPTS_KEY)) || { count: 0, lockedUntil: 0 }; }
  catch { return { count: 0, lockedUntil: 0 }; }
}
function saveAttempts(a) { localStorage.setItem(LOGIN_ATTEMPTS_KEY, JSON.stringify(a)); }
function isLockedOut() { return getAttempts().lockedUntil > Date.now(); }
function registerFailedAttempt() {
  const a = getAttempts();
  a.count = (a.count || 0) + 1;
  if (a.count >= MAX_ATTEMPTS) { a.lockedUntil = Date.now() + LOCKOUT_MS; a.count = 0; }
  saveAttempts(a);
}
function resetAttempts() { saveAttempts({ count: 0, lockedUntil: 0 }); }

// ── Auth ─────────────────────────────────────────────────────────────────────
function isLoggedIn() { return sessionStorage.getItem(ADMIN_AUTH_KEY) === 'true'; }

document.getElementById('login-btn').addEventListener('click', attemptLogin);
document.getElementById('admin-pass').addEventListener('keydown', e => { if (e.key === 'Enter') attemptLogin(); });

async function attemptLogin() {
  const input = document.getElementById('admin-pass');
  const err   = document.getElementById('login-err');
  if (isLockedOut()) {
    const secsLeft = Math.ceil((getAttempts().lockedUntil - Date.now()) / 1000);
    err.textContent = `Too many attempts. Try again in ${secsLeft}s.`;
    err.style.display = 'block'; return;
  }
  await ensurePasswordInitialized();
  if (await verifyPassword(input.value)) {
    resetAttempts();
    sessionStorage.setItem(ADMIN_AUTH_KEY, 'true');
    showDashboard();
  } else {
    registerFailedAttempt();
    err.textContent = 'Incorrect password.';
    err.style.display = 'block';
    input.value = ''; input.focus();
  }
}

document.getElementById('logout-btn').addEventListener('click', () => {
  sessionStorage.removeItem(ADMIN_AUTH_KEY);
  document.getElementById('dashboard').style.display = 'none';
  document.getElementById('login-screen').style.display = 'flex';
});

// ── API helpers ──────────────────────────────────────────────────────────────
async function apiFetch(url, options = {}) {
  const res = await fetch(url, {
    headers: { 'Content-Type': 'application/json' },
    ...options,
    body: options.body ? JSON.stringify(options.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`);
  return data;
}

async function fetchLeaderboard()     { return (await apiFetch(LB_API)).leaderboard || []; }
async function fetchSettings()        { return { ...DEFAULT_SETTINGS, ...(await apiFetch(SETTINGS_API)).settings }; }
async function saveSettings(partial)  { return (await apiFetch(SETTINGS_API, { method: 'POST', body: partial })).settings; }
async function deleteEntry(index)     { return (await apiFetch(LB_API, { method: 'DELETE', body: { index } })).leaderboard || []; }
async function clearLeaderboard()     { return (await apiFetch(LB_API, { method: 'DELETE', body: { all: true } })).leaderboard || []; }

// ── Dashboard ────────────────────────────────────────────────────────────────
async function showDashboard() {
  document.getElementById('login-screen').style.display = 'none';
  document.getElementById('dashboard').style.display = 'block';
  showLoading(true);
  await Promise.all([renderOverview(), renderLeaderboardTable(), loadSettingsIntoForm()]);
  showLoading(false);
}

function showLoading(on) {
  document.getElementById('dash-loading').style.display = on ? 'flex' : 'none';
  document.getElementById('dash-content').style.display = on ? 'none' : 'block';
}

// ── Tabs ──────────────────────────────────────────────────────────────────────
document.querySelectorAll('.tab-btn').forEach(btn => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.tab-btn').forEach(b => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach(p => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById('tab-' + btn.dataset.tab).classList.add('active');
  });
});

// ── Overview tab ──────────────────────────────────────────────────────────────
async function renderOverview() {
  const [lb, settings] = await Promise.all([fetchLeaderboard(), fetchSettings()]);

  document.getElementById('stat-games').textContent   = lb.length;
  document.getElementById('stat-players').textContent = new Set(lb.map(e => e.name.toLowerCase())).size;
  const avgPct = lb.length ? Math.round(lb.reduce((s, e) => s + (e.pct || 0), 0) / lb.length) : 0;
  document.getElementById('stat-avg').textContent  = avgPct + '%';
  document.getElementById('stat-top').textContent  = lb.length ? Math.max(...lb.map(e => e.score)) : 0;

  const lockToggle = document.getElementById('lock-toggle');
  lockToggle.checked = settings.quizLocked;
  updateStatusText(settings.quizLocked);
  lockToggle.onchange = async () => {
    lockToggle.disabled = true;
    try { await saveSettings({ quizLocked: lockToggle.checked }); }
    catch { lockToggle.checked = !lockToggle.checked; }
    updateStatusText(lockToggle.checked);
    lockToggle.disabled = false;
  };

  const recentList = document.getElementById('recent-list');
  const recent = [...lb].sort((a, b) => (b.id || 0) - (a.id || 0)).slice(0, 8);
  recentList.innerHTML = recent.length ? recent.map(e => `
    <div class="recent-row">
      <div>
        <div class="recent-name">${escapeHtml(e.name)}</div>
        <div class="recent-meta">${escapeHtml(e.category)} · ${escapeHtml(e.difficulty)} · ${escapeHtml(e.date || '')}</div>
      </div>
      <div class="recent-score">${e.score} pts</div>
    </div>`).join('') : '<p class="empty-state">No games played yet.</p>';
}

function updateStatusText(locked) {
  document.getElementById('status-label').textContent = locked ? 'Closed to players'   : 'Open to players';
  document.getElementById('status-sub').textContent   = locked
    ? 'Players will see your lock message instead of the quiz form.'
    : 'Players can start the quiz right now.';
}

// ── Leaderboard tab ───────────────────────────────────────────────────────────
async function renderLeaderboardTable() {
  const lb = await fetchLeaderboard();
  const tbody    = document.getElementById('lb-table-body');
  const emptyMsg = document.getElementById('lb-empty');
  const table    = document.getElementById('lb-table');

  if (!lb.length) {
    table.style.display = 'none'; emptyMsg.style.display = 'block'; return;
  }
  table.style.display = 'table'; emptyMsg.style.display = 'none';

  tbody.innerHTML = lb.map((e, i) => `
    <tr>
      <td>${i + 1}</td>
      <td>${escapeHtml(e.name)}</td>
      <td class="td-score">${e.score}</td>
      <td>${e.pct ?? '—'}%</td>
      <td>${escapeHtml(e.category)}</td>
      <td>${escapeHtml(e.difficulty)}</td>
      <td>${escapeHtml(e.date || '—')}</td>
      <td><button class="row-del-btn" data-idx="${i}">Remove</button></td>
    </tr>`).join('');

  tbody.querySelectorAll('.row-del-btn').forEach(btn => {
    btn.addEventListener('click', async () => {
      btn.disabled = true; btn.textContent = '…';
      try {
        await deleteEntry(parseInt(btn.dataset.idx, 10));
        await renderLeaderboardTable();
        await renderOverview();
      } catch { btn.disabled = false; btn.textContent = 'Remove'; }
    });
  });
}

document.getElementById('clear-lb-btn').addEventListener('click', async () => {
  if (!confirm('Remove all leaderboard entries? This cannot be undone.')) return;
  await clearLeaderboard();
  await renderLeaderboardTable();
  await renderOverview();
});

document.getElementById('export-btn').addEventListener('click', async () => {
  const lb = await fetchLeaderboard();
  if (!lb.length) return;
  const header = ['Rank','Name','Score','Percent','Category','Difficulty','Date'];
  const rows = lb.map((e, i) => [i+1, e.name, e.score, e.pct??'', e.category, e.difficulty, e.date||'']);
  const csv = [header,...rows].map(r => r.map(v => `"${String(v).replace(/"/g,'""')}"`).join(',')).join('\n');
  const a = Object.assign(document.createElement('a'), {
    href: URL.createObjectURL(new Blob([csv], { type: 'text/csv' })),
    download: 'football-quiz-leaderboard.csv',
  });
  a.click(); URL.revokeObjectURL(a.href);
});

// ── Settings tab ───────────────────────────────────────────────────────────────
async function loadSettingsIntoForm() {
  const s = await fetchSettings();
  document.getElementById('set-numq').value       = s.numQuestions;
  document.getElementById('set-mcq-timer').value  = s.mcqTimer;
  document.getElementById('set-open-timer').value = s.openTimer;
  document.getElementById('set-lock-msg').value   = s.lockMessage;
}

document.getElementById('save-settings-btn').addEventListener('click', async () => {
  const btn = document.getElementById('save-settings-btn');
  btn.disabled = true;
  try {
    await saveSettings({
      numQuestions: parseInt(document.getElementById('set-numq').value, 10)       || 10,
      mcqTimer:     parseInt(document.getElementById('set-mcq-timer').value, 10)  || 30,
      openTimer:    parseInt(document.getElementById('set-open-timer').value, 10) || 60,
      lockMessage:  document.getElementById('set-lock-msg').value.trim() || DEFAULT_SETTINGS.lockMessage,
    });
    await loadSettingsIntoForm();
    flashConfirm('save-confirm');
  } catch (e) { alert('Failed to save: ' + e.message); }
  btn.disabled = false;
});

document.getElementById('save-pass-btn').addEventListener('click', async () => {
  const val = document.getElementById('new-pass').value.trim();
  if (!val) return;
  if (val.length < 6) { alert('Use at least 6 characters.'); return; }
  await setNewPassword(val);
  document.getElementById('new-pass').value = '';
  flashConfirm('pass-confirm');
});

document.getElementById('reset-settings-btn').addEventListener('click', async () => {
  if (!confirm('Reset quiz settings to defaults?')) return;
  await saveSettings({ ...DEFAULT_SETTINGS });
  await loadSettingsIntoForm();
  await renderOverview();
});

document.getElementById('wipe-lb-btn').addEventListener('click', async () => {
  if (!confirm('Permanently delete every leaderboard entry?')) return;
  await clearLeaderboard();
  await renderLeaderboardTable();
  await renderOverview();
});

// ── Helpers ────────────────────────────────────────────────────────────────────
function clamp(n, min, max) { return Math.min(max, Math.max(min, n)); }
function flashConfirm(id) {
  const el = document.getElementById(id);
  el.style.display = 'inline';
  setTimeout(() => { el.style.display = 'none'; }, 2500);
}
function escapeHtml(str) {
  return String(str ?? '').replace(/[&<>"']/g, c =>
    ({ '&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;' }[c]));
}

// ── Init ────────────────────────────────────────────────────────────────────────
ensurePasswordInitialized();
if (isLoggedIn()) showDashboard();
