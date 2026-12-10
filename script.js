const socket = io();
const $ = id => document.getElementById(id);
const screens = ["homeScreen","lobbyScreen","gameScreen","hostGameScreen","resultScreen"];
let currentPin = "";
let role = "";
let myScore = 0;
let timerInterval = null;
let toastTimeout = null;

function showScreen(id) {
  screens.forEach(s => $(s).classList.toggle("hidden", s !== id));
}
function modal(id, open=true) { $(id).classList.toggle("open", open); }
function toast(message) {
  const el = $("toast"); el.textContent = message; el.classList.add("show");
  clearTimeout(toastTimeout); toastTimeout = setTimeout(() => el.classList.remove("show"), 2600);
}
function setError(id, message="") { $(id).textContent = message; }
function playerRows(players, withRank=false) {
  if (!players || !players.length) return '<div class="empty-state">No players yet…</div>';
  return players.map((p,i) => `<div class="player-row">${withRank ? `<span class="rank">${i===0?"🏆":String(i+1).padStart(2,"0")}</span>` : ""}<div class="avatar">${escapeHtml(p.name.charAt(0).toUpperCase())}</div><span class="player-name">${escapeHtml(p.name)}</span><span class="player-score">${Number(p.score).toLocaleString()} pts</span></div>`).join("");
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, ch => ({ "&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#39;" }[ch]));
}
function updateRoom(state) {
  if (!state) return;
  $("playerCount").textContent = state.players.length;
  $("lobbyPlayers").innerHTML = playerRows(state.players);
  $("hostPlayerCount").textContent = state.players.length;
  $("hostPlayers").innerHTML = playerRows(state.players, true);
}
$("showHost").onclick = () => { setError("hostError"); modal("hostModal"); };
$("showJoin").onclick = () => { setError("joinError"); modal("joinModal"); };
document.querySelectorAll("[data-close]").forEach(btn => btn.onclick = () => modal(btn.dataset.close,false));

$("createBtn").onclick = () => {
  const hostName = $("hostName").value.trim() || "Host";
  $("createBtn").disabled = true;
  socket.emit("createRoom", {hostName}, result => {
    $("createBtn").disabled = false;
    if (!result?.ok) return setError("hostError", result?.message || "Could not create room.");
    currentPin = result.pin; role = "host";
    $("roomCode").textContent = currentPin; $("bigPin").textContent = currentPin;
    updateRoom(result.state); modal("hostModal",false); showScreen("lobbyScreen");
  });
};
$("joinBtn").onclick = () => {
  const name = $("playerName").value.trim();
  const pin = $("roomPin").value.trim();
  if (!name) return setError("joinError","Please enter your name.");
  if (!/^\d{6}$/.test(pin)) return setError("joinError","Enter a valid 6-digit PIN.");
  $("joinBtn").disabled = true;
  socket.emit("joinRoom", {name,pin}, result => {
    $("joinBtn").disabled = false;
    if (!result?.ok) return setError("joinError",result?.message || "Could not join room.");
    currentPin = pin; role = "player"; myScore = 0;
    $("gamePin").textContent = pin; $("myScore").textContent = "0";
    modal("joinModal",false); showScreen("lobbyScreen");
    $("section-head");
    $("lobbyScreen").querySelector(".section-head h1").textContent = "You're in the game!";
    $("lobbyScreen").querySelector(".section-head p").textContent = "Wait for the host to start the quiz.";
    $("lobbyScreen").querySelector(".invite-panel").classList.add("hidden");
    $("lobbyScreen").querySelector(".lobby-grid").style.gridTemplateColumns = "1fr";
    $("lobbyScreen").querySelector(".players-panel").classList.add("full");
    $("startBtn").classList.add("hidden");
    $("copyPin").classList.add("hidden");
    $("bigPin").textContent = pin;
    updateRoom(result.state);
  });
};
$("copyPin").onclick = async () => {
  try { await navigator.clipboard.writeText(currentPin); toast("Game PIN copied!"); }
  catch { toast("Your game PIN is " + currentPin); }
};
$("startBtn").onclick = () => {
  setError("startError");
  socket.emit("startGame", {}, result => {
    if (!result?.ok) setError("startError",result?.message || "Could not start game.");
  });
};
function startTimer(duration) {
  clearInterval(timerInterval);
  const end = Date.now() + duration*1000;
  const tick = () => {
    const left = Math.max(0, Math.ceil((end-Date.now())/1000));
    $("timer").textContent = left;
    $("hostTimer").textContent = left + "s";
    $("progressBar").style.width = (left/duration*100) + "%";
    if (left <= 5) $("timer").style.borderColor = "#f27691";
    else $("timer").style.borderColor = "#a77aff";
    if (left <= 0) clearInterval(timerInterval);
  };
  tick(); timerInterval = setInterval(tick,200);
}
socket.on("roomUpdate", state => {
  updateRoom(state);
});
socket.on("newQuestion", data => {
  $("hostResult").classList.add("hidden");
  if (role === "player") {
    showScreen("gameScreen");
    $("questionCount").textContent = `${data.questionNumber} / ${data.totalQuestions}`;
    $("questionCategory").textContent = data.category.toUpperCase();
    $("questionDifficulty").textContent = data.difficulty.toUpperCase();
    $("questionText").textContent = data.question;
    $("answerHint").textContent = "Choose your answer before time runs out.";
    $("answerStatus").textContent = "⚡ Speed earns bonus points";
    $("answerOptions").innerHTML = data.options.map((option,i) => `<button class="answer-btn" data-index="${i}"><span class="answer-letter">${String.fromCharCode(65+i)}</span><span>${escapeHtml(option)}</span></button>`).join("");
    document.querySelectorAll(".answer-btn").forEach(btn => btn.onclick = () => submitAnswer(Number(btn.dataset.index)));
  } else if (role === "host") {
    showScreen("hostGameScreen");
    $("hostGamePin").textContent = currentPin;
    $("hostQuestionNumber").textContent = `${String(data.questionNumber).padStart(2,"0")} / ${data.totalQuestions}`;
    $("hostQuestionText").textContent = data.question;
  }
  startTimer(data.duration);
});
function submitAnswer(index) {
  document.querySelectorAll(".answer-btn").forEach(btn => btn.disabled = true);
  socket.emit("submitAnswer",{answerIndex:index}, result => {
    if (!result?.ok) { toast(result?.message || "Could not submit answer."); return; }
    myScore = result.score;
    $("myScore").textContent = myScore.toLocaleString();
  });
}
socket.on("answerFeedback", data => {
  $("answerStatus").textContent = data.correct ? `✓ Correct! +${data.points} points` : "✕ Not quite — keep going!";
  $("answerStatus").style.color = data.correct ? "#69e3b3" : "#ff91a5";
});
socket.on("questionResult", data => {
  clearInterval(timerInterval);
  if (role === "player") {
    $("answerHint").textContent = "Correct answer: " + data.correctAnswer;
    $("answerOptions").querySelectorAll(".answer-btn").forEach((btn,i) => {
      btn.disabled = true;
      if (i === data.correctIndex) btn.classList.add("revealed");
    });
  } else if (role === "host") {
    $("hostCorrectAnswer").textContent = data.correctAnswer;
    $("hostResult").classList.remove("hidden");
  }
});
socket.on("gameOver", data => {
  clearInterval(timerInterval);
  if (role === "player") {
    const mine = data.players.find(p => p.name && p.id === socket.id);
    $("resultSubtitle").textContent = `You scored ${myScore.toLocaleString()} points across ${data.totalQuestions} questions.`;
  } else {
    $("resultSubtitle").textContent = `The quiz is over. ${data.totalQuestions} questions completed.`;
  }
  $("finalPlayers").innerHTML = playerRows(data.players,true);
  showScreen("resultScreen");
});
socket.on("roomClosed", data => {
  toast(data.message || "The room has closed.");
  resetToHome();
});
function resetToHome() {
  clearInterval(timerInterval);
  currentPin = ""; role = ""; myScore = 0;
  $("lobbyScreen").querySelector(".invite-panel").classList.remove("hidden");
  $("lobbyScreen").querySelector(".lobby-grid").style.gridTemplateColumns = "";
  $("lobbyScreen").querySelector(".players-panel").classList.remove("full");
  $("startBtn").classList.remove("hidden"); $("copyPin").classList.remove("hidden");
  $("lobbyScreen").querySelector(".section-head h1").textContent = "Waiting room.";
  $("lobbyScreen").querySelector(".section-head p").textContent = "Share this PIN with your players.";
  showScreen("homeScreen");
}
$("backHome").onclick = () => { socket.disconnect(); socket.connect(); resetToHome(); };
socket.on("connect_error", () => toast("Connection issue. Refresh and try again."));
