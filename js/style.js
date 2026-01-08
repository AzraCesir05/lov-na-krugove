// ==================== MODAL LOGIKA ====================
const linkOIgrici = document.querySelector('a[href="#o-igrici"]');
const modal = document.getElementById("modalOIgrici");
const closeBtn = document.getElementById("closeBtn");


// Otvori modal - Link "O igrici"
if (linkOIgrici) {
  linkOIgrici.addEventListener("click", (e) => {
    e.preventDefault();
    modal.style.display = "block";
  });
}

// Zatvori modal sa X dugmetom
if (closeBtn) {
  closeBtn.addEventListener("click", () => {
    modal.style.display = "none";
  });
}

// Zatvori modal klikom izvan njega
window.addEventListener("click", (e) => {
  if (e.target === modal) modal.style.display = "none";
});


// ==================== SCORE AŽURIRANJE ====================
console.log('🔄 DOMContentLoaded - score logic...');

// ✅ resetuj samo kad je pravi reload (F5 / Ctrl+R)
const nav = performance.getEntriesByType?.('navigation')?.[0];
const isReload =
  (nav && nav.type === 'reload') ||
  (performance.navigation && performance.navigation.type === 1);

if (isReload) {
  localStorage.setItem('currentScore', '0');
  localStorage.setItem('highScore', '0');
}

  // Učitaj iz localStorage
  const highScore = parseInt(localStorage.getItem('highScore')) || 0;
  const currentScore = parseInt(localStorage.getItem('currentScore')) || 0;

  const highScoreElement = document.getElementById('highscore');
  const currentScoreElement = document.getElementById('score');

  if (highScoreElement) highScoreElement.textContent = highScore;
  if (currentScoreElement) currentScoreElement.textContent = currentScore;

  // Live update (ako se promijeni dok je stranica otvorena)
  setInterval(() => {
    const newHighScore = parseInt(localStorage.getItem('highScore')) || 0;
    const newCurrentScore = parseInt(localStorage.getItem('currentScore')) || 0;

    if (highScoreElement && newHighScore !== parseInt(highScoreElement.textContent)) {
      highScoreElement.textContent = newHighScore;
    }

    if (currentScoreElement && newCurrentScore !== parseInt(currentScoreElement.textContent)) {
      currentScoreElement.textContent = newCurrentScore;
    }
  }, 1000);


// ✅ BFCache fix: kad se vratiš "Nazad", samo osvježi brojke iz storage-a (NE resetuj)
window.addEventListener('pageshow', () => {
  const highScore = parseInt(localStorage.getItem('highScore')) || 0;
  const currentScore = parseInt(localStorage.getItem('currentScore')) || 0;

  const highScoreElement = document.getElementById('highscore');
  const currentScoreElement = document.getElementById('score');

  if (highScoreElement) highScoreElement.textContent = highScore;
  if (currentScoreElement) currentScoreElement.textContent = currentScore;
});
