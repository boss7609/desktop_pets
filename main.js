
const { app, BrowserWindow, ipcMain, screen } = require('electron');
const path = require('path');

let win = null;

// 保留大視窗，讓右鍵主選單與模式子選單有足夠空間
const WIN_WIDTH = 600;
const WIN_HEIGHT = 430;

// 小豬本體尺寸
const PET_WIDTH = 116;
const PET_HEIGHT = 116;

// 小豬在透明視窗內的位置
// X：水平置中
// Y：貼近視窗底部，保留原本 6px 下方空間
const PET_OFFSET_X = (WIN_WIDTH - PET_WIDTH) / 2;
const PET_OFFSET_Y = WIN_HEIGHT - 6 - PET_HEIGHT;

let dragTimer = null;
let startCursor = null;
let startPos = null;
let currentTargetPos = null;
let lockedArea = null;

// 取得目前螢幕可用範圍
function getDisplayArea() {
  if (!win || win.isDestroyed()) {
    return screen.getPrimaryDisplay().workArea;
  }

  return screen.getDisplayMatching(win.getBounds()).workArea;
}

// 以小豬本體作為拖曳邊界，不再限制整個透明視窗
function clampToArea(x, y, area) {
  const minX = area.x - PET_OFFSET_X;
  const maxX = area.x + area.width - PET_OFFSET_X - PET_WIDTH;

  const minY = area.y - PET_OFFSET_Y;
  const maxY = area.y + area.height - PET_OFFSET_Y - PET_HEIGHT;

  return {
    x: Math.max(minX, Math.min(Math.round(x), maxX)),
    y: Math.max(minY, Math.min(Math.round(y), maxY))
  };
}

// 套用視窗位置
function applyBounds(x, y, area) {
  if (!win || win.isDestroyed()) return;

  const pos = clampToArea(x, y, area);

  win.setBounds({
    x: pos.x,
    y: pos.y,
    width: WIN_WIDTH,
    height: WIN_HEIGHT
  });

  return pos;
}

// 一般移動
function moveWindow(x, y) {
  if (!win || win.isDestroyed()) return;

  const area = getDisplayArea();
  applyBounds(x, y, area);
}

// 結束拖曳計時
function stopDragLoop() {
  if (dragTimer) {
    clearInterval(dragTimer);
    dragTimer = null;
  }

  startCursor = null;
  startPos = null;
  currentTargetPos = null;
  lockedArea = null;
}

// 建立桌寵視窗
function createWindow() {
  const area = screen.getPrimaryDisplay().workArea;

  win = new BrowserWindow({
    width: WIN_WIDTH,
    height: WIN_HEIGHT,
    useContentSize: true,

    x: Math.round(area.x + (area.width - WIN_WIDTH) / 2),
    y: Math.round(area.y + area.height - WIN_HEIGHT),

    transparent: true,
    frame: false,
    alwaysOnTop: true,
	focusable: false,
    resizable: false,
    movable: true,
    minimizable: false,
    maximizable: false,
    skipTaskbar: true,
    hasShadow: false,

    webPreferences: {
      nodeIntegration: true,
      contextIsolation: false
    }
  });

	win.loadFile(path.join(__dirname, 'index.html'));
	win.webContents.on('did-finish-load', () => {
	  win.setIgnoreMouseEvents(true, { forward: true });
	});
  win.on('blur', () => {
    stopDragLoop();
  });

  win.on('closed', () => {
    stopDragLoop();
    win = null;
  });
}

// 取得螢幕可用範圍
ipcMain.handle('get-screen-bounds', () => {
  return getDisplayArea();
});

// 取得視窗位置
ipcMain.handle('get-window-position', () => {
  return win && !win.isDestroyed()
    ? win.getPosition()
    : [0, 0];
});

// 開始拖曳
ipcMain.on('drag-start', () => {
  if (!win || win.isDestroyed()) return;

  stopDragLoop();

  startCursor = screen.getCursorScreenPoint();

  const [wx, wy] = win.getPosition();

  startPos = {
    x: wx,
    y: wy
  };

  currentTargetPos = {
    x: wx,
    y: wy
  };

  lockedArea = screen.getDisplayMatching(
    win.getBounds()
  ).workArea;

  applyBounds(wx, wy, lockedArea);

  dragTimer = setInterval(() => {
    if (
      !win ||
      win.isDestroyed() ||
      !startCursor ||
      !startPos ||
      !lockedArea
    ) {
      stopDragLoop();
      return;
    }

    const curCursor = screen.getCursorScreenPoint();

    const dx = curCursor.x - startCursor.x;
    const dy = curCursor.y - startCursor.y;

    const next = clampToArea(
      startPos.x + dx,
      startPos.y + dy,
      lockedArea
    );

    if (
      next.x === currentTargetPos.x &&
      next.y === currentTargetPos.y
    ) {
      return;
    }

    currentTargetPos = next;

    applyBounds(
      next.x,
      next.y,
      lockedArea
    );

  }, 16);
});

// 結束拖曳
ipcMain.on('drag-end', () => {
  stopDragLoop();
});

// 設定視窗位置
ipcMain.on('set-window-position', (event, { x, y }) => {
  if (dragTimer) return;

  moveWindow(x, y);
});
ipcMain.on('set-mouse-ignore', (event, ignore) => {
  if (!win || win.isDestroyed()) return;

  win.setIgnoreMouseEvents(ignore, {
    forward: true
  });
});
// 關閉程式
ipcMain.on('close-app', () => {
  stopDragLoop();
  app.quit();
});

// 啟動程式
app.whenReady().then(() => {

  screen.on('display-metrics-changed', () => {
    if (!win || win.isDestroyed()) return;

    const [x, y] = win.getPosition();

    moveWindow(x, y);
  });

  createWindow();
});

app.on('window-all-closed', () => {
  stopDragLoop();

  if (process.platform !== 'darwin') {
    app.quit();
  }
});
