const storeKeys = {
  person: "cozy.person",
  chat: "cozy.chat",
  movie: "cozy.movie",
  reminders: "cozy.reminders",
  eat: "cozy.eat",
  ttt: "cozy.ttt",
  memory: "cozy.memory"
};

const channel = "BroadcastChannel" in window ? new BroadcastChannel("cozy-together") : null;
const $ = (selector) => document.querySelector(selector);
const nowId = () => `${Date.now()}-${Math.random().toString(16).slice(2)}`;

const starterMovies = [
  {
    title: "Flower Field",
    mood: "soft nature short",
    url: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4"
  },
  {
    title: "Ocean Breeze",
    mood: "calm sample clip",
    url: "https://www.w3schools.com/html/mov_bbb.mp4"
  },
  {
    title: "Custom Link",
    mood: "paste one below",
    url: ""
  }
];

const memorySymbols = ["A", "N", "XO", "Tea", "Film", "Game"];

let currentPerson = localStorage.getItem(storeKeys.person) || "Adam";
let suppressMovieBroadcast = false;
let toastTimer;
let reminderTimer;
const roomName = new URLSearchParams(window.location.search).get("room") || "adam-nina";
const realtime = {
  room: roomName,
  online: false,
  source: null
};

function read(key, fallback) {
  try {
    return JSON.parse(localStorage.getItem(key)) ?? fallback;
  } catch {
    return fallback;
  }
}

function write(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
  channel?.postMessage({ key, value });
  publishRemote(key, value);
}

function writeLocalOnly(key, value) {
  localStorage.setItem(key, JSON.stringify(value));
  channel?.postMessage({ key, value });
}

function publishRemote(key, value) {
  if (!realtime.online) return;
  fetch("/api/state", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ room: realtime.room, key, value })
  }).catch(() => {
    realtime.online = false;
    renderPresence();
  });
}

function formatTime(dateValue) {
  return new Intl.DateTimeFormat(undefined, {
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(dateValue));
}

function formatDateTime(dateValue) {
  if (!dateValue) return "Anytime";
  return new Intl.DateTimeFormat(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit"
  }).format(new Date(dateValue));
}

function showToast(message) {
  const toast = $("#toast");
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toast.classList.remove("show"), 4200);
}

function notify(title, body) {
  showToast(`${title}: ${body}`);
  if ("Notification" in window && Notification.permission === "granted") {
    new Notification(title, { body });
  }
}

function seedState() {
  if (!localStorage.getItem(storeKeys.chat)) {
    write(storeKeys.chat, [
      {
        id: nowId(),
        sender: "Nina",
        text: "I made this little corner feel like us.",
        time: Date.now() - 420000
      },
      {
        id: nowId(),
        sender: "Adam",
        text: "Then I am officially moving into the cozy corner.",
        time: Date.now() - 300000
      }
    ]);
  }

  if (!localStorage.getItem(storeKeys.movie)) {
    write(storeKeys.movie, {
      title: starterMovies[0].title,
      url: starterMovies[0].url,
      time: 0,
      playing: false,
      updatedAt: Date.now(),
      custom: []
    });
  }

  if (!localStorage.getItem(storeKeys.reminders)) {
    write(storeKeys.reminders, [
      {
        id: nowId(),
        text: "Pick a movie for tonight",
        for: "Both",
        due: "",
        done: false,
        createdBy: "Adam"
      },
      {
        id: nowId(),
        text: "Drink water and rest your eyes",
        for: "Nina",
        due: "",
        done: false,
        createdBy: "Adam"
      }
    ]);
  }

  if (!localStorage.getItem(storeKeys.ttt)) resetTtt(false);
  if (!localStorage.getItem(storeKeys.memory)) resetMemory(false);
}

function renderChat() {
  const messages = read(storeKeys.chat, []);
  const chatLog = $("#chatLog");
  chatLog.innerHTML = messages
    .map((message) => {
      const mine = message.sender === currentPerson ? " mine" : "";
      return `
        <div class="message${mine}">
          <div class="bubble">
            ${escapeHtml(message.text)}
            <small>${message.sender} - ${formatTime(message.time)}</small>
          </div>
        </div>
      `;
    })
    .join("");
  chatLog.scrollTop = chatLog.scrollHeight;
}

function renderPresence() {
  $("#presencePill").textContent = realtime.online
    ? `${currentPerson} online in ${realtime.room}`
    : `${currentPerson} local mode`;
}

function setupChat() {
  $("#personSelect").value = currentPerson;
  $("#personSelect").addEventListener("change", (event) => {
    currentPerson = event.target.value;
    localStorage.setItem(storeKeys.person, currentPerson);
    renderPresence();
    renderChat();
    renderTtt();
  });

  $("#chatForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#chatInput");
    const text = input.value.trim();
    if (!text) return;
    const messages = read(storeKeys.chat, []);
    messages.push({ id: nowId(), sender: currentPerson, text, time: Date.now() });
    write(storeKeys.chat, messages.slice(-80));
    input.value = "";
    renderChat();
  });
}

function renderMovies() {
  const state = read(storeKeys.movie, {});
  const allMovies = [
    ...starterMovies,
    ...(state.custom || []).map((url, index) => ({
      title: `Custom ${index + 1}`,
      mood: "shared link",
      url
    }))
  ];

  $("#movieList").innerHTML = allMovies
    .map((movie) => {
      const active = movie.url && movie.url === state.url ? " active" : "";
      return `
        <button class="movie-card${active}" type="button" data-url="${escapeAttr(movie.url)}" data-title="${escapeAttr(movie.title)}">
          <span class="movie-thumb">${movie.title.slice(0, 2)}</span>
          <span><strong>${escapeHtml(movie.title)}</strong><small>${escapeHtml(movie.mood)}</small></span>
        </button>
      `;
    })
    .join("");

  const video = $("#moviePlayer");
  if (state.url && video.dataset.url !== state.url) {
    suppressMovieBroadcast = true;
    video.src = state.url;
    video.dataset.url = state.url;
    video.load();
    video.currentTime = state.time || 0;
    setTimeout(() => {
      suppressMovieBroadcast = false;
    }, 250);
  }

  $("#playPauseButton").textContent = state.playing ? "Pause" : "Play";
  $("#movieSyncPill").textContent = state.title ? `Watching ${state.title}` : "Choose one";
}

function setupMovies() {
  $("#movieList").addEventListener("click", (event) => {
    const card = event.target.closest(".movie-card");
    if (!card || !card.dataset.url) return;
    const state = read(storeKeys.movie, {});
    write(storeKeys.movie, {
      ...state,
      title: card.dataset.title,
      url: card.dataset.url,
      time: 0,
      playing: false,
      updatedAt: Date.now()
    });
    renderMovies();
  });

  $("#customMovieForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const input = $("#customMovieUrl");
    const url = input.value.trim();
    if (!url) return;
    const state = read(storeKeys.movie, {});
    write(storeKeys.movie, {
      ...state,
      custom: [...(state.custom || []), url],
      title: "Custom",
      url,
      time: 0,
      playing: false,
      updatedAt: Date.now()
    });
    input.value = "";
    renderMovies();
  });

  $("#playPauseButton").addEventListener("click", () => {
    const video = $("#moviePlayer");
    if (!video.src) return;
    if (video.paused) {
      video.play().catch(() => showToast("Tap the movie screen once, then press play again."));
    } else {
      video.pause();
    }
  });

  $("#movieProgress").addEventListener("input", (event) => {
    const video = $("#moviePlayer");
    if (!video.duration) return;
    video.currentTime = (Number(event.target.value) / 1000) * video.duration;
    broadcastMovie(false);
  });

  ["play", "pause", "seeked"].forEach((eventName) => {
    $("#moviePlayer").addEventListener(eventName, () => broadcastMovie(eventName === "play"));
  });

  $("#moviePlayer").addEventListener("timeupdate", () => {
    updateMovieClock();
    const state = read(storeKeys.movie, {});
    if (state.playing && Math.abs(($("#moviePlayer").currentTime || 0) - (state.time || 0)) > 4) {
      broadcastMovie(true);
    }
  });
}

function broadcastMovie(playing) {
  if (suppressMovieBroadcast) return;
  const video = $("#moviePlayer");
  const state = read(storeKeys.movie, {});
  write(storeKeys.movie, {
    ...state,
    time: video.currentTime || 0,
    playing,
    updatedAt: Date.now()
  });
}

function applyMovieSync() {
  const state = read(storeKeys.movie, {});
  const video = $("#moviePlayer");
  renderMovies();
  if (!state.url) return;
  const expectedTime = state.playing
    ? (state.time || 0) + (Date.now() - (state.updatedAt || Date.now())) / 1000
    : state.time || 0;
  suppressMovieBroadcast = true;
  if (Number.isFinite(expectedTime) && Math.abs((video.currentTime || 0) - expectedTime) > 1.2) {
    video.currentTime = Math.max(0, expectedTime);
  }
  if (state.playing && video.paused) {
    video.play().catch(() => {
      $("#movieSyncPill").textContent = "Tap play to join";
    });
  }
  if (!state.playing && !video.paused) video.pause();
  setTimeout(() => {
    suppressMovieBroadcast = false;
  }, 250);
}

function updateMovieClock() {
  const video = $("#moviePlayer");
  const progress = $("#movieProgress");
  if (video.duration) {
    progress.value = Math.round((video.currentTime / video.duration) * 1000);
  }
  $("#movieTime").textContent = `${toClock(video.currentTime || 0)} / ${toClock(video.duration || 0)}`;
}

function toClock(value) {
  const minutes = Math.floor(value / 60);
  const seconds = Math.floor(value % 60).toString().padStart(2, "0");
  return `${minutes}:${seconds}`;
}

function renderReminders() {
  const reminders = read(storeKeys.reminders, []);
  $("#reminderList").innerHTML = reminders
    .sort((a, b) => (a.done === b.done ? (a.due || "").localeCompare(b.due || "") : a.done ? 1 : -1))
    .map((reminder) => `
      <div class="reminder${reminder.done ? " done" : ""}">
        <div>
          <strong>${escapeHtml(reminder.text)}</strong>
          <small>${escapeHtml(reminder.for)} - ${formatDateTime(reminder.due)} - from ${escapeHtml(reminder.createdBy)}</small>
        </div>
        <button type="button" data-reminder="${escapeAttr(reminder.id)}">${reminder.done ? "Undo" : "Done"}</button>
      </div>
    `)
    .join("");
}

function setupReminders() {
  $("#notifyButton").addEventListener("click", async () => {
    if (!("Notification" in window)) {
      showToast("This browser does not support desktop notifications.");
      return;
    }
    const permission = await Notification.requestPermission();
    showToast(permission === "granted" ? "Gentle notifications are on." : "Notifications stayed off.");
  });

  $("#reminderForm").addEventListener("submit", (event) => {
    event.preventDefault();
    const text = $("#reminderText").value.trim();
    if (!text) return;
    const reminders = read(storeKeys.reminders, []);
    reminders.push({
      id: nowId(),
      text,
      for: $("#reminderFor").value,
      due: $("#reminderTime").value,
      done: false,
      createdBy: currentPerson,
      notified: false
    });
    write(storeKeys.reminders, reminders);
    $("#reminderText").value = "";
    $("#reminderTime").value = "";
    renderReminders();
  });

  $("#reminderList").addEventListener("click", (event) => {
    const button = event.target.closest("[data-reminder]");
    if (!button) return;
    const reminders = read(storeKeys.reminders, []);
    const next = reminders.map((reminder) =>
      reminder.id === button.dataset.reminder ? { ...reminder, done: !reminder.done } : reminder
    );
    write(storeKeys.reminders, next);
    renderReminders();
  });

  $("#sendEatReminder").addEventListener("click", () => {
    if (currentPerson !== "Adam") {
      showToast("Only Adam can send Nina's special eating reminder.");
      return;
    }
    const message = $("#eatMessage").value.trim();
    if (!message) return;
    const eatState = { message, time: Date.now(), from: "Adam", seen: false };
    write(storeKeys.eat, eatState);
    $("#eatStatus").textContent = `Sent at ${formatTime(eatState.time)}.`;
    notify("For Nina", message);
  });

  reminderTimer = setInterval(checkDueReminders, 15000);
}

function checkDueReminders() {
  const reminders = read(storeKeys.reminders, []);
  const dueNow = Date.now();
  let changed = false;
  const next = reminders.map((reminder) => {
    if (!reminder.done && !reminder.notified && reminder.due && new Date(reminder.due).getTime() <= dueNow) {
      if (reminder.for === currentPerson || reminder.for === "Both") {
        notify(`Reminder for ${reminder.for}`, reminder.text);
      }
      changed = true;
      return { ...reminder, notified: true };
    }
    return reminder;
  });
  if (changed) write(storeKeys.reminders, next);
}

function checkEatReminder() {
  const state = read(storeKeys.eat, null);
  if (!state || state.seen || currentPerson !== "Nina") return;
  notify("Adam is checking in", state.message);
  write(storeKeys.eat, { ...state, seen: true });
}

function resetTtt(shouldRender = true) {
  write(storeKeys.ttt, {
    board: Array(9).fill(""),
    turn: "Adam",
    winner: "",
    moves: 0
  });
  if (shouldRender) renderTtt();
}

function renderTtt() {
  const state = read(storeKeys.ttt, {});
  const board = state.board || Array(9).fill("");
  $("#tttBoard").innerHTML = board
    .map((value, index) => `<button class="ttt-cell" type="button" data-cell="${index}">${escapeHtml(value)}</button>`)
    .join("");

  const winner = getWinner(board);
  let status = `${state.turn || "Adam"}'s turn`;
  if (winner) status = `${winner} wins`;
  if (!winner && board.every(Boolean)) status = "Sweet draw";
  $("#tttStatus").textContent = status;
}

function setupTtt() {
  $("#tttBoard").addEventListener("click", (event) => {
    const cell = event.target.closest("[data-cell]");
    if (!cell) return;
    const state = read(storeKeys.ttt, {});
    const board = [...(state.board || Array(9).fill(""))];
    if (getWinner(board) || board[cell.dataset.cell] || state.turn !== currentPerson) return;
    board[cell.dataset.cell] = currentPerson === "Adam" ? "A" : "N";
    const nextPerson = currentPerson === "Adam" ? "Nina" : "Adam";
    write(storeKeys.ttt, {
      board,
      turn: nextPerson,
      winner: getWinner(board),
      moves: (state.moves || 0) + 1
    });
    renderTtt();
  });
}

function getWinner(board) {
  const wins = [
    [0, 1, 2],
    [3, 4, 5],
    [6, 7, 8],
    [0, 3, 6],
    [1, 4, 7],
    [2, 5, 8],
    [0, 4, 8],
    [2, 4, 6]
  ];
  const line = wins.find(([a, b, c]) => board[a] && board[a] === board[b] && board[a] === board[c]);
  if (!line) return "";
  return board[line[0]] === "A" ? "Adam" : "Nina";
}

function resetMemory(shouldRender = true) {
  const cards = [...memorySymbols, ...memorySymbols]
    .map((symbol) => ({ id: nowId(), symbol, flipped: false, matched: false }))
    .sort(() => Math.random() - 0.5);
  write(storeKeys.memory, { cards, open: [], matches: 0, turn: "Adam" });
  if (shouldRender) renderMemory();
}

function renderMemory() {
  const state = read(storeKeys.memory, {});
  const cards = state.cards || [];
  $("#memoryBoard").innerHTML = cards
    .map((card, index) => `
      <button class="memory-card${card.matched ? " matched" : ""}" type="button" data-memory="${index}">
        ${card.flipped || card.matched ? escapeHtml(card.symbol) : "?"}
      </button>
    `)
    .join("");
  $("#memoryStatus").textContent = state.matches === memorySymbols.length
    ? "All matched"
    : `${state.turn || "Adam"} flips`;
}

function setupMemory() {
  $("#memoryBoard").addEventListener("click", (event) => {
    const button = event.target.closest("[data-memory]");
    if (!button) return;
    const state = read(storeKeys.memory, {});
    if (state.turn !== currentPerson || (state.open || []).length >= 2) return;
    const cards = [...(state.cards || [])];
    const index = Number(button.dataset.memory);
    if (!cards[index] || cards[index].flipped || cards[index].matched) return;
    cards[index] = { ...cards[index], flipped: true };
    const open = [...(state.open || []), index];
    write(storeKeys.memory, { ...state, cards, open });
    renderMemory();

    if (open.length === 2) {
      setTimeout(() => resolveMemoryTurn(open), 650);
    }
  });
}

function resolveMemoryTurn(open) {
  const state = read(storeKeys.memory, {});
  const cards = [...(state.cards || [])];
  const [first, second] = open;
  if (!cards[first] || !cards[second]) return;
  const matched = cards[first].symbol === cards[second].symbol;
  cards[first] = { ...cards[first], flipped: false, matched };
  cards[second] = { ...cards[second], flipped: false, matched };
  const nextTurn = matched ? state.turn : state.turn === "Adam" ? "Nina" : "Adam";
  write(storeKeys.memory, {
    ...state,
    cards,
    open: [],
    matches: (state.matches || 0) + (matched ? 1 : 0),
    turn: nextTurn
  });
  renderMemory();
}

function setupGames() {
  setupTtt();
  setupMemory();
  $("#resetGames").addEventListener("click", () => {
    resetTtt(false);
    resetMemory(false);
    renderTtt();
    renderMemory();
  });
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#039;");
}

function escapeAttr(value) {
  return escapeHtml(value).replaceAll("`", "&#096;");
}

function handleExternalState(key) {
  if (key === storeKeys.chat) renderChat();
  if (key === storeKeys.movie) applyMovieSync();
  if (key === storeKeys.reminders) renderReminders();
  if (key === storeKeys.eat) checkEatReminder();
  if (key === storeKeys.ttt) renderTtt();
  if (key === storeKeys.memory) renderMemory();
}

async function connectRealtime() {
  if (window.location.protocol === "file:") {
    renderPresence();
    showToast("Local preview mode. Run npm start for real-time sharing.");
    return;
  }

  try {
    const response = await fetch(`/api/state?room=${encodeURIComponent(realtime.room)}`, {
      cache: "no-store"
    });
    if (!response.ok) throw new Error("Room state failed to load");
    const payload = await response.json();
    realtime.room = payload.room || realtime.room;
    realtime.online = true;

    Object.entries(payload.state || {}).forEach(([key, value]) => {
      if (Object.values(storeKeys).includes(key)) {
        localStorage.setItem(key, JSON.stringify(value));
      }
    });

    renderPresence();
    renderChat();
    renderMovies();
    renderReminders();
    renderTtt();
    renderMemory();
    checkEatReminder();

    realtime.source?.close();
    realtime.source = new EventSource(`/api/events?room=${encodeURIComponent(realtime.room)}`);
    realtime.source.onmessage = (event) => {
      const payload = JSON.parse(event.data);
      if (payload.type !== "state" || !payload.key) return;
      writeLocalOnly(payload.key, payload.value);
      handleExternalState(payload.key);
    };
    realtime.source.onerror = () => {
      $("#presencePill").textContent = `${currentPerson} reconnecting`;
    };
  } catch {
    realtime.online = false;
    renderPresence();
    showToast("Real-time server is not running yet. Use npm start, then open the localhost link.");
  }
}

function init() {
  seedState();
  setupChat();
  setupMovies();
  setupReminders();
  setupGames();
  renderPresence();
  renderChat();
  renderMovies();
  renderReminders();
  renderTtt();
  renderMemory();
  checkEatReminder();
  checkDueReminders();

  channel?.addEventListener("message", (event) => handleExternalState(event.data?.key));
  window.addEventListener("storage", (event) => handleExternalState(event.key));
  window.addEventListener("beforeunload", () => {
    clearInterval(reminderTimer);
    channel?.close();
    realtime.source?.close();
  });
  connectRealtime();
}

init();
