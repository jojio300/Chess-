import { Chess } from "./chess-core.js";

const PIECE_FILES = { p: "P", n: "N", b: "B", r: "R", q: "Q", k: "K" };
const PIECE_NAMES = { p: "pion", n: "cavalier", b: "fou", r: "tour", q: "dame", k: "roi" };
const PUBLIC_LOBBY_ID = "echequierpubliclobbyjojio300";
const game = new Chess();
const board = document.querySelector("#board");
const $ = (selector) => document.querySelector(selector);
let selectedSquare = null;
let legalTargets = [];
let lastMove = null;
let flipped = false;
let peer = null;
let PeerJS = null;
let connection = null;
let networkMode = "local";
let playerColor = "w";
let timerStartedAt = Date.now();
let elapsedBefore = 0;
let lastFeedback = "";
let matchmakingActive = false;
let matchmakingTimer = null;
let pendingMatchConnection = null;
let connectionAttempt = 0;
let publicMatch = false;
const publicSpectators = new Map();
const chatRateLimits = new WeakMap();
const MAX_CHAT_MESSAGES = 100;
const MAX_CHAT_LENGTH = 300;
const MAX_SPECTATORS = 50;
const chatHistory = [];

function squareAt(row, col) {
  const file = flipped ? 7 - col : col;
  const rank = flipped ? row + 1 : 8 - row;
  return `${String.fromCharCode(97 + file)}${rank}`;
}

function createPieceImage(type, color) {
  const image = document.createElement("img");
  image.src = `assets/pieces/cburnett/${color}${PIECE_FILES[type]}.svg`;
  image.alt = "";
  image.draggable = false;
  return image;
}

function renderBoard() {
  board.replaceChildren();
  const position = game.board().flat();
  const checkedKing = game.isCheck() ? position.find((piece) => piece?.type === "k" && piece.color === game.turn()) : null;
  const kingSquare = checkedKing ? position.findIndex((piece) => piece === checkedKing) : -1;
  const checkLocation = kingSquare >= 0 ? `${String.fromCharCode(97 + kingSquare % 8)}${8 - Math.floor(kingSquare / 8)}` : null;

  for (let row = 0; row < 8; row += 1) {
    for (let col = 0; col < 8; col += 1) {
      const square = squareAt(row, col);
      const piece = game.get(square);
      const element = document.createElement("button");
      element.type = "button";
      element.className = `square ${(row + col) % 2 === 0 ? "light" : "dark"}`;
      element.dataset.square = square;
      element.setAttribute("role", "gridcell");
      element.setAttribute("aria-label", `${square}${piece ? `, ${piece.color === "w" ? "blanc" : "noir"} ${PIECE_NAMES[piece.type]}` : ""}`);
      if (lastMove?.includes(square)) element.classList.add("last-move");
      if (selectedSquare === square) element.classList.add("selected");
      if (square === checkLocation) {
        const check = document.createElement("span");
        check.className = "check-mark";
        element.append(check);
      }
      if (legalTargets.includes(square)) {
        const target = document.createElement("span");
        target.className = game.get(square) ? "legal-capture" : "legal-dot";
        element.append(target);
      }
      if (piece) {
        const glyph = document.createElement("span");
        glyph.className = `piece ${piece.color === "w" ? "white" : "black"}`;
        glyph.append(createPieceImage(piece.type, piece.color));
        element.append(glyph);
      }
      if (col === 0 || row === 7) {
        const coordinate = document.createElement("span");
        coordinate.className = "coordinate";
        coordinate.textContent = col === 0 ? square[1] : square[0];
        element.append(coordinate);
      }
      element.addEventListener("click", () => handleSquare(square));
      board.append(element);
    }
  }
  document.querySelectorAll(".rank-labels span").forEach((label, index) => {
    label.textContent = String(flipped ? index + 1 : 8 - index);
  });
  document.querySelectorAll(".file-labels span").forEach((label, index) => {
    label.textContent = String.fromCharCode(97 + (flipped ? 7 - index : index));
  });
}

function canMove() {
  if (game.isGameOver()) return false;
  if (networkMode === "spectator") return false;
  if (networkMode === "local") return true;
  return game.turn() === playerColor && connection?.open;
}

function handleSquare(square) {
  if (networkMode === "spectator" || networkMode === "spectator-connecting") {
    setFeedback("Mode spectateur : tu peux suivre les coups et discuter, mais pas déplacer les pièces.", "info");
    return;
  }
  if (!canMove()) {
    setFeedback(networkMode !== "local" && game.turn() !== playerColor
      ? "C’est au tour de votre adversaire."
      : "La partie est terminée. Lancez une nouvelle partie pour rejouer.", "info");
    return;
  }
  const piece = game.get(square);
  if (networkMode !== "local" && piece && piece.color !== playerColor) {
    setFeedback(`Vous jouez les ${playerColor === "w" ? "blancs" : "noirs"} : vous ne pouvez pas déplacer cette pièce.`, "warning");
    return;
  }
  if (selectedSquare && legalTargets.includes(square)) {
    makeMove(selectedSquare, square);
    return;
  }
  if (selectedSquare && piece && piece.color !== game.turn()) {
    setFeedback("C’est une pièce adverse : vous ne pouvez pas la déplacer. Sélectionnez une pièce de votre couleur.", "warning");
    return;
  }
  if (piece && piece.color === game.turn()) {
    selectedSquare = square;
    legalTargets = game.moves({ square, verbose: true }).map((move) => move.to);
    setFeedback(legalTargets.length
      ? `${PIECE_NAMES[piece.type][0].toUpperCase()}${PIECE_NAMES[piece.type].slice(1)} sélectionné : ${legalTargets.length} déplacement${legalTargets.length > 1 ? "s" : ""} possible${legalTargets.length > 1 ? "s" : ""}.`
      : explainNoMoves(piece), legalTargets.length ? "info" : "warning");
    renderBoard();
    return;
  }
  if (selectedSquare) {
    const selectedPiece = game.get(selectedSquare);
    setFeedback(explainIllegalMove(selectedPiece, square), "warning");
  } else {
    setFeedback("Sélectionnez une pièce de votre couleur.", "info");
  }
}

function explainNoMoves(piece) {
  return game.isCheck()
    ? `Échec ! Votre ${PIECE_NAMES[piece.type]} est bloqué : déplacez le roi ou parez l’échec avec une autre pièce.`
    : `Cette pièce n’a aucun déplacement légal. Votre roi ne doit pas être exposé.`;
}

function explainIllegalMove(piece, target) {
  if (!piece) return "Choisissez une pièce de votre couleur.";
  if (game.isCheck()) {
    return `Échec ! Vous devez d’abord protéger votre roi : déplacez-le, capturez la pièce qui l’attaque ou bloquez l’échec.`;
  }
  const pseudoMoves = game.moves({ square: selectedSquare, verbose: true, legal: false });
  const attacksTarget = pseudoMoves.some((move) => move.to === target);
  if (attacksTarget) {
    return "Ce coup laisserait votre roi en échec. Il faut d’abord déplacer le roi, parer l’échec ou capturer la pièce qui l’attaque.";
  }
  if (piece.type === "p" && game.get(target)?.color !== piece.color) {
    const fileDelta = Math.abs(target.charCodeAt(0) - selectedSquare.charCodeAt(0));
    if (fileDelta > 0) return "Le pion avance tout droit, mais capture en diagonale. Cette prise n’est pas possible.";
    return "Le pion avance d’une case (ou de deux depuis sa position de départ) et ne peut pas reculer.";
  }
  if (!attacksTarget) {
    return `Ce déplacement n’est pas possible pour votre ${PIECE_NAMES[piece.type]}. Choisissez une case indiquée sur l’échiquier.`;
  }
  return "Ce déplacement est illégal. Vérifiez le mouvement de la pièce et veillez à ne pas exposer votre roi.";
}

async function makeMove(from, to, promotion) {
  const moveOptions = { from, to };
  if (promotion) moveOptions.promotion = promotion;
  else {
    const movingPiece = game.get(from);
    if (movingPiece?.type === "p" && (to.endsWith("8") || to.endsWith("1"))) {
      const dialog = $("#promotion-dialog");
      dialog.querySelectorAll(".promotion-options button").forEach((button) => {
        button.replaceChildren(createPieceImage(button.value, movingPiece.color));
      });
      dialog.showModal();
      const choice = await new Promise((resolve) => {
        dialog.addEventListener("close", () => resolve(dialog.returnValue || "q"), { once: true });
      });
      moveOptions.promotion = choice;
    }
  }
  if (!canMove() || game.get(from)?.color !== game.turn()) {
    clearSelection();
    setFeedback("Le tour a changé : ce coup n’a pas été joué.", "warning");
    renderBoard();
    return;
  }
  let move;
  try {
    move = game.move(moveOptions);
  } catch {
    clearSelection();
    setFeedback("Coup impossible. Votre roi doit toujours rester à l’abri.", "warning");
    renderBoard();
    return;
  }
  if (!move) return;
  lastMove = [move.from, move.to];
  clearSelection();
  lastFeedback = "";
  if (networkMode !== "local") {
    const message = { type: "move", from, to, promotion: move.promotion };
    sendMessage(message);
    if (networkMode === "host") broadcastToSpectators(message);
  }
  render();
}

function clearSelection() {
  selectedSquare = null;
  legalTargets = [];
}

function setFeedback(message, tone = "info") {
  lastFeedback = message;
  $("#status-message").textContent = message;
  $("#status-card").dataset.tone = tone;
  $("#status-icon").textContent = tone === "warning" ? "!" : game.isCheck() ? "♚" : "♟";
}

function formatStatus() {
  if (game.isCheckmate()) return { title: `Échec et mat — ${game.turn() === "w" ? "les noirs" : "les blancs"} gagnent`, message: "La partie est terminée.", tone: "warning" };
  if (game.isStalemate()) return { title: "Pat — partie nulle", message: "Le joueur au trait n’a aucun coup légal, mais son roi n’est pas en échec.", tone: "info" };
  if (game.isThreefoldRepetition()) return { title: "Nulle par répétition", message: "La même position est apparue trois fois.", tone: "info" };
  if (game.isInsufficientMaterial()) return { title: "Nulle — matériel insuffisant", message: "Aucun mat ne peut être forcé avec les pièces restantes.", tone: "info" };
  if (game.isDraw()) return { title: "Partie nulle", message: "La partie se termine sur une nulle.", tone: "info" };
  if (game.isCheck()) return { title: `Échec aux ${game.turn() === "w" ? "blancs" : "noirs"}`, message: "Il faut protéger le roi : bougez-le, bloquez l’attaque ou capturez l’attaquant.", tone: "warning" };
  return { title: `Au tour des ${game.turn() === "w" ? "blancs" : "noirs"}`, message: "Sélectionnez une pièce pour voir ses déplacements possibles.", tone: "info" };
}

function renderMoveList() {
  const history = game.history();
  const list = $("#move-list");
  list.replaceChildren();
  if (!history.length) {
    const empty = document.createElement("p");
    empty.className = "empty-state";
    empty.textContent = "Les coups apparaîtront ici.";
    list.append(empty);
    return;
  }
  for (let index = 0; index < history.length; index += 2) {
    const row = document.createElement("div");
    row.className = "move-row";
    const number = document.createElement("span");
    number.className = "move-number";
    number.textContent = `${Math.floor(index / 2) + 1}.`;
    row.append(number);
    for (const moveIndex of [index, index + 1]) {
      const move = document.createElement("span");
      move.className = `move-san${moveIndex === history.length - 1 ? " latest" : ""}`;
      move.textContent = history[moveIndex] ?? "";
      row.append(move);
    }
    list.append(row);
  }
  list.scrollTop = list.scrollHeight;
}

function renderCaptured() {
  const taken = { w: [], b: [] };
  for (const move of game.history({ verbose: true })) {
    if (move.captured) taken[move.color].push(move.captured);
  }
  for (const color of ["w", "b"]) {
    const enemy = color === "w" ? "b" : "w";
    const pieces = taken[color].sort((a, b) => "pnbrq".indexOf(a) - "pnbrq".indexOf(b));
    const container = $(`#captured-${color === "w" ? "black" : "white"}`);
    container.replaceChildren(...pieces.map((type) => {
      const piece = document.createElement("span");
      piece.className = `captured-piece ${enemy === "w" ? "white" : "black"}`;
      piece.append(createPieceImage(type, enemy));
      return piece;
    }));
  }
}

function renderSummary() {
  const duration = elapsedBefore + (game.history().length ? Date.now() - timerStartedAt : 0);
  const seconds = Math.floor(duration / 1000);
  $("#summary-duration").textContent = `${String(Math.floor(seconds / 60)).padStart(2, "0")}:${String(seconds % 60).padStart(2, "0")}`;
  $("#summary-moves").textContent = String(Math.ceil(game.history().length / 2));
  $("#summary-result").textContent = game.isCheckmate()
    ? (game.turn() === "w" ? "Noirs gagnent" : "Blancs gagnent")
    : game.isDraw() ? "Nulle" : "En cours";
  $("#move-count").textContent = `Coup ${Math.floor(game.history().length / 2) + 1}`;
}

function render() {
  renderBoard();
  renderMoveList();
  renderCaptured();
  renderSummary();
  const status = formatStatus();
  if (!lastFeedback || game.isGameOver() || game.isCheck()) setFeedback(status.message, status.tone);
  $("#status-title").textContent = status.title;
  $("#white-turn").classList.toggle("active", game.turn() === "w" && !game.isGameOver());
  $("#black-turn").classList.toggle("active", game.turn() === "b" && !game.isGameOver());
  $("#undo-move").disabled = game.history().length === 0 || networkMode !== "local";
  $("#new-game").disabled = networkMode === "spectator" || networkMode === "spectator-connecting";
  updateChatControls();
  if (networkMode === "host" || networkMode === "guest") {
    const finished = game.isGameOver();
    $("#find-opponent").disabled = !finished;
    updateMatchmakingButton(
      finished ? "Chercher une autre partie" : "Partie en cours",
      finished ? "Nouvelle recherche sans code" : "Termine cette partie avant d’en relancer une."
    );
  }
}

function sendMessage(message) {
  if (!connection?.open) {
    setFeedback("Connexion interrompue : le coup ne peut pas être envoyé.", "warning");
    return;
  }
  connection.send(message);
}

function clearChat() {
  chatHistory.length = 0;
  const log = $("#chat-log");
  log.replaceChildren();
  const empty = document.createElement("p");
  empty.className = "chat-empty";
  empty.textContent = "Les messages s’afficheront ici.";
  log.append(empty);
}

function updateChatControls() {
  const active = ["host", "guest", "spectator"].includes(networkMode) && Boolean(connection?.open);
  $("#chat-input").disabled = !active;
  $("#chat-send").disabled = !active;
  $("#chat-hint").textContent = active
    ? publicMatch ? "Chat public : évite de partager des informations personnelles." : "Chat privé, visible uniquement par les joueurs."
    : "Le chat s’active en ligne ; les messages du salon public sont visibles par tous.";
}

function setSpectatorCount(count) {
  const safeCount = Math.max(0, Math.min(999, count));
  $("#spectator-count").textContent = `${safeCount} spectateur${safeCount === 1 ? "" : "s"}`;
}

function appendChatMessage(message, isLocal = false) {
  if (!message || typeof message.text !== "string") return;
  const authorName = typeof message.author === "string" ? message.author.slice(0, 40) : "Joueur";
  const safeText = message.text.slice(0, MAX_CHAT_LENGTH);
  const parsedDate = Number.isFinite(message.time) ? new Date(message.time) : new Date();
  const date = Number.isFinite(parsedDate.getTime()) ? parsedDate : new Date();
  const safeMessage = { author: authorName, text: safeText, time: date.getTime() };
  chatHistory.push(safeMessage);
  if (chatHistory.length > MAX_CHAT_MESSAGES) chatHistory.shift();
  const log = $("#chat-log");
  log.querySelector(".chat-empty")?.remove();
  const item = document.createElement("article");
  item.className = `chat-message${isLocal ? " local" : ""}`;
  const heading = document.createElement("div");
  heading.className = "chat-message-heading";
  const author = document.createElement("strong");
  author.textContent = authorName;
  const time = document.createElement("time");
  time.dateTime = date.toISOString();
  time.textContent = date.toLocaleTimeString("fr-FR", { hour: "2-digit", minute: "2-digit" });
  heading.append(author, time);
  const text = document.createElement("p");
  text.textContent = safeText;
  item.append(heading, text);
  log.append(item);
  while (log.children.length > MAX_CHAT_MESSAGES) log.firstElementChild.remove();
  log.scrollTop = log.scrollHeight;
}

function broadcastToSpectators(message) {
  for (const [spectator] of publicSpectators) {
    if (spectator.open) spectator.send(message);
  }
}

function updateSpectatorCount() {
  const count = publicSpectators.size;
  setSpectatorCount(count);
  const message = { type: "spectator-count", count };
  if (networkMode === "host" && connection?.open) connection.send(message);
  broadcastToSpectators(message);
}

function broadcastChat(message) {
  const packet = { type: "chat", chat: message };
  if (networkMode === "host" && connection?.open) connection.send(packet);
  broadcastToSpectators(packet);
}

function receiveChat(rawText, author, sourceConnection) {
  if (typeof rawText !== "string" || !sourceConnection) return;
  const text = rawText.trim().slice(0, MAX_CHAT_LENGTH);
  if (!text) return;
  const now = Date.now();
  const lastMessageAt = chatRateLimits.get(sourceConnection) || 0;
  if (now - lastMessageAt < 700) return;
  chatRateLimits.set(sourceConnection, now);
  const message = { author, text, time: now };
  appendChatMessage(message);
  if (networkMode === "host") broadcastChat(message);
}

function handleChatSubmit(event) {
  event.preventDefault();
  const input = $("#chat-input");
  const text = input.value.trim().slice(0, MAX_CHAT_LENGTH);
  if (!text || !connection?.open) return;
  if (networkMode === "host") {
    const message = { author: "Blancs", text, time: Date.now() };
    appendChatMessage(message, true);
    broadcastChat(message);
  } else {
    connection.send({ type: "chat", text });
  }
  input.value = "";
}

function handleNetworkMessage(message, remoteColor, sourceConnection) {
  if (!message || typeof message !== "object") return;
  if (message.type === "move" && typeof message.from === "string" && typeof message.to === "string") {
    if (game.isGameOver() || game.turn() !== remoteColor) {
      setFeedback("Coup refusé : ce n’est pas le tour de votre adversaire.", "warning");
      return;
    }
    try {
      const move = game.move({ from: message.from, to: message.to, ...(message.promotion ? { promotion: message.promotion } : {}) });
      if (move) {
        lastMove = [move.from, move.to];
        clearSelection();
        render();
        if (networkMode === "host") broadcastToSpectators({ type: "move", from: move.from, to: move.to, promotion: move.promotion });
      }
    } catch {
      setFeedback("Le coup reçu n’est pas légal. La connexion peut être désynchronisée.", "warning");
    }
  } else if (message.type === "chat") {
    if (message.chat && typeof message.chat.text === "string") {
      appendChatMessage(message.chat);
    } else if (typeof message.text === "string" && networkMode === "host") {
      receiveChat(message.text, remoteColor === "w" ? "Blancs" : "Noirs", sourceConnection);
    }
  } else if (message.type === "spectator-count" && Number.isInteger(message.count)) {
    setSpectatorCount(message.count);
  } else if (message.type === "restart") {
    resetGame(false);
    if (networkMode === "host") broadcastToSpectators({ type: "restart" });
  }
}

function closePeer() {
  connectionAttempt += 1;
  matchmakingActive = false;
  publicMatch = false;
  if (matchmakingTimer) clearInterval(matchmakingTimer);
  matchmakingTimer = null;
  if (pendingMatchConnection) pendingMatchConnection.close();
  pendingMatchConnection = null;
  for (const spectator of publicSpectators.keys()) spectator.close();
  publicSpectators.clear();
  setSpectatorCount(0);
  if (connection) connection.close();
  if (peer) peer.destroy();
  connection = null;
  peer = null;
}

function configureOnline(color, isHost) {
  networkMode = isHost ? "host" : "guest";
  playerColor = color;
  $("#mode-pill").textContent = "En ligne";
  $("#player-name").textContent = color === "w" ? "Vous · Blancs" : "Vous · Noirs";
  $("#opponent-name").textContent = color === "w" ? "Adversaire · Noirs" : "Adversaire · Blancs";
  $("#player-caption").textContent = "En ligne";
  $("#opponent-caption").textContent = "En ligne";
  $("#undo-move").disabled = true;
  $("#watch-live").disabled = true;
}

function updateMatchmakingButton(title, subtitle, searching = false) {
  const button = $("#find-opponent");
  button.querySelector(".action-copy strong").textContent = title;
  button.querySelector(".action-copy small").textContent = subtitle;
  button.querySelector(".action-icon").textContent = searching ? "↻" : "♞";
  button.querySelector(".action-arrow").textContent = searching ? "×" : "→";
  button.classList.toggle("searching", searching);
  button.setAttribute("aria-label", `${title}. ${subtitle}`);
}

async function loadPeer() {
  if (!PeerJS) ({ default: PeerJS } = await import("https://esm.sh/peerjs@1.5.5"));
  return PeerJS;
}

async function createRoom() {
  closePeer();
  resetGame(false);
  clearChat();
  networkMode = "connecting";
  $("#connection-message").textContent = "Connexion au service PeerJS…";
  $("#create-room").disabled = true;
  try {
    const Peer = await loadPeer();
    peer = new Peer();
  } catch {
    networkMode = "local";
    $("#create-room").disabled = false;
    $("#connection-message").textContent = "PeerJS n’a pas pu être chargé. Vérifiez votre connexion internet et réessayez.";
    return;
  }
  peer.on("open", (id) => {
    configureOnline("w", true);
    $("#room-code").textContent = id;
    $("#room-share").hidden = false;
    $("#connection-message").textContent = "Partagez ce code avec votre adversaire.";
    $("#create-room").disabled = false;
    peer.on("connection", (conn) => {
      if (connection) { conn.close(); return; }
      connection = conn;
      attachConnection(conn, true);
    });
    render();
  });
  peer.on("error", (error) => {
    networkMode = "local";
    $("#create-room").disabled = false;
    $("#connection-message").textContent = error.type === "unavailable-id"
      ? "Ce code est déjà utilisé. Créez une nouvelle partie."
      : `Connexion PeerJS impossible (${error.type}). Vérifiez votre connexion internet.`;
  });
}

async function joinRoom() {
  const roomId = $("#room-id").value.trim();
  if (!roomId) {
    $("#connection-message").textContent = "Saisissez le code de la partie à rejoindre.";
    return;
  }
  closePeer();
  resetGame(false);
  clearChat();
  networkMode = "connecting";
  $("#connection-message").textContent = "Connexion à la partie…";
  try {
    const Peer = await loadPeer();
    peer = new Peer();
  } catch {
    networkMode = "local";
    $("#connection-message").textContent = "PeerJS n’a pas pu être chargé. Vérifiez votre connexion internet et réessayez.";
    return;
  }
  peer.on("open", () => {
    connection = peer.connect(roomId, { reliable: true });
    attachConnection(connection, false);
  });
  peer.on("error", (error) => {
    networkMode = "local";
    $("#connection-message").textContent = `Connexion impossible (${error.type}). Vérifiez le code et votre connexion.`;
  });
}

function attachConnection(conn, isHost) {
  const remoteColor = isHost ? "b" : "w";
  let opened = false;
  const onOpen = () => {
    if (opened) return;
    opened = true;
    configureOnline(isHost ? "w" : "b", isHost);
    elapsedBefore = 0;
    timerStartedAt = Date.now();
    $("#connection-message").textContent = "Connexion établie ! Bonne partie.";
    $("#room-share").hidden = true;
    render();
  };
  conn.on("open", onOpen);
  if (conn.open) onOpen();
  conn.on("data", (message) => handleNetworkMessage(message, remoteColor, conn));
  conn.on("close", () => {
    if (connection !== conn) return;
    $("#connection-message").textContent = "Votre adversaire s’est déconnecté.";
    connection = null;
    networkMode = "disconnected";
    $("#find-opponent").disabled = false;
    updateMatchmakingButton("Trouver un adversaire", "Jumelage automatique");
    if (isHost) {
      for (const spectator of publicSpectators.keys()) spectator.close();
      publicSpectators.clear();
      setSpectatorCount(0);
    }
    if (isHost && publicMatch && peer?.id === PUBLIC_LOBBY_ID) {
      game.reset();
      clearSelection();
      lastMove = null;
      clearChat();
      matchmakingActive = true;
      networkMode = "connecting";
      setQueueStatus("Le salon public est prêt pour le prochain joueur.");
      render();
      return;
    }
    $("#watch-live").disabled = false;
    $("#new-game").disabled = false;
    updateChatControls();
  });
  conn.on("error", () => {
    if (connection === conn) $("#connection-message").textContent = "La connexion directe a rencontré une erreur.";
  });
}

function stopMatchmaking(message) {
  matchmakingActive = false;
  publicMatch = false;
  if (matchmakingTimer) clearInterval(matchmakingTimer);
  matchmakingTimer = null;
  if (pendingMatchConnection) pendingMatchConnection.close();
  pendingMatchConnection = null;
  if (peer) peer.destroy();
  peer = null;
  connection = null;
  networkMode = "local";
  $("#find-opponent").disabled = false;
  updateMatchmakingButton("Trouver un adversaire", "Jumelage automatique");
  $("#new-game").disabled = false;
  $("#connection-message").textContent = message;
}

function reserveMatchConnection(conn, isHost) {
  if (!matchmakingActive || pendingMatchConnection || connection) {
    conn.close();
    return;
  }
  pendingMatchConnection = conn;
  let acknowledged = false;
  const timeout = setTimeout(() => {
    if (pendingMatchConnection !== conn) return;
    pendingMatchConnection = null;
    conn.close();
    $("#connection-message").textContent = "Recherche d’un autre adversaire…";
  }, 10000);
  let acceptSent = false;

  const clearPending = () => {
    clearTimeout(timeout);
    if (pendingMatchConnection === conn) pendingMatchConnection = null;
  };

  const onOpen = () => {
    if (acceptSent) return;
    acceptSent = true;
    if (!matchmakingActive || pendingMatchConnection !== conn) {
      conn.close();
      return;
    }
    conn.send({ type: "matchmaking-accept" });
  };
  conn.on("open", onOpen);
  if (conn.open) onOpen();
  conn.on("data", (message) => {
    if (message?.type !== "matchmaking-accept" || acknowledged) return;
    acknowledged = true;
    clearPending();
    matchmakingActive = false;
    if (matchmakingTimer) clearInterval(matchmakingTimer);
    matchmakingTimer = null;
    connection = conn;
    $("#find-opponent").disabled = false;
    updateMatchmakingButton("Trouver un autre adversaire", "Lancer une nouvelle partie publique");
    $("#room-share").hidden = true;
    $("#connection-message").textContent = "Adversaire trouvé ! Bonne partie.";
    attachConnection(conn, isHost);
  });
  conn.on("close", () => {
    clearPending();
    if (matchmakingActive) {
      $("#connection-message").textContent = "Recherche d’un autre adversaire…";
    }
  });
  conn.on("error", () => {
    clearPending();
    if (matchmakingActive) $("#connection-message").textContent = "Recherche d’un autre adversaire…";
  });
}

function acceptPublicSpectator(conn) {
  let opened = false;
  const onOpen = () => {
    if (opened) return;
    opened = true;
    if (networkMode !== "host" || !connection?.open) {
      conn.send({ type: "no-live-game" });
      setTimeout(() => conn.close(), 100);
      return;
    }
    if (publicSpectators.size >= MAX_SPECTATORS) {
      conn.send({ type: "spectators-full" });
      setTimeout(() => conn.close(), 100);
      return;
    }
    const spectatorName = `Spectateur ${String(conn.peer || "").slice(-4)}`;
    publicSpectators.set(conn, spectatorName);
    conn.send({
      type: "snapshot",
      moves: game.history({ verbose: true }).map(({ from, to, promotion }) => ({ from, to, ...(promotion ? { promotion } : {}) })),
      chat: chatHistory.slice(-30)
    });
    updateSpectatorCount();
    conn.on("data", (message) => {
      if (message?.type === "chat") receiveChat(message.text, spectatorName, conn);
    });
    conn.on("close", () => {
      if (!publicSpectators.delete(conn)) return;
      updateSpectatorCount();
    });
    conn.on("error", () => {
      if (!publicSpectators.delete(conn)) return;
      updateSpectatorCount();
    });
  };
  conn.on("open", onOpen);
  if (conn.open) onOpen();
}

function handleSpectatorMessage(message) {
  if (!message || typeof message !== "object") return;
  if (message.type === "no-live-game") {
    closePeer();
    networkMode = "local";
    $("#watch-live").disabled = false;
    $("#new-game").disabled = false;
    $("#connection-message").textContent = "Aucune partie publique en cours pour le moment.";
    updateChatControls();
  } else if (message.type === "spectators-full") {
    closePeer();
    networkMode = "local";
    $("#watch-live").disabled = false;
    $("#connection-message").textContent = "La partie a atteint sa limite de spectateurs.";
    updateChatControls();
  } else if (message.type === "snapshot" && Array.isArray(message.moves) && message.moves.length <= 2048) {
    try {
      clearChat();
      game.reset();
      for (const move of message.moves) {
        if (!move || typeof move.from !== "string" || typeof move.to !== "string") throw new Error("Invalid move");
        game.move({ from: move.from, to: move.to, ...(move.promotion ? { promotion: move.promotion } : {}) });
      }
      if (Array.isArray(message.chat)) {
        for (const message of message.chat.slice(-30)) appendChatMessage(message);
      }
      const last = game.history({ verbose: true }).at(-1);
      lastMove = last ? [last.from, last.to] : null;
      clearSelection();
      networkMode = "spectator";
      $("#mode-pill").textContent = "Spectateur";
      $("#player-name").textContent = "Blancs";
      $("#opponent-name").textContent = "Noirs";
      $("#player-caption").textContent = "En direct";
      $("#opponent-caption").textContent = "En direct";
      $("#watch-live").disabled = true;
      $("#connection-message").textContent = "Tu regardes la partie publique en direct.";
      render();
      $("#status-title").textContent = "Partie en direct";
      setFeedback("Tu es spectateur : les coups et le chat sont visibles en direct.", "info");
    } catch {
      setFeedback("Impossible de charger la position de la partie publique.", "warning");
    }
  } else if (message.type === "move") {
    if (game.isGameOver()) return;
    try {
      const move = game.move({ from: message.from, to: message.to, ...(message.promotion ? { promotion: message.promotion } : {}) });
      if (move) {
        lastMove = [move.from, move.to];
        clearSelection();
        render();
        $("#status-title").textContent = "Partie en direct";
      }
    } catch {
      setFeedback("Le flux de coups est désynchronisé. Reconnecte-toi au salon.", "warning");
    }
  } else if (message.type === "restart") {
    game.reset();
    clearSelection();
    lastMove = null;
    render();
    $("#status-title").textContent = "Nouvelle partie en direct";
  } else if (message.type === "chat" && message.chat) {
    appendChatMessage(message.chat);
  } else if (message.type === "spectator-count" && Number.isInteger(message.count)) {
    setSpectatorCount(message.count);
  }
}

function attachSpectatorConnection(conn) {
  connection = conn;
  networkMode = "spectator-connecting";
  $("#connection-message").textContent = "Connexion à la partie publique…";
  conn.on("data", handleSpectatorMessage);
  conn.on("open", () => {
    if (connection === conn) $("#connection-message").textContent = "En attente des informations de la partie…";
  });
  conn.on("close", () => {
    if (connection !== conn) return;
    connection = null;
    networkMode = "disconnected";
    $("#watch-live").disabled = false;
    $("#new-game").disabled = false;
    $("#connection-message").textContent = "La diffusion de la partie est terminée.";
    updateChatControls();
  });
  conn.on("error", () => {
    if (connection === conn) $("#connection-message").textContent = "La connexion au flux public a échoué.";
  });
}

async function watchPublicGame() {
  closePeer();
  const requestId = connectionAttempt;
  publicMatch = true;
  clearChat();
  networkMode = "spectator-connecting";
  $("#watch-live").disabled = true;
  $("#connection-message").textContent = "Recherche de la partie publique…";
  try {
    const Peer = await loadPeer();
    if (requestId !== connectionAttempt) return;
    const spectatorPeer = new Peer();
    peer = spectatorPeer;
    spectatorPeer.on("open", () => {
      if (requestId !== connectionAttempt || peer !== spectatorPeer) return;
      const conn = spectatorPeer.connect(PUBLIC_LOBBY_ID, { reliable: true, metadata: { role: "spectator" } });
      attachSpectatorConnection(conn);
    });
    spectatorPeer.on("error", (error) => {
      if (requestId !== connectionAttempt || peer !== spectatorPeer) return;
      if (error.type !== "peer-unavailable") {
        closePeer();
        networkMode = "local";
        $("#watch-live").disabled = false;
        $("#new-game").disabled = false;
        $("#connection-message").textContent = "Impossible de joindre le salon public.";
        updateChatControls();
        return;
      }
      closePeer();
      networkMode = "local";
      $("#watch-live").disabled = false;
      $("#connection-message").textContent = "Aucune partie publique en cours pour le moment.";
      updateChatControls();
    });
  } catch {
    if (requestId === connectionAttempt) {
      networkMode = "local";
      publicMatch = false;
      $("#watch-live").disabled = false;
      $("#new-game").disabled = false;
      $("#connection-message").textContent = "Impossible de charger PeerJS. Vérifie ta connexion internet.";
      updateChatControls();
    }
  }
}

function setQueueStatus(message) {
  $("#connection-message").textContent = message;
  $("#find-opponent").disabled = false;
  updateMatchmakingButton("Annuler la recherche", "Quitter la file d’attente", true);
}

function connectToPublicLobby(Peer) {
  if (!matchmakingActive) return;
  const guestPeer = new Peer();
  peer = guestPeer;
  guestPeer.on("open", () => {
    if (!matchmakingActive || peer !== guestPeer) return;
    setQueueStatus("Recherche d’un adversaire… Tu seras connecté dès qu’une place se libère.");
    const tryConnect = () => {
      if (!matchmakingActive || peer !== guestPeer || pendingMatchConnection || connection) return;
      try {
        reserveMatchConnection(guestPeer.connect(PUBLIC_LOBBY_ID, { reliable: true }), false);
      } catch {
        $("#connection-message").textContent = "Recherche d’un adversaire…";
      }
    };
    tryConnect();
    matchmakingTimer = setInterval(tryConnect, 2500);
  });
  guestPeer.on("error", (error) => {
    if (!matchmakingActive || peer !== guestPeer) return;
    if (error.type === "peer-unavailable") {
      if (matchmakingTimer) clearInterval(matchmakingTimer);
      matchmakingTimer = setTimeout(() => {
        if (peer !== guestPeer || !matchmakingActive) return;
        guestPeer.destroy();
        peer = null;
        claimPublicLobby(Peer);
      }, 1200);
      return;
    }
    stopMatchmaking("Connexion au salon public impossible. Vérifie ta connexion internet.");
  });
}

function claimPublicLobby(Peer) {
  if (!matchmakingActive) return;
  setQueueStatus("Recherche d’un adversaire…");
  const lobbyPeer = new Peer(PUBLIC_LOBBY_ID);
  peer = lobbyPeer;
  lobbyPeer.on("open", () => {
    if (!matchmakingActive || peer !== lobbyPeer) return;
    setQueueStatus("Salon public prêt. En attente d’un adversaire…");
    lobbyPeer.on("connection", (conn) => {
      if (conn.metadata?.role === "spectator") acceptPublicSpectator(conn);
      else reserveMatchConnection(conn, true);
    });
  });
  lobbyPeer.on("error", (error) => {
    if (!matchmakingActive || peer !== lobbyPeer) return;
    if (error.type === "unavailable-id") {
      lobbyPeer.destroy();
      peer = null;
      connectToPublicLobby(Peer);
      return;
    }
    stopMatchmaking("Impossible de rejoindre le salon PeerJS public. Vérifie ta connexion internet.");
  });
}

async function findOpponent() {
  closePeer();
  const requestId = connectionAttempt;
  publicMatch = true;
  resetGame(false);
  clearChat();
  networkMode = "connecting";
  matchmakingActive = true;
  $("#new-game").disabled = false;
  $("#find-opponent").disabled = true;
  updateMatchmakingButton("Connexion au salon", "Préparation de la recherche", true);
  $("#connection-message").textContent = "Connexion au salon public PeerJS…";
  $("#room-share").hidden = true;
  try {
    const Peer = await loadPeer();
    if (requestId !== connectionAttempt) return;
    claimPublicLobby(Peer);
  } catch {
    if (requestId === connectionAttempt) stopMatchmaking("Impossible de charger PeerJS. Vérifie ta connexion internet.");
  }
}

function cancelMatchmaking() {
  closePeer();
  networkMode = "local";
  $("#find-opponent").disabled = false;
  updateMatchmakingButton("Trouver un adversaire", "Jumelage automatique");
  $("#new-game").disabled = false;
  $("#connection-message").textContent = "Recherche annulée.";
}

function resetGame(sendRestart = true) {
  if (sendRestart && networkMode !== "local" && connection?.open) sendMessage({ type: "restart" });
  if (sendRestart && networkMode === "host") broadcastToSpectators({ type: "restart" });
  game.reset();
  clearSelection();
  lastMove = null;
  lastFeedback = "";
  elapsedBefore = 0;
  timerStartedAt = Date.now();
  render();
}

function undoMove() {
  if (networkMode !== "local" || !game.history().length) return;
  game.undo();
  lastMove = game.history({ verbose: true }).at(-1)
    ? [game.history({ verbose: true }).at(-1).from, game.history({ verbose: true }).at(-1).to]
    : null;
  clearSelection();
  lastFeedback = "";
  render();
}

$("#flip-board").addEventListener("click", () => { flipped = !flipped; renderBoard(); });
$("#undo-move").addEventListener("click", undoMove);
$("#new-game").addEventListener("click", () => resetGame());
$("#find-opponent").addEventListener("click", () => {
  if (matchmakingActive) cancelMatchmaking();
  else findOpponent();
});
$("#watch-live").addEventListener("click", watchPublicGame);
$("#create-room").addEventListener("click", createRoom);
$("#join-room").addEventListener("click", joinRoom);
$("#chat-form").addEventListener("submit", handleChatSubmit);
$("#room-id").addEventListener("keydown", (event) => { if (event.key === "Enter") joinRoom(); });
$("#copy-room").addEventListener("click", async () => {
  try {
    await navigator.clipboard.writeText($("#room-code").textContent);
    $("#copy-room").textContent = "Copié !";
    setTimeout(() => { $("#copy-room").textContent = "Copier"; }, 1600);
  } catch {
    $("#connection-message").textContent = "Impossible de copier automatiquement : sélectionnez le code pour le copier.";
  }
});
$("#copy-pgn").addEventListener("click", async () => {
  const pgn = game.pgn() || "Aucun coup joué.";
  try {
    await navigator.clipboard.writeText(pgn);
    $("#copy-pgn").textContent = "Copié !";
    setTimeout(() => { $("#copy-pgn").textContent = "Copier PGN"; }, 1600);
  } catch {
    setFeedback("Impossible de copier le PGN. Autorisez le presse-papiers dans votre navigateur.", "warning");
  }
});
setInterval(renderSummary, 1000);
render();
