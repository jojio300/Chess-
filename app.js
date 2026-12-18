import { Chess } from "./chess-core.js";

const PIECES = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟"
};
const PIECE_NAMES = { p: "pion", n: "cavalier", b: "fou", r: "tour", q: "dame", k: "roi" };
const STARTING_COUNTS = { p: 8, n: 2, b: 2, r: 2, q: 1 };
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

function squareAt(row, col) {
  const file = flipped ? 7 - col : col;
  const rank = flipped ? row + 1 : 8 - row;
  return `${String.fromCharCode(97 + file)}${rank}`;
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
        glyph.textContent = PIECES[`${piece.color}${piece.type}`];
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
  if (networkMode === "local") return true;
  return game.turn() === playerColor && connection?.open;
}

function handleSquare(square) {
  if (!canMove()) {
    setFeedback(networkMode !== "local" && game.turn() !== playerColor
      ? "C’est au tour de votre adversaire."
      : "La partie est terminée. Lancez une nouvelle partie pour rejouer.", "info");
    return;
  }
  const piece = game.get(square);
  if (selectedSquare && legalTargets.includes(square)) {
    makeMove(selectedSquare, square);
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
      dialog.showModal();
      const choice = await new Promise((resolve) => {
        dialog.addEventListener("close", () => resolve(dialog.returnValue || "q"), { once: true });
      });
      moveOptions.promotion = choice;
    }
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
  if (networkMode !== "local") sendMessage({ type: "move", from, to, promotion: move.promotion });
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
    $(`#captured-${color === "w" ? "black" : "white"}`).textContent = pieces.map((type) => PIECES[`${enemy}${type}`]).join("");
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
}

function sendMessage(message) {
  if (!connection?.open) {
    setFeedback("Connexion interrompue : le coup ne peut pas être envoyé.", "warning");
    return;
  }
  connection.send(message);
}

function handleNetworkMessage(message) {
  if (!message || typeof message !== "object") return;
  if (message.type === "sync" && networkMode === "guest") {
    if (typeof message.fen !== "string") return;
    try { game.load(message.fen); } catch { setFeedback("Position reçue invalide.", "warning"); return; }
    render();
  } else if (message.type === "move" && typeof message.from === "string" && typeof message.to === "string") {
    try {
      const move = game.move({ from: message.from, to: message.to, ...(message.promotion ? { promotion: message.promotion } : {}) });
      if (move) {
        lastMove = [move.from, move.to];
        clearSelection();
        render();
      }
    } catch {
      setFeedback("Le coup reçu n’est pas légal. La connexion peut être désynchronisée.", "warning");
    }
  } else if (message.type === "restart") {
    resetGame(false);
  }
}

function closePeer() {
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
}

async function loadPeer() {
  if (!PeerJS) ({ default: PeerJS } = await import("https://esm.sh/peerjs@1.5.5"));
  return PeerJS;
}

async function createRoom() {
  closePeer();
  resetGame(false);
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
      if (connection?.open) { conn.close(); return; }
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
  conn.on("open", () => {
    configureOnline(isHost ? "w" : "b", isHost);
    elapsedBefore = 0;
    timerStartedAt = Date.now();
    $("#connection-message").textContent = "Connexion établie ! Bonne partie.";
    $("#room-share").hidden = true;
    if (isHost) conn.send({ type: "sync", fen: game.fen() });
    else $("#mode-pill").textContent = "En ligne";
    render();
  });
  conn.on("data", handleNetworkMessage);
  conn.on("close", () => {
    $("#connection-message").textContent = "Votre adversaire s’est déconnecté.";
    connection = null;
  });
  conn.on("error", () => {
    $("#connection-message").textContent = "La connexion directe a rencontré une erreur.";
  });
}

function resetGame(sendRestart = true) {
  if (sendRestart && networkMode !== "local") sendMessage({ type: "restart" });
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
$("#create-room").addEventListener("click", createRoom);
$("#join-room").addEventListener("click", joinRoom);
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
