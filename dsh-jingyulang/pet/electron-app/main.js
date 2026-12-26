const { app, BrowserWindow, ipcMain, screen } = require('electron')
const fs = require('fs')
const path = require('path')

app.commandLine.appendSwitch('disable-features', 'CalculateNativeWinOcclusion')
app.commandLine.appendSwitch('enable-transparent-visuals')

let win = null
let dragState = null
let dragTimer = null
let cursorTimer = null
let mouseThrough = null
let contentAnchor = null

function rememberContentAnchor() {
  if (!win || win.isDestroyed()) { contentAnchor = null; return }
  const b = win.getBounds()
  contentAnchor = { centerX: b.x + b.width / 2, bottom: b.y + b.height }
}

function setMouseThrough(ignore) {
  if (!win || win.isDestroyed()) return
  const next = Boolean(ignore)
  if (mouseThrough === next) return
  mouseThrough = next
  try {
    if (next) win.setIgnoreMouseEvents(true, { forward: true })
    else win.setIgnoreMouseEvents(false)
  } catch {}
}

function createWindow() {
  const url = process.env.JINGYULANG_URL || ''
  if (!url) {
    console.error('[jingyulang-shell] JINGYULANG_URL is required')
    app.quit()
    return
  }
  const width = Number(process.env.JINGYULANG_WIDTH || 380)
  const height = Number(process.env.JINGYULANG_HEIGHT || 600)
  const work = screen.getPrimaryDisplay().workArea
  const x = Number(process.env.JINGYULANG_X || (work.x + work.width - width - 40))
  const y = Number(process.env.JINGYULANG_Y || (work.y + Math.round((work.height - height) / 2)))

  win = new BrowserWindow({
    width,
    height,
    x,
    y,
    minWidth: 240,
    minHeight: 380,
    transparent: true,
    frame: false,
    resizable: false,
    movable: true,
    alwaysOnTop: true,
    skipTaskbar: true,
    hasShadow: false,
    backgroundColor: '#00000000',
    show: false,
    title: '鲸鱼郎',
    type: 'toolbar',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      backgroundThrottling: false,
      webSecurity: true,
    },
  })
  win.setMenuBarVisibility(false)
  win.setAlwaysOnTop(true, 'screen-saver')
  try { win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true }) } catch {}
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
  win.webContents.on('will-navigate', (event, next) => {
    try {
      if (new URL(next).origin !== new URL(url).origin) event.preventDefault()
    } catch { event.preventDefault() }
  })
  win.once('ready-to-show', () => {
    // Start fully click-through; the renderer enables hit testing only while
    // the cursor is over a visible character pixel or a real UI control.
    win.setIgnoreMouseEvents(true, { forward: true })
    mouseThrough = true
    win.show()
    rememberContentAnchor()
    startCursorTracking()
  })
  win.on('closed', () => {
    win = null
    mouseThrough = null
    contentAnchor = null
    dragState = null
    if (dragTimer) clearInterval(dragTimer)
    if (cursorTimer) clearInterval(cursorTimer)
    dragTimer = null
    cursorTimer = null
  })
  win.loadURL(url).catch((err) => console.error('[jingyulang-shell] load failed', err))

  win.webContents.on('did-finish-load', () => {
    console.log('[jingyulang-shell] loaded', win.getBounds())
    if (process.env.JINGYULANG_TEST_TOUCH === '1') {
      setTimeout(async () => {
        try {
          const selector = process.env.JINGYULANG_TEST_ZONE || '.hit-head'
          const out = await win.webContents.executeJavaScript(`(() => {
            const el = document.querySelector(${JSON.stringify(selector)});
            if (!el) return 'no-hit';
            const r = el.getBoundingClientRect();
            const point = { bubbles: true, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2, pointerId: 1, pointerType: 'mouse', button: 0 };
            el.dispatchEvent(new PointerEvent('pointerdown', point));
            el.dispatchEvent(new PointerEvent('pointerup', point));
            return 'dispatched ' + Math.round(r.left) + ',' + Math.round(r.top);
          })()`)
          console.log('[jingyulang-shell] touch test', out)
        } catch (err) { console.error('[jingyulang-shell] touch test failed', err) }
      }, 3000)
    }
    if (process.env.JINGYULANG_TEST_OPENCHAT === '1') {
      setTimeout(async () => {
        try {
          const out = await win.webContents.executeJavaScript(`(() => {
            const button = document.querySelector('[data-act="chat"]');
            if (!button) return 'no-chat-button';
            button.click();
            return 'chat-clicked';
          })()`)
          console.log('[jingyulang-shell] open chat', out)
        } catch (err) { console.error('[jingyulang-shell] open chat failed', err) }
      }, Number(process.env.JINGYULANG_TEST_OPENCHAT_DELAY || 3200))
    }
    if (process.env.JINGYULANG_TEST_DRAG === '1') {
      setTimeout(async () => {
        try {
          const before = win.getBounds()
          const point = await win.webContents.executeJavaScript(`(() => {
            const r = document.querySelector('.hit-head').getBoundingClientRect();
            return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2) };
          })()`)
          win.webContents.sendInputEvent({ type: 'mouseDown', x: point.x, y: point.y, button: 'left', clickCount: 1 })
          setTimeout(() => win.webContents.sendInputEvent({ type: 'mouseMove', x: point.x + 60, y: point.y + 40, button: 'left', clickCount: 0 }), 120)
          setTimeout(() => win.webContents.sendInputEvent({ type: 'mouseUp', x: point.x + 60, y: point.y + 40, button: 'left', clickCount: 1 }), 240)
          await new Promise((resolve) => setTimeout(resolve, 700))
          console.log('[jingyulang-shell] drag test', before, '=>', win.getBounds())
        } catch (err) { console.error('[jingyulang-shell] drag test failed', err) }
      }, 3000)
    }
    if (process.env.JINGYULANG_AUTOCLOSE === '1') {
      setTimeout(async () => {
        try {
          if (process.env.JINGYULANG_CAPTURE) {
            const image = await win.webContents.capturePage()
            fs.writeFileSync(process.env.JINGYULANG_CAPTURE, image.toPNG())
            console.log('[jingyulang-shell] captured', process.env.JINGYULANG_CAPTURE)
          }
          const diag = await win.webContents.executeJavaScript(`(async () => {
            const avatar = document.getElementById('avatar');
            const info = {
              title: document.title,
              avatarState: avatar && avatar.dataset.avatarState,
              avatarAction: avatar && avatar.dataset.avatarAction,
              avatarOutfit: avatar && avatar.dataset.avatarOutfit,
              cards: document.querySelectorAll('.outfit-menu [data-outfit]').length,
              bodyClass: document.body.className,
              chatOpen: document.body.classList.contains('chat-open'),
              viewport: { width: window.innerWidth, height: window.innerHeight },
              restingBadge: Boolean(document.getElementById('restingBadge')),
              text: document.body.innerText.slice(0, 300),
            };
            try { info.mouseThrough = await window.jingyulangShell?.isMouseThrough?.(); } catch {}
            return JSON.stringify(info);
          })()`)
          console.log('[jingyulang-shell] diag', diag)
        } catch (err) { console.error('[jingyulang-shell] capture failed', err) }
        app.quit()
      }, Number(process.env.JINGYULANG_AUTOCLOSE_MS || (process.env.JINGYULANG_TEST_OPENCHAT === '1' ? 6500 : 2500)))
    }
  })
}

function startCursorTracking() {
  if (cursorTimer) clearInterval(cursorTimer)
  cursorTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !win.isVisible() || win.isMinimized()) return
    try {
      const cursor = screen.getCursorScreenPoint()
      const bounds = win.getContentBounds()
      win.webContents.send('jingyulang:cursor', {
        x: cursor.x - bounds.x,
        y: cursor.y - bounds.y,
        inside: cursor.x >= bounds.x && cursor.x <= bounds.x + bounds.width && cursor.y >= bounds.y && cursor.y <= bounds.y + bounds.height,
      })
    } catch {}
  }, 33)
}

let dockOrigin
ipcMain.handle('jingyulang:set-size', (_event, size) => {
  if (!win || win.isDestroyed()) return null
  const width = Math.max(240, Math.min(1200, Math.round(Number(size?.width) || 380)))
  const height = Math.max(160, Math.min(1100, Math.round(Number(size?.height) || 600)))
  const b = win.getBounds()
  // Keep the drawer on the pet's monitor, including when the pet starts on its right edge.
  const work = screen.getDisplayMatching(b).workArea
  if (width > b.width + 100) dockOrigin = { x: b.x, y: b.y }
  const fold = width < b.width - 100
  const target = fold && dockOrigin ? dockOrigin : b
  const fitW = Math.min(width, work.width)
  const fitH = Math.min(height, work.height)
  const x = Math.min(work.x + work.width - fitW, Math.max(work.x, target.x))
  const y = Math.min(work.y + work.height - fitH, Math.max(work.y, target.y))
  win.setBounds({ x, y, width: fitW, height: fitH }, false)
  rememberContentAnchor()
  if (fold) dockOrigin = null
  return win.getBounds()
})
ipcMain.handle('jingyulang:get-bounds', () => (win && !win.isDestroyed() ? win.getBounds() : null))
ipcMain.handle('jingyulang:set-content-height', (_event, value) => {
  if (!win || win.isDestroyed() || dragState) return win && !win.isDestroyed() ? win.getBounds() : null
  const raw = Number(value?.height ?? value)
  if (!Number.isFinite(raw)) return win.getBounds()
  const b = win.getBounds()
  const work = screen.getDisplayMatching(b).workArea
  if (!contentAnchor) rememberContentAnchor()
  const anchor = contentAnchor || { centerX: b.x + b.width / 2, bottom: b.y + b.height }
  const height = Math.max(120, Math.min(work.height, Math.round(raw)))
  if (height === b.height) return b
  // Resizing to the visible pose must not make the character jump: keep the
  // bottom edge (toolbar) anchored where it was on the desktop.
  const y = Math.max(work.y, Math.min(anchor.bottom - height, work.y + work.height - height))
  win.setBounds({ x: b.x, y, width: b.width, height }, false)
  return win.getBounds()
})
ipcMain.handle('jingyulang:set-content-width', (_event, value) => {
  if (!win || win.isDestroyed() || dragState) return win && !win.isDestroyed() ? win.getBounds() : null
  const raw = Number(value?.width ?? value)
  if (!Number.isFinite(raw)) return win.getBounds()
  const b = win.getBounds()
  const work = screen.getDisplayMatching(b).workArea
  if (!contentAnchor) rememberContentAnchor()
  const anchor = contentAnchor || { centerX: b.x + b.width / 2, bottom: b.y + b.height }
  const width = Math.max(120, Math.min(work.width, Math.round(raw)))
  if (width === b.width) return b
  // Keep the character centered when the empty side margins are trimmed.
  const x = Math.max(work.x, Math.min(Math.round(anchor.centerX - width / 2), work.x + work.width - width))
  win.setBounds({ x, y: b.y, width, height: b.height }, false)
  return win.getBounds()
})
ipcMain.handle('jingyulang:get-mouse-through', () => mouseThrough)
ipcMain.on('jingyulang:mouse-through', (_event, ignore) => setMouseThrough(ignore))
ipcMain.handle('jingyulang:set-position', (_event, pos) => {
  if (!win || win.isDestroyed()) return null
  const b = win.getBounds()
  const x = Math.round(Number(pos?.x))
  const y = Math.round(Number(pos?.y))
  if (Number.isFinite(x) && Number.isFinite(y)) win.setPosition(x, y, false)
  rememberContentAnchor()
  return win.getBounds()
})

function stopDragTimer() {
  if (dragTimer) clearInterval(dragTimer)
  dragTimer = null
  dragState = null
}

// Renderer decides quick-tap (touch) versus drag. Main polls the real cursor so
// transparent windows move smoothly without one IPC round-trip per pointermove.
ipcMain.on('jingyulang:drag-start', () => {
  if (!win || win.isDestroyed()) return
  stopDragTimer()
  dragState = { cursor: screen.getCursorScreenPoint(), bounds: win.getBounds() }
  dragTimer = setInterval(() => {
    if (!win || win.isDestroyed() || !dragState) { stopDragTimer(); return }
    const cursor = screen.getCursorScreenPoint()
    const nextX = Math.round(dragState.bounds.x + cursor.x - dragState.cursor.x)
    const nextY = Math.round(dragState.bounds.y + cursor.y - dragState.cursor.y)
    const b = win.getBounds()
    if (b.width !== dragState.bounds.width || b.height !== dragState.bounds.height) {
      win.setBounds({ x: nextX, y: nextY, width: dragState.bounds.width, height: dragState.bounds.height }, false)
    } else if (nextX !== b.x || nextY !== b.y) {
      win.setPosition(nextX, nextY, false)
    }
  }, 16)
})
ipcMain.on('jingyulang:drag-end', () => {
  if (win && !win.isDestroyed() && dragState) {
    const b = win.getBounds()
    win.setBounds({ x: b.x, y: b.y, width: dragState.bounds.width, height: dragState.bounds.height }, false)
    rememberContentAnchor()
  }
  stopDragTimer()
})

ipcMain.on('jingyulang:focus', () => {
  if (!win || win.isDestroyed()) return
  try {
    if (win.isMinimized()) win.restore()
    win.show()
    win.focus()
  } catch {}
})
ipcMain.on('jingyulang:close', () => {
  if (win && !win.isDestroyed()) win.close()
  app.quit()
})

app.whenReady().then(createWindow)
app.on('window-all-closed', () => app.quit())
