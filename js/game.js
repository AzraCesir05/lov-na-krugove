// ---------- DOM ----------
const canvas = document.getElementById("gameCanvas");
const ctx = canvas.getContext("2d");

const startBtn = document.getElementById("startGame");
const muteBtn = document.getElementById("muteBtn");
const scoreDisplay = document.getElementById("currentScore");
const highScoreDisplay = document.getElementById("highScore");
const timeDisplay = document.getElementById("timeLeft");

// ---------- SCORE / STATE ----------
let score = 0;
let _scoreDirty = true;
let highScore = parseInt(localStorage.getItem("highScore")) || 0;
highScoreDisplay.textContent = highScore;

let gameActive = false;
let timeLeft = 60;
let lastFrame = 0;
let shieldOrbitAngle = 0; 
let timerInterval = null;

// ---------- AUDIO ----------
let isMuted = false;
let backgroundMusic, eatSound, explosionSound, shieldSound, clockSound, gameOverSound, timerSound;

function initAudio() {
  backgroundMusic = new Audio("audio/background-music.mp3");
  backgroundMusic.loop = true;
  backgroundMusic.volume = 0.01;

  eatSound = new Audio("audio/eat.wav");
  eatSound.volume = 0.8;

  explosionSound = new Audio("audio/explosion.mp3");
  explosionSound.volume = 0.8;

  shieldSound = new Audio("audio/shield.wav");
  shieldSound.volume = 0.8;

  clockSound = new Audio("audio/clock.mp3");
  clockSound.volume = 0.7;

  gameOverSound = new Audio("audio/gameover.mp3");
  gameOverSound.volume = 0.7;

  timerSound = new Audio("audio/timer.mp3");
  timerSound.volume = 0.5;
}

window.addEventListener("DOMContentLoaded", () => {
  initAudio();
  if (!isMuted && backgroundMusic) {
    backgroundMusic.play().catch(() => {});
  }
});

function playSound(sound, { restart = true } = {}) {
  if (!sound || isMuted) return;
  try {
    if (restart) sound.currentTime = 0;
    const p = sound.play();
    if (p) p.catch(() => {});
  } catch {}
}

// ✅ “Samo jednom” zvuk (anti-spam)
let lastEatAt = 0;
function playEatOnce() {
  const now = performance.now();
  if (now - lastEatAt < 70) return;
  lastEatAt = now;
  playSound(eatSound);
}

function stopTimerSound() {
  if (!timerSound) return;
  timerSound.pause();
  timerSound.currentTime = 0;
}

muteBtn.addEventListener("click", () => {
  isMuted = !isMuted;

  if (isMuted) {
    muteBtn.textContent = "🔇";
    muteBtn.classList.add("muted");
    if (backgroundMusic) backgroundMusic.pause();
    stopTimerSound();
  } else {
    muteBtn.textContent = "🔊";
    muteBtn.classList.remove("muted");
    if (backgroundMusic) backgroundMusic.play().catch(() => {});
  }
});

// ---------- COLORS ----------
const foodColors = ["#F8AD9D", "#FFD93D", "#6BCB77", "#4D96FF", "#FF6B9D", "#C780FA", "#FFA500", "#00D9FF"];
const enemyColors = ["#ff5c5c", "#ff4444", "#DC143C", "#A72B36", "#7B0D1E"];

// ---------- GAME MECHANICS (tuning) ----------
const SPEED_MULT = 0.75; // sporije sve
const PLAYER_START_R = 12;

const PLAYER_GROWTH = 1.9; // malo brže nego prije
const ENEMY_GROWTH  = 1.0;

const FOOD_MIN_MULT  = 0.35;
const FOOD_MAX_MULT  = 0.55;
const ENEMY_MIN_MULT = 0.90;
const ENEMY_MAX_MULT = 1.35;

const ENEMY_CHASE_STRENGTH = 0.9;
const ENEMY_MIN_SPEED = 0.75;
const ENEMY_MAX_SPEED = 1.6;

// svi krugovi random smjer + povremena promjena smjera
const DIR_CHANGE_MIN = 0.7;
const DIR_CHANGE_MAX = 1.8;

// ---------- INPUT (mouse) ----------
let mouseX = canvas.width / 2;
let mouseY = canvas.height / 2;

canvas.addEventListener("mousemove", (e) => {
  const rect = canvas.getBoundingClientRect();
  const sx = canvas.width / rect.width;
  const sy = canvas.height / rect.height;
  mouseX = (e.clientX - rect.left) * sx;
  mouseY = (e.clientY - rect.top) * sy;
});


// ---------- INPUT (touch) ----------
function setPointerFromEvent(clientX, clientY) {
  const rect = canvas.getBoundingClientRect();
  const sx = canvas.width / rect.width;
  const sy = canvas.height / rect.height;
  mouseX = (clientX - rect.left) * sx;
  mouseY = (clientY - rect.top) * sy;
}

// spriječi scroll/zoom dok igraš po canvasu
canvas.style.touchAction = "none";

canvas.addEventListener("touchstart", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  if (!t) return;
  setPointerFromEvent(t.clientX, t.clientY);
}, { passive: false });

canvas.addEventListener("touchmove", (e) => {
  e.preventDefault();
  const t = e.touches[0];
  if (!t) return;
  setPointerFromEvent(t.clientX, t.clientY);
}, { passive: false });

canvas.addEventListener("touchend", (e) => {
  e.preventDefault();
}, { passive: false });




// ---------- HELPERS ----------
function clamp(v, min, max) { return Math.max(min, Math.min(max, v)); }
function rand(min, max) { return Math.random() * (max - min) + min; }
function randInt(min, max) { return Math.floor(rand(min, max + 1)); }

function dist2(ax, ay, bx, by) {
  const dx = ax - bx, dy = ay - by;
  return dx * dx + dy * dy;
}

// ✅ precizna krug-krug kolizija
function circlesCollide(a, b) {
  const r = a.r + b.r;
  return dist2(a.x, a.y, b.x, b.y) <= r * r;
}

function bounce(c) {
  if (c.x - c.r < 0) { c.x = c.r; c.vx *= -1; }
  if (c.x + c.r > canvas.width) { c.x = canvas.width - c.r; c.vx *= -1; }
  if (c.y - c.r < 0) { c.y = c.r; c.vy *= -1; }
  if (c.y + c.r > canvas.height) { c.y = canvas.height - c.r; c.vy *= -1; }
}

function maybeChangeDirection(c, dt) {
  c._dirTimer -= dt;
  if (c._dirTimer <= 0) {
    const speed = Math.hypot(c.vx, c.vy) || 1;
    const angle = rand(0, Math.PI * 2);
    c.vx = Math.cos(angle) * speed * SPEED_MULT;
    c.vy = Math.sin(angle) * speed * SPEED_MULT;
    c._dirTimer = rand(DIR_CHANGE_MIN, DIR_CHANGE_MAX);
  }
}

function safeSpawn(r) {
  let tries = 0;
  while (tries < 80) {
    const x = rand(r, canvas.width - r);
    const y = rand(r, canvas.height - r);
    const d = Math.sqrt(dist2(x, y, player.x, player.y));
    if (d > 140) return { x, y };
    tries++;
  }
  return { x: rand(r, canvas.width - r), y: rand(r, canvas.height - r) };
}

// ---------- ENTITIES ----------
const player = {
  x: canvas.width / 2,
  y: canvas.height / 2,
  r: PLAYER_START_R,
  color: "#4D9078",
  hasShield: false
};

let foods = [];
let enemies = [];
let specials = [];  // bomb/clock/shield
let particles = []; // eksplozija

// ---------- SPAWN ----------
function makeMovingCircle({ x, y, r, color, type }) {
  const speed = rand(0.55, 1.25); // sporije
  const angle = rand(0, Math.PI * 2);
  return {
    x, y, r,
    vx: Math.cos(angle) * speed * SPEED_MULT,
    vy: Math.sin(angle) * speed * SPEED_MULT,
    color,
    type,
    eaten: false,
    _dirTimer: rand(DIR_CHANGE_MIN, DIR_CHANGE_MAX),

    // bomb extra
    tLeft: type === "bomb" ? 5 : 0,
    _bombTick: 1
  };
}

function spawnFood() {
  const minR = Math.max(6, player.r * FOOD_MIN_MULT);
  const maxR = Math.max(minR + 2, player.r * FOOD_MAX_MULT);
  const r = rand(minR, maxR);
  const { x, y } = safeSpawn(r);
  const color = foodColors[randInt(0, foodColors.length - 1)];
  foods.push(makeMovingCircle({ x, y, r, color, type: "food" }));
}

function spawnEnemy() {
  const minR = Math.max(10, player.r * ENEMY_MIN_MULT);
  const maxR = Math.max(minR + 3, player.r * ENEMY_MAX_MULT);
  const r = rand(minR, maxR);
  const { x, y } = safeSpawn(r);
  const color = enemyColors[randInt(0, enemyColors.length - 1)];
  enemies.push(makeMovingCircle({ x, y, r, color, type: "enemy" }));
}

// specijalni
let bombsSpawned = 0, clocksSpawned = 0, shieldsSpawned = 0;

function spawnBomb() {
  if (bombsSpawned >= 5) return;
  bombsSpawned++;
  const r = 16;
  const { x, y } = safeSpawn(r);
  specials.push(makeMovingCircle({ x, y, r, color: "#5C5C5C", type: "bomb" }));
}

function spawnClock() {
  if (clocksSpawned >= 5) return;
  clocksSpawned++;
  const r = 14;
  const { x, y } = safeSpawn(r);
  specials.push(makeMovingCircle({ x, y, r, color: "#FFD700", type: "clock" }));
}

function spawnShield() {
  if (shieldsSpawned >= 5) return;
  shieldsSpawned++;
  const r = 13;
  const { x, y } = safeSpawn(r);
  specials.push(makeMovingCircle({ x, y, r, color: "#4D9FFF", type: "shield" }));
}

// ---------- EXPLOSION ----------
function createExplosion(x, y) {
  for (let i = 0; i < 60; i++) {
    const sp = rand(1.5, 5.5);
    const a = rand(0, Math.PI * 2);
    particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: rand(0.35, 0.7),
      size: rand(1.5, 4.0)
    });
  }

}
// mali “pop” efekat kad pojedeš krug
function createPop(x, y, color) {
  const n = 18;
  for (let i = 0; i < n; i++) {
    const sp = rand(0.9, 2.8);
    const a = rand(0, Math.PI * 2);
    particles.push({
      x, y,
      vx: Math.cos(a) * sp,
      vy: Math.sin(a) * sp,
      life: rand(0.18, 0.35),
      size: rand(1.2, 3.0),
      color: color || "rgba(255,255,255,0.9)"
    });
  }
}


// ---------- UI / STORAGE ----------
function updateHomeScore() {
  saveScoresIfNeeded();
}


let _lastSavedScore = null;
let _lastSavedHighScore = null;

function saveScoresIfNeeded() {
  // localStorage je spor ako ga zoveš 60x u sekundi → može “zalediti” igru
  if (_lastSavedScore !== score) {
    localStorage.setItem("currentScore", String(score));
    _lastSavedScore = score;
  }
  if (_lastSavedHighScore !== highScore) {
    localStorage.setItem("highScore", String(highScore));
    _lastSavedHighScore = highScore;
  }
}

function setScoreUI() {
  scoreDisplay.textContent = score;
  highScoreDisplay.textContent = highScore;
  timeDisplay.textContent = timeLeft;
}

// ---------- BOMB eat (garant: nema timer zvuka poslije) ----------
function eatBomb(b) {
  b.eaten = true;
  b.tLeft = 0;
  b._bombTick = 999;
  stopTimerSound();
  score += 50;
  _scoreDirty = true;
  playEatOnce();
}

// ---------- GAME LOOP ----------
function update(dt) {
  
  // orbit animacija (samo ako ima štit)
if (player.hasShield) {
  shieldOrbitAngle += dt * 2.6; // brzina rotacije (podešavaj 1.5 - 4)
} else {
  shieldOrbitAngle = 0;
}
  
    // smooth player -> mouse
  const follow = 12;
  player.x += (mouseX - player.x) * (1 - Math.exp(-follow * dt));
  player.y += (mouseY - player.y) * (1 - Math.exp(-follow * dt));
  player.x = clamp(player.x, player.r, canvas.width - player.r);
  player.y = clamp(player.y, player.r, canvas.height - player.r);

  // move foods
  for (const f of foods) {
    if (f.eaten) continue;
    f.x += f.vx; f.y += f.vy;
    maybeChangeDirection(f, dt);
    bounce(f);
  }

  // move enemies (chase + random change)
  for (const e of enemies) {
    if (e.eaten) continue;

    const dx = player.x - e.x;
    const dy = player.y - e.y;
    const d = Math.hypot(dx, dy) || 1;
    const ux = dx / d, uy = dy / d;

    // chase pull
    e.vx += ux * ENEMY_CHASE_STRENGTH * dt * 30;
    e.vy += uy * ENEMY_CHASE_STRENGTH * dt * 30;

    // still random direction changes (project requirement)
    maybeChangeDirection(e, dt);

    // clamp speed
    const sp = Math.hypot(e.vx, e.vy) || 1;
    const cl = clamp(sp, ENEMY_MIN_SPEED, ENEMY_MAX_SPEED);
    e.vx = (e.vx / sp) * cl;
    e.vy = (e.vy / sp) * cl;

    e.x += e.vx; e.y += e.vy;
    bounce(e);
  }

  // move specials (no bomb tick here!)
  for (const s of specials) {
    if (s.eaten) continue;
    s.x += s.vx; s.y += s.vy;
    maybeChangeDirection(s, dt);
    bounce(s);
  }

  // particles
  particles = particles.filter(p => {
    p.life -= dt;
    p.x += p.vx; p.y += p.vy;
    p.vx *= 0.98; p.vy *= 0.98;
    return p.life > 0;
  });

  // collisions: food
  for (const f of foods) {
    if (f.eaten) continue;
    if (circlesCollide(player, f)) {
      f.eaten = true;
      score += 10;
      _scoreDirty = true;
      playEatOnce();

      
      createPop(f.x, f.y, f.color);
const maxR = Math.min(canvas.width, canvas.height) * 0.35;
      player.r = Math.min(player.r + PLAYER_GROWTH, maxR);

      if (player.r >= maxR) { endGame("Osvojio si cijeli ekran! 🎉"); return; }
    }
  }

  // collisions: enemy
  for (const e of enemies) {
    if (e.eaten) continue;

    if (circlesCollide(player, e)) {
      if (player.r > e.r * 1.15) {
        e.eaten = true;
        score += 30;
        _scoreDirty = true;
        playEatOnce();

        
        createPop(e.x, e.y, e.color);
const maxR = Math.min(canvas.width, canvas.height) * 0.35;
        player.r = Math.min(player.r + ENEMY_GROWTH, maxR);

        if (player.r >= maxR) { endGame("Osvojio si cijeli ekran! 🎉"); return; }
      } else {
        if (player.hasShield) {
          player.hasShield = false;
          playSound(shieldSound);
          e.eaten = true;
        
          createPop(e.x, e.y, e.color);
} else {
          endGame("Pojeo te je veći krug!");
          return;
        }
      }
    }
  }

  // collisions: specials FIRST (da se timer ne čuje kad je pojedeš)
  for (const s of specials) {
    if (s.eaten) continue;
    if (!circlesCollide(player, s)) continue;

    if (s.type === "bomb") { eatBomb(s); continue; }

    s.eaten = true;

    if (s.type === "clock") {
      timeLeft += 10;
      playSound(clockSound);
    }
    if (s.type === "shield") {
      player.hasShield = true;
      playSound(shieldSound);
    }
  }

  // bomb timer tick AFTER collisions
  for (const s of specials) {
    if (s.eaten) continue;
    if (s.type !== "bomb") continue;

    s._bombTick -= dt;
    if (s._bombTick <= 0) {
      s._bombTick = 1;
      s.tLeft -= 1;
      if (s.tLeft > 0) playSound(timerSound);
    }

    if (s.tLeft <= 0) {
      s.eaten = true;
      createExplosion(s.x, s.y);
      playSound(explosionSound);

      setTimeout(() => {
        if (gameActive) endGame("Eksplodirala je bomba!");
      }, 450);
    }
  }

  // cleanup
  foods = foods.filter(f => !f.eaten);
  enemies = enemies.filter(e => !e.eaten);
  specials = specials.filter(s => !s.eaten);

  // UI update
  if (score > highScore) highScore = score;
  setScoreUI();
  _lastSavedScore = null;
  _lastSavedHighScore = null;
  _scoreDirty = true;
  _scoreDirty = true;
  updateHomeScore();
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);

  // subtle bg
  ctx.save();
  ctx.fillStyle = "rgba(15, 26, 31, 0.18)";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.restore();

  for (const f of foods) drawCircle(f.x, f.y, f.r, f.color, { glow: true });
  for (const e of enemies) drawCircle(e.x, e.y, e.r, e.color, { glow: true });

  for (const s of specials) {
    if (s.type === "bomb") {
      drawCircle(s.x, s.y, s.r, "#5C5C5C", { glow: true, ring: "rgba(255,0,0,0.65)" });
      drawEmoji("💣", s.x, s.y, 18);
      drawBombTimer(s);
    } else if (s.type === "clock") {
      drawCircle(s.x, s.y, s.r, "#FFD700", { glow: true, ring: "rgba(255,215,0,0.65)" });
      drawEmoji("⏰", s.x, s.y, 16);
    } else if (s.type === "shield") {
      drawCircle(s.x, s.y, s.r, "#4D9FFF", { glow: true, ring: "rgba(77,159,255,0.65)" });
      drawEmoji("🛡️", s.x, s.y, 16);
    }
  }

  drawCircle(player.x, player.y, player.r, player.color, {
    glow: true,
    ring: player.hasShield ? "rgba(77,159,255,0.9)" : null
});
    drawShieldOrbit();



  for (const p of particles) {
    const alpha = Math.max(0, p.life / 0.7);
    ctx.save();
    ctx.globalAlpha = alpha;
    ctx.beginPath();
    ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
    ctx.fillStyle = (p.color || "rgba(255,120,0,1)");
    ctx.fill();
    ctx.restore();
  }
}

function drawCircle(x, y, r, color, opt = {}) {
  ctx.save();

  // glow
  if (opt.glow) {
    ctx.shadowColor = color;
    ctx.shadowBlur = Math.max(12, r * 1.1);
  } else {
    ctx.shadowBlur = 0;
  }

  // glass gradient (bez crnog centra)
  const grad = ctx.createRadialGradient(
    x - r * 0.35, y - r * 0.35, r * 0.15,
    x, y, r
  );
  grad.addColorStop(0, shadeColor(color, +28));
  grad.addColorStop(0.45, color);
  grad.addColorStop(1, shadeColor(color, -14));

  ctx.beginPath();
  ctx.arc(x, y, r, 0, Math.PI * 2);
  ctx.fillStyle = grad;
  ctx.fill();

  // highlight
  ctx.shadowBlur = 0;
  ctx.globalAlpha = 0.22;
  ctx.beginPath();
  ctx.arc(x - r * 0.25, y - r * 0.25, r * 0.35, 0, Math.PI * 2);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.globalAlpha = 1;

  // ring (shield/special)
  if (opt.ring) {
    ctx.lineWidth = 3;
    ctx.strokeStyle = opt.ring;
    ctx.stroke();
  }

  ctx.restore();
}

function drawShieldOrbit() {
  if (!player.hasShield) return;

  const ringR = player.r + 10;     // koliko dalje od playera
  const orbR  = Math.max(3, player.r * 0.14); // veličina “kuglice” na ringu

  // 2 orbita (izgled bolje)
  const a1 = shieldOrbitAngle;
  const a2 = shieldOrbitAngle + Math.PI;

  const x1 = player.x + Math.cos(a1) * ringR;
  const y1 = player.y + Math.sin(a1) * ringR;

  const x2 = player.x + Math.cos(a2) * ringR;
  const y2 = player.y + Math.sin(a2) * ringR;

  ctx.save();

  // sam prsten (tanki)
  ctx.globalAlpha = 0.55;
  ctx.lineWidth = 2;
  ctx.strokeStyle = "rgba(77,159,255,0.85)";
  ctx.beginPath();
  ctx.arc(player.x, player.y, ringR, 0, Math.PI * 2);
  ctx.stroke();

  // glow kuglice
  ctx.globalAlpha = 1;
  ctx.shadowColor = "rgba(77,159,255,0.95)";
  ctx.shadowBlur  = 18;

  // orb 1
  ctx.beginPath();
  ctx.arc(x1, y1, orbR, 0, Math.PI * 2);
  ctx.fillStyle = "#BFE6FF";
  ctx.fill();

  // orb 2
  ctx.beginPath();
  ctx.arc(x2, y2, orbR, 0, Math.PI * 2);
  ctx.fillStyle = "#BFE6FF";
  ctx.fill();

  ctx.restore();
}


function drawEmoji(emoji, x, y, sizePx) {
  ctx.save();
  ctx.font = `${sizePx}px sans-serif`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(emoji, x, y);
  ctx.restore();
}

function drawBombTimer(bomb) {
  ctx.save();
  ctx.font = `bold 14px VT323, monospace`;
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  ctx.fillStyle = "rgba(255,0,0,0.95)";
  ctx.fillText(String(Math.max(0, bomb.tLeft)), bomb.x, bomb.y + bomb.r + 8);
  ctx.restore();
}

function loop(ts) {
  if (!gameActive) return;

  const dt = Math.min(0.033, (ts - lastFrame) / 1000 || 0);
  lastFrame = ts;

  update(dt);
  draw();
  requestAnimationFrame(loop);
}

// ---------- GAME OVER OVERLAY ----------
function showGameOver(message) {
  const host = canvas.parentElement; // .canvas-wrap
  const old = host.querySelector(".game-over-screen");
  if (old) old.remove();

  const gameOverDiv = document.createElement("div");
  gameOverDiv.classList.add("game-over-screen");

  gameOverDiv.innerHTML = `
    <div class="gameover-card">
      <h2>GAME OVER</h2>
      <p>${message}</p>
      <p>Tvoj score: <strong>${score}</strong></p>
      <p>Highscore: <strong>${highScore}</strong></p>

      <div class="gameover-actions">
        <button class="btn btn-play" id="restartBtn">IGRAJ PONOVO</button>
        <a class="btn btn-quit" href="index.html">NA POČETNU</a>
      </div>
    </div>
  `;

  host.appendChild(gameOverDiv);

  gameOverDiv.querySelector("#restartBtn").addEventListener("click", () => {
    gameOverDiv.remove();
    startGame();
  });
}

// ---------- START / END ----------
startBtn.addEventListener("click", startGame);

function startGame() {
  if (gameActive) return;

  // ukloni overlay ako postoji
  const old = canvas.parentElement.querySelector(".game-over-screen");
  if (old) old.remove();

  gameActive = true;
  score = 0;
  timeLeft = 60;

  player.r = PLAYER_START_R;
  player.hasShield = false;

  foods = [];
  enemies = [];
  specials = [];
  particles = [];

  bombsSpawned = 0;
  clocksSpawned = 0;
  shieldsSpawned = 0;

  // start krugovi
  for (let i = 0; i < 9; i++) spawnFood();
  for (let i = 0; i < 2; i++) spawnEnemy();

  setScoreUI();
  _lastSavedScore = null;
  _lastSavedHighScore = null;
  _scoreDirty = true;
  updateHomeScore();

  startBtn.textContent = "IGRA U TOKU...";
  startBtn.disabled = true;

  if (!isMuted && backgroundMusic) backgroundMusic.play().catch(() => {});

  clearInterval(timerInterval);
  timerInterval = setInterval(() => {
    timeLeft--;
    timeDisplay.textContent = timeLeft;
    if (timeLeft <= 0) endGame("Vrijeme je isteklo!");
  }, 1000);

  window._foodSpawn  = setInterval(() => { if (gameActive) spawnFood(); }, 800);
  window._enemySpawn = setInterval(() => { if (gameActive) spawnEnemy(); }, 5200);

  window._bombSpawn  = setInterval(() => { if (gameActive) spawnBomb(); }, 12000);
  window._clockSpawn = setInterval(() => { if (gameActive) spawnClock(); }, 12000);
  window._shieldSpawn= setInterval(() => { if (gameActive) spawnShield(); }, 10000);

  lastFrame = performance.now();
  requestAnimationFrame(loop);
}

function endGame(message) {
  if (!gameActive) return;
  gameActive = false;

  clearInterval(timerInterval);
  clearInterval(window._foodSpawn);
  clearInterval(window._enemySpawn);
  clearInterval(window._bombSpawn);
  clearInterval(window._clockSpawn);
  clearInterval(window._shieldSpawn);

  stopTimerSound();

  if (backgroundMusic && !isMuted) {
    backgroundMusic.pause();
    backgroundMusic.currentTime = 0;
  }

  if (score > highScore) highScore = score;
  localStorage.setItem("highScore", String(highScore));
  highScoreDisplay.textContent = highScore;
  _scoreDirty = true;
  updateHomeScore();

  playSound(gameOverSound);

  startBtn.textContent = "IGRAJ PONOVO";
  startBtn.disabled = false;

  draw();
  showGameOver(message);
}

// ---------- COLOR HELPER ----------
function shadeColor(color, percent) {
  let R = parseInt(color.substring(1, 3), 16);
  let G = parseInt(color.substring(3, 5), 16);
  let B = parseInt(color.substring(5, 7), 16);

  R = parseInt((R * (100 + percent)) / 100);
  G = parseInt((G * (100 + percent)) / 100);
  B = parseInt((B * (100 + percent)) / 100);

  R = R < 255 ? R : 255;
  G = G < 255 ? G : 255;
  B = B < 255 ? B : 255;

  const RR = R.toString(16).padStart(2, "0");
  const GG = G.toString(16).padStart(2, "0");
  const BB = B.toString(16).padStart(2, "0");

  return `#${RR}${GG}${BB}`;
}
