/**
 * 鲸鱼郎 · 纯时间函数动作采样。
 * 每一帧只由 t、动作起始时间、说话状态、reducedMotion 决定，不读取系统时钟。
 * 动作集合按 HANDOFF.md：仅正面、无爬墙、无转圈、无 12 帧旋转。
 */
export const ACTION_DURATIONS = Object.freeze({
  surprised: 0.9,
  shy: 2.2,
  lie_down: 6.0,
  tail_wrap: 4.0,
  stretch: 3.6,
  pet_head: 1.6,
  pet_ear: 1.1,
  pet_hand: 1.8,
  pet_tail: 1.6,
})

export const ACTION_STATES = Object.freeze(Object.keys(ACTION_DURATIONS))
export const VISUAL_STATES = Object.freeze(['idle_breathe', 'blink', 'glance', ...ACTION_STATES])
export const FORBIDDEN_ACTIONS = Object.freeze(['spin', 'climb-left', 'climb-right', 'climb', 'turnaround', 'turnaround_12', 'back_view', '3d'])

const PI = Math.PI

export function clamp01(value) {
  return Math.max(0, Math.min(1, Number(value) || 0))
}

function smooth(from, to, u) {
  const v = clamp01((u - from) / (to - from))
  return v * v * (3 - 2 * v)
}

/** Deterministic blink (open=1, closed=0) with two uneven blinks per 4.8s cycle. */
export function blinkOpenAt(t) {
  const cycle = 4.8
  const phase = ((Number(t) || 0) % cycle + cycle) % cycle
  const pulse = (center, duration) => Math.max(0, 1 - Math.abs(phase - center) / (duration / 2))
  const blink = Math.max(pulse(1.18, 0.16), pulse(4.12, 0.15) * 0.94)
  return 1 - clamp01(blink)
}

/**
 * @param {number} t absolute animation time in seconds
 * @param {{action?: string, actionElapsed?: number, speaking?: boolean, reducedMotion?: boolean}} options
 */
export function sampleMotion(t, options = {}) {
  const time = Number.isFinite(Number(t)) ? Number(t) : 0
  const rawAction = typeof options.action === 'string' ? options.action : 'idle'
  const requested = ACTION_DURATIONS[rawAction] ? rawAction : 'idle'
  const elapsed = Math.max(0, Number(options.actionElapsed) || 0)
  const duration = ACTION_DURATIONS[requested] || 0
  const active = requested !== 'idle' && elapsed < duration
  const action = active ? requested : 'idle'
  const u = active ? clamp01(elapsed / duration) : 0
  const amount = options.reducedMotion ? 0.22 : 1

  const breath = Math.sin(time * 2.1)
  const base = {
    time, action, progress: u, duration: active ? duration : 0, active,
    breath,
    bodyScaleX: 1 - breath * 0.002 * amount,
    bodyScaleY: 1 + breath * 0.005 * amount,
    headY: Math.sin(time * 2.1 + 0.25) * 1.3 * amount,
    headDipPx: 0,
    headRotDeg: Math.sin(time * 0.9 + 0.1) * 0.3 * amount,
    earLDeg: Math.sin(time * 1.8 + 0.8) * 0.8 * amount,
    earRDeg: -Math.sin(time * 1.8 + 1.05) * 0.65 * amount,
    tailDeg: Math.sin(time * 2.15 + 0.4) * 2.2 * amount,
    armLDeg: Math.sin(time * 1.5 + 0.4) * 0.45 * amount,
    armRDeg: -Math.sin(time * 1.5 + 0.8) * 0.45 * amount,
    handLDeg: Math.sin(time * 1.25 + 0.6) * 0.5 * amount,
    handRDeg: -Math.sin(time * 1.25 + 0.9) * 0.5 * amount,
    handLY: 0,
    handRY: 0,
    hairDeg: Math.sin(time * 1.35 + 0.4) * 0.35 * amount,
    hairLDeg: Math.sin(time * 1.5 + 0.3) * 0.5 * amount,
    hairRDeg: -Math.sin(time * 1.5 + 0.6) * 0.45 * amount,
    tailWrapDeg: 0,
    reach: 0,
    blush: 0,
    mouth: 'neutral',
    pose: null,
    eyeOpen: blinkOpenAt(time),
    eyeOpenMultiplier: 1,
    speaking: Boolean(options.speaking),
    reducedMotion: Boolean(options.reducedMotion),
  }

  const add = (key, value) => { base[key] += value * amount }

  if (base.speaking && base.mouth === 'neutral') {
    base.mouth = Math.sin(time * PI * 2 * 4.2) > -0.15 ? 'open' : 'small'
  }

  if (!active) return base

  const swell = Math.sin(PI * clamp01(u))
  const damped = (cycles) => Math.sin(u * PI * cycles) * (1 - u * 0.72)

  switch (action) {
    case 'surprised': {
      add('headY', -3.2 * swell)
      add('headDipPx', -2.2 * swell)
      add('headRotDeg', -1.4 * swell)
      add('earLDeg', 7.5 * swell)
      add('earRDeg', -7.5 * swell)
      add('tailDeg', 11 * damped(2))
      add('bodyScaleY', 0.006 * swell)
      add('armLDeg', -4.5 * swell)
      add('armRDeg', 4.5 * swell)
      add('hairDeg', -1.5 * swell)
      base.mouth = 'surprised'
      base.eyeOpen = 1
      break
    }
    case 'shy': {
      add('headDipPx', 5.5 * swell)
      add('headRotDeg', 2.2 * swell)
      add('earLDeg', -8.5 * swell)
      add('earRDeg', 8.5 * swell)
      add('tailDeg', -13 * swell)
      add('armLDeg', 3.2 * swell)
      add('armRDeg', -3.2 * swell)
      add('bodyScaleY', -0.012 * swell)
      add('bodyScaleX', 0.008 * swell)
      base.blush = 0.95 * swell
      base.eyeOpenMultiplier *= 0.88
      base.mouth = swell > 0.22 ? 'small' : 'neutral'
      break
    }
    case 'lie_down': {
      base.pose = 'lie_down'
      base.eyeOpen = 0
      base.bodyScaleY = 1 + Math.sin(time * 1.45) * 0.004 * amount
      base.bodyScaleX = 1
      base.headY *= 0.3
      base.headRotDeg = 0
      break
    }
    case 'tail_wrap': {
      base.pose = 'tail_wrap'
      // The hands and tail follow one pivot, so the grip never slides.
      add('tailWrapDeg', Math.sin(time * 2.4 + 0.2) * 0.52)
      add('headDipPx', 2.5 * swell)
      add('headRotDeg', 1.5 * swell)
      add('earLDeg', -3 * swell)
      add('earRDeg', 3 * swell)
      base.blush = 0.35 * swell
      base.eyeOpenMultiplier *= 0.94
      base.mouth = swell > 0.3 ? 'small' : 'neutral'
      break
    }
    case 'stretch': {
      // Crouch a little, open both arms, hold a long yawn, then exhale.
      const prep = smooth(0, .1, u) - smooth(.1, .25, u)
      const reach = smooth(.09, .41, u) - smooth(.67, .98, u)
      const yawn = smooth(.18, .38, u) - smooth(.61, .82, u)
      const lean = Math.sin((u - .47) * PI * 3) * reach
      base.reach = reach
      // Reduced motion still shows the pose, with very little body sway.
      const lift = reach * (options.reducedMotion ? 105 : 121) - prep * 4
      base.armLDeg += lift + 3 * lean * amount
      base.armRDeg -= lift - 3 * lean * amount
      add('handLDeg', -9 * reach)
      add('handRDeg', 9 * reach)
      add('headRotDeg', 2.4 * lean)
      add('headDipPx', 3 * prep - 2.2 * reach)
      add('bodyScaleY', .011 * reach - .012 * prep)
      add('bodyScaleX', -.012 * reach)
      add('earLDeg', -6 * yawn)
      add('earRDeg', 6 * yawn)
      add('tailDeg', -5 * reach + 3 * lean)
      base.eyeOpenMultiplier = 1 - yawn
      if (yawn > .6) base.mouth = 'open'
      else if (yawn > .12) base.mouth = 'small'
      else if (u > .75 && u < .95) base.mouth = 'smile'
      break
    }
    case 'pet_head': {
      const pat = damped(3)
      add('headDipPx', 3.8 * swell)
      add('headRotDeg', 1.7 * swell)
      add('earLDeg', -2.4 * swell)
      add('earRDeg', 2.4 * swell)
      add('tailDeg', pat * 3.4)
      add('handLDeg', -1.2 * swell)
      add('handRDeg', 1.2 * swell)
      base.blush = 0.22 * swell
      base.eyeOpenMultiplier *= 1 - 0.36 * swell
      if (swell > 0.42) base.mouth = 'smile'
      break
    }
    case 'pet_ear': {
      add('headRotDeg', 2.8 * swell)
      add('earLDeg', damped(7) * 10)
      add('earRDeg', 2.2 * swell)
      add('headDipPx', 1.2 * swell)
      add('tailDeg', -2.5 * swell)
      base.blush = 0.32 * swell
      base.eyeOpenMultiplier *= 0.96
      if (swell > 0.35) base.mouth = 'small'
      break
    }
    case 'pet_hand': {
      add('handRDeg', -5 * swell)
      add('handRY', -6.5 * swell)
      add('armRDeg', 1.9 * swell)
      add('tailDeg', damped(2) * 4.2)
      add('headRotDeg', 1.1 * swell)
      base.blush = 0.28 * swell
      base.eyeOpenMultiplier *= 0.97
      if (swell > 0.38) base.mouth = 'smile'
      break
    }
    case 'pet_tail': {
      add('tailDeg', damped(6) * 7.5)
      add('headDipPx', 3.2 * swell)
      add('earLDeg', -4.8 * swell)
      add('earRDeg', 4.8 * swell)
      add('headRotDeg', -1.3 * swell)
      add('bodyScaleY', -0.008 * swell)
      base.blush = 0.5 * swell
      base.eyeOpenMultiplier *= 0.9
      if (swell > 0.3) base.mouth = 'small'
      break
    }
  }

  base.eyeOpen = Math.max(0, Math.min(1, base.eyeOpen * base.eyeOpenMultiplier))
  return base
}
