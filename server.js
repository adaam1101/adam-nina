const http = require("http");
const fs = require("fs");
const path = require("path");
const { URL } = require("url");

const rootDir = __dirname;
const dataDir = path.join(rootDir, "data");
const dataFile = path.join(dataDir, "rooms.json");
const port = Number(process.env.PORT || 3000);
const clients = new Map();
let rooms = loadRooms();

const mimeTypes = {
  ".html": "text/html; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".json": "application/json; charset=utf-8",
  ".png": "image/png",
  ".jpg": "image/jpeg",
  ".jpeg": "image/jpeg",
  ".webp": "image/webp",
  ".svg": "image/svg+xml",
  ".ico": "image/x-icon"
};

function nowId() {
  return `${Date.now()}-${Math.random().toString(16).slice(2)}`;
}

function defaultRoom() {
  return {
    "cozy.chat": [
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
    ],
    "cozy.movie": {
      title: "Flower Field",
      url: "https://interactive-examples.mdn.mozilla.net/media/cc0-videos/flower.mp4",
      time: 0,
      playing: false,
      updatedAt: Date.now(),
      custom: []
    },
    "cozy.reminders": [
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
    ],
    "cozy.eat": null,
    "cozy.ttt": {
      board: Array(9).fill(""),
      turn: "Adam",
      winner: "",
      moves: 0
    },
    "cozy.memory": makeMemory()
  };
}

function makeMemory() {
  const symbols = ["A", "N", "XO", "Tea", "Film", "Game"];
  const cards = [...symbols, ...symbols]
    .map((symbol) => ({ id: nowId(), symbol, flipped: false, matched: false }))
    .sort(() => Math.random() - 0.5);
  return { cards, open: [], matches: 0, turn: "Adam" };
}

function loadRooms() {
  try {
    return JSON.parse(fs.readFileSync(dataFile, "utf8"));
  } catch {
    return {};
  }
}

function saveRooms() {
  fs.mkdirSync(dataDir, { recursive: true });
  fs.writeFileSync(dataFile, JSON.stringify(rooms, null, 2));
}

function getRoom(roomId) {
  const safeRoom = roomId.replace(/[^a-z0-9_-]/gi, "").slice(0, 40) || "adam-nina";
  if (!rooms[safeRoom]) {
    rooms[safeRoom] = defaultRoom();
    saveRooms();
  }
  return { id: safeRoom, state: rooms[safeRoom] };
}

function sendJson(response, statusCode, payload) {
  response.writeHead(statusCode, {
    "Content-Type": "application/json; charset=utf-8",
    "Cache-Control": "no-store",
    "Access-Control-Allow-Origin": "*",
    "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
    "Access-Control-Allow-Headers": "Content-Type"
  });
  response.end(JSON.stringify(payload));
}

function readBody(request) {
  return new Promise((resolve, reject) => {
    let body = "";
    request.on("data", (chunk) => {
      body += chunk;
      if (body.length > 1_000_000) {
        request.destroy();
        reject(new Error("Request body too large"));
      }
    });
    request.on("end", () => resolve(body));
    request.on("error", reject);
  });
}

function broadcast(roomId, payload) {
  const roomClients = clients.get(roomId);
  if (!roomClients) return;
  const event = `data: ${JSON.stringify(payload)}\n\n`;
  for (const client of roomClients) {
    client.write(event);
  }
}

function handleEvents(request, response, roomId) {
  const { id } = getRoom(roomId);
  response.writeHead(200, {
    "Content-Type": "text/event-stream; charset=utf-8",
    "Cache-Control": "no-cache, no-transform",
    Connection: "keep-alive",
    "Access-Control-Allow-Origin": "*"
  });
  response.write(`retry: 1500\n`);
  response.write(`data: ${JSON.stringify({ type: "hello", room: id })}\n\n`);

  if (!clients.has(id)) clients.set(id, new Set());
  clients.get(id).add(response);

  const heartbeat = setInterval(() => {
    response.write(`data: ${JSON.stringify({ type: "heartbeat", time: Date.now() })}\n\n`);
  }, 25000);

  request.on("close", () => {
    clearInterval(heartbeat);
    clients.get(id)?.delete(response);
  });
}

function serveStatic(request, response, pathname) {
  const requestedPath = pathname === "/" ? "/index.html" : pathname;
  const filePath = path.normalize(path.join(rootDir, requestedPath));
  if (!filePath.startsWith(rootDir)) {
    response.writeHead(403);
    response.end("Forbidden");
    return;
  }

  fs.readFile(filePath, (error, contents) => {
    if (error) {
      response.writeHead(404, { "Content-Type": "text/plain; charset=utf-8" });
      response.end("Not found");
      return;
    }
    response.writeHead(200, {
      "Content-Type": mimeTypes[path.extname(filePath).toLowerCase()] || "application/octet-stream"
    });
    response.end(contents);
  });
}

const server = http.createServer(async (request, response) => {
  const url = new URL(request.url, `http://${request.headers.host || "localhost"}`);
  const roomParam = url.searchParams.get("room") || "adam-nina";

  if (request.method === "OPTIONS") {
    sendJson(response, 204, {});
    return;
  }

  if (url.pathname === "/api/state" && request.method === "GET") {
    const room = getRoom(roomParam);
    sendJson(response, 200, { room: room.id, state: room.state });
    return;
  }

  if (url.pathname === "/api/events" && request.method === "GET") {
    handleEvents(request, response, roomParam);
    return;
  }

  if (url.pathname === "/api/state" && request.method === "POST") {
    try {
      const payload = JSON.parse(await readBody(request));
      const room = getRoom(String(payload.room || roomParam));
      if (!payload.key || typeof payload.key !== "string") {
        sendJson(response, 400, { error: "Missing state key" });
        return;
      }
      room.state[payload.key] = payload.value;
      saveRooms();
      broadcast(room.id, { type: "state", key: payload.key, value: payload.value });
      sendJson(response, 200, { ok: true });
    } catch (error) {
      sendJson(response, 400, { error: error.message });
    }
    return;
  }

  serveStatic(request, response, decodeURIComponent(url.pathname));
});

server.listen(port, () => {
  console.log(`Adam & Nina Cozy Together is live at http://localhost:${port}`);
  console.log(`Share a room link like http://localhost:${port}/?room=adam-nina`);
});
