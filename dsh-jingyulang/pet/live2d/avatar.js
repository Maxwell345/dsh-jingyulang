/**
 * 鲸鱼郎 · 正面分层 Canvas 2D 伪 Live2D 渲染器。
 *
 * 只使用本地透明分层 PNG。素材未入库（核心层不齐）时进入显式的「立绘待入库」状态，
 * 不加载参考图、不伪装成已完成立绘。接口：
 *   init(container, { outfit, base, fps }) / setOutfit(id) / play(action)
 *   setSpeaking(bool) / setPointer(x, y) / renderAt(t, pointer) / destroy()
 */
import { stretchSleeve, sleeveMix } from './stretch-sleeves.js?v=0.2.2'
import { EyeTracker } from './eye-tracking.js?v=0.2.0'
import { sampleMotion, ACTION_DURATIONS, ACTION_STATES } from './motion.js?v=0.2.0'

const PI = Math.PI
const OUTFIT_IDS = ['prince', 'suit', 'whiteshirt', 'bartender', 'shota', 'maleservant']
const OUTFIT_NAMES = {
  prince: '贵族王子', suit: '西装', whiteshirt: '白衬衫',
  bartender: '调酒师', shota: '蓝白校服', maleservant: '小男仆',
}
const BODY_NAMES = { chibi: '三头身 Q 版' }
const EYE_OPEN_RE = /^(eye_white|iris|pupil|highlight)_(l|r)$/

const FALLBACK_WHALE = [
  '<svg class="jl-art-whale" viewBox="0 0 120 120" aria-hidden="true">',
  '<defs><linearGradient id="jlWhaleG" x1="0" y1="0" x2="1" y2="1">',
  '<stop offset="0" stop-color="#8fd7ff"/><stop offset=".55" stop-color="#4d8fe6"/><stop offset="1" stop-color="#244a94"/>',
  '</linearGradient></defs>',
  '<circle cx="60" cy="60" r="54" fill="none" stroke="#74a9d9" stroke-opacity=".28" stroke-width="1.5"/>',
  '<circle cx="60" cy="60" r="43" fill="none" stroke="#74a9d9" stroke-opacity=".16" stroke-width="1"/>',
  '<path d="M22 66c7-19 25-30 47-28 12 1 21 7 28 16 6-1 10-4 13-9 1 9 0 16-3 22 4 2 8 6 10 11-9-3-18-3-27 1-10 11-25 17-42 15-14-2-24-11-26-28Z" fill="url(#jlWhaleG)"/>',
  '<path d="M38 72c11 8 28 10 43 3-9 11-24 15-37 11-4-3-6-8-6-14Z" fill="#d9f0ff" fill-opacity=".8"/>',
  '<circle cx="54" cy="56" r="3.1" fill="#0b1a36"/><circle cx="55.2" cy="55" r="1" fill="#fff"/>',
  '<path d="M68 67c3 3 7 4 11 3" fill="none" stroke="#173766" stroke-width="2.2" stroke-linecap="round"/>',
  '<path d="M78 37c4-4 8-5 12-4" fill="none" stroke="#8fd7ff" stroke-width="2.2" stroke-linecap="round"/>',
  '<path d="M28 40l2.4 5.2L36 47.7l-5.6 2.4L28 55.4l-2.4-5.3L20 47.7l5.6-2.5Z" fill="#aee4ff" fill-opacity=".8"/>',
  '<circle cx="92" cy="34" r="1.8" fill="#c6ebff" fill-opacity=".75"/>',
  '</svg>',
].join('')

const FALLBACK_TEMPLATE = [
  '<div class="jl-art-pending-card">',
  '  <div class="jl-art-emblem">', FALLBACK_WHALE, '</div>',
  '  <div class="jl-art-copy">',
  '    <span class="jl-art-kicker">JINGYULANG · ART PENDING</span>',
  '    <strong class="jl-art-title">鲸鱼郎 · 立绘待入库</strong>',
  '    <span class="jl-art-hint"></span>',
  '    <span class="jl-art-meta"></span>',
  '  </div>',
  '</div>',
].join('\n')

const rad = (degrees) => degrees * PI / 180
const clamp = (n, min, max) => Math.max(min, Math.min(max, n))
const encodeRel = (rel) => String(rel).split('/').map(encodeURIComponent).join('/')

function rotateAround(ctx, point, angle) {
  ctx.translate(point.x, point.y)
  ctx.rotate(angle)
  ctx.translate(-point.x, -point.y)
}

export class AvatarRenderer {
  constructor() {
    this.container = null
    this.canvas = null
    this.ctx = null
    this.fallbackEl = null
    this.rig = null
    this.images = null
    this._sleeves = new Map()
    this.outfit = 'prince'
    this.action = 'idle'
    this.speaking = false
    this.ready = Promise.resolve(false)

    this._base = '/dsh-jingyulang'
    this._fps = 30
    this._time = 0
    this._actionStartedAt = 0
    this._holdAction = false
    this._pointer = null
    this._tracker = null
    this._raf = 0
    this._lastTickAt = 0
    this._loadSerial = 0
    this._view = null
    this._dpr = 1
    this._reduced = false
    this._eyeBuffers = {}
    this._noseSprite = null
    this._listeners = []
    this._observer = null
    this._contextLost = false

    this._statsAt = 0
    this._statsFrames = 0
    this._tick = this._tick.bind(this)
  }

  init(container, opts = {}) {
    this.destroy()
    if (!container || typeof container.appendChild !== 'function') return this
    this.container = container
    this._base = String(opts.base || '/dsh-jingyulang').replace(/\/+$/, '')
    this._rigProvider = opts.rigProvider
    this._fps = opts.fps === 60 ? 60 : 30
    this._reduced = Boolean(opts.reducedMotion)
    if (!this._reduced && window.matchMedia) {
      this._motionQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
      this._reduced = Boolean(this._motionQuery.matches)
    }

    container.replaceChildren()
    container.classList.add('jl-avatar-host')
    container.dataset.avatarRenderer = 'layered-canvas2d'
    container.dataset.avatarState = 'loading'
    container.dataset.avatarOutfit = opts.outfit || 'prince'

    const canvas = document.createElement('canvas')
    canvas.className = 'jl-avatar-canvas'
    canvas.setAttribute('role', 'img')
    canvas.setAttribute('aria-label', '鲸鱼郎')
    container.appendChild(canvas)
    this.canvas = canvas
    this._fallbackEl = document.createElement('div')
    this._fallbackEl.className = 'jl-avatar-fallback'
    container.appendChild(this._fallbackEl)

    try {
      this.ctx = canvas.getContext('2d', { alpha: true, willReadFrequently: Boolean(opts.frameExport) })
    } catch { this.ctx = null }
    if (!this.ctx) {
      this._contextLost = true
      this._showFallback('error', { error: '当前环境不能创建 2D Canvas' }, opts.outfit)
      this.ready = Promise.resolve(false)
      return this
    }

    this._listen(document, 'visibilitychange', () => {
      if (document.hidden) {
        cancelAnimationFrame(this._raf); this._raf = 0
      } else if (this.rig) {
        this._lastTickAt = 0
        this._schedule()
      }
    })
    this._listen(window, 'resize', () => { this._resize() })
    this._listen(window, 'pagehide', () => this.destroy())
    this._listen(canvas, 'contextlost', (event) => { event.preventDefault?.(); this._contextLost = true; cancelAnimationFrame(this._raf); this._raf = 0 })
    this._listen(canvas, 'contextrestored', () => {
      this._contextLost = false
      if (this.rig) { this._schedule(); this._drawCanvas() }
    })
    if (this._motionQuery && this._motionQuery.addEventListener) {
      this._listen(this._motionQuery, 'change', (event) => { this._reduced = Boolean(event.matches) })
    }
    if (window.ResizeObserver) {
      this._observer = new ResizeObserver(() => this._resize())
      this._observer.observe(container)
    }
    this._resize()

    const outfit = OUTFIT_IDS.includes(opts.outfit) ? opts.outfit : 'prince'
    this.ready = this.setOutfit(outfit)
    return this
  }

  _listen(target, name, fn) {
    target.addEventListener(name, fn)
    this._listeners.push([target, name, fn])
  }

  async setOutfit(outfit) {
    if (!OUTFIT_IDS.includes(outfit) || !this.container) return false
    this.outfit = outfit
    this.container.dataset.avatarOutfit = outfit
    const serial = ++this._loadSerial
    if (!this.rig) this._showFallback('loading', {}, outfit)
    try {
      const response = this._rigProvider ? null : await fetch(`${this._base}/api/assets/rig?outfit=${encodeURIComponent(outfit)}`, {
        headers: { accept: 'application/json' },
        credentials: 'same-origin',
        cache: 'no-store',
      })
      const payload = this._rigProvider ? await this._rigProvider(outfit) : await response.json().catch(() => ({}))
      if (serial !== this._loadSerial || !this.container) return false
      if (response?.ok === false || !payload.ok || !payload.rig) {
        this._showFallback('pending', payload, outfit)
        return false
      }
      const rig = payload.rig
      this._assertRig(rig)
      const assetBase = String(payload.assetBase || `${this._base}/static/assets/`)
      const files = new Set()
      for (const layer of rig.layers) files.add(layer.src)
      for (const src of Object.values(rig.mouths || {})) files.add(src)
      for (const pose of Object.values(rig.poses || {})) {
        if (pose.mode === 'full' && pose.available) files.add(pose.src)
        if (pose.mode === 'overlay' && pose.available) for (const layer of pose.layers) files.add(layer.src)
      }
      const entries = await Promise.all([...files].map(async (rel) => {
        if (this.images?.[rel] && this.assetBase === assetBase) return [rel, this.images[rel]]
        const box = rig.sprites?.[rel]
        if (box) {
          try {
            const image = await this._loadImage(assetBase + 'sprites/' + encodeRel(rel))
            if (image.naturalWidth === box[2] && image.naturalHeight === box[3]) {
              image.layerBox = box
              return [rel, image]
            }
          } catch { /* Full-size sources also work on their own. */ }
        }
        return [rel, await this._loadImage(assetBase + encodeRel(rel))]
      }))
      if (serial !== this._loadSerial || !this.container) return false
      const images = Object.fromEntries(entries)
      this.rig = rig
      this.images = images
      this._sleeves.clear()
      this.assetBase = assetBase
      this._tracker = new EyeTracker(rig.eyeTracking || {})
      this._noseSprite = this._makeNoseSprite(images[rig.layers.find((l) => l.id === 'head_base')?.src], rig)
      this._time = 0
      this._actionStartedAt = 0
      this.action = 'idle'
      this._holdAction = false
      this._lastTickAt = 0
      this._statsAt = 0
      this._statsFrames = 0
      this._pointer = null
      this._fallbackEl.hidden = true
      this._fallbackEl.replaceChildren()
      this.canvas.style.display = 'block'
      this._setReadyAttributes()
      this._resize()
      this._schedule()
      return true
    } catch (err) {
      if (serial !== this._loadSerial || !this.container) return false
      this._showFallback('pending', { error: String(err?.message || err) }, outfit)
      return false
    }
  }

  _assertRig(rig) {
    if (rig?.body !== 'chibi' || rig.headUnits !== 3) throw new Error('角色骨架不匹配')
    if (!rig || !(rig.canvas?.width > 0) || !(rig.canvas?.height > 0)) throw new Error('rig 画布无效')
    if (!Array.isArray(rig.layers) || rig.layers.length < 30) throw new Error('rig 图层不完整')
    if (!rig.face || !Array.isArray(rig.face.headCenter) || !Array.isArray(rig.face.eyeBoxL) || !Array.isArray(rig.face.eyeBoxR)) {
      throw new Error('rig 面部锚点不完整')
    }
    if (!rig.layers.some((layer) => layer.id === 'head_base')) throw new Error('rig 缺少 head_base')
  }

  _loadImage(src) {
    return new Promise((resolve, reject) => {
      const image = new Image()
      let settled = false
      const finish = (err) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        image.onload = image.onerror = null
        if (err) { image.src = ''; reject(err) } else resolve(image)
      }
      const timer = setTimeout(() => finish(new Error(`图片加载超时：${src}`)), 12000)
      image.onload = () => finish()
      image.onerror = () => finish(new Error(`图片加载失败：${src}`))
      image.decoding = 'async'
      image.src = src
    })
  }

  _makeNoseSprite(image, rig) {
    if (!image || !rig?.face?.nose) return null
    try {
      const [nx, ny] = rig.face.nose
      const radius = Math.max(12, Number(rig.face.noseRadius) || 60)
      const pad = Math.ceil(radius * 0.28)
      const side = Math.ceil((radius + pad) * 2)
      const sprite = document.createElement('canvas')
      sprite.width = side
      sprite.height = side
      const g = sprite.getContext('2d')
      if (!g) return null
      const W = rig.canvas.width
      const H = rig.canvas.height
      const iw = image.layerBox ? W : image.naturalWidth || W
      const ih = image.layerBox ? H : image.naturalHeight || H
      g.drawImage(
        image,
        (nx - radius - pad - (image.layerBox?.[0] || 0)) * iw / W, (ny - radius - pad - (image.layerBox?.[1] || 0)) * ih / H,
        side * iw / W, side * ih / H,
        0, 0, side, side,
      )
      g.globalCompositeOperation = 'destination-in'
      const gradient = g.createRadialGradient(side / 2, side / 2, radius * 0.52, side / 2, side / 2, radius * 0.94)
      gradient.addColorStop(0, 'rgba(0,0,0,1)')
      gradient.addColorStop(0.74, 'rgba(0,0,0,.97)')
      gradient.addColorStop(1, 'rgba(0,0,0,0)')
      g.fillStyle = gradient
      g.fillRect(0, 0, side, side)
      return { canvas: sprite, pad, side, radius }
    } catch { return null }
  }

  _setReadyAttributes() {
    const rig = this.rig
    const poses = Object.entries(rig.poseSupport || {}).filter(([, ok]) => ok).map(([id]) => id)
    const name = OUTFIT_NAMES[this.outfit] || this.outfit
    this.container.dataset.avatarState = 'ready'
    this.container.dataset.avatarRenderer = 'layered-canvas2d'
    this.container.dataset.avatarView = 'front'
    this.container.dataset.avatarBody = rig.body
    this.container.dataset.avatarPoseSupport = poses.join(' ')
    this.container.dataset.avatarArtComplete = String(Boolean(rig.complete))
    this.container.dataset.avatarCapabilities = [
      'blink', 'glance', 'eye-tracking', 'head-parallax', 'breath',
      ...poses,
      ...ACTION_STATES.filter((id) => id !== 'lie_down' && id !== 'tail_wrap'),
    ].join(' ')
    this.container.dataset.avatarAction = 'idle'
    this.canvas.style.display = 'block'
    this.canvas.setAttribute('aria-label', `鲸鱼郎，${name}，${BODY_NAMES[rig.body] || rig.body}`)
  }

  _showFallback(kind, payload = {}, requestedOutfit = this.outfit) {
    cancelAnimationFrame(this._raf)
    this._raf = 0
    this.rig = null
    this.images = null
    this._sleeves.clear()
    this._tracker = null
    this._noseSprite = null
    this._holdAction = false
    if (!this.container) return
    if (this.canvas) this.canvas.style.display = 'none'
    const outfit = OUTFIT_IDS.includes(requestedOutfit) ? requestedOutfit : 'prince'
    this.container.dataset.avatarOutfit = outfit
    this.container.dataset.avatarView = 'front'
    this.container.dataset.avatarCapabilities = ''
    this.container.dataset.avatarPoseSupport = ''
    this.container.dataset.avatarArtComplete = 'false'
    this.container.dataset.avatarRenderer = 'art-pending'
    this.container.dataset.avatarState = kind === 'loading' ? 'loading' : 'art-pending'
    this.container.dataset.avatarAction = 'idle'
    if (this._fallbackEl) {
      this._fallbackEl.hidden = false
      this._fallbackEl.innerHTML = FALLBACK_TEMPLATE
      const title = this._fallbackEl.querySelector('.jl-art-title')
      const hint = this._fallbackEl.querySelector('.jl-art-hint')
      const meta = this._fallbackEl.querySelector('.jl-art-meta')
      if (title) title.textContent = kind === 'loading' ? '鲸鱼郎 · 正在读取分层素材' : '鲸鱼郎 · 立绘待入库'
      if (hint) {
        hint.textContent = kind === 'loading'
          ? '正在检查本地图层与锚点…'
          : (payload?.error && !String(payload.error).includes('素材') ? `素材读取失败：${payload.error}` : '最终分层 PNG 尚未入库。聊天、记忆与换装选择已可使用。')
      }
      if (meta) {
        const missing = Array.isArray(payload?.missing) ? payload.missing.length : Number(payload?.missingCoreCount) || 0
        meta.textContent = `${OUTFIT_NAMES[outfit]}${payload?.body ? ` · ${BODY_NAMES[payload.body] || payload.body}` : ''}${missing ? ` · 核心缺口 ${missing} 项` : ''}`
      }
    }
  }

  play(actions, options = {}) {
    let next = actions
    if (Array.isArray(next)) next = next.length ? next[next.length - 1] : 'idle'
    const normalized = this._normalizeAction(next)
    this.action = normalized
    this._holdAction = Boolean(options.hold) && normalized !== 'idle'
    this._actionStartedAt = this._time
    if (this.container) {
      this.container.dataset.avatarAction = normalized
      this.container.dataset.avatarReplay = String((Number(this.container.dataset.avatarReplay) || 0) + 1)
    }
    this._lastTickAt = 0
    this._schedule()
    return normalized
  }

  _normalizeAction(action) {
    if (typeof action !== 'string' || !ACTION_DURATIONS[action]) return 'idle'
    if (action === 'lie_down' && !this.rig?.poseSupport?.lie_down) return 'idle'
    if (action === 'tail_wrap' && !this.rig?.poseSupport?.tail_wrap) return 'idle'
    return action
  }

  setSpeaking(on) {
    this.speaking = Boolean(on)
    if (this.container) this.container.classList.toggle('jl-speaking', this.speaking)
    this._lastTickAt = 0
    this._schedule()
  }

  /** Pointer in avatar-local CSS pixels. Pass null when it leaves the window. */
  setPointer(x, y) {
    if (x === null || x === undefined || y === null || y === undefined || !Number.isFinite(Number(x)) || !Number.isFinite(Number(y))) {
      this._pointer = null
    } else {
      this._pointer = { x: Number(x), y: Number(y) }
    }
    this._schedule()
  }

  _resize() {
    if (!this.container || !this.canvas) return
    const rect = this.container.getBoundingClientRect()
    const width = Math.max(1, rect.width)
    const height = Math.max(1, rect.height)
    const dpr = Math.min(window.devicePixelRatio || 1, 2)
    this._dpr = dpr
    const cw = Math.max(1, Math.round(width * dpr))
    const ch = Math.max(1, Math.round(height * dpr))
    if (this.canvas.width !== cw || this.canvas.height !== ch) {
      this.canvas.width = cw
      this.canvas.height = ch
    }
    if (this.rig) {
      const W = this.rig.canvas.width
      const H = this.rig.canvas.height
      const padX = 6
      const padTop = 4
      const padBottom = 2
      const sc = Math.max(0.001, Math.min((width - padX * 2) / W, (height - padTop - padBottom) / H))
      this._view = {
        width, height, sc,
        ox: (width - W * sc) / 2,
        oy: height - padBottom - H * sc,
      }
    } else {
      this._view = { width, height, sc: 1, ox: 0, oy: 0 }
    }
    if (this.rig) this._drawCanvas()
  }

  _headCenterCss() {
    if (!this.rig || !this._view) return { x: 0, y: 0 }
    const [x, cy] = this.rig.face.headCenter
    const y = cy + (this.action === 'tail_wrap' ? this.rig.poses.tail_wrap.headOffsetY : 0)
    return { x: this._view.ox + x * this._view.sc, y: this._view.oy + y * this._view.sc }
  }

  _currentFps() {
    if (!this._tracker) return this._fps
    const state = this._tracker.snapshot()
    const active = Math.abs(state.x) + Math.abs(state.y) > .01 || state.inTrigger || this.action !== 'idle' || this.speaking
    if (active) return this._fps
    return Math.min(this._fps, this._reduced ? 8 : 12)
  }

  _schedule() {
    if (!this.container || !this.rig || this._contextLost || document.hidden || this._raf) return
    this._raf = requestAnimationFrame(this._tick)
  }

  _tick(now) {
    this._raf = 0
    if (!this.container || !this.rig || document.hidden || this._contextLost) return
    const fps = this._currentFps()
    const interval = 1000 / fps
    if (!this._lastTickAt || now - this._lastTickAt >= interval - 1) {
      const step = 1 / fps
      this._lastTickAt = now
      this._time += step
      this._advanceAction()
      this._stepTracker(step)
      this._drawCanvas()
      this._statsFrames++
      if (!this._statsAt) this._statsAt = now
      if (now - this._statsAt >= 1000) {
        this.container.dataset.avatarFps = String(Math.round(this._statsFrames * 1000 / (now - this._statsAt)))
        this.container.dataset.avatarFpsMode = this._tracker?.snapshot().inTrigger || this.action !== 'idle' || this.speaking ? 'active' : 'idle'
        this._statsFrames = 0
        this._statsAt = now
      }
    }
    this._schedule()
  }

  _advanceAction() {
    if (this.action === 'idle' || this._holdAction) return
    const duration = ACTION_DURATIONS[this.action]
    if (duration && this._time - this._actionStartedAt >= duration) {
      this.action = 'idle'
      if (this.container) this.container.dataset.avatarAction = 'idle'
    }
  }

  _stepTracker(dt) {
    if (!this._tracker) return
    this._tracker.setPointer(this._pointer, this._headCenterCss())
    this._tracker.step(dt)
  }

  /** Deterministic frame export: set absolute t and (optionally) pointer, snap spring to target. */
  renderAt(t, pointer = null) {
    if (!this.rig || !this.ctx) return false
    this._pointer = pointer && Number.isFinite(pointer.x) && Number.isFinite(pointer.y) ? { x: Number(pointer.x), y: Number(pointer.y) } : null
    this._time = Number.isFinite(Number(t)) ? Number(t) : 0
    this._advanceAction()
    this._tracker.settle(this._pointer, this._headCenterCss())
    this._drawCanvas()
    return true
  }

  _drawCanvas() {
    if (!this.rig || !this.ctx || !this._view) return
    try {
      this._draw()
    } catch (err) {
      this._showFallback('error', { error: String(err?.message || err) }, this.outfit)
    }
  }

  _draw() {
    const rig = this.rig
    const view = this._view
    const ctx = this.ctx
    const sc = view.sc
    const ox = view.ox
    const oy = view.oy
    const W = rig.canvas.width
    const H = rig.canvas.height
    const dpr = this._dpr
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, view.width, view.height)
    ctx.imageSmoothingEnabled = true
    ctx.imageSmoothingQuality = 'high'

    const motion = sampleMotion(this._time, {
      action: this.action,
      actionElapsed: this._holdAction ? 0 : this._time - this._actionStartedAt,
      speaking: this.speaking,
      reducedMotion: this._reduced,
    })
    const track = rig.eyeTracking || {}
    const maxOffset = Number(track.maxOffsetPx) || 10
    const headTurn = Number(track.headRotationDeg) || 3.2
    const snap = this._tracker ? this._tracker.snapshot() : { x: 0, y: 0 }
    const eye = this._reduced ? { x: snap.x * 0.25, y: snap.y * 0.25 } : { x: snap.x, y: snap.y }
    const mouthImage = rig.mouths && rig.mouths[motion.mouth] && this.images[rig.mouths[motion.mouth]]
    const headPivot = { x: ox + rig.face.pivot[0] * sc, y: oy + rig.face.pivot[1] * sc }

    const drawLayerImage = (image) => {
      if (!image) return
      const [x, y, w, h] = image.layerBox || [0, 0, W, H]
      ctx.drawImage(image, ox + x * sc, oy + y * sc, w * sc, h * sc)
    }
    // Full pose layer for lying down: no eye tracking, just a slow breath around the anchor.
    const liePose = rig.poses?.lie_down
    if (motion.pose === 'lie_down' && liePose?.available && this.images[liePose.src]) {
      ctx.save()
      const ax = ox + W * sc / 2
      const ay = oy + H * sc
      ctx.translate(ax, ay)
      ctx.scale(motion.bodyScaleX, motion.bodyScaleY)
      ctx.translate(-ax, -ay)
      drawLayerImage(this.images[liePose.src])
      ctx.restore()
      return
    }

    let layers = rig.layers
    const wrapPose = rig.poses?.tail_wrap
    let seatY = 0
    if (motion.pose === 'tail_wrap' && wrapPose?.available && wrapPose.layers.every(layer => this.images[layer.src])) {
      const [seated, ...foreground] = wrapPose.layers
      seatY = wrapPose.headOffsetY * sc
      layers = [seated, ...rig.layers.filter(l => l.attach === 'head'), ...foreground]
    } else if (motion.reach > 0) {
      // Lift behind the head, without putting sleeve seams on top of the face.
      const arms = rig.layers.filter(l => /^(arm|hand)_[lr]$/.test(l.motion))
      layers = rig.layers.filter(l => !arms.includes(l))
      layers.splice(layers.findIndex(l => l.id === 'costume_overlay'), 0, ...arms)
    }

    const point = (name) => {
      const p = rig.face[name] || [W / 2, H / 2]
      return { x: ox + p[0] * sc, y: oy + p[1] * sc }
    }
    const box = (name) => {
      const b = rig.face[name] || [0, 0, 1, 1]
      return { x: ox + b[0] * sc, y: oy + b[1] * sc, w: b[2] * sc, h: b[3] * sc }
    }
    const eyeBoxes = { l: box('eyeBoxL'), r: box('eyeBoxR') }
    const eyeTravelRatio = Number(track.pupilTravelRatio) || 0.3

    const applyBase = (layer, depthOverride = null) => {
      const ax = ox + W * sc / 2
      const ay = oy + H * sc
      ctx.translate(ax, ay)
      ctx.scale(motion.bodyScaleX, motion.bodyScaleY)
      ctx.translate(-ax, -ay)
      const depth = depthOverride === null ? Number(layer.depth) || 0 : depthOverride
      ctx.translate(eye.x * maxOffset * depth, eye.y * maxOffset * depth)
      if (layer.attach === 'head') {
        ctx.translate(headPivot.x, headPivot.y + seatY + motion.headY + motion.headDipPx)
        ctx.rotate(rad(motion.headRotDeg + eye.x * headTurn))
        ctx.translate(-headPivot.x, -headPivot.y)
      }
    }

    const fitArms = sleeveMix(rig.outfit, motion.reach)
    const applyMotion = (layer) => {
      if (motion.reach && /^(arm|hand)_[lr]$/.test(layer.motion)) {
        const left = layer.motion.endsWith('_l')
        const shoulder = point(left ? 'armL' : 'armR')
        // A slight bend at mid-lift keeps fingertips inside the canvas.
        const bend = Math.sin(PI * motion.reach)
        const lift = motion.reach
        ctx.translate(shoulder.x + (left ? 87 : -87) * lift * sc, shoulder.y + 55 * lift * sc)
        ctx.scale(1 - .16 * bend + .15 * lift, 1 + .2 * lift)
        ctx.translate(-shoulder.x, -shoulder.y)
      }
      switch (layer.motion) {
        case 'ear_l': rotateAround(ctx, point('earL'), rad(motion.earLDeg)); break
        case 'ear_r': rotateAround(ctx, point('earR'), rad(motion.earRDeg)); break
        case 'tail': rotateAround(ctx, point('tailRoot'), rad(motion.tailDeg)); break
        case 'tail_wrap':
        case 'tail_wrap_hand':
          rotateAround(ctx, point('wrapRoot'), rad(motion.tailWrapDeg))
          break
        case 'arm_l': rotateAround(ctx, point('armL'), rad(motion.armLDeg)); break
        case 'arm_r': rotateAround(ctx, point('armR'), rad(motion.armRDeg)); break
        case 'hand_l':
          rotateAround(ctx, point('armL'), rad(motion.armLDeg))
          rotateAround(ctx, point('handL'), rad(motion.handLDeg))
          ctx.translate(-14 * fitArms * sc, motion.handLY - 23 * fitArms * sc)
          break
        case 'hand_r':
          rotateAround(ctx, point('armR'), rad(motion.armRDeg))
          rotateAround(ctx, point('handR'), rad(motion.handRDeg))
          ctx.translate(18 * fitArms * sc, (motion.handRY * 1.5 - 23 * fitArms) * sc)
          break
        case 'hair': rotateAround(ctx, headPivot, rad(motion.hairDeg)); break
        case 'hair_l': rotateAround(ctx, headPivot, rad(motion.hairLDeg)); break
        case 'hair_r': rotateAround(ctx, headPivot, rad(motion.hairRDeg)); break
        default: break
      }
    }



    const open = clamp(motion.eyeOpen, 0, 1)
    const closed = 1 - open

    for (const layer of layers) {
      if (this.hiddenLayers?.has(layer.id)) continue
      const image = layer.id === 'mouth' && mouthImage ? mouthImage : this.images[layer.src]
      if (!image) continue
      ctx.save()
      applyBase(layer)
      const eyeMatch = EYE_OPEN_RE.exec(layer.id)
      if (eyeMatch) {
        // One small surface per eye. Source-atop constrains the gaze to the painted sclera.
        const side = eyeMatch[2]
        const b = eyeBoxes[side]
        if (eyeMatch[1] === 'eye_white' && open > .015) {
          const buffer = this._eyeBuffers[side] ||= document.createElement('canvas')
          const [x, y, w, h] = rig.face['eyeBox' + side.toUpperCase()]
          if (buffer.width !== w || buffer.height !== h) { buffer.width = w; buffer.height = h }
          const g = buffer.getContext('2d')
          g.clearRect(0, 0, w, h)
          if (image.layerBox) g.drawImage(image, 0, h * closed * .56, w, h * open)
          else g.drawImage(image, x, y, w, h, 0, h * closed * .56, w, h * open)
          g.globalCompositeOperation = 'source-atop'
          for (const part of ['iris', 'pupil', 'highlight']) {
            const id = part + '_' + side
            if (this.hiddenLayers?.has(id)) continue
            const piece = this.images[rig.layers.find(l => l.id === id).src]
            const [px, py, pw, ph] = piece.layerBox || [0, 0, W, H]
            g.drawImage(piece, px - x + eye.x * w * eyeTravelRatio, py - y + eye.y * h * .22, pw, ph)
          }
          g.globalCompositeOperation = 'source-over'
          ctx.drawImage(buffer, b.x, b.y, b.w, b.h)
        }
      } else if (layer.id === 'eyelid_upper_l' || layer.id === 'eyelid_upper_r' || layer.id === 'eyelid_lower_l' || layer.id === 'eyelid_lower_r') {
        const side = layer.id.endsWith('_l') ? 'l' : 'r'
        const b = eyeBoxes[side]
        const upper = layer.id.startsWith('eyelid_upper')
        ctx.translate(0, (upper ? closed * b.h * 0.56 : -closed * b.h * 0.44))
        drawLayerImage(image)
      } else {
        applyMotion(layer)
        const raised = fitArms && (layer.id === 'arm_l' || layer.id === 'arm_r')
        if (raised && !this._sleeves.has(layer.id)) {
          this._sleeves.set(layer.id, stretchSleeve(rig, layer, image))
        }
        const fitted = raised && this._sleeves.get(layer.id)
        if (fitted) {
          const p = point(layer.id === 'arm_l' ? 'armL' : 'armR')
          const { sleeve, angle, cx, top } = fitted
          fitted.project(fitArms)
          ctx.translate(p.x, p.y)
          ctx.rotate(angle)
          ctx.drawImage(sleeve, -cx * sc, -top * sc, sleeve.width * sc, sleeve.height * sc)
        } else drawLayerImage(image)
      }
      ctx.restore()

      // The nose is the nearest plane. Re-draw a feathered patch from head_base one depth
      // step further than the cheeks so nose > cheek > ear displacement is real, not just
      // a number in a diagram.
      if (layer.id === 'head_base' && this._noseSprite) {
        ctx.save()
        applyBase(layer, 1)
        const [nx, ny] = rig.face.nose
        const spr = this._noseSprite
        ctx.drawImage(
          spr.canvas,
          ox + (nx - spr.radius - spr.pad) * sc,
          oy + (ny - spr.radius - spr.pad) * sc,
          spr.side * sc, spr.side * sc,
        )
        ctx.restore()
      }
    }
  }

  _updatePointerFromEvent(event) {
    const rect = this.container?.getBoundingClientRect()
    if (!rect) return
    this.setPointer(event.clientX - rect.left, event.clientY - rect.top)
  }

  /** Bind pointermove/pointerleave on the window for browser previews. */
  attachPointerEvents(target = window) {
    const move = (event) => this._updatePointerFromEvent(event)
    const leave = () => this.setPointer(null)
    this._listen(target, 'pointermove', move)
    this._listen(document.documentElement, 'pointerleave', leave)
    this._listen(window, 'blur', leave)
  }

  getDebugState() {
    return {
      outfit: this.outfit, action: this.action, time: this._time,
      state: this.container?.dataset.avatarState || 'unmounted',
      body: this.rig?.body || null,
      viewport: this._view, tracker: this._tracker?.snapshot() || null,
      noseSprite: Boolean(this._noseSprite),
    }
  }

  destroy() {
    cancelAnimationFrame(this._raf)
    this._raf = 0
    this._loadSerial++
    if (this._observer) { try { this._observer.disconnect() } catch {} this._observer = null }
    for (const [target, name, fn] of this._listeners) {
      try { target.removeEventListener(name, fn) } catch {}
    }
    this._listeners = []
    if (this._motionQuery && this._motionQuery.removeEventListener) {
      try { this._motionQuery.removeEventListener('change', this._motionQueryListener) } catch {}
    }
    if (this.container) {
      try { this.container.replaceChildren() } catch {}
      this.container.classList.remove('jl-avatar-host', 'jl-speaking')
      for (const key of ['avatarState', 'avatarRenderer', 'avatarOutfit', 'avatarView', 'avatarCapabilities', 'avatarAction', 'avatarFps', 'avatarBody', 'avatarPoseSupport', 'avatarArtComplete', 'avatarFpsMode']) {
        delete this.container.dataset[key]
      }
    }
    this.container = null
    this.canvas = null
    this.ctx = null
    this._fallbackEl = null
    this.rig = null
    this.images = null
    this._sleeves.clear()
    this._tracker = null
    this._noseSprite = null
    this._view = null
    this._pointer = null
    this._holdAction = false
    this.ready = Promise.resolve(false)
  }
}

export default AvatarRenderer
