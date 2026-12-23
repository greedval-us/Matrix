const RAIN_CHARACTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789@#$%^&*()*&^%';
const RAIN_COLOR = '#0f0';
const FONT_SIZE_PX = 16;
const FRAME_INTERVAL_MS = 50;
const TRAIL_OPACITY = 0.05;
const DROP_RESTART_THRESHOLD = 0.975;
function rainContext() {
  const canvas = document.querySelector<HTMLCanvasElement>('#matrix');
  const context = canvas?.getContext('2d');
  if (!context) throw new Error('Splash canvas unavailable');
  return context;
}

const ctx = rainContext();
const { canvas } = ctx;
const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
let drops: number[] = [];
let animationTimer: number | undefined;

function draw() {
  ctx.fillStyle = `rgba(0, 0, 0, ${TRAIL_OPACITY})`;
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.fillStyle = RAIN_COLOR;
  ctx.font = FONT_SIZE_PX + 'px monospace';

  for (const [column, row] of drops.entries()) {
    const text = RAIN_CHARACTERS.charAt(Math.floor(Math.random() * RAIN_CHARACTERS.length));
    const y = row * FONT_SIZE_PX;
    ctx.fillText(text, column * FONT_SIZE_PX, y);
    drops[column] = y > canvas.height && Math.random() > DROP_RESTART_THRESHOLD ? 1 : row + 1;
  }
}

function drawStillRain() {
  // Paint one complete trail without moving it when motion is reduced.
  const trailRows = Math.ceil(canvas.height / FONT_SIZE_PX);
  for (let row = 0; row < trailRows; row++) draw();
}

function resizeCanvas() {
  canvas.width = window.innerWidth;
  canvas.height = window.innerHeight;
  drops = Array(Math.floor(canvas.width / FONT_SIZE_PX)).fill(1);
  if (reducedMotion.matches) drawStillRain();
}

function updateMotion() {
  window.clearInterval(animationTimer);
  resizeCanvas();
  if (!reducedMotion.matches) animationTimer = window.setInterval(draw, FRAME_INTERVAL_MS);
}

updateMotion();
window.addEventListener('resize', resizeCanvas);
reducedMotion.addEventListener('change', updateMotion);
window.addEventListener('pagehide', () => {
  window.clearInterval(animationTimer);
  window.removeEventListener('resize', resizeCanvas);
  reducedMotion.removeEventListener('change', updateMotion);
}, { once: true });
