"use strict";

const canvas = document.getElementById("game");
const ctx = canvas.getContext("2d");

const WIDTH = canvas.width;
const HEIGHT = canvas.height;
const GROUND_Y = HEIGHT - 80;

const clouds = [
  { x: 120, y: 90, size: 1.0, speed: 12 },
  { x: 430, y: 150, size: 0.7, speed: 8 },
  { x: 760, y: 70, size: 1.2, speed: 15 },
];

function update(dt) {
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

function drawGround() {
  ctx.fillStyle = "#8a5a36";
  ctx.fillRect(0, GROUND_Y, WIDTH, HEIGHT - GROUND_Y);
  ctx.fillStyle = "#58b04a";
  ctx.fillRect(0, GROUND_Y, WIDTH, 16);
}

function drawTitle() {
  ctx.textAlign = "center";
  ctx.font = "bold 64px 'Trebuchet MS', sans-serif";
  ctx.lineWidth = 8;
  ctx.lineJoin = "round";
  ctx.strokeStyle = "#23314f";
  ctx.strokeText("CANNON HERO", WIDTH / 2, 230);
  ctx.fillStyle = "#ffd23f";
  ctx.fillText("CANNON HERO", WIDTH / 2, 230);
}

function render() {
  drawSky();
  clouds.forEach(drawCloud);
  drawHill(180, 150, "#8fcf86");
  drawHill(720, 210, "#7cc276");
  drawGround();
  drawTitle();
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

requestAnimationFrame(loop);
