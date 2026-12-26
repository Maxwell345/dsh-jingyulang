/**
 * 鲸鱼郎 · 鼠标视线追踪（纯函数 + 固定步长弹簧）
 * 不读取实时时钟；调用者给 dt 与指针坐标，因此同一输入序列得到同一结果。
 */
export const DEFAULT_TRACKING = Object.freeze({
  triggerRadius: 290,
  maxOffsetPx: 10,
  headRotationDeg: 3.2,
  pupilTravelRatio: 0.3,
  stiffness: 120,
  damping: 18,
})

export const PARALLAX_DEPTH = Object.freeze({
  nose: 1,
  cheek: 0.75,
  ear: 0.35,
  tail: 0.15,
})

const clamp = (value, min, max) => Math.max(min, Math.min(max, value))

/** Convert a pointer (relative to avatar canvas) to a bounded direction + strength. */
export function targetForPointer(pointer, center, params = DEFAULT_TRACKING) {
  const radius = Math.max(1, Number(params.triggerRadius) || DEFAULT_TRACKING.triggerRadius)
  if (!pointer || pointer.x == null || pointer.y == null || !center || center.x == null || center.y == null) {
    return { active: false, distance: Infinity, strength: 0, dirX: 0, dirY: 0, x: 0, y: 0 }
  }
  const px = Number(pointer?.x)
  const py = Number(pointer?.y)
  const cx = Number(center?.x)
  const cy = Number(center?.y)
  if (![px, py, cx, cy].every(Number.isFinite)) {
    return { active: false, distance: Infinity, strength: 0, dirX: 0, dirY: 0, x: 0, y: 0 }
  }
  const dx = px - cx
  const dy = py - cy
  const distance = Math.hypot(dx, dy)
  if (distance >= radius) {
    return { active: false, distance, strength: 0, dirX: 0, dirY: 0, x: 0, y: 0 }
  }
  if (distance < 0.001) {
    return { active: true, distance, strength: 0, dirX: 0, dirY: 0, x: 0, y: 0 }
  }
  const strength = 1 - distance / radius
  const dirX = dx / distance
  const dirY = dy / distance
  return { active: true, distance, strength, dirX, dirY, x: dirX * strength, y: dirY * strength }
}

/** Screen-space parallax offsets. Nose must move more than cheek, cheek more than ear. */
export function parallaxOffsets(x, y, maxOffsetPx = 10) {
  const factor = Math.max(0, Number(maxOffsetPx) || 0)
  const nx = Number(x) || 0
  const ny = Number(y) || 0
  return {
    nose: { x: nx * factor * PARALLAX_DEPTH.nose, y: ny * factor * PARALLAX_DEPTH.nose },
    cheek: { x: nx * factor * PARALLAX_DEPTH.cheek, y: ny * factor * PARALLAX_DEPTH.cheek },
    ear: { x: nx * factor * PARALLAX_DEPTH.ear, y: ny * factor * PARALLAX_DEPTH.ear },
    tail: { x: nx * factor * PARALLAX_DEPTH.tail, y: ny * factor * PARALLAX_DEPTH.tail },
  }
}

export class EyeTracker {
  constructor(options = {}) {
    this.params = { ...DEFAULT_TRACKING, ...options }
    this.stiffness = Math.max(1, Number(this.params.stiffness) || DEFAULT_TRACKING.stiffness)
    this.damping = Math.max(0, Number(this.params.damping) || DEFAULT_TRACKING.damping)
    this.maxOffsetPx = Math.max(0, Number(this.params.maxOffsetPx) || DEFAULT_TRACKING.maxOffsetPx)
    this.headRotationDeg = Number(this.params.headRotationDeg ?? DEFAULT_TRACKING.headRotationDeg)
    this.reset()
  }

  reset() {
    this.x = 0
    this.y = 0
    this.vx = 0
    this.vy = 0
    this._target = {
      active: false, distance: Infinity, strength: 0, dirX: 0, dirY: 0, x: 0, y: 0,
    }
    return this.snapshot()
  }

  /** Set a pointer in the same coordinate space as center (avatar-local CSS pixels). */
  setPointer(pointer, center) {
    this._target = targetForPointer(pointer, center, this.params)
    return this.snapshot()
  }

  /** Advance the spring by a caller-supplied dt (seconds). Sub-steps make the result deterministic. */
  step(dt = 1 / 30) {
    const total = Math.max(0, Math.min(0.25, Number(dt) || 0))
    if (!total) return this.snapshot()
    const substeps = Math.max(1, Math.ceil(total / (1 / 120)))
    const h = total / substeps
    const tx = this._target.x
    const ty = this._target.y
    for (let i = 0; i < substeps; i++) {
      const ax = this.stiffness * (tx - this.x) - this.damping * this.vx
      const ay = this.stiffness * (ty - this.y) - this.damping * this.vy
      this.vx += ax * h
      this.vy += ay * h
      this.x += this.vx * h
      this.y += this.vy * h
    }
    if (Math.abs(this.x) < 1e-7 && Math.abs(this.vx) < 1e-7) { this.x = 0; this.vx = 0 }
    if (Math.abs(this.y) < 1e-7 && Math.abs(this.vy) < 1e-7) { this.y = 0; this.vy = 0 }
    return this.snapshot()
  }

  /** Deterministic snapshot for export/preview: jump straight to the spring target. */
  settle(pointer, center) {
    this.setPointer(pointer, center)
    this.x = this._target.x
    this.y = this._target.y
    this.vx = 0
    this.vy = 0
    return this.snapshot()
  }

  snapshot() {
    const target = this._target
    return {
      x: this.x,
      y: this.y,
      vx: this.vx,
      vy: this.vy,
      inTrigger: Boolean(target.active),
      targetX: target.x,
      targetY: target.y,
      distance: target.distance,
      strength: target.strength,
      dirX: target.dirX,
      dirY: target.dirY,
      headRotationRad: this.x * this.headRotationDeg * Math.PI / 180,
      parallax: parallaxOffsets(this.x, this.y, this.maxOffsetPx),
    }
  }
}

export { clamp }
