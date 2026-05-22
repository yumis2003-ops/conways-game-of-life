/**
 * Conway's Game of Life — Shopify Premium Edition
 * Core Logic & Ultra-fast Glowing Canvas Renderer
 */

// ==========================================================================
// 1. DOM References & State Constants
// ==========================================================================
const canvas = document.getElementById('lifeCanvas');
const ctx = canvas.getContext('2d');
const canvasWrapper = document.getElementById('canvasWrapper');

// Controls
const btnPlay = document.getElementById('btnPlay');
const btnStep = document.getElementById('btnStep');
const btnRandom = document.getElementById('btnRandom');
const btnClear = document.getElementById('btnClear');
const toolDraw = document.getElementById('toolDraw');
const toolErase = document.getElementById('toolErase');
const sliderSpeed = document.getElementById('sliderSpeed');
const speedVal = document.getElementById('speedVal');
const selectGridSize = document.getElementById('selectGridSize');

// Dashboard Stats
const statGen = document.getElementById('statGen');
const statActive = document.getElementById('statActive');
const statPeak = document.getElementById('statPeak');
const statSurvival = document.getElementById('statSurvival');
const chartCanvas = document.getElementById('chartCanvas');
const chartCtx = chartCanvas.getContext('2d');

// Preset elements
const presetItems = document.querySelectorAll('.preset-item');

// Shopify Design Theme Colors (Hex to matches stylesheet)
const COLORS = {
  void: '#000000',
  deepTeal: '#02090A',
  darkForest: '#061A1C',
  forest: '#102620',
  neonGreen: '#36F4A4',
  neonGreenGlow: 'rgba(54, 244, 164, 0.4)',
  neonGreenDim: 'rgba(54, 244, 164, 0.08)',
  white: '#FFFFFF',
  muted: '#A1A1AA',
  borderDark: '#1E2C31',
  shade70: '#3F3F46'
};

// Preset Definitions (Relative Coordinates [dx, dy])
const PRESETS = {
  glider: [
    [0, -1], [1, 0], [-1, 1], [0, 1], [1, 1]
  ],
  lwss: [ // Light Weight Spaceship
    [-1, -2], [2, -2],
    [-2, -1],
    [-2, 0], [2, 0],
    [-2, 1], [-1, 1], [0, 1], [1, 1]
  ],
  pulsar: [ // Period 3 oscillator
    // Top-left
    [-2, -1], [-3, -1], [-4, -1], [-6, -2], [-6, -3], [-6, -4],
    [-1, -2], [-1, -3], [-1, -4], [-2, -6], [-3, -6], [-4, -6],
    // Top-right
    [2, -1], [3, -1], [4, -1], [6, -2], [6, -3], [6, -4],
    [1, -2], [1, -3], [1, -4], [2, -6], [3, -6], [4, -6],
    // Bottom-left
    [-2, 1], [-3, 1], [-4, 1], [-6, 2], [-6, 3], [-6, 4],
    [-1, 2], [-1, 3], [-1, 4], [-2, 6], [-3, 6], [-4, 6],
    // Bottom-right
    [2, 1], [3, 1], [4, 1], [6, 2], [6, 3], [6, 4],
    [1, 2], [1, 3], [1, 4], [2, 6], [3, 6], [4, 6]
  ],
  pentadecathlon: [ // Period 15 oscillator
    [0, -4], [0, -3], [-1, -2], [1, -2], [0, -1], [0, 0], [0, 1], [0, 2], [-1, 3], [1, 3], [0, 4], [0, 5]
  ],
  gosper: [ // Gosper Glider Gun
    [-18, 0], [-18, 1], [-17, 0], [-17, 1], // Left block
    [-8, 0], [-8, 1], [-8, 2], [-7, -1], [-7, 3], [-6, -2], [-6, 4], // Left gun pod
    [-5, -2], [-5, 4], [-4, 1], [-3, -1], [-3, 3], [-2, 0], [-2, 1], [-2, 2], [-1, 1], // Inner gun structure
    [2, -2], [2, -1], [2, 0], [3, -2], [3, -1], [3, 0], [4, -3], [4, 1], // Right gun pod
    [6, -4], [6, -3], [6, 1], [6, 2], // Outermost shooters
    [16, -2], [16, -1], [17, -2], [17, -1] // Right block
  ]
};

// ==========================================================================
// 2. Application State Variables
// ==========================================================================
let cols = 80;
let rows = 50;
let grid = [];
let nextGrid = [];

let isPlaying = false;
let fps = 15;
let lastFrameTime = 0;
let generation = 0;
let peakActive = 0;

// Interactive Paint State
let isMouseDown = false;
let paintMode = 'draw'; // 'draw' or 'erase'
let hoverCol = -1;
let hoverRow = -1;
let selectedPreset = null; // Key from PRESETS, or null for default drawing

// Dashboard Population Trend History (Max 100 data points)
const populationHistory = [];
const maxHistoryPoints = 100;

// Offscreen buffer for rendering the glowing neon cell (Increases performance dramatically!)
let glowCellBuffer = null;
let glowCellSize = 0;

// ==========================================================================
// 3. Grid Initialization & Offscreen Caching
// ==========================================================================

/**
 * Creates an empty 2D array grid
 */
function createGrid(c, r) {
  const arr = new Array(c);
  for (let i = 0; i < c; i++) {
    arr[i] = new Array(r).fill(0);
  }
  return arr;
}

/**
 * Initializes the grid size based on selector
 */
function initializeGrid() {
  const sizeValue = selectGridSize.value;
  if (sizeValue === 'compact') {
    cols = 50;
    rows = 30;
  } else if (sizeValue === 'standard') {
    cols = 80;
    rows = 50;
  } else if (sizeValue === 'dense') {
    cols = 120;
    rows = 75;
  }

  grid = createGrid(cols, rows);
  nextGrid = createGrid(cols, rows);
  
  // Reset Stats
  generation = 0;
  peakActive = 0;
  populationHistory.length = 0;
  
  resizeCanvas();
  randomizeGrid(0.2); // Initialize with 20% random fill on grid size change
  updateStats();
}

/**
 * Fits Canvas resolution dynamically to its container size
 */
function resizeCanvas() {
  const rect = canvasWrapper.getBoundingClientRect();
  // Ensure physical pixels match rect sizes for razor sharp render
  const dpr = window.devicePixelRatio || 1;
  
  canvas.width = rect.width * dpr;
  canvas.height = rect.height * dpr;
  ctx.scale(dpr, dpr);
  
  // Re-generate the offscreen glow cell buffer with the new cell sizes
  preRenderGlowCell(rect.width / cols, rect.height / rows);
  
  draw();
}

/**
 * Pre-renders a single cell with a high-fidelity glowing drop-shadow
 * to avoid canvas performance bottlenecks on large grids.
 */
function preRenderGlowCell(cellWidth, cellHeight) {
  const dpr = window.devicePixelRatio || 1;
  
  // Make the offscreen canvas large enough to hold the cell + its surrounding glow
  const glowPadding = Math.max(cellWidth, cellHeight) * 0.8;
  const bufferWidth = (cellWidth + glowPadding * 2) * dpr;
  const bufferHeight = (cellHeight + glowPadding * 2) * dpr;
  
  glowCellSize = glowPadding; // Store padding to offset draw position later
  
  glowCellBuffer = document.createElement('canvas');
  glowCellBuffer.width = bufferWidth;
  glowCellBuffer.height = bufferHeight;
  
  const bCtx = glowCellBuffer.getContext('2d');
  bCtx.scale(dpr, dpr);
  
  // 1. Draw soft large ambient glow (underneath)
  bCtx.shadowColor = COLORS.neonGreen;
  bCtx.shadowBlur = Math.max(cellWidth, cellHeight) * 0.7;
  bCtx.fillStyle = 'rgba(54, 244, 164, 0.4)';
  
  // Draw rounded rect inside the padded area
  const rx = glowPadding;
  const ry = glowPadding;
  const rw = cellWidth;
  const rh = cellHeight;
  const radius = Math.min(cellWidth, cellHeight) * 0.25; // Subtle round corners
  
  bCtx.beginPath();
  bCtx.roundRect ? bCtx.roundRect(rx, ry, rw, rh, radius) : bCtx.rect(rx, ry, rw, rh);
  bCtx.fill();
  
  // 2. Draw core hot center (no shadow)
  bCtx.shadowBlur = 0;
  bCtx.fillStyle = COLORS.white; // Bright white core for realistic neon hot spot
  
  const inset = Math.max(1, Math.min(cellWidth, cellHeight) * 0.12);
  bCtx.beginPath();
  bCtx.roundRect 
    ? bCtx.roundRect(rx + inset, ry + inset, rw - inset * 2, rh - inset * 2, radius * 0.8) 
    : bCtx.rect(rx + inset, ry + inset, rw - inset * 2, rh - inset * 2);
  bCtx.fill();
  
  // 3. Draw a tiny green outline to frame the white core
  bCtx.strokeStyle = COLORS.neonGreen;
  bCtx.lineWidth = Math.max(1, inset * 0.6);
  bCtx.stroke();
}

/**
 * Randomly populates the grid with a given density (0 to 1)
 */
function randomizeGrid(density = 0.22) {
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      grid[i][j] = Math.random() < density ? 1 : 0;
    }
  }
  generation = 0;
  populationHistory.length = 0;
  updateStats();
  draw();
}

/**
 * Completely clears the grid (sets all cells to dead)
 */
function clearGrid() {
  for (let i = 0; i < cols; i++) {
    grid[i].fill(0);
  }
  generation = 0;
  peakActive = 0;
  populationHistory.length = 0;
  updateStats();
  draw();
}

// ==========================================================================
// 4. Conway's Game of Life Engine Rules
// ==========================================================================

/**
 * Counts the active neighbors around a cell, using wrapping/toroidal borders
 */
function countAliveNeighbors(g, x, y) {
  let count = 0;
  for (let i = -1; i <= 1; i++) {
    for (let j = -1; j <= 1; j++) {
      if (i === 0 && j === 0) continue;
      // Modulo logic wraps around grid edges gracefully
      const col = (x + i + cols) % cols;
      const row = (y + j + rows) % rows;
      count += g[col][row];
    }
  }
  return count;
}

/**
 * Computes the entire state for the next generation
 */
function computeNextGeneration() {
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      const state = grid[i][j];
      const neighbors = countAliveNeighbors(grid, i, j);
      
      if (state === 0 && neighbors === 3) {
        // Rules 1: Birth
        nextGrid[i][j] = 1;
      } else if (state === 1 && (neighbors === 2 || neighbors === 3)) {
        // Rules 2: Survival
        nextGrid[i][j] = 1;
      } else {
        // Rules 3 & 4: Overpopulation & Underpopulation (Death)
        nextGrid[i][j] = 0;
      }
    }
  }
  
  // Swap grid matrices (extremely high performance!)
  const temp = grid;
  grid = nextGrid;
  nextGrid = temp;
  
  generation++;
  updateStats();
}

// ==========================================================================
// 5. Canvas Drawing & Neon Rendering
// ==========================================================================

/**
 * Renders the grid, cell states, grid lines, and interactive previews
 */
function draw() {
  const rect = canvas.getBoundingClientRect();
  const width = rect.width;
  const height = rect.height;
  
  const cellWidth = width / cols;
  const cellHeight = height / rows;
  
  // Clear the canvas to true Shopify Void black (#000000)
  ctx.fillStyle = COLORS.void;
  ctx.fillRect(0, 0, width, height);
  
  // 1. Draw subtle ambient card forest backgrounds as a grid
  ctx.strokeStyle = COLORS.borderDark;
  ctx.lineWidth = 0.5;
  
  // Render grid lines
  ctx.beginPath();
  for (let i = 0; i <= cols; i++) {
    const x = i * cellWidth;
    ctx.moveTo(x, 0);
    ctx.lineTo(x, height);
  }
  for (let j = 0; j <= rows; j++) {
    const y = j * cellHeight;
    ctx.moveTo(0, y);
    ctx.lineTo(width, y);
  }
  ctx.stroke();
  
  // 2. Draw active cells using the high-performance offscreen pre-rendered glow cell
  if (glowCellBuffer) {
    const pad = glowCellSize;
    // Buffer size matches: (cellWidth + pad * 2, cellHeight + pad * 2)
    const drawWidth = cellWidth + pad * 2;
    const drawHeight = cellHeight + pad * 2;
    
    for (let i = 0; i < cols; i++) {
      for (let j = 0; j < rows; j++) {
        if (grid[i][j] === 1) {
          // Translate coordinate systems to draw centered around the grid point
          const x = i * cellWidth - pad;
          const y = j * cellHeight - pad;
          
          ctx.drawImage(glowCellBuffer, x, y, drawWidth, drawHeight);
        }
      }
    }
  }
  
  // 3. Draw hover preview of drawing brush or selected presets
  if (hoverCol >= 0 && hoverCol < cols && hoverRow >= 0 && hoverRow < rows) {
    if (selectedPreset && PRESETS[selectedPreset]) {
      // Draw template placement guide (cool bioluminescent green outline)
      ctx.fillStyle = 'rgba(54, 244, 164, 0.2)';
      ctx.strokeStyle = COLORS.neonGreen;
      ctx.lineWidth = 1;
      
      const coords = PRESETS[selectedPreset];
      coords.forEach(([dx, dy]) => {
        const cx = (hoverCol + dx + cols) % cols;
        const cy = (hoverRow + dy + rows) % rows;
        
        ctx.beginPath();
        ctx.roundRect 
          ? ctx.roundRect(cx * cellWidth + 1, cy * cellHeight + 1, cellWidth - 2, cellHeight - 2, 2) 
          : ctx.rect(cx * cellWidth + 1, cy * cellHeight + 1, cellWidth - 2, cellHeight - 2);
        ctx.fill();
        ctx.stroke();
      });
    } else {
      // Basic Single cell hover preview
      ctx.fillStyle = paintMode === 'draw' ? 'rgba(54, 244, 164, 0.3)' : 'rgba(255, 90, 95, 0.25)';
      ctx.strokeStyle = paintMode === 'draw' ? COLORS.neonGreen : '#FF5A5F';
      ctx.lineWidth = 1;
      
      ctx.beginPath();
      ctx.roundRect 
        ? ctx.roundRect(hoverCol * cellWidth + 1, hoverRow * cellHeight + 1, cellWidth - 2, cellHeight - 2, 2) 
        : ctx.rect(hoverCol * cellWidth + 1, hoverRow * cellHeight + 1, cellWidth - 2, cellHeight - 2);
      ctx.fill();
      ctx.stroke();
    }
  }
}

// ==========================================================================
// 6. Interactive Paint Engine & Event Handlers
// ==========================================================================

/**
 * Returns grid column and row indices from mouse/touch event coordinates
 */
function getGridCoords(e) {
  const rect = canvas.getBoundingClientRect();
  let clientX, clientY;
  
  if (e.touches && e.touches.length > 0) {
    clientX = e.touches[0].clientX;
    clientY = e.touches[0].clientY;
  } else {
    clientX = e.clientX;
    clientY = e.clientY;
  }
  
  const x = clientX - rect.left;
  const y = clientY - rect.top;
  
  const col = Math.floor((x / rect.width) * cols);
  const row = Math.floor((y / rect.height) * rows);
  
  return { col, row };
}

/**
 * Interactive click & drag painter logic
 */
function handleInteract(e) {
  const { col, row } = getGridCoords(e);
  
  if (col >= 0 && col < cols && row >= 0 && row < rows) {
    if (selectedPreset && PRESETS[selectedPreset]) {
      // Place whole preset centering on hover
      const coords = PRESETS[selectedPreset];
      coords.forEach(([dx, dy]) => {
        const cx = (col + dx + cols) % cols;
        const cy = (row + dy + rows) % rows;
        grid[cx][cy] = 1;
      });
      // Clear preset tool selection on successful placement
      clearPresetSelection();
    } else {
      // Default point drawing
      grid[col][row] = paintMode === 'draw' ? 1 : 0;
    }
    
    updateStats();
    draw();
  }
}

function clearPresetSelection() {
  selectedPreset = null;
  presetItems.forEach(item => item.classList.remove('active'));
}

// ==========================================================================
// 7. Dashboard Statistics & Trend Sparkline Chart
// ==========================================================================

/**
 * Aggregate grid stats and push history
 */
function updateStats() {
  let activeCount = 0;
  for (let i = 0; i < cols; i++) {
    for (let j = 0; j < rows; j++) {
      if (grid[i][j] === 1) activeCount++;
    }
  }
  
  const totalCells = cols * rows;
  const survivalRate = ((activeCount / totalCells) * 100).toFixed(1);
  
  if (activeCount > peakActive) {
    peakActive = activeCount;
  }
  
  // Update Labels
  statGen.textContent = generation.toLocaleString();
  statActive.textContent = activeCount.toLocaleString();
  statPeak.textContent = peakActive.toLocaleString();
  statSurvival.textContent = `${survivalRate}%`;
  
  // Record History trend
  populationHistory.push(activeCount);
  if (populationHistory.length > maxHistoryPoints) {
    populationHistory.shift();
  }
  
  drawChart();
}

/**
 * Renders the beautiful glow sparkline chart showing population trend
 */
function drawChart() {
  const w = chartCanvas.width = chartCanvas.parentElement.clientWidth;
  const h = chartCanvas.height = 90;
  
  chartCtx.clearRect(0, 0, w, h);
  
  if (populationHistory.length < 2) {
    // Write dynamic placeholder if data is lacking
    chartCtx.fillStyle = COLORS.muted;
    chartCtx.font = '10px sans-serif';
    chartCtx.fillText('シミュレーションを開始するとデータが描画されます', 12, h / 2 + 4);
    return;
  }
  
  // Calculate y bounds based on peak counts in current sliding window
  const maxVal = Math.max(...populationHistory, 10);
  const minVal = 0;
  const valRange = maxVal - minVal;
  
  const paddingLeft = 0;
  const paddingRight = 0;
  const paddingTop = 25;
  const paddingBottom = 5;
  
  const chartW = w - paddingLeft - paddingRight;
  const chartH = h - paddingTop - paddingBottom;
  
  const stepX = chartW / (maxHistoryPoints - 1);
  
  // 1. Draw trend line
  chartCtx.beginPath();
  
  for (let i = 0; i < populationHistory.length; i++) {
    const val = populationHistory[i];
    const ratio = (val - minVal) / valRange;
    const x = paddingLeft + (maxHistoryPoints - populationHistory.length + i) * stepX;
    const y = h - paddingBottom - ratio * chartH;
    
    if (i === 0) {
      chartCtx.moveTo(x, y);
    } else {
      chartCtx.lineTo(x, y);
    }
  }
  
  // Style standard line
  chartCtx.strokeStyle = COLORS.neonGreen;
  chartCtx.lineWidth = 2;
  
  // Create beautiful drop glow under the trendline
  chartCtx.shadowColor = COLORS.neonGreen;
  chartCtx.shadowBlur = 8;
  chartCtx.stroke();
  
  // 2. Draw gradient fill (transparent teal under the sparkline)
  chartCtx.shadowBlur = 0; // Disable shadow for solid fills
  
  const fillGrad = chartCtx.createLinearGradient(0, paddingTop, 0, h - paddingBottom);
  fillGrad.addColorStop(0, 'rgba(54, 244, 164, 0.12)');
  fillGrad.addColorStop(1, 'rgba(54, 244, 164, 0.00)');
  
  // Create solid path closure
  const firstX = paddingLeft + (maxHistoryPoints - populationHistory.length) * stepX;
  const lastX = paddingLeft + (maxHistoryPoints - 1) * stepX;
  const lastRatio = (populationHistory[populationHistory.length - 1] - minVal) / valRange;
  const lastY = h - paddingBottom - lastRatio * chartH;
  
  chartCtx.lineTo(lastX, h - paddingBottom);
  chartCtx.lineTo(firstX, h - paddingBottom);
  chartCtx.closePath();
  
  chartCtx.fillStyle = fillGrad;
  chartCtx.fill();
  
  // 3. Draw pulsating indicator dot at the latest point
  const currentRatio = (populationHistory[populationHistory.length - 1] - minVal) / valRange;
  const curX = paddingLeft + (maxHistoryPoints - 1) * stepX;
  const curY = h - paddingBottom - currentRatio * chartH;
  
  chartCtx.beginPath();
  chartCtx.arc(curX, curY, 3, 0, Math.PI * 2);
  chartCtx.fillStyle = COLORS.white;
  chartCtx.fill();
  
  chartCtx.beginPath();
  chartCtx.arc(curX, curY, 6, 0, Math.PI * 2);
  chartCtx.fillStyle = 'rgba(54, 244, 164, 0.4)';
  chartCtx.fill();
}

// ==========================================================================
// 8. Simulation Loop & Lifecycle Control
// ==========================================================================

function play() {
  isPlaying = true;
  btnPlay.classList.remove('btn-primary');
  btnPlay.classList.add('btn-neon');
  btnPlay.querySelector('i').setAttribute('data-lucide', 'pause');
  btnPlay.querySelector('span').textContent = 'Pause';
  lucide.createIcons(); // Redraw dynamic icon change
}

function pause() {
  isPlaying = false;
  btnPlay.classList.remove('btn-neon');
  btnPlay.classList.add('btn-primary');
  btnPlay.querySelector('i').setAttribute('data-lucide', 'play');
  btnPlay.querySelector('span').textContent = 'Start';
  lucide.createIcons();
}

/**
 * Single-step increment execution
 */
function step() {
  computeNextGeneration();
  draw();
}

/**
 * Primary Animation Frame loop
 */
function animationLoop(timestamp) {
  requestAnimationFrame(animationLoop);
  
  if (!isPlaying) return;
  
  const elapsed = timestamp - lastFrameTime;
  const frameInterval = 1000 / fps;
  
  if (elapsed >= frameInterval) {
    // Limit frame skipping
    lastFrameTime = timestamp - (elapsed % frameInterval);
    
    computeNextGeneration();
    draw();
  }
}

// ==========================================================================
// 9. Interactive Event Listeners (Mouse, Touch, Buttons)
// ==========================================================================

// Play/Pause
btnPlay.addEventListener('click', () => {
  if (isPlaying) {
    pause();
  } else {
    play();
  }
});

// Single Step
btnStep.addEventListener('click', () => {
  pause();
  step();
});

// Clear Grid
btnClear.addEventListener('click', () => {
  pause();
  clearGrid();
});

// Randomize
btnRandom.addEventListener('click', () => {
  pause();
  randomizeGrid(0.22);
});

// Toggle Brush tool
toolDraw.addEventListener('click', () => {
  paintMode = 'draw';
  toolDraw.classList.add('active');
  toolErase.classList.remove('active');
  clearPresetSelection();
});

// Toggle Eraser tool
toolErase.addEventListener('click', () => {
  paintMode = 'erase';
  toolErase.classList.add('active');
  toolDraw.classList.remove('active');
  clearPresetSelection();
});

// Speed FPS Slider
sliderSpeed.addEventListener('input', (e) => {
  fps = parseInt(e.target.value);
  speedVal.textContent = `${fps} FPS`;
});

// Grid Density Change
selectGridSize.addEventListener('change', () => {
  pause();
  initializeGrid();
});

// Canvas Interaction (Mouse)
canvas.addEventListener('mousedown', (e) => {
  if (e.button !== 0) return; // Only track primary left click
  isMouseDown = true;
  canvasWrapper.classList.add('active-paint');
  handleInteract(e);
});

window.addEventListener('mousemove', (e) => {
  // Track cursor coordinates globally for drawing hover guidelines
  const rect = canvas.getBoundingClientRect();
  if (
    e.clientX >= rect.left &&
    e.clientX <= rect.right &&
    e.clientY >= rect.top &&
    e.clientY <= rect.bottom
  ) {
    const { col, row } = getGridCoords(e);
    hoverCol = col;
    hoverRow = row;
    
    if (isMouseDown) {
      handleInteract(e);
    } else {
      draw(); // Redraw to update hover preview
    }
  } else {
    if (hoverCol !== -1 || hoverRow !== -1) {
      hoverCol = -1;
      hoverRow = -1;
      draw();
    }
  }
});

window.addEventListener('mouseup', () => {
  if (isMouseDown) {
    isMouseDown = false;
    canvasWrapper.classList.remove('active-paint');
  }
});

// Canvas Interaction (Mobile Touch)
canvas.addEventListener('touchstart', (e) => {
  isMouseDown = true;
  canvasWrapper.classList.add('active-paint');
  handleInteract(e);
}, { passive: true });

canvas.addEventListener('touchmove', (e) => {
  if (isMouseDown) {
    handleInteract(e);
  }
}, { passive: true });

canvas.addEventListener('touchend', () => {
  isMouseDown = false;
  canvasWrapper.classList.remove('active-paint');
});

// Keyboard Hotkeys
window.addEventListener('keydown', (e) => {
  if (e.code === 'Space') {
    // Prevent default window spacebar scrolling behavior
    e.preventDefault();
    if (isPlaying) pause(); else play();
  } else if (e.code === 'KeyS') {
    // 'S' key triggers manual Step
    pause();
    step();
  } else if (e.code === 'KeyC') {
    // 'C' clears grid
    pause();
    clearGrid();
  }
});

// Preset Item selection triggers
presetItems.forEach(item => {
  item.addEventListener('click', () => {
    const presetKey = item.getAttribute('data-preset');
    if (PRESETS[presetKey]) {
      // Toggle off if already selected
      if (selectedPreset === presetKey) {
        clearPresetSelection();
      } else {
        clearPresetSelection();
        selectedPreset = presetKey;
        item.classList.add('active');
        // Force active draw brush tool visually
        paintMode = 'draw';
        toolDraw.classList.add('active');
        toolErase.classList.remove('active');
      }
    }
  });
});

// Window Resize dynamic scaling
let resizeTimeout;
window.addEventListener('resize', () => {
  // Throttle resize events to optimize browser rendering
  clearTimeout(resizeTimeout);
  resizeTimeout = setTimeout(() => {
    resizeCanvas();
  }, 100);
});

// ==========================================================================
// 10. Start Application Lifecycle
// ==========================================================================
initializeGrid();
requestAnimationFrame(animationLoop);
