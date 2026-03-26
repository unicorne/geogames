/* ════════════════════════════════════════════
   FLAG MASTER — Game Engine
   ════════════════════════════════════════════ */

const API_URL = 'api.php';
const GAME_DURATION = 30;
const FLAG_CDN = 'https://flagcdn.com/w320/';

// ── State ──
const state = {
  screen: 'menu',
  user: null,       // { username, token }
  score: 0,
  streak: 0,
  bestStreak: 0,
  correct: 0,
  wrong: 0,
  timeLeft: GAME_DURATION,
  timer: null,
  currentQ: null,
  nextQ: null,
  answering: false,
  questionStart: 0,
  preloaded: [],
};

// ── DOM refs ──
const $ = (sel) => document.querySelector(sel);
const $$ = (sel) => document.querySelectorAll(sel);

// ── Init ──
document.addEventListener('DOMContentLoaded', () => {
  // Check saved session
  const saved = localStorage.getItem('flagmaster_user');
  if (saved) {
    try {
      state.user = JSON.parse(saved);
      updateAuthUI();
    } catch(e) { localStorage.removeItem('flagmaster_user'); }
  }

  // Event listeners
  $('#btn-login').addEventListener('click', handleLogin);
  $('#btn-register').addEventListener('click', handleRegister);
  $('#btn-play').addEventListener('click', startGame);
  $('#btn-again').addEventListener('click', startGame);
  $('#btn-menu').addEventListener('click', () => showScreen('menu'));

  $('#btn-logout').addEventListener('click', logout);

  // Auth input enter key
  $('#input-pass').addEventListener('keydown', (e) => {
    if (e.key === 'Enter') handleLogin();
  });

  // Flag card clicks
  $$('.flag-card').forEach((card, i) => {
    card.addEventListener('click', () => handleAnswer(i));
  });

  // Keyboard input
  document.addEventListener('keydown', handleKeydown);

  // Load leaderboard
  loadLeaderboard();
  showScreen('menu');
});

// ── Keyboard ──
function handleKeydown(e) {
  if (state.screen === 'game' && !state.answering) {
    const keyMap = { '1': 0, '2': 1, '3': 2, '4': 3 };
    if (e.key in keyMap) {
      e.preventDefault();
      handleAnswer(keyMap[e.key]);
    }
  }
  if (state.screen === 'results' && e.key === 'Enter') {
    startGame();
  }
  if (state.screen === 'menu' && e.key === 'Enter' && document.activeElement.tagName !== 'INPUT') {
    startGame();
  }
}

// ── Screen Management ──
function showScreen(name) {
  state.screen = name;
  $$('.screen').forEach(s => s.classList.remove('active'));
  const el = $(`#screen-${name}`);
  el.classList.add('active');
}

// ── Auth ──
async function handleLogin() {
  const username = $('#input-user').value.trim();
  const password = $('#input-pass').value;
  if (!username || !password) return showMsg('Enter username and password', 'error');

  try {
    const res = await apiCall({ action: 'login', username, password });
    if (res.error) return showMsg(res.error, 'error');
    state.user = { username: res.username, token: res.token, password };
    localStorage.setItem('flagmaster_user', JSON.stringify(state.user));
    updateAuthUI();
    showMsg(`Welcome back, ${res.username}!`, 'success');
  } catch(e) {
    // Fallback to local mode
    state.user = { username, token: null, password };
    localStorage.setItem('flagmaster_user', JSON.stringify(state.user));
    updateAuthUI();
    showMsg('Offline mode — scores saved locally', 'success');
  }
}

async function handleRegister() {
  const username = $('#input-user').value.trim();
  const password = $('#input-pass').value;
  if (!username || !password) return showMsg('Enter username and password', 'error');

  try {
    const res = await apiCall({ action: 'register', username, password });
    if (res.error) return showMsg(res.error, 'error');
    state.user = { username: res.username, token: res.token, password };
    localStorage.setItem('flagmaster_user', JSON.stringify(state.user));
    updateAuthUI();
    showMsg(`Account created! Welcome, ${res.username}!`, 'success');
  } catch(e) {
    state.user = { username, token: null, password };
    localStorage.setItem('flagmaster_user', JSON.stringify(state.user));
    updateAuthUI();
    showMsg('Offline mode — scores saved locally', 'success');
  }
}

function logout() {
  state.user = null;
  localStorage.removeItem('flagmaster_user');
  updateAuthUI();
}

function updateAuthUI() {
  const authForm = $('#auth-form');
  const authLogged = $('#auth-logged');
  if (state.user) {
    authForm.style.display = 'none';
    authLogged.style.display = 'flex';
    $('#logged-username').textContent = state.user.username;
  } else {
    authForm.style.display = 'block';
    authLogged.style.display = 'none';
  }
}

function showMsg(text, type) {
  const el = $('#auth-msg');
  el.textContent = text;
  el.className = 'msg ' + type;
  clearTimeout(el._t);
  el._t = setTimeout(() => { el.textContent = ''; el.className = 'msg'; }, 4000);
}

// ── API ──
async function apiCall(data) {
  const res = await fetch(API_URL, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  return res.json();
}

// ── Leaderboard ──
async function loadLeaderboard() {
  // Try server first
  try {
    const res = await fetch(`${API_URL}?action=leaderboard`);
    const data = await res.json();
    if (data.leaderboard) {
      renderLeaderboard(data.leaderboard);
      return;
    }
  } catch(e) {}

  // Fallback to local
  const local = JSON.parse(localStorage.getItem('flagmaster_scores') || '[]');
  renderLeaderboard(local);
}

function renderLeaderboard(scores) {
  $$('.lb-list').forEach(el => {
    if (!scores.length) {
      el.innerHTML = '<div class="lb-empty">No scores yet. Be the first!</div>';
      return;
    }
    el.innerHTML = scores.slice(0, 10).map((s, i) => `
      <div class="lb-row">
        <span class="lb-rank">${i + 1}</span>
        <span class="lb-name">${escHtml(s.username)}</span>
        <span class="lb-score">${s.score.toLocaleString()}</span>
      </div>
    `).join('');
  });
}

function escHtml(s) {
  const d = document.createElement('div');
  d.textContent = s;
  return d.innerHTML;
}

// ── Question Generation ──
function generateQuestion() {
  const correct = COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)];
  const wrongSet = new Set([correct.code]);
  const options = [correct];

  while (options.length < 4) {
    const c = COUNTRIES[Math.floor(Math.random() * COUNTRIES.length)];
    if (!wrongSet.has(c.code)) {
      wrongSet.add(c.code);
      options.push(c);
    }
  }

  // Shuffle options
  for (let i = options.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [options[i], options[j]] = [options[j], options[i]];
  }

  return {
    country: correct,
    options,
    correctIndex: options.indexOf(correct),
  };
}

function preloadFlags(question) {
  return question.options.map(c => {
    const img = new Image();
    img.src = FLAG_CDN + c.code + '.png';
    return img;
  });
}

// ── Game Flow ──
function startGame() {
  state.score = 0;
  state.streak = 0;
  state.bestStreak = 0;
  state.correct = 0;
  state.wrong = 0;
  state.timeLeft = GAME_DURATION;
  state.answering = false;

  showScreen('game');
  updateHUD();

  // Generate first + next questions
  state.currentQ = generateQuestion();
  state.nextQ = generateQuestion();
  state.preloaded = preloadFlags(state.nextQ);

  showQuestion(state.currentQ);
  startTimer();
}

function showQuestion(q) {
  state.answering = false;
  state.questionStart = performance.now();

  // Update country name
  $('.country-name').textContent = q.country.name;

  // Update flag images
  const cards = $$('.flag-card');
  cards.forEach((card, i) => {
    card.className = 'flag-card';
    const img = card.querySelector('.flag-img');
    img.src = FLAG_CDN + q.options[i].code + '.png';
    img.alt = 'Flag option ' + (i + 1);

    // Trigger entrance animation
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        card.classList.add('visible');
      });
    });
  });
}

function handleAnswer(index) {
  if (state.answering || state.screen !== 'game') return;
  state.answering = true;

  const q = state.currentQ;
  const cards = $$('.flag-card');
  const isCorrect = index === q.correctIndex;
  const responseTime = performance.now() - state.questionStart;

  if (isCorrect) {
    cards[index].classList.add('correct');
    state.streak++;
    state.correct++;
    if (state.streak > state.bestStreak) state.bestStreak = state.streak;

    // Calculate score: base 100 + speed bonus (up to 100) * streak multiplier
    const speedBonus = Math.max(0, Math.round((3000 - responseTime) / 30));
    const multiplier = 1 + Math.min(state.streak - 1, 9) * 0.1;
    const points = Math.round((100 + speedBonus) * multiplier);
    state.score += points;

    // Show score popup
    showScorePopup(cards[index], '+' + points);
  } else {
    cards[index].classList.add('wrong');
    cards[q.correctIndex].classList.add('correct');
    state.streak = 0;
    state.wrong++;
  }

  updateHUD();

  // Transition to next question
  const delay = isCorrect ? 180 : 500;
  setTimeout(() => {
    if (state.screen !== 'game') return;

    // Hide cards
    cards.forEach(c => c.classList.remove('visible', 'correct', 'wrong'));

    // Advance questions
    state.currentQ = state.nextQ;
    state.nextQ = generateQuestion();
    state.preloaded = preloadFlags(state.nextQ);

    // Show next after brief hide
    setTimeout(() => {
      if (state.screen !== 'game') return;
      showQuestion(state.currentQ);
    }, 40);
  }, delay);
}

function showScorePopup(card, text) {
  const popup = document.createElement('div');
  popup.className = 'score-popup';
  popup.textContent = text;
  const rect = card.getBoundingClientRect();
  popup.style.left = rect.left + rect.width / 2 - 30 + 'px';
  popup.style.top = rect.top - 10 + 'px';
  document.body.appendChild(popup);
  setTimeout(() => popup.remove(), 600);
}

// ── Timer ──
function startTimer() {
  if (state.timer) clearInterval(state.timer);
  state.timeLeft = GAME_DURATION;
  updateTimerBar();

  state.timer = setInterval(() => {
    state.timeLeft = Math.max(0, state.timeLeft - 0.1);
    updateTimerBar();

    if (state.timeLeft <= 0) {
      clearInterval(state.timer);
      endGame();
    }
  }, 100);
}

function updateTimerBar() {
  const pct = (state.timeLeft / GAME_DURATION) * 100;
  const bar = $('.timer-bar');
  bar.style.width = pct + '%';
  bar.classList.toggle('urgent', state.timeLeft <= 8);
  $('.time-value').textContent = Math.ceil(state.timeLeft) + 's';
}

function updateHUD() {
  $('.score-value').textContent = state.score.toLocaleString();

  const streakEl = $('.streak-value');
  streakEl.textContent = state.streak + 'x';
  streakEl.classList.toggle('streak-hot', state.streak >= 5 && state.streak < 10);
  streakEl.classList.toggle('streak-fire', state.streak >= 10);
}

// ── End Game ──
async function endGame() {
  showScreen('results');

  // Animate score count-up
  const finalScore = state.score;
  $('.final-score').textContent = '0';
  animateCounter($('.final-score'), 0, finalScore, 800);

  // Stats
  const total = state.correct + state.wrong;
  const accuracy = total > 0 ? Math.round((state.correct / total) * 100) : 0;
  $('#stat-correct').textContent = state.correct;
  $('#stat-accuracy').textContent = accuracy + '%';
  $('#stat-streak').textContent = state.bestStreak;

  // Save score
  await saveScore(finalScore);

  // Reload leaderboard
  loadLeaderboard();
}

function animateCounter(el, from, to, duration) {
  const start = performance.now();
  function tick(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3); // ease-out cubic
    const val = Math.round(from + (to - from) * eased);
    el.textContent = val.toLocaleString();
    if (p < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

async function saveScore(score) {
  const entry = {
    username: state.user?.username || 'Guest',
    score,
    correct: state.correct,
    wrong: state.wrong,
    bestStreak: state.bestStreak,
    date: new Date().toISOString(),
  };

  // Try server
  if (state.user?.username) {
    try {
      const payload = {
        action: 'submit',
        username: state.user.username,
        score,
        correct: state.correct,
        wrong: state.wrong,
        bestStreak: state.bestStreak,
      };
      // Send token, and also password as fallback for stale tokens
      if (state.user.token) payload.token = state.user.token;
      if (state.user.password) payload.password = state.user.password;

      const res = await apiCall(payload);
      if (res.ok) {
        // Update token if server issued a new one
        if (res.token) {
          state.user.token = res.token;
          localStorage.setItem('flagmaster_user', JSON.stringify(state.user));
        }
        return;
      }
    } catch(e) {}
  }

  // Local fallback — always save locally so scores are never lost
  saveScoreLocally(entry);
}

function saveScoreLocally(entry) {
  const scores = JSON.parse(localStorage.getItem('flagmaster_scores') || '[]');
  scores.push(entry);
  scores.sort((a, b) => b.score - a.score);
  scores.splice(50);
  localStorage.setItem('flagmaster_scores', JSON.stringify(scores));
}
