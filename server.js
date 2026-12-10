const express = require("express");
const http = require("http");
const { Server } = require("socket.io");
const fs = require("fs");
const path = require("path");

const app = express();
const server = http.createServer(app);
const io = new Server(server);
const PORT = process.env.PORT || 3000;
const QUESTIONS = JSON.parse(fs.readFileSync(path.join(__dirname, "public", "questions.json"), "utf8"));

app.use(express.static(path.join(__dirname, "public")));
app.get("/health", (_req, res) => res.json({ ok: true }));

const rooms = new Map();
const timers = new Map();
const QUESTION_TIME = 15;
const REVEAL_TIME = 5000;

function makePin() {
  let pin;
  do { pin = String(Math.floor(100000 + Math.random() * 900000)); }
  while (rooms.has(pin));
  return pin;
}
function publicPlayers(room) {
  return [...room.players.values()]
    .map(p => ({ id: p.id, name: p.name, score: p.score, answered: p.answered }))
    .sort((a,b) => b.score - a.score);
}
function roomState(pin) {
  const room = rooms.get(pin);
  return { pin, status: room.status, players: publicPlayers(room), questionNumber: room.questionIndex + 1, totalQuestions: room.questions.length };
}
function sendRoom(pin) {
  const room = rooms.get(pin);
  if (room) io.to(pin).emit("roomUpdate", roomState(pin));
}
function clearRoomTimer(pin) {
  if (timers.has(pin)) {
    clearTimeout(timers.get(pin));
    timers.delete(pin);
  }
}
function sendQuestion(pin) {
  const room = rooms.get(pin);
  if (!room) return;
  room.status = "playing";
  room.questionIndex += 1;
  if (room.questionIndex >= room.questions.length) {
    room.status = "finished";
    io.to(pin).emit("gameOver", { players: publicPlayers(room), totalQuestions: room.questions.length });
    sendRoom(pin);
    return;
  }
  for (const player of room.players.values()) player.answered = false;
  const q = room.questions[room.questionIndex];
  room.questionEndsAt = Date.now() + QUESTION_TIME * 1000;
  io.to(pin).emit("newQuestion", {
    questionNumber: room.questionIndex + 1,
    totalQuestions: room.questions.length,
    question: q.question,
    category: q.category,
    difficulty: q.difficulty,
    options: q.options,
    duration: QUESTION_TIME
  });
  sendRoom(pin);
  clearRoomTimer(pin);
  timers.set(pin, setTimeout(() => revealQuestion(pin), QUESTION_TIME * 1000));
}
function revealQuestion(pin) {
  const room = rooms.get(pin);
  if (!room || room.status !== "playing") return;
  clearRoomTimer(pin);
  room.status = "reveal";
  const q = room.questions[room.questionIndex];
  io.to(pin).emit("questionResult", {
    correctIndex: q.answer,
    correctAnswer: q.options[q.answer],
    players: publicPlayers(room)
  });
  sendRoom(pin);
  timers.set(pin, setTimeout(() => sendQuestion(pin), REVEAL_TIME));
}

io.on("connection", socket => {
  socket.on("createRoom", (payload, callback) => {
    const hostName = String(payload?.hostName || "Host").trim().slice(0, 20) || "Host";
    const pin = makePin();
    rooms.set(pin, {
      hostId: socket.id, hostName, players: new Map(),
      questions: [...QUESTIONS].sort(() => Math.random() - 0.5).slice(0, 30),
      questionIndex: -1, status: "lobby", questionEndsAt: null
    });
    socket.join(pin);
    socket.data.roomPin = pin;
    socket.data.role = "host";
    callback?.({ ok: true, pin, state: roomState(pin) });
    sendRoom(pin);
  });

  socket.on("joinRoom", (payload, callback) => {
    const pin = String(payload?.pin || "").trim();
    const name = String(payload?.name || "").trim().slice(0, 20);
    const room = rooms.get(pin);
    if (!room) return callback?.({ ok: false, message: "Room not found. Check the PIN." });
    if (room.status !== "lobby") return callback?.({ ok: false, message: "This game has already started." });
    if (!name) return callback?.({ ok: false, message: "Enter your player name." });
    if (room.players.size >= 50) return callback?.({ ok: false, message: "This room is full (50 players maximum)." });
    const duplicate = [...room.players.values()].some(p => p.name.toLowerCase() === name.toLowerCase());
    if (duplicate) return callback?.({ ok: false, message: "That name is already taken in this room." });
    room.players.set(socket.id, { id: socket.id, name, score: 0, answered: false });
    socket.join(pin);
    socket.data.roomPin = pin;
    socket.data.role = "player";
    callback?.({ ok: true, state: roomState(pin) });
    sendRoom(pin);
  });

  socket.on("startGame", (_payload, callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room || socket.data.role !== "host" || room.hostId !== socket.id)
      return callback?.({ ok: false, message: "Only the host can start the game." });
    if (room.players.size < 1) return callback?.({ ok: false, message: "At least one player must join first." });
    if (room.status !== "lobby") return callback?.({ ok: false, message: "The game has already started." });
    callback?.({ ok: true });
    sendQuestion(pin);
  });

  socket.on("submitAnswer", (payload, callback) => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    const player = room?.players.get(socket.id);
    if (!room || !player || room.status !== "playing")
      return callback?.({ ok: false, message: "This question is no longer accepting answers." });
    if (player.answered) return callback?.({ ok: false, message: "You have already answered." });
    const q = room.questions[room.questionIndex];
    const selected = Number(payload?.answerIndex);
    if (!Number.isInteger(selected) || selected < 0 || selected >= q.options.length)
      return callback?.({ ok: false, message: "Invalid answer." });
    player.answered = true;
    const correct = selected === q.answer;
    const secondsLeft = Math.max(0, (room.questionEndsAt - Date.now()) / 1000);
    const points = correct ? 500 + Math.round((secondsLeft / QUESTION_TIME) * 500) : 0;
    if (correct) player.score += points;
    callback?.({ ok: true, correct, points, score: player.score });
    socket.emit("answerFeedback", { correct, points, score: player.score });
    sendRoom(pin);
    if ([...room.players.values()].every(p => p.answered)) revealQuestion(pin);
  });

  socket.on("disconnect", () => {
    const pin = socket.data.roomPin;
    const room = rooms.get(pin);
    if (!room) return;
    if (socket.data.role === "host" && room.hostId === socket.id) {
      clearRoomTimer(pin);
      io.to(pin).emit("roomClosed", { message: "The host disconnected. This room has closed." });
      rooms.delete(pin);
      return;
    }
    if (room.players.delete(socket.id)) sendRoom(pin);
    if (room.players.size === 0 && room.status !== "lobby") {
      clearRoomTimer(pin);
      rooms.delete(pin);
    }
  });
});

server.listen(PORT, () => console.log(`QuizBlitz is running at http://localhost:${PORT}`));
