const params = new URLSearchParams(location.search)
const shell = window.jingyulangShell || null
if (shell?.isElectron || params.get('shell') === 'electron') document.body.classList.add('electron')
else if (params.get('chroma') === '1') document.body.classList.add('chroma')

const $ = (selector) => document.querySelector(selector)
const avatarEl = $('#avatar')
const bubble = $('#bubble')
const toast = $('#toast')
const outfitMenu = $('#outfitMenu')
const actionMenu = $('#actionMenu')
const toolbar = $('#toolbar')
const petRoot = $('#petRoot')
const petColumn = $('#petColumn')
const chatDock = $('#chatDock')
const chatFrame = $('#chatFrame')
const contextMenu = $('#contextMenu')
const hitLayer = $('#hitLayer')
const particles = $('#particles')
const restButton = $('#restButton')
const menuRest = $('#menuRest')

let avatar = null
let state = null
let assets = null
let bubbleTimer = null
let toastTimer = null
let lastZone = ''
let rapid = 0
let rapidAt = 0
let unsubscribeCursor = null
let menuSignature = ''
let mouseThrough = null
let windowBusy = false
let fitTimer = 0

async function api(path, body) {
  const res = await fetch(`/dsh-jingyulang/api${path}`, {
    method: body === undefined ? 'GET' : 'POST',
    headers: body === undefined
      ? { accept: 'application/json' }
      : { 'content-type': 'application/json', accept: 'application/json' },
    credentials: 'same-origin',
    body: body === undefined ? undefined : JSON.stringify(body),
  })
  const data = await res.json().catch(() => ({}))
  if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
  return data
}

function petScale() {
  const n = Number(state?.scale)
  return Number.isFinite(n) && n > 0 ? Math.min(1.8, Math.max(0.6, n)) : 1
}

function collapsedSize() {
  const s = petScale()
  return { width: Math.round(380 * s), height: Math.round(600 * s) }
}

function expandedSize() {
  const s = petScale()
  const base = collapsedSize()
  return {
    width: Math.min(1200, Math.round(380 * s + 460)),
    height: Math.min(1100, base.height),
  }
}

function showToast(message, type = '') {
  if (!message) return
  toast.hidden = false
  toast.className = `toast ${type}`.trim()
  toast.textContent = message
  clearTimeout(toastTimer)
  toastTimer = setTimeout(() => { toast.hidden = true; queueFit() }, 3200)
  queueFit()
}

function showBubble(message, actions = []) {
  if (!message) return
  bubble.hidden = false
  bubble.textContent = message
  bubble.style.animation = 'none'
  void bubble.offsetWidth
  bubble.style.animation = ''
  clearTimeout(bubbleTimer)
  bubbleTimer = setTimeout(() => { bubble.hidden = true; queueFit() }, Number(state?.speechMs) || 9000)
  play(actions)
  queueFit()
}

function play(actions) {
  if (!avatar) return
  const list = (Array.isArray(actions) ? actions : [actions]).filter(Boolean)
  if (!list.length) return
  if (state?.asleep) avatar.play('lie_down', { hold: true })
  else avatar.play(list[0])
}

async function refreshState({ initial = false } = {}) {
  const r = await api('/pet/state')
  await applyState(r.state, r.assets, { syncOutfit: true })
  if (initial) syncAvatarDom()
  return r
}

async function applyState(nextState, nextAssets = assets, { syncOutfit = false } = {}) {
  const wasAsleep = Boolean(state?.asleep)
  const previousScale = petScale()
  if (nextState) state = nextState
  if (nextAssets) assets = nextAssets
  if (state) {
    document.documentElement.style.setProperty('--pet-scale', String(petScale()))
    restButton.title = state.asleep ? '唤醒鲸鱼郎' : '让他休息'
    menuRest.textContent = state.asleep ? '唤醒' : '让他休息'
    if (syncOutfit && avatar && state.outfit && avatar.outfit !== state.outfit) {
      await avatar.setOutfit(state.outfit)
      syncAvatarDom()
    }
    if (avatar && wasAsleep && !state.asleep) avatar.play('idle')
    if (avatar && !wasAsleep && state.asleep) avatar.play('lie_down', { hold: true })
  }
  if (state && document.body.classList.contains('chat-open') && !windowBusy && Math.abs(petScale() - previousScale) > 0.0001) {
    windowBusy = true
    try { await resizeWindow(expandedSize()) } catch {} finally { windowBusy = false }
  }
  updateOutfitMenu()
  updateActionMenu()
  queueFit()
}

function syncAvatarDom() {
  const ready = avatarEl.dataset.avatarState === 'ready'
  hitLayer.hidden = !ready
  petColumn.classList.toggle('has-rig', ready)
  if (avatar && state?.asleep && ready) avatar.play('lie_down', { hold: true })
  queueFit()
}

function updateActionMenu() {
  if (!actionMenu) return
  for (const button of actionMenu.querySelectorAll('[data-action]')) {
    button.disabled = Boolean(state?.asleep)
    button.title = state?.asleep ? '先唤醒鲸鱼郎' : button.textContent
  }
}

function playPose(action) {
  if (!avatar) return
  if (state?.asleep) { showToast('他正在休息，先唤醒他再试。', ''); return }
  avatar.play(action)
}

function setMouseThrough(ignore) {
  if (typeof shell?.setMouseThrough !== 'function') return
  const next = Boolean(ignore)
  if (mouseThrough === next) return
  mouseThrough = next
  petRoot.dataset.mouseThrough = next ? '1' : '0'
  try { shell.setMouseThrough(next) } catch {}
}

function cursorHitsCharacter(clientX, clientY) {
  if (!avatar?.ctx || !avatar.canvas || avatarEl.dataset.avatarState !== 'ready') return false
  const rect = avatar.canvas.getBoundingClientRect()
  if (clientX < rect.left || clientX >= rect.right || clientY < rect.top || clientY >= rect.bottom) return false
  const px = Math.floor((clientX - rect.left) * avatar.canvas.width / rect.width)
  const py = Math.floor((clientY - rect.top) * avatar.canvas.height / rect.height)
  if (px < 0 || py < 0 || px >= avatar.canvas.width || py >= avatar.canvas.height) return false
  try { return avatar.ctx.getImageData(px, py, 1, 1).data[3] > 8 } catch { return false }
}

function isPointerInteractive(clientX, clientY) {
  if (gesture) return true
  if (!outfitMenu.hidden || !actionMenu.hidden || !contextMenu.hidden) return true
  const el = document.elementFromPoint(clientX, clientY)
  if (el?.closest('.tool, .grip-brand, .outfit-menu, .action-menu, .context-menu, .chat-dock')) return true
  return cursorHitsCharacter(clientX, clientY)
}

function updateMouseThrough(clientX = null, clientY = null) {
  if (typeof shell?.setMouseThrough !== 'function') return
  if (gesture) { setMouseThrough(false); return }
  const valid = clientX !== null && clientY !== null
    && Number.isFinite(Number(clientX)) && Number.isFinite(Number(clientY))
  setMouseThrough(!(valid && isPointerInteractive(Number(clientX), Number(clientY))))
}

function visibleCharacterBounds() {
  if (!avatar?.ctx || !avatar.canvas || avatarEl.dataset.avatarState !== 'ready') return null
  const rect = avatar.canvas.getBoundingClientRect()
  if (!(rect.width > 0 && rect.height > 0)) return null
  const w = avatar.canvas.width
  const h = avatar.canvas.height
  let data
  try { data = avatar.ctx.getImageData(0, 0, w, h).data } catch { return null }
  let minX = w
  let maxX = -1
  let minY = h
  let maxY = -1
  for (let y = 0; y < h; y += 2) {
    const row = y * w * 4
    for (let x = 0; x < w; x += 2) {
      if (data[row + x * 4 + 3] > 16) {
        if (x < minX) minX = x
        if (x > maxX) maxX = x
        if (y < minY) minY = y
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  return {
    top: rect.top + minY * rect.height / h,
    bottom: rect.top + (maxY + 1) * rect.height / h,
    left: rect.left + minX * rect.width / w,
    right: rect.left + (maxX + 1) * rect.width / w,
  }
}

function visibleOverlayRects() {
  const rects = []
  for (const el of [bubble, outfitMenu, actionMenu, toast]) {
    if (!el || el.hidden) continue
    const rect = el.getBoundingClientRect()
    if (rect.width > 1 && rect.height > 1) rects.push(rect)
  }
  return rects
}

function desiredWindowSize() {
  const full = collapsedSize()
  if (document.body.classList.contains('chat-open')) return full
  const box = visibleCharacterBounds()
  if (!box) return full
  let top = box.top
  const center = window.innerWidth / 2
  let half = Math.max(center - box.left, box.right - center)
  const overlays = visibleOverlayRects()
  for (const rect of overlays) {
    top = Math.min(top, rect.top)
    half = Math.max(half, center - rect.left, rect.right - center)
  }
  // The toolbar keeps its own compact width even when the character lies down.
  for (const button of toolbar.querySelectorAll('.tool')) {
    const rect = button.getBoundingClientRect()
    if (rect.width > 1) half = Math.max(half, center - rect.left, rect.right - center)
  }
  const rawHeight = Math.max(160, Math.min(full.height, Math.ceil(window.innerHeight - top + 8)))
  const rawWidth = Math.max(120, Math.min(full.width, Math.ceil(half * 2 + 18)))
  // Even dimensions keep the anchored edges on whole pixels while breathing.
  return {
    height: Math.min(full.height, Math.round(rawHeight / 2) * 2),
    width: Math.min(full.width, Math.round(rawWidth / 2) * 2),
  }
}

async function fitWindow() {
  if (windowBusy || gesture || !state || document.body.classList.contains('chat-open')) return
  // A fixed-position context menu must not move under the cursor while it is open.
  if (!contextMenu.hidden) return
  const target = desiredWindowSize()
  if (typeof shell?.setContentHeight === 'function' && Math.abs(Math.round(window.innerHeight) - target.height) > 6) {
    try { await shell.setContentHeight(target.height) } catch {}
  }
  if (typeof shell?.setContentWidth === 'function' && Math.abs(Math.round(window.innerWidth) - target.width) > 6) {
    try { await shell.setContentWidth(target.width) } catch {}
  }
}

function queueFit() {
  if (typeof shell?.setContentHeight !== 'function' && typeof shell?.setContentWidth !== 'function') return
  clearTimeout(fitTimer)
  fitTimer = setTimeout(() => {
    fitTimer = 0
    fitWindow().catch(() => {})
  }, 60)
}

function outfitMeta() {
  if (Array.isArray(state?.outfitMeta) && state.outfitMeta.length) return state.outfitMeta
  return [
    { id: 'prince', name: '贵族王子', body: 'chibi' },
    { id: 'suit', name: '西装', body: 'chibi' },
    { id: 'whiteshirt', name: '白衬衫', body: 'chibi' },
    { id: 'bartender', name: '调酒师', body: 'chibi' },
    { id: 'shota', name: '蓝白校服', body: 'chibi' },
    { id: 'maleservant', name: '小男仆', body: 'chibi' },
  ]
}

function updateOutfitMenu() {
  const items = outfitMeta()
  const assetById = new Map((assets?.costumes || []).map((item) => [item.id, item]))
  const signature = JSON.stringify([state?.outfit, assets?.costumes || [], assets?.anyCoreReady])
  if (signature === menuSignature && outfitMenu.childElementCount) return
  menuSignature = signature
  outfitMenu.replaceChildren()
  for (const item of items) {
    const info = assetById.get(item.id)
    const button = document.createElement('button')
    button.type = 'button'
    button.className = 'outfit-item'
    button.dataset.outfit = item.id
    button.setAttribute('role', 'menuitemradio')
    button.setAttribute('aria-checked', String(state?.outfit === item.id))
    const text = document.createElement('span')
    text.className = 'outfit-text'
    const name = document.createElement('span')
    name.className = 'outfit-name'
    name.textContent = item.name
    const sub = document.createElement('span')
    sub.className = 'outfit-sub'
    const bodyLabel = '三头身 Q 版'
    const artLabel = info?.coreReady ? (info.complete ? ' · 分层齐备' : ' · 待补姿势层') : ' · 立绘待入库'
    sub.textContent = bodyLabel + artLabel
    text.append(name, sub)
    const dot = document.createElement('span')
    dot.className = `outfit-state${info?.complete ? ' complete' : info?.coreReady ? ' ready' : ''}`
    dot.title = info?.complete ? '分层素材齐备' : info?.coreReady ? '核心分层可用' : '等待最终分层 PNG'
    button.append(text, dot)
    outfitMenu.appendChild(button)
  }
}

function spawnRipple(clientX, clientY) {
  const rect = avatarEl.getBoundingClientRect()
  const ripple = document.createElement('span')
  ripple.className = 'pet-ripple'
  ripple.style.left = `${clientX - rect.left}px`
  ripple.style.top = `${clientY - rect.top}px`
  particles.appendChild(ripple)
  setTimeout(() => ripple.remove(), 760)
}

async function touch(zone) {
  const now = Date.now()
  if (zone === lastZone && now - rapidAt < 700) rapid++
  else rapid = 1
  lastZone = zone
  rapidAt = now
  try {
    const r = await api('/pet/touch', { zone, n: rapid })
    if (r.state) await applyState(r.state)
    if (r.text) showBubble(r.text, r.actions || [])
  } catch (err) {
    showToast(`没碰到：${err.message}`, 'err')
  }
}

const DRAG_THRESHOLD = 6
const HOLD_TO_DRAG_MS = 260
let gesture = null

function beginDrag() {
  if (!gesture || gesture.dragging) return
  gesture.dragging = true
  clearTimeout(gesture.holdTimer)
  if (shell?.beginDrag) shell.beginDrag()
}

function finishGesture() {
  if (!gesture) return
  const g = gesture
  gesture = null
  clearTimeout(g.holdTimer)
  try { petColumn.releasePointerCapture?.(g.pointerId) } catch {}
  if (g.dragging && shell?.endDrag) shell.endDrag()
}

petColumn.addEventListener('pointerdown', (event) => {
  if (event.button !== 0) return
  if (event.target.closest('.toolbar, .outfit-menu, .action-menu, .context-menu, .chat-dock, a, input, textarea, iframe')) return
  if (event.target.closest('button') && !event.target.closest('.hit')) return
  if (gesture) finishGesture()
  const zone = event.target.closest('.hit')?.dataset.zone || ''
  gesture = {
    pointerId: event.pointerId,
    startX: event.clientX,
    startY: event.clientY,
    zone,
    dragging: false,
    startedAt: Date.now(),
    holdTimer: null,
  }
  try { petColumn.setPointerCapture?.(event.pointerId) } catch {}
  gesture.holdTimer = setTimeout(() => { if (gesture) beginDrag() }, HOLD_TO_DRAG_MS)
})

petColumn.addEventListener('pointermove', (event) => {
  if (!gesture || event.pointerId !== gesture.pointerId) return
  const dx = event.clientX - gesture.startX
  const dy = event.clientY - gesture.startY
  if (!gesture.dragging && Math.hypot(dx, dy) > DRAG_THRESHOLD) beginDrag()
  if (gesture.dragging) event.preventDefault()
})

petColumn.addEventListener('pointerup', (event) => {
  if (!gesture || event.pointerId !== gesture.pointerId) return
  const g = gesture
  const quick = Date.now() - g.startedAt < 700
  finishGesture()
  if (!g.dragging && g.zone && quick) {
    spawnRipple(event.clientX, event.clientY)
    touch(g.zone)
  }
})

petColumn.addEventListener('pointercancel', finishGesture)
petColumn.addEventListener('lostpointercapture', finishGesture)
window.addEventListener('pointerup', () => { if (gesture?.dragging) finishGesture() })

async function resizeWindow(size) {
  if (shell?.setSize) { try { await shell.setSize(size.width, size.height) } catch {} }
  else { try { window.resizeTo(size.width, size.height) } catch {} }
}

async function setChatState(open) {
  try { await api('/pet/chat-state', { open: Boolean(open) }) } catch {}
}

async function openChatPanel() {
  if (shell?.focus) shell.focus()
  else { try { window.focus() } catch {} }
  if (document.body.classList.contains('chat-open')) return
  windowBusy = true
  try {
    // A compact sleeping-pet window has to grow upward before the drawer opens,
    // otherwise expanding only the width would move the character's bottom edge.
    if (typeof shell?.setContentWidth === 'function') {
      try { await shell.setContentWidth(collapsedSize().width) } catch {}
    }
    if (typeof shell?.setContentHeight === 'function') {
      try { await shell.setContentHeight(collapsedSize().height) } catch {}
    }
    document.body.classList.add('chat-open')
    chatDock.hidden = false
    chatFrame.src = `/dsh-jingyulang/chat?panel=1&v=${Date.now()}`
    await resizeWindow(expandedSize())
    await setChatState(true)
  } finally {
    windowBusy = false
    queueFit()
  }
}

async function foldChatPanel({ summarize = true } = {}) {
  if (!document.body.classList.contains('chat-open')) return
  windowBusy = true
  try {
    if (summarize) {
      try { await api('/chat/close', {}) } catch {}
    }
    document.body.classList.remove('chat-open')
    chatDock.hidden = true
    chatFrame.src = 'about:blank'
    await resizeWindow(collapsedSize())
    await setChatState(false)
  } finally {
    windowBusy = false
    queueFit()
  }
}

async function closePet() {
  await foldChatPanel({ summarize: true })
  try {
    if (shell?.close) shell.close()
    else {
      await fetch('/dsh-jingyulang/api/pet/close', {
        method: 'POST', credentials: 'same-origin',
        headers: { 'content-type': 'application/json' }, body: '{}',
      })
      window.close()
    }
  } catch {}
}

async function toggleRest() {
  if (!state) return
  restButton.disabled = true
  try {
    const wasAsleep = Boolean(state.asleep)
    await api(wasAsleep ? '/wake' : '/sleep', {})
    await refreshState()
    showToast(wasAsleep ? '他醒了。' : '他先休息了，记忆会慢慢整理。', 'ok')
  } catch (err) {
    showToast(err.message, 'err')
  } finally {
    restButton.disabled = false
  }
}

toolbar.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-act]')
  if (!button) return
  const act = button.dataset.act
  if (act === 'chat') {
    if (document.body.classList.contains('chat-open')) await foldChatPanel({ summarize: true })
    else await openChatPanel()
  } else if (act === 'outfit') {
    outfitMenu.hidden = !outfitMenu.hidden
    actionMenu.hidden = true
    if (!outfitMenu.hidden) updateOutfitMenu()
  } else if (act === 'actions') {
    actionMenu.hidden = !actionMenu.hidden
    outfitMenu.hidden = true
    if (!actionMenu.hidden) updateActionMenu()
  } else if (act === 'rest') {
    await toggleRest()
  } else if (act === 'close') {
    await closePet()
  }
  queueFit()
})

actionMenu.addEventListener('click', (event) => {
  const button = event.target.closest('[data-action]')
  if (!button) return
  actionMenu.hidden = true
  playPose(button.dataset.action)
  queueFit()
})

outfitMenu.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-outfit]')
  if (!button) return
  const outfit = button.dataset.outfit
  button.disabled = true
  try {
    const r = await api('/pet/outfit', { outfit })
    await applyState(r.state)
    outfitMenu.hidden = true
    const ok = avatar ? await avatar.setOutfit(outfit) : false
    syncAvatarDom()
    const name = outfitMeta().find((item) => item.id === outfit)?.name || outfit
    showToast(ok ? `换成「${name}」了。` : `已选择「${name}」。最终分层素材待入库，当前保持待入库状态。`, ok ? 'ok' : '')
  } catch (err) {
    showToast(err.message, 'err')
  } finally {
    button.disabled = false
    queueFit()
  }
})

document.addEventListener('click', (event) => {
  if (!outfitMenu.hidden && !event.target.closest('#outfitMenu') && !event.target.closest('[data-act="outfit"]')) outfitMenu.hidden = true
  if (!actionMenu.hidden && !event.target.closest('#actionMenu') && !event.target.closest('[data-act="actions"]')) actionMenu.hidden = true
  if (!contextMenu.hidden && !event.target.closest('#contextMenu')) contextMenu.hidden = true
  queueFit()
})

petRoot.addEventListener('contextmenu', (event) => {
  if (event.target.closest('#chatDock') || event.target.closest('#contextMenu')) return
  if (event.target.closest('.toolbar, .outfit-menu, .action-menu')) return
  event.preventDefault()
  contextMenu.hidden = false
  const x = Math.min(event.clientX, window.innerWidth - contextMenu.offsetWidth - 8)
  const y = Math.min(event.clientY, window.innerHeight - contextMenu.offsetHeight - 8)
  contextMenu.style.left = `${Math.max(8, x)}px`
  contextMenu.style.top = `${Math.max(8, y)}px`
})

contextMenu.addEventListener('click', async (event) => {
  const button = event.target.closest('[data-menu]')
  if (!button) return
  contextMenu.hidden = true
  const act = button.dataset.menu
  if (act === 'chat') await openChatPanel()
  else if (act === 'outfit') { outfitMenu.hidden = false; updateOutfitMenu() }
  else if (act === 'lie_down' || act === 'tail_wrap' || act === 'stretch') playPose(act)
  else if (act === 'rest') await toggleRest()
  else if (act === 'close') await closePet()
  queueFit()
})

window.addEventListener('message', async (event) => {
  if (event.origin !== location.origin) return
  if (event.data?.type === 'jingyulang:fold-chat') await foldChatPanel({ summarize: true })
  if (event.data?.type === 'jingyulang:speaking') avatar?.setSpeaking(Boolean(event.data.speaking))
})

window.addEventListener('beforeunload', () => {
  if (document.body.classList.contains('chat-open')) {
    try { navigator.sendBeacon('/dsh-jingyulang/api/chat/close', new Blob(['{}'], { type: 'application/json' })) } catch {}
  }
})

function connectEvents() {
  try {
    const source = new EventSource('/dsh-jingyulang/api/pet/events')
    source.onmessage = async (event) => {
      try {
        const data = JSON.parse(event.data)
        if (data.type === 'say') showBubble(data.text, data.actions)
        else if (data.type === 'play' && data.action) { if (!state?.asleep) { avatar?.play(data.action); queueFit() } }
        else if (data.type === 'open-chat') await openChatPanel()
        else if (data.type === 'close-chat') await foldChatPanel({ summarize: false })
        else if (data.type === 'state' && data.state) await applyState(data.state, data.assets, { syncOutfit: true })
      } catch {}
    }
    source.onerror = () => { /* EventSource reconnects automatically */ }
  } catch {}
}

if (typeof shell?.setMouseThrough === 'function') {
  window.addEventListener('pointermove', (event) => updateMouseThrough(event.clientX, event.clientY), { capture: true, passive: true })
  window.addEventListener('pointerleave', () => updateMouseThrough(null, null))
}

async function bootAvatar() {
  try {
    const module = await import('/dsh-jingyulang/static/live2d/avatar.js?v=0.2.2')
    avatar = new module.AvatarRenderer()
  } catch (err) {
    avatarEl.innerHTML = '<div class="jl-art-pending-card"><strong class="jl-art-title">鲸鱼郎 · 渲染模块未加载</strong><span class="jl-art-hint">请刷新窗口，或检查插件静态资源路由。</span></div>'
    avatarEl.dataset.avatarState = 'error'
    return
  }
  avatar.init(avatarEl, { outfit: state?.outfit || 'prince', fps: state?.fps || 30 })
  avatar.attachPointerEvents(window)
  if (typeof shell?.onCursor === 'function') {
    unsubscribeCursor = shell.onCursor((point) => {
      const valid = point && Number.isFinite(Number(point.x)) && Number.isFinite(Number(point.y))
      updateMouseThrough(valid ? Number(point.x) : null, valid ? Number(point.y) : null)
      if (!avatar) return
      if (!valid) { avatar.setPointer(null); return }
      const rect = avatarEl.getBoundingClientRect()
      avatar.setPointer(Number(point.x) - rect.left, Number(point.y) - rect.top)
    })
  }
  await avatar.ready
  syncAvatarDom()
}

await refreshState({ initial: true }).catch((err) => showToast(`读取状态失败：${err.message}`, 'err'))
await bootAvatar()
connectEvents()
if (params.get('openChat') === '1') await openChatPanel()
setInterval(() => { refreshState().catch(() => {}) }, 10000)
// Only resizing on action boundaries avoids chasing every breathing frame.
let lastAvatarAction = null
setInterval(() => {
  const action = avatar?.action || null
  if (action === lastAvatarAction) return
  lastAvatarAction = action
  queueFit()
  setTimeout(queueFit, 320)
  setTimeout(queueFit, 1000)
}, 180)
