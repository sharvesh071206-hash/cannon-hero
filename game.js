"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;
const GROUND_Y = HEIGHT - 100;

// Level 1 is a safe training ground: no gaps and plenty of shells.
const LEVELS = [
  {
    name: "Level 1: Training Ground",
    time: 90,
    shells: 30,
    terrain: [
      { x: 0, y: GROUND_Y, w: WIDTH, h: 100, type: "ground" },
      { x: 320, y: GROUND_Y - 40, w: 40, h: 40, type: "crate" },
      { x: 600, y: GROUND_Y - 110, w: 140, h: 24, type: "ledge" },
    ],
    // Stationary dummies. They stay solid until a cannonball knocks them down.
    targets: [
      { x: 480, y: GROUND_Y - 50 },
      { x: 657, y: GROUND_Y - 160 },
      { x: 840, y: GROUND_Y - 50 },
    ],
    switches: [],
    // The exit opens once every target has been hit.
    exit: { x: 900, y: GROUND_Y - 80, w: 40, h: 80 },
    hints: [
      "Move: A / D or arrow keys     Jump: Space",
      "Aim: mouse     Fire: left click or F",
      "Knock down all the dummies, then reach the EXIT!",
    ],
  },
  {
    name: "Level 2: Bridge and Gate",
    time: 75,
    // Strict limit: 4 hits are needed, so only 3 shots can be missed.
    shells: 7,
    terrain: [
      { x: 0, y: GROUND_Y, w: 380, h: 100, type: "ground" },
      { x: 620, y: GROUND_Y, w: 340, h: 100, type: "ground" },
      { x: 180, y: GROUND_Y - 50, w: 40, h: 50, type: "crate" },
    ],
    targets: [
      { x: 300, y: GROUND_Y - 50 },
      { x: 820, y: GROUND_Y - 50 },
    ],
    // Each switch works the gate with the same id.
    switches: [
      { id: "bridge", x: 470, y: 270 },
      { id: "door", x: 650, y: 230 },
    ],
    // A bridge appears when its switch is on. A door disappears.
    gates: [
      { id: "bridge", type: "bridge", x: 380, y: GROUND_Y, w: 240, h: 18 },
      { id: "door", type: "door", x: 740, y: GROUND_Y - 220, w: 22, h: 220 },
    ],
    exit: { x: 900, y: GROUND_Y - 80, w: 40, h: 80 },
    hints: [
      "The gap is too wide to jump and a door blocks the way.",
      "Shoot the switches to raise the BRIDGE and open the DOOR.",
      "Only 7 shells! Hit both dummies, then reach the EXIT!",
    ],
  },
];

// The objects of the level being played. loadLevel() fills them in.
let level = null;
let terrain = [];
let targets = [];
let switches = [];
let gates = [];
let levelIndex = 0;
let shells = 0;
let levelComplete = false;
let lostReason = "";
let levelStartScore = 0;

function isOver() {
  return levelComplete || lostReason !== "";
}

function lose(reason) {
  lostReason = reason;
  cannonballs.length = 0;
}

// Lose when time is up, or when no shells remain to finish the job.
function checkLose() {
  if (isOver()) return;
  if (timeLeft <= 0) {
    lose("Time ran out!");
    return;
  }
  const unfinished = !exitOpen() || switches.some((item) => !item.on);
  if (shells === 0 && cannonballs.length === 0 && unfinished) {
    lose("Out of shells!");
  }
}

// Restarts the current level. After winning the game it starts from Level 1.
function restart() {
  const wonGame = levelComplete && levelIndex === LEVELS.length - 1;
  if (wonGame) loadLevel(0);
  else loadLevel(levelIndex, levelStartScore);
}

const POINTS = { target: 100, switch: 50, streak: 25, secondLeft: 10 };
let score = 0;
let streak = 0;
let timeLeft = 0;
let timeBonus = 0;

// Hits in a row earn a growing accuracy bonus.
function addHit(points) {
  score += points + streak * POINTS.streak;
  streak += 1;
}

function gateIsSolid({ id, type }) {
  const on = switches.some((item) => item.id === id && item.on);
  return type === "bridge" ? on : !on;
}

function targetsHit() {
  return targets.filter((target) => target.hit).length;
}

function exitOpen() {
  return targetsHit() === targets.length;
}

// The level is won by standing in the open exit.
function checkObjective() {
  if (isOver() || !exitOpen() || !overlaps(hero, level.exit)) return;
  levelComplete = true;
  // The faster the level is finished, the bigger the bonus.
  timeBonus = Math.ceil(timeLeft) * POINTS.secondLeft;
  score += timeBonus;
}

// Everything that currently blocks the hero and the cannonballs.
function solids() {
  return [
    ...terrain,
    ...targets.filter((target) => !target.hit),
    ...switches,
    ...gates.filter(gateIsSolid),
  ];
}

const MOVE_SPEED = 220;
const JUMP_SPEED = 600;
const GRAVITY = 1500;

const START = { x: 90, y: GROUND_Y - 64 };

// x and y mark the top-left corner of the hero's body box.
const hero = { ...START, w: 32, h: 64, vx: 0, vy: 0, facing: 1, onGround: true };

const keys = new Set();
const GAME_KEYS = ["KeyA", "KeyD", "ArrowLeft", "ArrowRight", "Space", "KeyF"];

document.getElementById("restart").addEventListener("click", (event) => {
  // Drop focus so Space keeps jumping instead of pressing the button again.
  event.currentTarget.blur();
  restart();
});

window.addEventListener("keydown", (event) => {
  // R restarts. Ctrl+R and Cmd+R are left to the browser.
  if (event.code === "KeyR" && !event.repeat && !event.ctrlKey && !event.metaKey) {
    restart();
    return;
  }
  // Enter moves on after a level is completed.
  if (event.code === "Enter" && levelComplete && levelIndex + 1 < LEVELS.length) {
    loadLevel(levelIndex + 1, score);
    return;
  }
  if (!GAME_KEYS.includes(event.code)) return;
  event.preventDefault();
  keys.add(event.code);
  if (event.code === "Space" && !event.repeat) jump();
  if (event.code === "KeyF" && !event.repeat) fire();
});
window.addEventListener("keyup", (event) => keys.delete(event.code));
window.addEventListener("blur", () => keys.clear());

// The cannon aims at the mouse. angle is in radians, 0 means straight right.
const mouse = { x: WIDTH, y: GROUND_Y - 31, used: false };
const aim = { angle: 0 };

function trackMouse(event) {
  // Convert from screen pixels to canvas pixels, since CSS scales the canvas.
  const rect = canvas.getBoundingClientRect();
  mouse.x = ((event.clientX - rect.left) / rect.width) * WIDTH;
  mouse.y = ((event.clientY - rect.top) / rect.height) * HEIGHT;
  mouse.used = true;
}
window.addEventListener("mousemove", trackMouse);

// The point the cannon rotates around.
function cannonPivot() {
  return { x: hero.x + hero.w / 2, y: hero.y + 33 };
}

function updateAim() {
  const pivot = cannonPivot();
  if (!mouse.used) {
    aim.angle = hero.facing > 0 ? 0 : Math.PI;
    return;
  }
  aim.angle = Math.atan2(mouse.y - pivot.y, mouse.x - pivot.x);
  // The hero turns to face the side he is aiming at.
  hero.facing = mouse.x < pivot.x ? -1 : 1;
}

const SHOT_SPEED = 720;
const SHOT_GRAVITY = 700;
const SHOT_RADIUS = 7;
const FIRE_COOLDOWN = 0.35;

const cannonballs = [];
const impacts = [];
let cooldown = 0;

function fire() {
  if (isOver() || cooldown > 0 || shells <= 0) return;
  cooldown = FIRE_COOLDOWN;
  shells -= 1;
  const pivot = cannonPivot();
  const dirX = Math.cos(aim.angle);
  const dirY = Math.sin(aim.angle);
  // Check along the barrel so a shot cannot start on the far side of a block.
  const ball = { x: pivot.x, y: pivot.y, vx: dirX * SHOT_SPEED, vy: dirY * SHOT_SPEED };
  for (let d = 4; d <= 36; d += 4) {
    ball.x = pivot.x + dirX * d;
    ball.y = pivot.y + dirY * d;
    if (hitSomething(ball)) return;
  }
  cannonballs.push(ball);
}

// Handles a ball touching a solid object. Returns true if it hit one.
function hitSomething(ball) {
  const object = solids().find((solid) => touchesBlock(ball, solid));
  if (!object) return false;
  if (targets.includes(object)) {
    object.hit = true;
    addHit(POINTS.target);
  } else if (switches.includes(object) && !object.on) {
    object.on = true;
    addHit(POINTS.switch);
  } else {
    streak = 0;
  }
  addImpact(ball.x, ball.y);
  return true;
}

canvas.addEventListener("mousedown", (event) => {
  if (event.button !== 0) return;
  trackMouse(event);
  updateAim();
  fire();
});

function touchesBlock(ball, block) {
  // Distance from the ball's centre to the nearest point of the block.
  const nearX = Math.max(block.x, Math.min(ball.x, block.x + block.w));
  const nearY = Math.max(block.y, Math.min(ball.y, block.y + block.h));
  return Math.hypot(ball.x - nearX, ball.y - nearY) < SHOT_RADIUS;
}

function addImpact(x, y) {
  const sparks = [];
  for (let i = 0; i < 10; i++) {
    const angle = (Math.PI * 2 * i) / 10;
    const speed = 60 + Math.random() * 90;
    sparks.push({ x, y, vx: Math.cos(angle) * speed, vy: Math.sin(angle) * speed });
  }
  impacts.push({ x, y, age: 0, life: 0.45, sparks });
}

// Moves one ball in small steps so fast shots cannot skip through thin blocks.
// Returns true when the ball should be removed.
function moveBall(ball, dt) {
  const steps = 4;
  const step = dt / steps;
  for (let i = 0; i < steps; i++) {
    ball.vy += SHOT_GRAVITY * step;
    ball.x += ball.vx * step;
    ball.y += ball.vy * step;
    if (hitSomething(ball)) return true;
  }
  const gone = ball.x < -20 || ball.x > WIDTH + 20 || ball.y > HEIGHT + 20;
  if (gone) streak = 0;
  return gone;
}

function updateShots(dt) {
  cooldown = Math.max(0, cooldown - dt);

  for (let i = cannonballs.length - 1; i >= 0; i--) {
    if (moveBall(cannonballs[i], dt)) cannonballs.splice(i, 1);
  }

  for (let i = impacts.length - 1; i >= 0; i--) {
    const impact = impacts[i];
    impact.age += dt;
    for (const spark of impact.sparks) {
      spark.x += spark.vx * dt;
      spark.y += spark.vy * dt;
      spark.vy += SHOT_GRAVITY * 0.4 * dt;
    }
    if (impact.age >= impact.life) impacts.splice(i, 1);
  }
}

function jump() {
  if (!hero.onGround) return;
  hero.vy = -JUMP_SPEED;
  hero.onGround = false;
}

function overlaps(a, b) {
  return a.x < b.x + b.w && a.x + a.w > b.x && a.y < b.y + b.h && a.y + a.h > b.y;
}

function resetHero() {
  Object.assign(hero, START, { vx: 0, vy: 0, facing: 1, onGround: true });
}

// Copies the level data so replaying a level starts fresh.
// startScore carries the points over from the previous level.
function loadLevel(index, startScore = 0) {
  score = startScore;
  levelStartScore = startScore;
  lostReason = "";
  streak = 0;
  timeBonus = 0;
  levelIndex = index;
  level = LEVELS[index];
  terrain = level.terrain.map((block) => ({ ...block }));
  targets = level.targets.map((target) => ({ w: 26, h: 50, ...target, hit: false }));
  switches = level.switches.map((item) => ({ w: 24, h: 30, ...item, on: false }));
  gates = level.gates || [];
  shells = level.shells;
  levelComplete = false;
  timeLeft = level.time;
  cannonballs.length = 0;
  impacts.length = 0;
  resetHero();
}

function updateHero(dt) {
  const left = keys.has("KeyA") || keys.has("ArrowLeft");
  const right = keys.has("KeyD") || keys.has("ArrowRight");
  hero.vx = (Number(right) - Number(left)) * MOVE_SPEED;
  if (hero.vx !== 0) hero.facing = Math.sign(hero.vx);

  // Move sideways first, then vertically, so each hit has a clear direction.
  hero.x += hero.vx * dt;
  for (const block of solids()) {
    if (!overlaps(hero, block)) continue;
    hero.x = hero.vx > 0 ? block.x - hero.w : block.x + block.w;
  }
  hero.x = Math.max(0, Math.min(WIDTH - hero.w, hero.x));

  hero.vy += GRAVITY * dt;
  hero.y += hero.vy * dt;
  hero.onGround = false;
  for (const block of solids()) {
    if (!overlaps(hero, block)) continue;
    if (hero.vy > 0) {
      hero.y = block.y - hero.h;
      hero.onGround = true;
    } else {
      hero.y = block.y + block.h;
    }
    hero.vy = 0;
  }

  // Falling into a gap sends the hero back to the start.
  if (hero.y > HEIGHT) resetHero();
}

const clouds = [
  { x: 120, y: 90, size: 1.0, speed: 12 },
  { x: 430, y: 150, size: 0.7, speed: 8 },
  { x: 760, y: 70, size: 1.2, speed: 15 },
];

function update(dt) {
  if (!isOver()) {
    updateHero(dt);
    updateAim();
    timeLeft = Math.max(0, timeLeft - dt);
    checkObjective();
  }
  updateShots(dt);
  checkLose();
  for (const cloud of clouds) {
    cloud.x += cloud.speed * dt;
    if (cloud.x - 80 * cloud.size > WIDTH) {
      cloud.x = -80 * cloud.size;
    }
  }
}

function drawSky() {
  const sky = ctx.createLinearGradient(0, 0, 0, HEIGHT);
  sky.addColorStop(0, "#5aaee8");
  sky.addColorStop(1, "#cdeeff");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, WIDTH, HEIGHT);
}

function drawCloud({ x, y, size }) {
  ctx.fillStyle = "#ffffff";
  ctx.beginPath();
  ctx.arc(x - 35 * size, y, 22 * size, 0, Math.PI * 2);
  ctx.arc(x, y - 12 * size, 32 * size, 0, Math.PI * 2);
  ctx.arc(x + 38 * size, y, 24 * size, 0, Math.PI * 2);
  ctx.fill();
}

function drawHill(centerX, radius, color) {
  ctx.fillStyle = color;
  ctx.beginPath();
  ctx.arc(centerX, GROUND_Y, radius, Math.PI, 0);
  ctx.fill();
}

function drawBlock({ x, y, w, h, type }) {
  if (type === "crate") {
    ctx.fillStyle = "#c58a45";
    ctx.fillRect(x, y, w, h);
    ctx.strokeStyle = "#7a4f22";
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 2, y + 2, w - 4, h - 4);
    ctx.beginPath();
    ctx.moveTo(x + 4, y + 4);
    ctx.lineTo(x + w - 4, y + h - 4);
    ctx.stroke();
    return;
  }

  ctx.fillStyle = type === "ledge" ? "#8d93a3" : "#8a5a36";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = type === "ledge" ? "#b9bfcd" : "#58b04a";
  ctx.fillRect(x, y, w, type === "ledge" ? 6 : 16);
}

function drawTerrain() {
  // Dark pit behind the ground blocks so the gaps are easy to see.
  ctx.fillStyle = "#2b2233";
  ctx.fillRect(0, GROUND_Y, WIDTH, HEIGHT - GROUND_Y);
  terrain.forEach(drawBlock);
}

function drawTarget({ x, y, w, h, hit }) {
  // A knocked-down dummy lies flat and no longer blocks anything.
  if (hit) {
    ctx.fillStyle = "#b9a98a";
    ctx.fillRect(x - 12, y + h - 10, h, 10);
    return;
  }
  ctx.fillStyle = "#e8d3a0";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "#d9483b";
  for (const [radius, color] of [[11, "#d9483b"], [7, "#ffffff"], [3, "#d9483b"]]) {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x + w / 2, y + 20, radius, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawGate(gate) {
  const { x, y, w, h, type } = gate;
  if (!gateIsSolid(gate)) {
    // Dashed outline shows where the bridge will be, or where the door was.
    ctx.save();
    ctx.setLineDash([8, 6]);
    ctx.strokeStyle = "#ffffff";
    ctx.lineWidth = 2;
    ctx.strokeRect(x, y, w, h);
    ctx.restore();
    return;
  }
  ctx.fillStyle = type === "bridge" ? "#c58a45" : "#7a4f8f";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = "rgba(0, 0, 0, 0.3)";
  if (type === "bridge") {
    for (let plank = x + 30; plank < x + w; plank += 30) ctx.fillRect(plank, y, 3, h);
  } else {
    for (let bar = y + 20; bar < y + h; bar += 30) ctx.fillRect(x, bar, w, 5);
  }
}

function drawSwitch({ x, y, w, h, on, id }) {
  if (id) {
    ctx.textAlign = "center";
    ctx.font = "bold 13px 'Trebuchet MS', sans-serif";
    ctx.fillStyle = "#23314f";
    ctx.fillText(id.toUpperCase(), x + w / 2, y + h + 15);
  }
  ctx.fillStyle = "#4a4f60";
  ctx.fillRect(x, y, w, h);
  ctx.fillStyle = on ? "#3ecf5a" : "#d9483b";
  ctx.beginPath();
  ctx.arc(x + w / 2, y + 11, 7, 0, Math.PI * 2);
  ctx.fill();
}

// A marked doorway: grey while locked, green once the targets are down.
function drawExit({ x, y, w, h }) {
  const open = exitOpen();
  ctx.fillStyle = "#4a4f60";
  ctx.fillRect(x - 5, y - 5, w + 10, h + 5);
  ctx.fillStyle = open ? "#3ecf5a" : "#8d93a3";
  ctx.fillRect(x, y, w, h);
  ctx.textAlign = "center";
  ctx.font = "bold 14px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#23314f";
  ctx.fillText("EXIT", x + w / 2, y - 12);
  ctx.fillText(open ? "OPEN" : "LOCKED", x + w / 2, y + h / 2);
}

function drawHero({ x, y, w, facing }) {
  ctx.save();
  // Mirror the drawing when the hero faces left.
  if (facing < 0) {
    ctx.translate(2 * x + w, 0);
    ctx.scale(-1, 1);
  }

  // Legs and boots
  ctx.fillStyle = "#2f3b63";
  ctx.fillRect(x + 6, y + 44, 8, 16);
  ctx.fillRect(x + 18, y + 44, 8, 16);
  ctx.fillStyle = "#3a2a20";
  ctx.fillRect(x + 4, y + 58, 12, 6);
  ctx.fillRect(x + 18, y + 58, 12, 6);

  // Body and belt
  ctx.fillStyle = "#d9483b";
  ctx.fillRect(x + 4, y + 22, 24, 24);
  ctx.fillStyle = "#3a2a20";
  ctx.fillRect(x + 4, y + 40, 24, 5);

  // Head, helmet and eye
  ctx.fillStyle = "#f2c29b";
  ctx.beginPath();
  ctx.arc(x + 16, y + 13, 11, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#3f6fb5";
  ctx.beginPath();
  ctx.arc(x + 16, y + 11, 12, Math.PI, 0);
  ctx.fill();
  ctx.fillStyle = "#23314f";
  ctx.fillRect(x + 20, y + 13, 3, 4);

  ctx.restore();
}

// Portable cannon, rotated to point along the aim angle.
function drawCannon() {
  const pivot = cannonPivot();
  ctx.save();
  ctx.translate(pivot.x, pivot.y);
  ctx.rotate(aim.angle);
  // Flip when aiming left so the cannon is never upside down.
  if (Math.cos(aim.angle) < 0) ctx.scale(1, -1);

  ctx.fillStyle = "#3b4050";
  ctx.fillRect(-6, -7, 36, 14);
  ctx.fillStyle = "#23262f";
  ctx.fillRect(28, -9, 8, 18);
  ctx.beginPath();
  ctx.arc(-6, 0, 8, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#ffd23f";
  ctx.fillRect(14, -7, 4, 14);

  // Hand gripping the barrel
  ctx.fillStyle = "#f2c29b";
  ctx.beginPath();
  ctx.arc(8, 7, 5, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

// Dotted guide from the muzzle, ending in an arrow head.
function drawAimGuide() {
  const pivot = cannonPivot();
  ctx.save();
  ctx.translate(pivot.x, pivot.y);
  ctx.rotate(aim.angle);

  ctx.fillStyle = "#23314f";
  for (let d = 48; d <= 108; d += 12) {
    ctx.beginPath();
    ctx.arc(d, 0, 3, 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.beginPath();
  ctx.moveTo(130, 0);
  ctx.lineTo(116, -8);
  ctx.lineTo(116, 8);
  ctx.closePath();
  ctx.fill();
  ctx.restore();
}

function drawCannonballs() {
  ctx.fillStyle = "#1d1f27";
  for (const { x, y } of cannonballs) {
    ctx.beginPath();
    ctx.arc(x, y, SHOT_RADIUS, 0, Math.PI * 2);
    ctx.fill();
  }
}

function drawImpacts() {
  for (const { x, y, age, life, sparks } of impacts) {
    const t = age / life;
    ctx.globalAlpha = 1 - t;
    ctx.fillStyle = "#ffb020";
    ctx.beginPath();
    ctx.arc(x, y, 8 + 22 * t, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#d9483b";
    for (const spark of sparks) {
      ctx.fillRect(spark.x - 3, spark.y - 3, 6, 6);
    }
  }
  ctx.globalAlpha = 1;
}

// Level name, shell count and the short control hints.
function drawLevelInfo() {
  ctx.fillStyle = "rgba(35, 49, 79, 0.75)";
  ctx.fillRect(WIDTH / 2 - 230, 82, 460, 100);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "16px 'Trebuchet MS', sans-serif";
  level.hints.forEach((hint, i) => ctx.fillText(hint, WIDTH / 2, 126 + i * 22));
  ctx.font = "bold 18px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#ffd23f";
  ctx.fillText(level.name, WIDTH / 2, 104);

  drawShellIcons();
}

// One icon per shell for limited levels. Used shells are shown as empty rings.
function drawShellIcons() {
  if (level.shells > 10) return;
  ctx.strokeStyle = "#1d1f27";
  ctx.fillStyle = "#1d1f27";
  ctx.lineWidth = 2;
  for (let i = 0; i < level.shells; i++) {
    ctx.beginPath();
    ctx.arc(24 + i * 22, 62, 8, 0, Math.PI * 2);
    if (i < shells) ctx.fill();
    ctx.stroke();
  }
  if (shells === 0 && !isOver()) {
    ctx.textAlign = "left";
    ctx.font = "bold 18px 'Trebuchet MS', sans-serif";
    ctx.fillStyle = "#b3261e";
    ctx.fillText("No shells left!", 16, 94);
  }
}

// Win, lose and level-complete panel.
function drawEndScreen() {
  if (!isOver()) return;
  const finalLevel = levelIndex === LEVELS.length - 1;
  let title = "LEVEL COMPLETE!";
  let color = "#ffd23f";
  let detail = `Time bonus ${timeBonus}     Score ${score}`;
  let action = "Enter: next level     R: replay";
  if (lostReason) {
    title = "YOU LOSE";
    color = "#ff6b5e";
    detail = `${lostReason}     Score ${score}`;
    action = "Press R or click Restart to try again";
  } else if (finalLevel) {
    title = "YOU WIN!";
    color = "#6ee787";
    action = "Press R or click Restart to play again";
  }

  ctx.fillStyle = "rgba(35, 49, 79, 0.92)";
  ctx.fillRect(WIDTH / 2 - 220, 200, 440, 150);
  ctx.textAlign = "center";
  ctx.font = "bold 40px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = color;
  ctx.fillText(title, WIDTH / 2, 254);
  ctx.font = "18px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#ffffff";
  ctx.fillText(detail, WIDTH / 2, 294);
  ctx.fillText(action, WIDTH / 2, 328);
}

function drawCrosshair() {
  if (!mouse.used) return;
  const { x, y } = mouse;
  ctx.strokeStyle = "#d9483b";
  ctx.lineWidth = 3;
  ctx.beginPath();
  ctx.arc(x, y, 11, 0, Math.PI * 2);
  ctx.moveTo(x - 17, y);
  ctx.lineTo(x - 5, y);
  ctx.moveTo(x + 5, y);
  ctx.lineTo(x + 17, y);
  ctx.moveTo(x, y - 17);
  ctx.lineTo(x, y - 5);
  ctx.moveTo(x, y + 5);
  ctx.lineTo(x, y + 17);
  ctx.stroke();
}

// Top bar with the game name, level, timer, score, mission and shells.
function drawHud() {
  ctx.fillStyle = "rgba(35, 49, 79, 0.9)";
  ctx.fillRect(0, 0, WIDTH, 44);
  ctx.textAlign = "left";
  ctx.font = "bold 18px 'Trebuchet MS', sans-serif";

  const seconds = Math.ceil(timeLeft);
  const clock = `${Math.floor(seconds / 60)}:${String(seconds % 60).padStart(2, "0")}`;
  const mission = exitOpen() ? "Reach the exit!" : `Targets ${targetsHit()} / ${targets.length}`;
  const items = [
    ["CANNON HERO", 14, "#ffd23f"],
    [`Level ${levelIndex + 1} / ${LEVELS.length}`, 190, "#ffffff"],
    [`Time ${clock}`, 320, seconds <= 10 ? "#ff6b5e" : "#ffffff"],
    [`Score ${score}`, 450, "#ffffff"],
    [`Mission: ${mission}`, 590, "#ffffff"],
    [`Shells ${shells} / ${level.shells}`, 826, "#ffffff"],
  ];
  for (const [text, x, color] of items) {
    ctx.fillStyle = color;
    ctx.fillText(text, x, 28);
  }
}

function render() {
  drawSky();
  clouds.forEach(drawCloud);
  drawHill(180, 150, "#8fcf86");
  drawHill(720, 210, "#7cc276");
  drawTerrain();
  gates.forEach(drawGate);
  targets.forEach(drawTarget);
  switches.forEach(drawSwitch);
  drawExit(level.exit);
  drawHero(hero);
  drawCannon();
  drawAimGuide();
  drawCannonballs();
  drawImpacts();
  drawHud();
  drawLevelInfo();
  drawEndScreen();
  drawCrosshair();
}

let lastTime = 0;

function loop(time) {
  // Cap the step so a background tab does not cause a large jump.
  const dt = Math.min((time - lastTime) / 1000, 0.05);
  lastTime = time;

  update(dt);
  render();
  requestAnimationFrame(loop);
}

loadLevel(0);
requestAnimationFrame(loop);
