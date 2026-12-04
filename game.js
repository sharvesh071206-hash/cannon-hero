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
];

// The objects of the level being played. loadLevel() fills them in.
let level = null;
let terrain = [];
let targets = [];
let switches = [];
let shells = 0;
let levelComplete = false;

function targetsHit() {
  return targets.filter((target) => target.hit).length;
}

function exitOpen() {
  return targetsHit() === targets.length;
}

// The level is won by standing in the open exit.
function checkObjective() {
  if (exitOpen() && overlaps(hero, level.exit)) levelComplete = true;
}

// Everything that currently blocks the hero and the cannonballs.
function solids() {
  return [...terrain, ...targets.filter((target) => !target.hit), ...switches];
}

const MOVE_SPEED = 220;
const JUMP_SPEED = 600;
const GRAVITY = 1500;

const START = { x: 90, y: GROUND_Y - 64 };

// x and y mark the top-left corner of the hero's body box.
const hero = { ...START, w: 32, h: 64, vx: 0, vy: 0, facing: 1, onGround: true };

const keys = new Set();
const GAME_KEYS = ["KeyA", "KeyD", "ArrowLeft", "ArrowRight", "Space", "KeyF"];

window.addEventListener("keydown", (event) => {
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
  if (levelComplete || cooldown > 0 || shells <= 0) return;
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
  if (targets.includes(object)) object.hit = true;
  if (switches.includes(object)) object.on = true;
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
  return ball.x < -20 || ball.x > WIDTH + 20 || ball.y > HEIGHT + 20;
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
function loadLevel(index) {
  level = LEVELS[index];
  terrain = level.terrain.map((block) => ({ ...block }));
  targets = level.targets.map((target) => ({ w: 26, h: 50, ...target, hit: false }));
  switches = level.switches.map((item) => ({ w: 24, h: 30, ...item, on: false }));
  shells = level.shells;
  levelComplete = false;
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
  if (!levelComplete) {
    updateHero(dt);
    updateAim();
    checkObjective();
  }
  updateShots(dt);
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

function drawSwitch({ x, y, w, h, on }) {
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
  ctx.fillRect(WIDTH / 2 - 200, 82, 400, 100);
  ctx.textAlign = "center";
  ctx.fillStyle = "#ffffff";
  ctx.font = "16px 'Trebuchet MS', sans-serif";
  level.hints.forEach((hint, i) => ctx.fillText(hint, WIDTH / 2, 126 + i * 22));
  ctx.font = "bold 18px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#ffd23f";
  ctx.fillText(level.name, WIDTH / 2, 104);

  ctx.textAlign = "left";
  ctx.fillStyle = "#23314f";
  ctx.fillText(`Shells: ${shells}`, 16, 30);
  ctx.fillText(`Targets: ${targetsHit()} / ${targets.length}`, 16, 54);
  ctx.fillText(exitOpen() ? "Reach the exit!" : "Hit all targets", 16, 78);
}

function drawLevelComplete() {
  if (!levelComplete) return;
  ctx.fillStyle = "rgba(35, 49, 79, 0.85)";
  ctx.fillRect(WIDTH / 2 - 200, 220, 400, 90);
  ctx.textAlign = "center";
  ctx.font = "bold 36px 'Trebuchet MS', sans-serif";
  ctx.fillStyle = "#ffd23f";
  ctx.fillText("LEVEL COMPLETE!", WIDTH / 2, 278);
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

function drawTitle() {
  ctx.textAlign = "center";
  ctx.font = "bold 42px 'Trebuchet MS', sans-serif";
  ctx.lineWidth = 7;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#23314f";
  ctx.strokeText("CANNON HERO", WIDTH / 2, 60);
  ctx.fillStyle = "#ffd23f";
  ctx.fillText("CANNON HERO", WIDTH / 2, 60);
}

function render() {
  drawSky();
  clouds.forEach(drawCloud);
  drawHill(180, 150, "#8fcf86");
  drawHill(720, 210, "#7cc276");
  drawTerrain();
  targets.forEach(drawTarget);
  switches.forEach(drawSwitch);
  drawExit(level.exit);
  drawHero(hero);
  drawCannon();
  drawAimGuide();
  drawCannonballs();
  drawImpacts();
  drawTitle();
  drawLevelInfo();
  drawLevelComplete();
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
