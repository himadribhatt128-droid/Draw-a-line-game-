// Draw-a-line game: draw lines to guide a moving ball to collide with the target.
// Supports mouse and touch. Small physics simulation with circle-line and circle-circle collisions.

(() => {
  const canvas = document.getElementById('game');
  const ctx = canvas.getContext('2d', { alpha: false });
  const resetBtn = document.getElementById('resetBtn');
  const clearBtn = document.getElementById('clearBtn');
  const pauseChk = document.getElementById('pauseChk');
  const status = document.getElementById('status');
  const overlay = document.getElementById('overlay');
  const resultText = document.getElementById('resultText');
  const playAgain = document.getElementById('playAgain');

  // Responsive canvas
  function resize() {
    const rect = canvas.getBoundingClientRect();
    canvas.width = Math.floor(rect.width * devicePixelRatio);
    canvas.height = Math.floor(rect.height * devicePixelRatio);
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
  }
  window.addEventListener('resize', resize);

  // World and physics parameters
  let lines = []; // each line: {x1,y1,x2,y2}
  const gravity = 1000; // px/s^2
  const timeScale = 1;
  const restitutionLine = 0.6;
  const restitutionBall = 0.9;
  const friction = 0.98; // velocity damping each frame

  // Balls
  let ball, target;
  const defaultBallRadius = 14;
  function resetWorld() {
    lines = [];
    const w = canvas.clientWidth;
    const h = canvas.clientHeight;
    ball = {
      x: Math.max(80, w * 0.2),
      y: Math.max(80, h * 0.15),
      vx: 120,
      vy: -100,
      r: defaultBallRadius,
      color: '#ffb86b'
    };
    target = {
      x: Math.min(w - 80, w * 0.8),
      y: Math.min(h - 100, h * 0.6),
      vx: 0,
      vy: 0,
      r: defaultBallRadius + 6,
      color: '#6ee7b7',
      fixed: true
    };
    paused = false;
    pauseChk.checked = false;
    overlay.classList.add('hidden');
    status.textContent = 'Draw lines with mouse or touch. Drag to draw.';
  }

  // Draw helpers
  function clearScreen() {
    ctx.fillStyle = '#04121a';
    ctx.fillRect(0, 0, canvas.clientWidth, canvas.clientHeight);
  }
  function drawLine(l, col = '#e6f0f6') {
    ctx.strokeStyle = col;
    ctx.lineWidth = 4;
    ctx.lineCap = 'round';
    ctx.beginPath();
    ctx.moveTo(l.x1, l.y1);
    ctx.lineTo(l.x2, l.y2);
    ctx.stroke();
  }
  function drawBall(b) {
    ctx.beginPath();
    ctx.fillStyle = b.color;
    ctx.arc(b.x, b.y, b.r, 0, Math.PI * 2);
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = '#0a1820';
    ctx.stroke();
  }

  // Collision helpers
  function clamp(v, a, b) { return Math.max(a, Math.min(b, v)); }
  function dot(ax, ay, bx, by) { return ax * bx + ay * by; }

  function resolveCircleLine(circle, seg) {
    // Find closest point on segment
    const ax = seg.x1, ay = seg.y1;
    const bx = seg.x2, by = seg.y2;
    const vx = bx - ax, vy = by - ay;
    const wx = circle.x - ax, wy = circle.y - ay;
    const vv = vx * vx + vy * vy;
    let t = vv === 0 ? 0 : clamp(dot(wx, wy, vx, vy) / vv, 0, 1);
    const cx = ax + vx * t, cy = ay + vy * t;
    let dx = circle.x - cx, dy = circle.y - cy;
    let dist2 = dx * dx + dy * dy;
    const r = circle.r;
    if (dist2 < r * r - 1e-6) {
      let dist = Math.sqrt(dist2) || 0.0001;
      // Normal from contact point to circle center
      const nx = dx / dist, ny = dy / dist;
      // push out to avoid sinking
      const penetration = r - dist;
      circle.x += nx * penetration;
      circle.y += ny * penetration;
      // reflect velocity
      const vdotn = circle.vx * nx + circle.vy * ny;
      circle.vx = circle.vx - (1 + restitutionLine) * vdotn * nx;
      circle.vy = circle.vy - (1 + restitutionLine) * vdotn * ny;
      // apply tangential friction
      const tx = -ny, ty = nx;
      const vt = circle.vx * tx + circle.vy * ty;
      circle.vx -= tx * vt * 0.2;
      circle.vy -= ty * vt * 0.2;
      // small move to avoid repeated hits
      circle.vx *= 0.995;
      circle.vy *= 0.995;
    }
  }

  function resolveCircleBounds(circle, w, h) {
    // floor/ceiling and walls
    if (circle.x - circle.r < 0) {
      circle.x = circle.r;
      circle.vx = Math.abs(circle.vx) * restitutionLine;
    } else if (circle.x + circle.r > w) {
      circle.x = w - circle.r;
      circle.vx = -Math.abs(circle.vx) * restitutionLine;
    }
    if (circle.y - circle.r < 0) {
      circle.y = circle.r;
      circle.vy = Math.abs(circle.vy) * restitutionLine;
    } else if (circle.y + circle.r > h) {
      circle.y = h - circle.r;
      circle.vy = -Math.abs(circle.vy) * restitutionLine;
      // small floor friction
      circle.vx *= 0.995;
    }
  }

  function resolveCircleCircle(a, b) {
    const dx = a.x - b.x, dy = a.y - b.y;
    const dist2 = dx * dx + dy * dy;
    const minDist = a.r + b.r;
    if (dist2 < minDist * minDist) {
      const dist = Math.sqrt(dist2) || 0.0001;
      const nx = dx / dist, ny = dy / dist;
      const penetration = minDist - dist;
      // separate equally if b not fixed
      if (b.fixed) {
        a.x += nx * penetration;
        a.y += ny * penetration;
      } else {
        a.x += nx * penetration * 0.5;
        a.y += ny * penetration * 0.5;
        b.x -= nx * penetration * 0.5;
        b.y -= ny * penetration * 0.5;
      }
      // relative velocity along normal
      const rvx = a.vx - b.vx, rvy = a.vy - b.vy;
      const velAlongNormal = rvx * nx + rvy * ny;
      if (velAlongNormal > 0) return;
      // impulse
      const e = Math.min(restitutionBall, 1);
      const j = -(1 + e) * velAlongNormal / 1; // equal mass normalized
      const impulseX = j * nx, impulseY = j * ny;
      a.vx += impulseX;
      a.vy += impulseY;
      if (!b.fixed) {
        b.vx -= impulseX;
        b.vy -= impulseY;
      }
    }
  }

  // Simulation loop
  let lastTime = 0;
  let paused = false;
  function step(t) {
    if (!lastTime) lastTime = t;
    const dtMs = Math.min(40, t - lastTime);
    lastTime = t;
    if (!paused && !overlay.classList.contains('hidden')) {
      // If overlay visible (win state), pause simulation
      paused = true;
      pauseChk.checked = true;
    }
    if (!paused) {
      const dt = (dtMs / 1000) * timeScale;
      // integrate ball
      ball.vy += gravity * dt;
      ball.x += ball.vx * dt;
      ball.y += ball.vy * dt;
      ball.vx *= friction;
      ball.vy *= friction;

      // collisions with lines
      for (let i = 0; i < lines.length; i++) {
        resolveCircleLine(ball, lines[i]);
      }
      // bounds
      resolveCircleBounds(ball, canvas.clientWidth, canvas.clientHeight);
      // ball-ball collision
      resolveCircleCircle(ball, target);

      // Check win
      const dx = ball.x - target.x, dy = ball.y - target.y;
      const dist2 = dx * dx + dy * dy;
      if (dist2 <= (ball.r + target.r) * (ball.r + target.r)) {
        // Win
        showWin();
      }
    }
    render();
    requestAnimationFrame(step);
  }

  // Rendering
  function render(previewLine = null) {
    clearScreen();
    // draw lines
    for (let l of lines) drawLine(l, '#bcd6df');
    // preview
    if (previewLine) drawLine(previewLine, '#5fd3ff');
    // draw target (with subtle glow)
    ctx.save();
    ctx.shadowColor = 'rgba(110,231,183,0.25)';
    ctx.shadowBlur = 18;
    drawBall(target);
    ctx.restore();
    drawBall(ball);

    // small HUD
    ctx.fillStyle = 'rgba(255,255,255,0.04)';
    ctx.fillRect(6, 6, 170, 44);
    ctx.fillStyle = '#bfefff';
    ctx.font = '13px ui-sans-serif, system-ui, -apple-system, "Segoe UI", Roboto, "Helvetica Neue"';
    ctx.fillText('Lines: ' + lines.length, 14, 26);
    ctx.fillText('Ball speed: ' + Math.round(Math.hypot(ball.vx, ball.vy)), 14, 44);
  }

  function showWin() {
    resultText.textContent = 'You Win!';
    overlay.classList.remove('hidden');
    paused = true;
    pauseChk.checked = true;
    status.textContent = 'Success — the balls met!';
  }

  // Input handling: draw lines with mouse or touch
  let drawing = false;
  let startX = 0, startY = 0;
  let preview = null;

  function getPosFromEvent(e) {
    const rect = canvas.getBoundingClientRect();
    let clientX, clientY;
    if (e.touches && e.touches.length > 0) {
      clientX = e.touches[0].clientX;
      clientY = e.touches[0].clientY;
    } else {
      clientX = e.clientX;
      clientY = e.clientY;
    }
    return {
      x: clamp(clientX - rect.left, 0, rect.width),
      y: clamp(clientY - rect.top, 0, rect.height)
    };
  }

  function startDraw(e) {
    if (overlay.classList.contains('hidden') === false) return; // don't draw on overlay
    const p = getPosFromEvent(e);
    drawing = true;
    startX = p.x;
    startY = p.y;
    preview = null;
    status.textContent = 'Drawing...';
    e.preventDefault();
  }
  function moveDraw(e) {
    if (!drawing) return;
    const p = getPosFromEvent(e);
    preview = { x1: startX, y1: startY, x2: p.x, y2: p.y };
    render(preview);
    e.preventDefault();
  }
  function endDraw(e) {
    if (!drawing) return;
    drawing = false;
    const p = getPosFromEvent(e);
    const dx = p.x - startX, dy = p.y - startY;
    const len2 = dx * dx + dy * dy;
    // only add if sufficiently long
    if (len2 > 16) {
      lines.push({ x1: startX, y1: startY, x2: p.x, y2: p.y });
    }
    preview = null;
    status.textContent = 'Line added. Draw more or guide the ball.';
    e.preventDefault();
  }

  // Mouse events
  canvas.addEventListener('mousedown', startDraw);
  window.addEventListener('mousemove', moveDraw);
  window.addEventListener('mouseup', endDraw);

  // Touch events
  canvas.addEventListener('touchstart', startDraw, { passive: false });
  window.addEventListener('touchmove', moveDraw, { passive: false });
  window.addEventListener('touchend', endDraw, { passive: false });
  window.addEventListener('touchcancel', endDraw, { passive: false });

  // Buttons
  resetBtn.addEventListener('click', () => {
    resetWorld();
  });
  clearBtn.addEventListener('click', () => {
    lines = [];
  });
  pauseChk.addEventListener('change', (e) => {
    paused = e.target.checked;
    status.textContent = paused ? 'Paused' : 'Running';
  });
  playAgain.addEventListener('click', () => {
    resetWorld();
  });

  // Right-click to remove nearest line (optional)
  canvas.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    const p = getPosFromEvent(e);
    // find nearest segment midpoint
    let best = -1, bestD = Infinity;
    for (let i = 0; i < lines.length; i++) {
      const mX = (lines[i].x1 + lines[i].x2) / 2;
      const mY = (lines[i].y1 + lines[i].y2) / 2;
      const dx = p.x - mX, dy = p.y - mY;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD) { bestD = d2; best = i; }
    }
    if (best !== -1 && bestD < 2000) {
      lines.splice(best, 1);
      status.textContent = 'Removed a line (right-click).';
    } else {
      status.textContent = 'No nearby line to remove.';
    }
  });

  // Initialize
  resize();
  resetWorld();
  requestAnimationFrame(step);

})();