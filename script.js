/* jigsaw on single canvas (3x3) + preview 20s + attempts + highlight wrong pieces
   Requires file level1.jpeg in same folder.
*/

const startBtn = document.getElementById("startBtn");
const startScreen = document.getElementById("startScreen");
const imageView = document.getElementById("imageView");
const puzzleView = document.getElementById("puzzleView");
const previewCanvas = document.getElementById("previewCanvas");
const gameCanvas = document.getElementById("gameCanvas");
const countdownEl = document.getElementById("countdown");
const attemptsEl = document.getElementById("attempts");
const puzzleTimerEl = document.getElementById("puzzle-timer");
const finishBtn = document.getElementById("finishBtn");
const dialog = document.getElementById("dialog");
const dialogTitle = document.getElementById("dialogTitle");
const dialogMsg = document.getElementById("dialogMsg");

const PREVIEW_SECONDS = 20;
const PUZZLE_SECONDS = 90;
const INITIAL_ATTEMPTS = 3;

let previewImg = new Image();
let previewTimer = null;
let previewCount = PREVIEW_SECONDS;

let puzzleTimer = null;
let puzzleCount = PUZZLE_SECONDS;

let attempts = INITIAL_ATTEMPTS;
if (attemptsEl) attemptsEl.textContent = attempts;

const ctxPreview = previewCanvas ? previewCanvas.getContext("2d") : null;
const ctx = gameCanvas ? gameCanvas.getContext("2d") : null;

// Level config
const gridSize = 3; // 3x3
const canvasW = gameCanvas ? gameCanvas.width : 720;
const canvasH = gameCanvas ? gameCanvas.height : 480;
const pieceW = Math.floor(canvasW / gridSize);
const pieceH = Math.floor(canvasH / gridSize);

// knobs arrays (to create consistent complementary knobs)
let horizKnobs = []; // (rows+1) x cols
let vertKnobs = [];  // rows x (cols+1)

// pieces state
let pieces = []; // array of piece objects {r,c,correctIndex,currentIndex,shapePath,slotX,slotY,...}
let dragging = null; // {piece, offsetX, offsetY}
let mouse = {x:0,y:0};
let previewDrawn = false;

// load preview image and draw name overlay (optional)
function loadPreviewImage(src, nameText = "") {
  return new Promise((resolve, reject) => {
    if (!ctxPreview) return reject(new Error("preview canvas missing"));
    const img = new Image();
    img.src = src;
    img.onload = () => {
      // draw cover on preview canvas
      ctxPreview.clearRect(0,0, previewCanvas.width, previewCanvas.height);
      const w = previewCanvas.width, h = previewCanvas.height;
      const ratio = Math.max(w / img.width, h / img.height);
      const iw = img.width * ratio, ih = img.height * ratio;
      const dx = (w - iw)/2, dy = (h - ih)/2;
      ctxPreview.drawImage(img, dx, dy, iw, ih);

      // optional overlay for readability
      if (nameText) {
        ctxPreview.fillStyle = "rgba(0,0,0,0.28)";
        ctxPreview.fillRect(0, h*0.38, w, h*0.18);
        ctxPreview.font = "bold 56px Cairo, sans-serif";
        ctxPreview.fillStyle = "#ffd166";
        ctxPreview.textAlign = "center";
        ctxPreview.textBaseline = "middle";
        ctxPreview.fillText(nameText, w/2, h/2);
      }

      // store as image for drawing pieces later
      previewImg.src = previewCanvas.toDataURL("image/png");
      previewImg.onload = () => {
        previewDrawn = true;
        resolve();
      };
      previewImg.onerror = () => resolve(); // still resolve if dataURL fails for any reason
    };
    img.onerror = (e) => reject(e);
  });
}

// generate knobs (1 or -1 interior, 0 border)
function generateKnobs(rows, cols) {
  horizKnobs = Array.from({length: rows+1}, () => Array(cols).fill(0));
  vertKnobs = Array.from({length: rows}, () => Array(cols+1).fill(0));

  // horizontal internal edges
  for (let r = 1; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const val = Math.random() < 0.5 ? 1 : -1;
      horizKnobs[r][c] = val;
    }
  }
  // vertical internal edges
  for (let r = 0; r < rows; r++) {
    for (let c = 1; c < cols; c++) {
      const val = Math.random() < 0.5 ? 1 : -1;
      vertKnobs[r][c] = val;
    }
  }
}

// create piece Path2D relative to top-left (0,0) for given edges
function createPiecePath(w, h, top, right, bottom, left, knobSizeRatio = 0.22) {
  const p = new Path2D();
  const k = Math.min(w,h) * knobSizeRatio;

  p.moveTo(0,0);

  // top edge
  if (top === 0) {
    p.lineTo(w, 0);
  } else {
    const midX = w/2;
    const len = w/3;
    p.lineTo(midX - len/2, 0);
    const dir = top;
    p.bezierCurveTo(midX - len/6, 0, midX - k, 0 - dir*k, midX, 0 - dir*k);
    p.bezierCurveTo(midX + k, 0 - dir*k, midX + len/6, 0, midX + len/2, 0);
    p.lineTo(w, 0);
  }

  // right edge
  if (right === 0) {
    p.lineTo(w, h);
  } else {
    const midY = h/2;
    const len = h/3;
    const dir = right;
    p.lineTo(w, midY - len/2);
    p.bezierCurveTo(w, midY - len/6, w + dir*k, midY - k, w + dir*k, midY);
    p.bezierCurveTo(w + dir*k, midY + k, w, midY + len/6, w, midY + len/2);
    p.lineTo(w, h);
  }

  // bottom edge
  if (bottom === 0) {
    p.lineTo(0, h);
  } else {
    const midX = w/2;
    const len = w/3;
    const dir = bottom;
    p.lineTo(midX + len/2, h);
    p.bezierCurveTo(midX + len/6, h, midX + k, h + dir*k, midX, h + dir*k);
    p.bezierCurveTo(midX - k, h + dir*k, midX - len/6, h, midX - len/2, h);
    p.lineTo(0, h);
  }

  // left edge
  if (left === 0) {
    p.closePath();
  } else {
    const midY = h/2;
    const len = h/3;
    const dir = left;
    p.lineTo(0, midY + len/2);
    p.bezierCurveTo(0, midY + len/6, 0 - dir*k, midY + k, 0 - dir*k, midY);
    p.bezierCurveTo(0 - dir*k, midY - k, 0, midY - len/6, 0, midY - len/2);
    p.closePath();
  }

  return p;
}

// build pieces structures
function buildPieces(rows) {
  pieces = [];
  generateKnobs(rows, rows);
  let all = [];
  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < rows; c++) {
      const top = horizKnobs[r][c] || 0;
      const bottom = horizKnobs[r+1][c] || 0;
      const left = vertKnobs[r][c] || 0;
      const right = vertKnobs[r][c+1] || 0;
      const path = createPiecePath(pieceW, pieceH, top, right, bottom, left, 0.18);
      all.push({
        r, c,
        correctIndex: r*rows + c,
        currentIndex: null,
        path, top, right, bottom, left
      });
    }
  }

  // shuffle order
  all.sort(() => Math.random() - 0.5);

  // place into pieces array with slot positions based on shuffled index
  all.forEach((p, idx) => {
    p.currentIndex = idx;
    p.slotX = (idx % rows) * pieceW;
    p.slotY = Math.floor(idx / rows) * pieceH;
    pieces.push(p);
  });
}

// render entire game canvas
function renderAll(highlightWrong=false) {
  if (!ctx) return;
  ctx.clearRect(0,0,canvasW,canvasH);

  if (previewDrawn) {
    ctx.save();
    ctx.globalAlpha = 1;
    ctx.drawImage(previewImg, 0, 0, canvasW, canvasH);
    ctx.restore();
  } else {
    ctx.fillStyle = "#111";
    ctx.fillRect(0,0,canvasW,canvasH);
  }

  // subtle overlay
  ctx.fillStyle = "rgba(0,0,0,0.28)";
  ctx.fillRect(0,0,canvasW,canvasH);

  // draw each piece (except dragging one)
  for (let i = 0; i < pieces.length; i++) {
    const p = pieces[i];
    if (dragging && dragging.piece === p) continue;
    drawPieceAtSlot(p, p.slotX, p.slotY, highlightWrong);
  }

  // draw dragging piece on top if any
  if (dragging) {
    const p = dragging.piece;
    const drawX = mouse.x - dragging.offsetX;
    const drawY = mouse.y - dragging.offsetY;
    drawPieceFloating(p, drawX, drawY);
  }
}

// draw a piece clipped to its shape at given top-left position
// 🎨 دالة رسم القطعة في مكانها (بستايل بلاستيك مطفي واقعي)
function drawPieceAtSlot(piece, topLeftX, topLeftY, highlightWrong=false) {
  if (!ctx) return;
  ctx.save();
  ctx.translate(topLeftX, topLeftY);

  // تظليل خفيف لإعطاء عمق واقعي
  const gradient = ctx.createLinearGradient(0, 0, pieceW, pieceH);
  gradient.addColorStop(0, "rgba(0,0,0,0.15)");
  gradient.addColorStop(0.5, "rgba(255,255,255,0.03)");
  gradient.addColorStop(1, "rgba(0,0,0,0.15)");

  // قص شكل القطعة
  ctx.beginPath();
  ctx.clip(piece.path);

  // رسم جزء الصورة داخل القطعة
  const sx = piece.c * pieceW;
  const sy = piece.r * pieceH;
  ctx.drawImage(previewImg, sx, sy, pieceW, pieceH, 0, 0, pieceW, pieceH);

  // طبقة ظل ناعم لإحساس البلاستيك المطفي
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, pieceW, pieceH);

  ctx.restore();

  // حدود القطعة وظل بسيط
  ctx.save();
  ctx.translate(topLeftX, topLeftY);
  ctx.shadowColor = "rgba(0,0,0,0.4)";
  ctx.shadowBlur = 4;
  ctx.lineWidth = 1.5;
  ctx.strokeStyle = "#111";
  ctx.stroke(piece.path);
  ctx.restore();

  // لو غلط يديها حدود حمراء
  if (highlightWrong && !isPieceInCorrectSlot(piece)) {
    ctx.save();
    ctx.translate(topLeftX, topLeftY);
    ctx.lineWidth = 4;
    ctx.strokeStyle = "rgba(255,0,0,0.8)";
    ctx.stroke(piece.path);
    ctx.restore();
  }
}

// draw piece as floating following mouse
// 🎯 دالة رسم القطعة أثناء السحب (مع ظل أقوى بسيط)
function drawPieceFloating(piece, x, y) {
  if (!ctx) return;
  const scale = dragging?.scale || 1.0;
  const centerX = pieceW / 2;
  const centerY = pieceH / 2;

  ctx.save();
  ctx.translate(x + centerX, y + centerY);
  ctx.scale(scale, scale);
  ctx.translate(-centerX, -centerY);

  // ظل خفيف من تحت لإحساس الرفع
  ctx.shadowColor = "rgba(0,0,0,0.5)";
  ctx.shadowBlur = 12;
  ctx.shadowOffsetX = 2;
  ctx.shadowOffsetY = 3;

  // قص شكل القطعة
  ctx.beginPath();
  ctx.clip(piece.path);

  const sx = piece.c * pieceW;
  const sy = piece.r * pieceH;
  ctx.drawImage(previewImg, sx, sy, pieceW, pieceH, 0, 0, pieceW, pieceH);

  // تأثير التدرج داخل القطعة أثناء السحب
  const gradient = ctx.createLinearGradient(0, 0, pieceW, pieceH);
  gradient.addColorStop(0, "rgba(255,255,255,0.05)");
  gradient.addColorStop(0.5, "rgba(0,0,0,0.05)");
  gradient.addColorStop(1, "rgba(0,0,0,0.2)");
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, pieceW, pieceH);

  ctx.restore();

  // حدود خفيفة جدًا
  ctx.save();
  ctx.translate(x, y);
  ctx.lineWidth = 1.2;
  ctx.strokeStyle = "#111";
  ctx.stroke(piece.path);
  ctx.restore();
}

// find piece under point
function findPieceAt(x,y) {
  if (!ctx) return null;
  for (let i = pieces.length -1; i >=0; i--) {
    const p = pieces[i];
    if (dragging && dragging.piece === p) continue;
    const slotX = p.slotX;
    const slotY = p.slotY;
    ctx.save();
    ctx.translate(slotX, slotY);
    const isInside = ctx.isPointInPath(p.path, x - slotX, y - slotY);
    ctx.restore();
    if (isInside) return p;
  }
  return null;
}

// helper to get slot index from coords
function getSlotIndexAt(x,y, rows=gridSize) {
  if (x < 0 || x >= canvasW || y < 0 || y >= canvasH) return null;
  const col = Math.floor(x / pieceW);
  const row = Math.floor(y / pieceH);
  return row * rows + col;
}

function getPieceBySlotIndex(idx) {
  return pieces.find(p => p.currentIndex === idx);
}

function isPieceInCorrectSlot(piece) {
  return piece.currentIndex === piece.correctIndex;
}

function swapPieces(a, b) {
  const tempIdx = a.currentIndex;
  a.currentIndex = b.currentIndex;
  b.currentIndex = tempIdx;

  a.slotX = (a.currentIndex % gridSize) * pieceW;
  a.slotY = Math.floor(a.currentIndex / gridSize) * pieceH;
  b.slotX = (b.currentIndex % gridSize) * pieceW;
  b.slotY = Math.floor(b.currentIndex / gridSize) * pieceH;
}

function checkFinish() {
  return pieces.every(p => p.currentIndex === p.correctIndex);
}

// finish button behavior
if (finishBtn) {
  finishBtn.addEventListener("click", () => {
    if (finishBtn.classList.contains("disabled")) return;
    const ok = checkFinish();
    if (ok) {
      showDialog("👏 برافو يا نجم", "جاهز للي جي؟");
      setTimeout(() => resetToStart(), 1500);
    } else {
      highlightWrongFor10s();
      attempts = Math.max(0, attempts - 1);
      if (attemptsEl) attemptsEl.textContent = attempts;
      if (attempts <= 0) {
        showDialog("😔", "ينفع كدا يعم؟ زعلتني منك 😔\nيعم ماشي جرب تاني بس ركز!!");
        setTimeout(() => resetToStart(true), 5000);
      } else {
        showDialog("❌", "الترتيب غلط، حاول تاني!");
        setTimeout(() => hideDialog(), 1500);
        setTimeout(() => {
          drawPreviewAndStart();
        }, 10000);
      }
    }
  });
}

function highlightWrongFor10s() {
  renderAll(true);
}

// preview countdown and start puzzle
function drawPreviewAndStart() {
  if (imageView) imageView.classList.remove("hidden");
  if (puzzleView) puzzleView.classList.add("hidden");
  if (startScreen) startScreen.classList.add("hidden");
  previewCount = PREVIEW_SECONDS;
  if (countdownEl) countdownEl.textContent = previewCount;
  clearInterval(previewTimer);
  previewTimer = setInterval(() => {
    previewCount--;
    if (countdownEl) countdownEl.textContent = previewCount;
    if (previewCount <= 0) {
      clearInterval(previewTimer);
      startPuzzlePhase();
    }
  }, 1000);
}

function startPuzzlePhase() {
  if (imageView) imageView.classList.add("hidden");
  if (puzzleView) puzzleView.classList.remove("hidden");
  buildPieces(gridSize);
  pieces.forEach((p, idx) => {
    p.currentIndex = idx;
    p.slotX = (idx % gridSize) * pieceW;
    p.slotY = Math.floor(idx / gridSize) * pieceH;
  });
  if (finishBtn) finishBtn.classList.remove("disabled");
  startPuzzleTimer();
  renderAll(false);
}

function startPuzzleTimer() {
  clearInterval(puzzleTimer);
  puzzleCount = PUZZLE_SECONDS;
  if (puzzleTimerEl) puzzleTimerEl.textContent = puzzleCount;
  puzzleTimer = setInterval(() => {
    puzzleCount--;
    if (puzzleTimerEl) puzzleTimerEl.textContent = puzzleCount;
    if (puzzleCount <= 0) {
      clearInterval(puzzleTimer);
      if (!dragging) {
        attempts = Math.max(0, attempts - 1);
        if (attemptsEl) attemptsEl.textContent = attempts;
        if (attempts <= 0) {
          showDialog("😔", "ينفع كدا يعم؟ زعلتني منك 😔\nيعم ماشي جرب تاني بس ركز!!");
          setTimeout(() => resetToStart(true), 5000);
        } else {
          drawPreviewAndStart();
        }
      }
    }
  }, 1000);
}

// pointer events for drag on canvas
if (gameCanvas) {
  gameCanvas.addEventListener("pointerdown", (e) => {
    const rect = gameCanvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;

    // توسيع hitbox بنسبة 10% علشان التقاط أسهل
    const hitExpand = Math.max(8, Math.min(20, Math.floor(Math.min(pieceW, pieceH) * 0.1)));
    const p = pieces.find(piece => {
      const slotX = piece.slotX - hitExpand;
      const slotY = piece.slotY - hitExpand;
      const slotW = pieceW + hitExpand * 2;
      const slotH = pieceH + hitExpand * 2;
      return mouse.x >= slotX && mouse.x <= slotX + slotW &&
             mouse.y >= slotY && mouse.y <= slotY + slotH;
    });
    if (!p) return;

    dragging = {
      piece: p,
      offsetX: mouse.x - p.slotX,
      offsetY: mouse.y - p.slotY,
      scale: 1.12, // تكبير خفيف أثناء السحب
    };

    // اجلب القطعة للمقدمة
    const idx = pieces.indexOf(p);
    if (idx > -1) {
      pieces.splice(idx, 1);
      pieces.push(p);
    }

    gameCanvas.setPointerCapture(e.pointerId);
    renderAll(false);
  });

  gameCanvas.addEventListener("pointermove", (e) => {
    if (!dragging) return;
    const rect = gameCanvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;
    renderAll(false);
  });

  gameCanvas.addEventListener("pointerup", (e) => {
    if (!dragging) return;
    const rect = gameCanvas.getBoundingClientRect();
    mouse.x = e.clientX - rect.left;
    mouse.y = e.clientY - rect.top;

    const targetIdx = getSlotIndexAt(mouse.x, mouse.y);
    const draggedPiece = dragging.piece;

    // حساب المسافة من المكان الصحيح
    const correctX = (draggedPiece.correctIndex % gridSize) * pieceW;
    const correctY = Math.floor(draggedPiece.correctIndex / gridSize) * pieceH;
    const currentX = mouse.x - dragging.offsetX;
    const currentY = mouse.y - dragging.offsetY;
    const distance = Math.hypot(currentX - correctX, currentY - correctY);

    // 🎯 تأثير Snap للمكان الصحيح (لو المسافة أقل من 20px)
    if (distance < 20) {
      const correctIdx = draggedPiece.correctIndex;
      const targetPiece = pieces.find(p => p.currentIndex === correctIdx);

      if (targetPiece && targetPiece !== draggedPiece) {
        // حركة سلسة للمكان الصحيح
        const steps = 6;
        let step = 0;
        const startX = currentX;
        const startY = currentY;
        
        const snapAnim = setInterval(() => {
          step++;
          const t = step / steps;
          draggedPiece.slotX = startX + (correctX - startX) * t;
          draggedPiece.slotY = startY + (correctY - startY) * t;
          renderAll(false);
          
          if (step >= steps) {
            clearInterval(snapAnim);
            swapPieces(draggedPiece, targetPiece);
            renderAll(false);
          }
        }, 15);
      }
    } else if (targetIdx !== null) {
      // التبديل العادي بين القطع
      const targetPiece = pieces.find(p => p.currentIndex === targetIdx);
      if (targetPiece && targetPiece !== draggedPiece) {
        swapPieces(draggedPiece, targetPiece);
      }
    }

    // تحديث مواضع القطع
    pieces.forEach(p => {
      p.slotX = (p.currentIndex % gridSize) * pieceW;
      p.slotY = Math.floor(p.currentIndex / gridSize) * pieceH;
    });

    dragging = null;
    renderAll(false);
  });

  gameCanvas.addEventListener("pointercancel", () => {
    dragging = null;
    renderAll(false);
  });
}

// show/hide dialog
function showDialog(title, msg) {
  if (dialogTitle) dialogTitle.textContent = title;
  if (dialogMsg) dialogMsg.innerHTML = msg.replace(/\n/g, "<br/>");
  if (dialog) dialog.classList.remove("hidden");
}
function hideDialog() { if (dialog) dialog.classList.add("hidden"); }

// reset to start screen
function resetToStart(full = false) {
  clearInterval(previewTimer);
  clearInterval(puzzleTimer);
  hideDialog();
  if (full) attempts = INITIAL_ATTEMPTS;
  if (attemptsEl) attemptsEl.textContent = attempts;
  previewCount = PREVIEW_SECONDS;
  if (imageView) imageView.classList.add("hidden");
  if (puzzleView) puzzleView.classList.add("hidden");
  if (startScreen) startScreen.classList.remove("hidden");
  pieces = [];
  if (finishBtn) finishBtn.classList.add("disabled");
}

// top-level start flow: load image and then start preview
async function startGameFlow() {
  try {
    await loadPreviewImage("level1.jpeg", ""); // ensure level1.jpeg exists
    drawPreviewAndStart();
  } catch (err) {
    console.error("Error loading preview image:", err);
    alert("خطأ في تحميل الصورة. تأكد من وجود level1.jpeg في نفس المجلد واسمها صحيح.");
  }
}

// start button click
if (startBtn) {
  startBtn.addEventListener("click", () => {
    startGameFlow();
  });
}
