const FILES = "abcdefgh";
const PROMOTIONS = ["q", "r", "b", "n"];
const KNIGHT_STEPS = [[1, 2], [2, 1], [2, -1], [1, -2], [-1, -2], [-2, -1], [-2, 1], [-1, 2]];
const KING_STEPS = [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]];
const SLIDERS = {
  b: [[1, 1], [1, -1], [-1, 1], [-1, -1]],
  r: [[1, 0], [-1, 0], [0, 1], [0, -1]],
  q: KING_STEPS
};

function squareName(file, rank) { return `${FILES[file]}${rank + 1}`; }
function parseSquare(square) {
  if (typeof square !== "string" || !/^[a-h][1-8]$/.test(square)) return null;
  return [FILES.indexOf(square[0]), Number(square[1]) - 1];
}
function clonePosition(position) {
  return {
    board: position.board.map((piece) => piece && { ...piece }),
    turn: position.turn,
    castling: position.castling,
    ep: position.ep,
    halfmove: position.halfmove,
    fullmove: position.fullmove
  };
}
function pieceAt(position, file, rank) {
  if (file < 0 || file > 7 || rank < 0 || rank > 7) return null;
  return position.board[rank * 8 + file];
}

export class Chess {
  constructor(fen) {
    this._history = [];
    this._position = this._parseFen(fen || Chess.DEFAULT_POSITION);
  }

  _parseFen(fen) {
    const parts = fen.trim().split(/\s+/);
    if (parts.length < 4) throw new Error("Invalid FEN");
    const rows = parts[0].split("/");
    if (rows.length !== 8 || !["w", "b"].includes(parts[1])) throw new Error("Invalid FEN");
    const board = Array(64).fill(null);
    rows.forEach((row, rowIndex) => {
      let file = 0;
      const rank = 7 - rowIndex;
      for (const token of row) {
        if (/^[1-8]$/.test(token)) file += Number(token);
        else if (/^[prnbqkPRNBQK]$/.test(token) && file < 8) {
          board[rank * 8 + file] = { type: token.toLowerCase(), color: token === token.toUpperCase() ? "w" : "b" };
          file += 1;
        } else throw new Error("Invalid FEN");
      }
      if (file !== 8) throw new Error("Invalid FEN");
    });
    if (!/^(?:-|K?Q?k?q?)$/.test(parts[2]) || (parts[3] !== "-" && !parseSquare(parts[3]))) throw new Error("Invalid FEN");
    const kings = board.filter((piece) => piece?.type === "k");
    if (kings.length !== 2 || !kings.some((piece) => piece.color === "w") || !kings.some((piece) => piece.color === "b")) throw new Error("Invalid FEN");
    return {
      board,
      turn: parts[1],
      castling: parts[2] === "-" ? "" : parts[2],
      ep: parts[3] === "-" ? null : parts[3],
      halfmove: Number(parts[4] || 0),
      fullmove: Number(parts[5] || 1)
    };
  }

  _snapshot() { return clonePosition(this._position); }
  _kingSquare(color) { return this._position.board.findIndex((piece) => piece?.type === "k" && piece.color === color); }

  _isAttacked(file, rank, byColor) {
    const pawnSourceRank = rank + (byColor === "w" ? -1 : 1);
    for (const pawnFile of [file - 1, file + 1]) {
      if (pieceAt(this._position, pawnFile, pawnSourceRank)?.type === "p" && pieceAt(this._position, pawnFile, pawnSourceRank)?.color === byColor) return true;
    }
    for (const [df, dr] of KNIGHT_STEPS) {
      const piece = pieceAt(this._position, file + df, rank + dr);
      if (piece?.color === byColor && piece.type === "n") return true;
    }
    for (const [df, dr] of KING_STEPS) {
      const piece = pieceAt(this._position, file + df, rank + dr);
      if (piece?.color === byColor && piece.type === "k") return true;
    }
    for (const [df, dr] of SLIDERS.q) {
      for (let distance = 1; distance < 8; distance += 1) {
        const piece = pieceAt(this._position, file + df * distance, rank + dr * distance);
        if (!piece) continue;
        if (piece.color === byColor && (piece.type === "q" || (piece.type === "b" && df !== 0 && dr !== 0) || (piece.type === "r" && (df === 0 || dr === 0)))) return true;
        break;
      }
    }
    return false;
  }

  _inCheck(color = this._position.turn) {
    const square = this._kingSquare(color);
    return square >= 0 && this._isAttacked(square % 8, Math.floor(square / 8), color === "w" ? "b" : "w");
  }

  _pseudoMoves(color = this._position.turn, onlySquare = null) {
    const moves = [];
    const add = (fromFile, fromRank, toFile, toRank, extra = {}) => {
      if (toFile < 0 || toFile > 7 || toRank < 0 || toRank > 7) return;
      const from = squareName(fromFile, fromRank);
      const to = squareName(toFile, toRank);
      const target = pieceAt(this._position, toFile, toRank);
      if (target?.color === color || target?.type === "k") return;
      const base = { from, to, color, piece: pieceAt(this._position, fromFile, fromRank).type, ...extra };
      if (base.piece === "p" && (toRank === 0 || toRank === 7)) {
        for (const promotion of PROMOTIONS) moves.push({ ...base, promotion });
      } else moves.push(base);
    };

    for (let index = 0; index < 64; index += 1) {
      const piece = this._position.board[index];
      if (!piece || piece.color !== color) continue;
      const file = index % 8;
      const rank = Math.floor(index / 8);
      const from = squareName(file, rank);
      if (onlySquare && from !== onlySquare) continue;
      if (piece.type === "p") {
        const direction = color === "w" ? 1 : -1;
        const nextRank = rank + direction;
        if (!pieceAt(this._position, file, nextRank)) {
          add(file, rank, file, nextRank);
          const startingRank = color === "w" ? 1 : 6;
          if (rank === startingRank && !pieceAt(this._position, file, rank + 2 * direction)) add(file, rank, file, rank + 2 * direction, { flags: "b" });
        }
        for (const targetFile of [file - 1, file + 1]) {
          const target = pieceAt(this._position, targetFile, nextRank);
          if ((target && target.color !== color) || squareName(targetFile, nextRank) === this._position.ep) {
            add(file, rank, targetFile, nextRank, target ? {} : { flags: "e", captured: "p" });
          }
        }
        continue;
      }
      const steps = piece.type === "n" ? KNIGHT_STEPS : piece.type === "k" ? KING_STEPS : SLIDERS[piece.type];
      for (const [df, dr] of steps) {
        const sliding = piece.type === "b" || piece.type === "r" || piece.type === "q";
        for (let distance = 1; distance < (sliding ? 8 : 2); distance += 1) {
          const target = pieceAt(this._position, file + df * distance, rank + dr * distance);
          if (target?.color === color || target?.type === "k") break;
          add(file, rank, file + df * distance, rank + dr * distance);
          if (target) break;
        }
      }
      if (piece.type === "k" && !this._inCheck(color)) {
        const homeRank = color === "w" ? 0 : 7;
        const enemy = color === "w" ? "b" : "w";
        if (rank === homeRank && file === 4) {
          if (this._position.castling.includes(color === "w" ? "K" : "k") &&
            !pieceAt(this._position, 5, homeRank) && !pieceAt(this._position, 6, homeRank) &&
            pieceAt(this._position, 7, homeRank)?.type === "r" && pieceAt(this._position, 7, homeRank)?.color === color &&
            !this._isAttacked(5, homeRank, enemy) && !this._isAttacked(6, homeRank, enemy)) {
            moves.push({ from, to: squareName(6, homeRank), color, piece: "k", flags: "k" });
          }
          if (this._position.castling.includes(color === "w" ? "Q" : "q") &&
            !pieceAt(this._position, 3, homeRank) && !pieceAt(this._position, 2, homeRank) && !pieceAt(this._position, 1, homeRank) &&
            pieceAt(this._position, 0, homeRank)?.type === "r" && pieceAt(this._position, 0, homeRank)?.color === color &&
            !this._isAttacked(3, homeRank, enemy) && !this._isAttacked(2, homeRank, enemy)) {
            moves.push({ from, to: squareName(2, homeRank), color, piece: "k", flags: "q" });
          }
        }
      }
    }
    return moves;
  }

  _apply(move) {
    const from = parseSquare(move.from);
    const to = parseSquare(move.to);
    const piece = pieceAt(this._position, ...from);
    let captured = pieceAt(this._position, ...to);
    if (move.flags?.includes("e")) captured = { type: "p", color: this._position.turn === "w" ? "b" : "w" };
    this._position.board[from[1] * 8 + from[0]] = null;
    if (move.flags?.includes("e")) this._position.board[(to[1] + (piece.color === "w" ? -1 : 1)) * 8 + to[0]] = null;
    this._position.board[to[1] * 8 + to[0]] = { type: move.promotion || piece.type, color: piece.color };
    if (move.flags?.includes("k")) {
      this._position.board[to[1] * 8 + 5] = this._position.board[to[1] * 8 + 7];
      this._position.board[to[1] * 8 + 7] = null;
    } else if (move.flags?.includes("q")) {
      this._position.board[to[1] * 8 + 3] = this._position.board[to[1] * 8];
      this._position.board[to[1] * 8] = null;
    }
    if (piece.type === "k") this._position.castling = this._position.castling.replace(piece.color === "w" ? /[KQ]/g : /[kq]/g, "");
    if (piece.type === "r" || captured?.type === "r") {
      const rights = { a1: "Q", h1: "K", a8: "q", h8: "k" };
      this._position.castling = this._position.castling.replace(rights[move.from] || "", "").replace(rights[move.to] || "", "");
    }
    this._position.ep = move.flags?.includes("b") ? squareName(from[0], (from[1] + to[1]) / 2) : null;
    this._position.halfmove = piece.type === "p" || captured ? 0 : this._position.halfmove + 1;
    if (this._position.turn === "b") this._position.fullmove += 1;
    this._position.turn = this._position.turn === "w" ? "b" : "w";
    return captured;
  }

  _legalMoves(color = this._position.turn, onlySquare = null) {
    return this._pseudoMoves(color, onlySquare).filter((move) => {
      const saved = this._snapshot();
      this._apply(move);
      const legal = !this._inCheck(color);
      this._position = saved;
      return legal;
    });
  }

  _san(move, legalMoves) {
    if (move.flags?.includes("k")) return "O-O";
    if (move.flags?.includes("q")) return "O-O-O";
    const capture = Boolean(pieceAt(this._position, ...parseSquare(move.to)) || move.flags?.includes("e"));
    let san = move.piece === "p" ? (capture ? move.from[0] : "") : move.piece.toUpperCase();
    if (move.piece !== "p") {
      const alternatives = legalMoves.filter((candidate) => candidate.to === move.to && candidate.from !== move.from && candidate.piece === move.piece);
      if (alternatives.length) {
        const sameFile = alternatives.some((candidate) => candidate.from[0] === move.from[0]);
        const sameRank = alternatives.some((candidate) => candidate.from[1] === move.from[1]);
        san += !sameFile ? move.from[0] : !sameRank ? move.from[1] : move.from;
      }
    }
    san += capture ? "x" : "";
    san += move.to;
    if (move.promotion) san += `=${move.promotion.toUpperCase()}`;
    return san;
  }

  moves(options = {}) {
    const square = options.square || null;
    const legal = options.legal === false ? this._pseudoMoves(this._position.turn, square) : this._legalMoves(this._position.turn, square);
    return options.verbose ? legal.map((move) => ({ ...move, san: this._san(move, this._legalMoves()) })) : legal.map((move) => this._san(move, legal));
  }

  move(input) {
    if (!input || typeof input.from !== "string" || typeof input.to !== "string") throw new Error("Invalid move");
    const legal = this._legalMoves();
    const move = legal.find((candidate) => candidate.from === input.from && candidate.to === input.to &&
      (candidate.promotion || null) === (input.promotion || null));
    if (!move) throw new Error("Invalid move");
    const saved = this._snapshot();
    const san = this._san(move, legal);
    const captured = this._apply(move);
    const result = {
      ...move,
      san: `${san}${this.isCheckmate() ? "#" : this.isCheck() ? "+" : ""}`,
      ...(captured ? { captured: captured.type } : {})
    };
    this._history.push({ position: saved, move: result });
    return { ...result };
  }

  undo() {
    const previous = this._history.pop();
    if (!previous) return null;
    this._position = previous.position;
    return { ...previous.move };
  }

  history(options = {}) {
    return this._history.map(({ move }) => options.verbose ? { ...move } : move.san);
  }

  get(square) {
    const coords = parseSquare(square);
    const piece = coords && pieceAt(this._position, ...coords);
    return piece ? { ...piece } : null;
  }

  board() {
    return Array.from({ length: 8 }, (_, row) => Array.from({ length: 8 }, (_, file) => {
      const piece = pieceAt(this._position, file, 7 - row);
      return piece ? { ...piece } : null;
    }));
  }

  turn() { return this._position.turn; }
  isCheck() { return this._inCheck(); }
  isCheckmate() { return this.isCheck() && this._legalMoves().length === 0; }
  isStalemate() { return !this.isCheck() && this._legalMoves().length === 0; }
  isThreefoldRepetition() {
    const current = this.fen().split(" ").slice(0, 4).join(" ");
    let count = 1;
    for (let index = this._history.length - 1; index >= 0; index -= 1) {
      const position = this._history[index].position;
      const saved = this._position;
      this._position = position;
      const previous = this.fen().split(" ").slice(0, 4).join(" ");
      this._position = saved;
      if (previous === current) count += 1;
      if (count >= 3) return true;
    }
    return false;
  }
  isInsufficientMaterial() {
    const pieces = this._position.board.filter(Boolean).filter((piece) => piece.type !== "k");
    if (pieces.some((piece) => ["p", "q", "r"].includes(piece.type))) return false;
    if (pieces.length <= 1) return true;
    if (pieces.every((piece) => piece.type === "b")) {
      const colors = this._position.board.flatMap((piece, index) => piece?.type === "b" ? [(index % 8 + Math.floor(index / 8)) % 2] : []);
      return colors.every((color) => color === colors[0]);
    }
    return false;
  }
  isDraw() { return this.isStalemate() || this.isThreefoldRepetition() || this._position.halfmove >= 100 || this.isInsufficientMaterial(); }
  isGameOver() { return this.isCheckmate() || this.isDraw(); }
  reset() { this._position = this._parseFen(Chess.DEFAULT_POSITION); this._history = []; }

  fen() {
    const rows = [];
    for (let rank = 7; rank >= 0; rank -= 1) {
      let row = "";
      let empty = 0;
      for (let file = 0; file < 8; file += 1) {
        const piece = pieceAt(this._position, file, rank);
        if (!piece) { empty += 1; continue; }
        if (empty) row += empty;
        empty = 0;
        row += piece.color === "w" ? piece.type.toUpperCase() : piece.type;
      }
      if (empty) row += empty;
      rows.push(row);
    }
    return `${rows.join("/")} ${this._position.turn} ${this._position.castling || "-"} ${this._position.ep || "-"} ${this._position.halfmove} ${this._position.fullmove}`;
  }

  pgn() {
    const result = this.isCheckmate() ? (this.turn() === "w" ? "0-1" : "1-0") : this.isDraw() ? "1/2-1/2" : "*";
    const moves = this.history();
    const notation = [];
    for (let index = 0; index < moves.length; index += 2) notation.push(`${Math.floor(index / 2) + 1}. ${moves[index]}${moves[index + 1] ? ` ${moves[index + 1]}` : ""}`);
    return `[Result "${result}"]\n\n${notation.join(" ")}${notation.length ? " " : ""}${result}`;
  }

  load(fen) {
    const position = this._parseFen(fen);
    this._position = position;
    this._history = [];
    return true;
  }
}

Chess.DEFAULT_POSITION = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
