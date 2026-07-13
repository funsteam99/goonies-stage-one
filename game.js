(() => {
  'use strict';

  const canvas = document.querySelector('#game');
  const ctx = canvas.getContext('2d');
  const startPanel = document.querySelector('#startPanel');
  const startButton = document.querySelector('#startButton');
  const resetButton = document.querySelector('#resetButton');
  const muteButton = document.querySelector('#muteButton');
  ctx.imageSmoothingEnabled = false;

  const W = canvas.width;
  const H = canvas.height;
  const WORLD_W = 2496;
  const GRAVITY = 1600;
  const keys = new Set();
  const justPressed = new Set();
  let running = false;
  let muted = false;
  let lastTime = 0;
  let cameraX = 0;
  let shake = 0;
  let audioCtx = null;

  const clamp = (n, a, b) => Math.max(a, Math.min(b, n));
  const rectsOverlap = (a, b) => a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
  const randi = (a, b) => Math.floor(a + Math.random() * (b - a + 1));

  const platforms = [
    { x: 0, y: 382, w: 470, h: 50 }, { x: 520, y: 382, w: 620, h: 50 },
    { x: 1200, y: 382, w: 390, h: 50 }, { x: 1650, y: 382, w: 846, h: 50 },
    { x: 132, y: 298, w: 168, h: 22 }, { x: 360, y: 244, w: 180, h: 22 },
    { x: 610, y: 300, w: 190, h: 22 }, { x: 850, y: 220, w: 216, h: 22 },
    { x: 1190, y: 282, w: 170, h: 22 }, { x: 1430, y: 216, w: 190, h: 22 },
    { x: 1690, y: 302, w: 180, h: 22 }, { x: 1945, y: 236, w: 190, h: 22 },
    { x: 2180, y: 302, w: 150, h: 22 }
  ];

  const ladders = [
    { x: 214, y: 298, w: 30, h: 84 }, { x: 440, y: 244, w: 30, h: 138 },
    { x: 930, y: 220, w: 30, h: 162 }, { x: 1510, y: 216, w: 30, h: 166 },
    { x: 1768, y: 302, w: 30, h: 80 }, { x: 2018, y: 236, w: 30, h: 146 }
  ];

  let state;
  let player;
  let enemies;
  let keysToCollect;
  let particles;
  let friend;
  let exitDoor;

  function resetGame() {
    state = { score: 0, lives: 3, keys: 0, rescued: false, time: 180, status: 'playing', message: '', messageTime: 0 };
    player = { x: 42, y: 330, w: 27, h: 46, vx: 0, vy: 0, dir: 1, grounded: false, climbing: false, attack: 0, hurt: 0, frame: 0 };
    enemies = [
      enemy(310, 350, 220, 470, 'rat'), enemy(665, 268, 610, 800, 'rat'),
      enemy(1000, 350, 820, 1135, 'guard'), enemy(1260, 350, 1200, 1590, 'rat'),
      enemy(1460, 184, 1430, 1620, 'bat'), enemy(1810, 350, 1650, 1940, 'guard'),
      enemy(2040, 204, 1945, 2135, 'rat'), enemy(2260, 350, 2140, 2440, 'guard')
    ];
    keysToCollect = [
      { x: 272, y: 270, w: 18, h: 26, found: false },
      { x: 1015, y: 190, w: 18, h: 26, found: false },
      { x: 2080, y: 206, w: 18, h: 26, found: false }
    ];
    friend = { x: 1512, y: 326, w: 34, h: 51 };
    exitDoor = { x: 2390, y: 310, w: 62, h: 72 };
    particles = [];
    cameraX = 0;
    shake = 0;
    showMessage('找出三把鑰匙！', 2.1);
  }

  function enemy(x, y, minX, maxX, type) {
    return { x, y, w: type === 'bat' ? 34 : 31, h: type === 'bat' ? 23 : 30, minX, maxX, type, vx: type === 'guard' ? 58 : 42, alive: true, respawn: 0, originX: x, phase: Math.random() * 6.28 };
  }

  function start() {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
    if (!state || state.status !== 'playing') resetGame();
    running = true;
    startPanel.classList.add('hidden');
    beep(330, .06, 'square', .035);
    lastTime = performance.now();
  }

  function showMessage(text, time = 1.5) { state.message = text; state.messageTime = time; }

  function beep(freq, duration, type = 'square', volume = .05, slide = 0) {
    if (muted || !audioCtx) return;
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    if (slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq + slide), audioCtx.currentTime + duration);
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(.0001, audioCtx.currentTime + duration);
    osc.connect(gain).connect(audioCtx.destination);
    osc.start(); osc.stop(audioCtx.currentTime + duration);
  }

  function burst(x, y, color, count = 8) {
    for (let i = 0; i < count; i++) particles.push({ x, y, vx: randi(-120, 120), vy: randi(-190, -35), life: .55 + Math.random() * .35, color, size: randi(3, 7) });
  }

  function press(code) {
    if (!keys.has(code)) justPressed.add(code);
    keys.add(code);
  }
  function release(code) { keys.delete(code); }
  const down = (...codes) => codes.some(code => keys.has(code));
  const tapped = (...codes) => codes.some(code => justPressed.has(code));

  window.addEventListener('keydown', e => {
    if (['ArrowLeft','ArrowRight','ArrowUp','ArrowDown','Space','KeyW','KeyA','KeyS','KeyD','KeyZ','KeyX','Enter'].includes(e.code)) e.preventDefault();
    press(e.code);
    if (!running && (e.code === 'Enter' || e.code === 'Space')) start();
  });
  window.addEventListener('keyup', e => release(e.code));
  window.addEventListener('blur', () => keys.clear());

  document.querySelectorAll('[data-key]').forEach(button => {
    const code = button.dataset.key;
    const begin = e => { e.preventDefault(); press(code); button.classList.add('pressed'); };
    const end = e => { e.preventDefault(); release(code); button.classList.remove('pressed'); };
    button.addEventListener('pointerdown', begin);
    button.addEventListener('pointerup', end);
    button.addEventListener('pointercancel', end);
    button.addEventListener('pointerleave', end);
  });

  startButton.addEventListener('click', start);
  resetButton.addEventListener('click', () => { resetGame(); start(); });
  muteButton.addEventListener('click', () => {
    muted = !muted;
    muteButton.textContent = muted ? 'SOUND OFF' : 'SOUND ON';
    if (!muted) beep(440, .06);
  });

  function moveAndCollide(dt, activeLadder) {
    const prevX = player.x;
    player.x += player.vx * dt;
    player.x = clamp(player.x, 0, WORLD_W - player.w);
    for (const p of platforms) {
      if (!rectsOverlap(player, p)) continue;
      if (player.vx > 0 && prevX + player.w <= p.x + 4) player.x = p.x - player.w;
      else if (player.vx < 0 && prevX >= p.x + p.w - 4) player.x = p.x + p.w;
    }

    const prevY = player.y;
    player.y += player.vy * dt;
    player.grounded = false;

    // A ladder passes through the platform it serves. While climbing, allow the
    // player to cross that platform's vertical collision plane; normal gravity
    // restores platform collision as soon as the player steps off at the top.
    if (player.climbing && activeLadder) {
      if (player.vy > 0) {
        player.y = Math.min(player.y, activeLadder.y + activeLadder.h - player.h);
      }
      return;
    }

    for (const p of platforms) {
      if (!rectsOverlap(player, p)) continue;
      if (player.vy >= 0 && prevY + player.h <= p.y + 8) {
        player.y = p.y - player.h; player.vy = 0; player.grounded = true;
      } else if (player.vy < 0 && prevY >= p.y + p.h - 7) {
        player.y = p.y + p.h; player.vy = 0;
      }
    }
  }

  function hitPlayer(enemyEntity) {
    if (player.hurt > 0 || state.status !== 'playing') return;
    player.hurt = 1.4;
    player.vx = player.x < enemyEntity.x ? -260 : 260;
    player.vy = -330;
    state.lives--;
    shake = .35;
    burst(player.x + 13, player.y + 22, '#df6642', 10);
    beep(150, .22, 'sawtooth', .06, -80);
    showMessage(state.lives > 0 ? '小心！' : '冒險失敗', 1.1);
    if (state.lives <= 0) {
      state.status = 'lost';
      setTimeout(() => showEndPanel(false), 900);
    }
  }

  function update(dt) {
    if (!running || state.status !== 'playing') return;
    state.time -= dt;
    state.messageTime = Math.max(0, state.messageTime - dt);
    player.hurt = Math.max(0, player.hurt - dt);
    player.attack = Math.max(0, player.attack - dt);
    player.frame += dt * (Math.abs(player.vx) > 10 ? 9 : 3);
    shake = Math.max(0, shake - dt);

    if (state.time <= 0) {
      state.time = 0; state.status = 'lost'; showEndPanel(false); return;
    }

    const ladder = ladders.find(l => rectsOverlap({ x: player.x + 6, y: player.y, w: player.w - 12, h: player.h }, l));
    const wantsVertical = down('ArrowUp','KeyW','ArrowDown','KeyS');
    if (ladder && wantsVertical) player.climbing = true;
    if (player.climbing && (!ladder || tapped('KeyZ','Space'))) player.climbing = false;

    if (player.hurt <= 1.05) {
      const horizontal = (down('ArrowRight','KeyD') ? 1 : 0) - (down('ArrowLeft','KeyA') ? 1 : 0);
      player.vx = horizontal * (player.climbing ? 105 : 190);
      if (horizontal) player.dir = horizontal;
      if (player.climbing) {
        player.vy = ((down('ArrowDown','KeyS') ? 1 : 0) - (down('ArrowUp','KeyW') ? 1 : 0)) * 125;
        if (ladder) player.x += (ladder.x + ladder.w / 2 - (player.x + player.w / 2)) * Math.min(1, dt * 9);
      } else {
        player.vy += GRAVITY * dt;
        if (tapped('KeyZ','Space') && player.grounded) {
          player.vy = -540; player.grounded = false; beep(260, .09, 'square', .03, 120);
        }
      }
      if (tapped('KeyX') && player.attack <= 0) {
        player.attack = .22; beep(110, .045, 'square', .025, 100);
      }
    } else {
      player.vy += GRAVITY * dt;
    }

    moveAndCollide(dt, ladder);
    if (player.y > H + 80) {
      hitPlayer({ x: player.x + (player.dir * 20) });
      player.x = clamp(player.x - 100, 20, WORLD_W - 100); player.y = 260; player.vy = 0;
    }

    const kickBox = { x: player.dir > 0 ? player.x + player.w : player.x - 28, y: player.y + 16, w: 28, h: 22 };
    for (const e of enemies) {
      if (!e.alive) { e.respawn -= dt; if (e.respawn <= 0) { e.alive = true; e.x = e.originX; } continue; }
      e.phase += dt * 4;
      e.x += e.vx * dt;
      if (e.x <= e.minX || e.x + e.w >= e.maxX) { e.vx *= -1; e.x = clamp(e.x, e.minX, e.maxX - e.w); }
      if (e.type === 'bat') e.y = 178 + Math.sin(e.phase) * 20;
      if (player.attack > .08 && rectsOverlap(kickBox, e)) {
        e.alive = false; e.respawn = 5.5; state.score += e.type === 'guard' ? 300 : 100;
        burst(e.x + e.w / 2, e.y + e.h / 2, '#e1a948'); beep(520, .08, 'square', .035, 180);
      } else if (rectsOverlap(player, e)) hitPlayer(e);
    }

    for (const key of keysToCollect) {
      if (!key.found && rectsOverlap(player, key)) {
        key.found = true; state.keys++; state.score += 500;
        burst(key.x + 9, key.y + 12, '#f2cc54', 14); beep(660, .12, 'square', .04, 340);
        showMessage(`取得鑰匙 ${state.keys}/3`, 1.2);
      }
    }

    if (!state.rescued && rectsOverlap(player, friend)) {
      state.rescued = true; state.score += 1000; burst(friend.x + 17, friend.y + 20, '#58c4a2', 18);
      beep(440, .1, 'square', .035, 220); setTimeout(() => beep(660, .12, 'square', .035, 260), 90);
      showMessage('夥伴得救了！', 1.8);
    }

    if (rectsOverlap(player, exitDoor)) {
      if (state.keys === 3 && state.rescued) {
        state.status = 'won'; state.score += Math.ceil(state.time) * 10; beep(523, .12, 'square', .04, 260);
        setTimeout(() => beep(784, .25, 'square', .04, 280), 120); showEndPanel(true);
      } else {
        const missing = state.keys < 3 ? `還缺 ${3 - state.keys} 把鑰匙` : '還沒救出夥伴';
        if (state.messageTime <= 0) showMessage(missing, 1.2);
      }
    }

    particles.forEach(p => { p.x += p.vx * dt; p.y += p.vy * dt; p.vy += 450 * dt; p.life -= dt; });
    particles = particles.filter(p => p.life > 0);
    const targetCamera = clamp(player.x - W * .38, 0, WORLD_W - W);
    cameraX += (targetCamera - cameraX) * Math.min(1, dt * 6);
    justPressed.clear();
  }

  function showEndPanel(won) {
    running = false;
    startPanel.classList.remove('hidden');
    startPanel.querySelector('.pixel-skull').textContent = won ? '★' : '☠';
    startPanel.querySelector('.start-kicker').textContent = won ? 'STAGE CLEAR' : 'GAME OVER';
    startPanel.querySelector('h2').textContent = won ? '第一關突破！' : '洞窟吞噬了勇氣';
    startPanel.querySelector('p').textContent = won ? `分數 ${String(state.score).padStart(6, '0')} · 夥伴安全獲救` : '別放棄，再試一次。';
    startButton.textContent = '再玩一次';
  }

  function pixelRect(x, y, w, h, color) { ctx.fillStyle = color; ctx.fillRect(Math.round(x), Math.round(y), Math.round(w), Math.round(h)); }

  function drawCave() {
    ctx.fillStyle = '#111824'; ctx.fillRect(0, 0, W, H);
    const far = -cameraX * .18;
    ctx.fillStyle = '#182538';
    for (let i = -1; i < 9; i++) {
      const x = far % 300 + i * 300;
      ctx.beginPath(); ctx.moveTo(x, 0); ctx.lineTo(x + 42, 78); ctx.lineTo(x + 75, 42); ctx.lineTo(x + 110, 130); ctx.lineTo(x + 170, 64); ctx.lineTo(x + 230, 125); ctx.lineTo(x + 300, 0); ctx.closePath(); ctx.fill();
    }
    ctx.fillStyle = '#0b111a';
    ctx.beginPath(); ctx.moveTo(0, H); ctx.lineTo(0, 280);
    for (let x = -80; x <= W + 100; x += 80) ctx.lineTo(x, 280 + Math.sin((x + cameraX * .3) * .018) * 28 + (x % 160 ? 30 : 0));
    ctx.lineTo(W, H); ctx.fill();
    for (let x = 90 - (cameraX * .45 % 260); x < W; x += 260) {
      ctx.fillStyle = '#24374a'; ctx.fillRect(x, 80, 10, 95); ctx.fillRect(x - 18, 80, 46, 14);
      ctx.fillStyle = 'rgba(225,130,54,.18)'; ctx.fillRect(x - 48, 173, 106, 3);
      ctx.fillStyle = '#d77a32'; ctx.fillRect(x - 4, 165, 18, 8); ctx.fillStyle = '#f2ba54'; ctx.fillRect(x + 2, 158, 7, 10);
    }
  }

  function drawPlatforms() {
    for (const p of platforms) {
      const x = p.x - cameraX;
      if (x > W || x + p.w < 0) continue;
      pixelRect(x, p.y, p.w, p.h, '#493b38');
      pixelRect(x, p.y, p.w, 8, '#8e664a');
      for (let bx = 0; bx < p.w; bx += 32) {
        pixelRect(x + bx + 2, p.y + 11, 27, 4, '#2c2830');
        if (p.h > 25) pixelRect(x + ((bx + 16) % p.w), p.y + 29, 26, 4, '#332b30');
      }
    }
    for (const l of ladders) {
      const x = l.x - cameraX;
      pixelRect(x + 3, l.y, 5, l.h, '#ad7846'); pixelRect(x + l.w - 8, l.y, 5, l.h, '#ad7846');
      for (let y = l.y + 7; y < l.y + l.h; y += 15) pixelRect(x + 5, y, l.w - 10, 4, '#d09a53');
    }
  }

  function drawKey(k) {
    const x = k.x - cameraX, y = k.y + Math.sin(performance.now() * .005) * 3;
    pixelRect(x + 3, y, 12, 12, '#f2cb4e'); pixelRect(x + 6, y + 3, 6, 6, '#6c512d');
    pixelRect(x + 8, y + 10, 5, 16, '#f2cb4e'); pixelRect(x + 12, y + 18, 6, 5, '#f2cb4e');
  }

  function drawDoor() {
    const d = exitDoor, x = d.x - cameraX;
    pixelRect(x, d.y, d.w, d.h, '#34272a'); pixelRect(x + 6, d.y + 7, d.w - 12, d.h - 7, '#71362e');
    pixelRect(x + 13, d.y + 17, d.w - 26, d.h - 17, state.keys === 3 && state.rescued ? '#204b3e' : '#2b2023');
    pixelRect(x + 43, d.y + 45, 6, 6, '#e4b84b');
    ctx.fillStyle = '#d8a24b'; ctx.font = 'bold 11px monospace'; ctx.fillText('EXIT', x + 14, d.y - 8);
  }

  function drawFriend() {
    if (state.rescued) return;
    const x = friend.x - cameraX, y = friend.y;
    pixelRect(x - 6, y - 4, friend.w + 12, friend.h + 8, '#6a4e35');
    for (let bx = -2; bx < friend.w + 7; bx += 11) pixelRect(x + bx, y - 4, 4, friend.h + 8, '#a97a45');
    pixelRect(x + 10, y + 8, 15, 13, '#d89a68'); pixelRect(x + 8, y + 3, 19, 8, '#c54d31');
    pixelRect(x + 7, y + 21, 21, 21, '#3f8b83'); pixelRect(x + 11, y + 42, 6, 9, '#d89a68'); pixelRect(x + 21, y + 42, 6, 9, '#d89a68');
  }

  function drawEnemy(e) {
    if (!e.alive) return;
    const x = e.x - cameraX, y = e.y;
    if (e.type === 'rat') {
      pixelRect(x + 4, y + 9, 23, 16, '#925a49'); pixelRect(x + 20, y + 5, 10, 13, '#b16d54');
      pixelRect(x + 24, y + 8, 3, 3, '#f0ca52'); pixelRect(x + 7, y + 24, 7, 5, '#d6a265'); pixelRect(x + 21, y + 24, 7, 5, '#d6a265');
      ctx.strokeStyle = '#925a49'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(x + 5, y + 17); ctx.quadraticCurveTo(x - 10, y + 8, x - 4, y + 1); ctx.stroke();
    } else if (e.type === 'bat') {
      pixelRect(x + 13, y + 6, 9, 16, '#754b80'); pixelRect(x + 2, y + 3, 12, 8, '#9b6796'); pixelRect(x + 21, y + 3, 12, 8, '#9b6796');
      pixelRect(x + 15, y + 9, 3, 3, '#f1b64d'); pixelRect(x + 20, y + 9, 3, 3, '#f1b64d');
    } else {
      pixelRect(x + 7, y, 18, 11, '#466751'); pixelRect(x + 5, y + 10, 22, 16, '#8b4140');
      pixelRect(x + 7, y + 26, 7, 5, '#b88b59'); pixelRect(x + 19, y + 26, 7, 5, '#b88b59'); pixelRect(x + (e.vx > 0 ? 20 : 9), y + 5, 3, 3, '#e1c15e');
    }
  }

  function drawPlayer() {
    if (player.hurt > 0 && Math.floor(player.hurt * 12) % 2) return;
    const x = player.x - cameraX, y = player.y;
    const step = Math.sin(player.frame) > 0 ? 2 : -2;
    pixelRect(x + 6, y + 2, 18, 7, '#bc3e30'); pixelRect(x + 3, y + 8, 24, 8, '#d24b34');
    pixelRect(x + 7, y + 13, 17, 13, '#dca06c'); pixelRect(x + (player.dir > 0 ? 20 : 8), y + 17, 3, 3, '#2c2424');
    pixelRect(x + 5, y + 26, 21, 13, '#d7b33f'); pixelRect(x + 2, y + 28, 7, 15, '#dca06c');
    if (player.attack > .05) pixelRect(x + (player.dir > 0 ? 25 : -12), y + 31, 16, 8, '#dca06c');
    pixelRect(x + 7, y + 39, 7, 7 + step, '#486b83'); pixelRect(x + 19, y + 39, 7, 7 - step, '#486b83');
    pixelRect(x + 5, y + 44 + step, 10, 4, '#d8c18b'); pixelRect(x + 18, y + 44 - step, 10, 4, '#d8c18b');
  }

  function drawHud() {
    ctx.fillStyle = 'rgba(9,12,18,.82)'; ctx.fillRect(0, 0, W, 44);
    ctx.font = 'bold 16px monospace'; ctx.textBaseline = 'middle';
    ctx.fillStyle = '#e7ce86'; ctx.fillText(`SCORE ${String(state.score).padStart(6, '0')}`, 18, 22);
    ctx.fillStyle = '#e19c43'; ctx.fillText(`KEY ${state.keys}/3`, 260, 22);
    ctx.fillStyle = state.rescued ? '#63c39f' : '#9c8c76'; ctx.fillText(`RESCUE ${state.rescued ? 'OK' : '--'}`, 390, 22);
    ctx.fillStyle = state.time < 30 ? '#df5942' : '#e7ce86'; ctx.fillText(`TIME ${String(Math.ceil(state.time)).padStart(3, '0')}`, 565, 22);
    for (let i = 0; i < state.lives; i++) { ctx.fillStyle = '#d94d38'; ctx.fillRect(715 + i * 14, 17, 9, 9); }
    if (state.messageTime > 0) {
      ctx.font = 'bold 18px "Noto Sans TC", sans-serif';
      const width = ctx.measureText(state.message).width + 34;
      ctx.fillStyle = 'rgba(18,17,20,.86)'; ctx.fillRect((W - width) / 2, 62, width, 38);
      ctx.fillStyle = '#f0d28b'; ctx.textAlign = 'center'; ctx.fillText(state.message, W / 2, 81); ctx.textAlign = 'left';
    }
  }

  function draw() {
    ctx.save();
    if (shake > 0) ctx.translate(randi(-5, 5), randi(-3, 3));
    drawCave(); drawPlatforms(); drawDoor();
    keysToCollect.forEach(k => { if (!k.found) drawKey(k); });
    drawFriend(); enemies.forEach(drawEnemy);
    particles.forEach(p => pixelRect(p.x - cameraX, p.y, p.size, p.size, p.color));
    drawPlayer(); drawHud();
    ctx.restore();
  }

  function loop(now) {
    const dt = Math.min(.033, (now - lastTime) / 1000 || 0);
    lastTime = now;
    update(dt); draw();
    requestAnimationFrame(loop);
  }

  resetGame();
  draw();
  requestAnimationFrame(loop);
})();
