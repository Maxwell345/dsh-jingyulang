import path from 'node:path'
import { OUTFIT_IDS } from './assets.js'
import { dataPaths } from './config.js'
import { ACTION_TAGS, TOUCH_ZONES, buildSystemPrompt, emotionGuidance, touchUserPrompt } from './prompts.js'
import {
  extractJson, localDateKey, localStamp, readJson, readText, truncate, writeJsonAtomic,
} from './util.js'

export const OUTFITS = [...OUTFIT_IDS]
export const OUTFIT_BODY = Object.freeze(Object.fromEntries(OUTFITS.map(id => [id, 'chibi'])))
export const OUTFIT_NAMES = Object.freeze({
  prince: '贵族王子', suit: '西装', whiteshirt: '白衬衫',
  bartender: '调酒师', shota: '蓝白校服', maleservant: '小男仆',
})

function clamp(n, min = 0, max = 100) {
  return Math.min(max, Math.max(min, Math.round(Number(n) || 0)))
}

// fallback 与命中部位映射到男版允许的动作，绝不再推断 spin / climb。
export function inferAction(text, zone = '') {
  const z = String(zone || '')
  if (/tail/.test(z)) return 'pet_tail'
  if (/ear/.test(z)) return 'pet_ear'
  if (/hand/.test(z)) return 'pet_hand'
  if (/head|cheek|back/.test(z)) return 'pet_head'
  const s = String(text ?? '')
  if (/吓|惊|突然|跳/.test(s)) return 'surprised'
  if (/伸(?:个|一伸)?懒腰|伸展一下/.test(s)) return 'stretch'
  if (/抱(?:住|着|一抱)?(?:自己的)?(?:鲸鱼)?尾巴/.test(s)) return 'tail_wrap'
  if (/趴|躺|困|睡/.test(s)) return 'lie_down'
  if (/尾巴|尾/.test(s)) return 'pet_tail'
  if (/耳|鳍/.test(s)) return 'pet_ear'
  if (/手|牵|握/.test(s)) return 'pet_hand'
  if (/摸头|头|靠|蹭/.test(s)) return 'pet_head'
  if (/害羞|脸红|别过|耳根/.test(s)) return 'shy'
  return 'pet_head'
}

export class PetService {
  constructor({ getConfig, saveConfig, llm, memory, log = () => {} }) {
    this.getConfig = getConfig
    this.saveConfig = saveConfig
    this.llm = llm
    this.memory = memory
    this.log = log
    this.asleep = false
    this.touchDate = localDateKey()
    this.touchMessages = this.loadTouchContext()
    this.state = this.loadState()
  }

  get stateFile() {
    return path.join(dataPaths(this.getConfig()).root, '桌宠状态.json')
  }

  get touchFile() {
    return path.join(dataPaths(this.getConfig()).root, '抚摸上下文.json')
  }

  loadTouchContext() {
    const today = localDateKey()
    const raw = readJson(this.touchFile, null)
    if (raw?.date === today && Array.isArray(raw.messages)) {
      this.touchDate = today
      return raw.messages.slice(-24)
    }
    return []
  }

  saveTouchContext() {
    writeJsonAtomic(this.touchFile, { date: this.touchDate, messages: this.touchMessages.slice(-24) })
  }

  ensureTouchDay() {
    const today = localDateKey()
    if (this.touchDate !== today) {
      this.touchDate = today
      this.touchMessages = []
      this.saveTouchContext()
    }
  }

  loadState() {
    const raw = readJson(this.stateFile, null)
    const configured = this.getConfig().pet?.outfit
    const preferred = OUTFITS.includes(configured) ? configured : 'prince'
    const outfit = OUTFITS.includes(raw?.outfit) ? raw.outfit : preferred
    return {
      mood: clamp(raw?.mood ?? 72),
      affection: clamp(raw?.affection ?? 55),
      energy: clamp(raw?.energy ?? 78),
      outfit,
      lastTouchAt: Number(raw?.lastTouchAt) || 0,
      lastZone: String(raw?.lastZone ?? ''),
      streak: Number(raw?.streak) || 0,
      totalTouches: Number(raw?.totalTouches) || 0,
      updatedAt: raw?.updatedAt ?? null,
    }
  }

  saveState() {
    this.state.updatedAt = localStamp()
    writeJsonAtomic(this.stateFile, this.state)
    globalThis.__jingyulangState = this.publicState()
  }

  setAsleep(asleep) {
    this.asleep = Boolean(asleep)
    if (this.asleep) {
      this.touchMessages = []
      this.touchDate = localDateKey()
      this.saveTouchContext()
      this.state.streak = 0
      this.state.lastZone = ''
      this.state.energy = clamp(this.state.energy + 6)
      this.saveState()
    }
  }

  setOutfit(outfit) {
    const id = String(outfit || '')
    if (!OUTFITS.includes(id)) throw new Error('未知服装')
    this.state.outfit = id
    const cfg = this.getConfig()
    cfg.pet.outfit = id
    this.saveConfig(cfg)
    this.saveState()
    return this.publicState()
  }

  publicState() {
    const cfg = this.getConfig()
    return {
      asleep: this.asleep,
      mood: this.state.mood,
      affection: this.state.affection,
      energy: this.state.energy,
      outfit: this.state.outfit,
      outfitName: OUTFIT_NAMES[this.state.outfit],
      outfitBody: OUTFIT_BODY[this.state.outfit],
      outfits: OUTFITS,
      outfitMeta: OUTFITS.map((id) => ({ id, name: OUTFIT_NAMES[id], body: OUTFIT_BODY[id] })),
      streak: this.state.streak,
      totalTouches: this.state.totalTouches,
      lastTouchAt: this.state.lastTouchAt,
      speechMs: cfg.pet?.speechMs ?? 9000,
      scale: cfg.pet?.scale ?? 1,
      fps: cfg.pet?.fps ?? 30,
    }
  }

  async touch({ zone = 'head', n = 1 } = {}) {
    if (!Object.hasOwn(TOUCH_ZONES, zone)) return { ok: false, error: '未知互动区域' }
    this.ensureTouchDay()
    const cfg = this.getConfig()
    if (!cfg.pet?.enabled) return { ok: false, error: '桌宠互动已关闭' }
    if (this.asleep) {
      return {
        ok: true,
        asleep: true,
        text: '……别闹。让我再待一会儿。',
        actions: ['lie_down'],
        state: this.publicState(),
      }
    }
    const now = Date.now()
    const gapSec = this.state.lastTouchAt ? Math.max(0, Math.round((now - this.state.lastTouchAt) / 1000)) : 999
    if (this.state.lastZone === zone && now - this.state.lastTouchAt < 120000) this.state.streak += 1
    else this.state.streak = 1
    this.state.lastZone = zone
    this.state.lastTouchAt = now
    this.state.totalTouches += Math.max(1, Math.min(5, Number(n) || 1))
    this.state.mood = clamp(this.state.mood + 2)
    this.state.affection = clamp(this.state.affection + 1)
    if (this.state.streak >= 4) this.state.mood = clamp(this.state.mood - 1)
    this.saveState()

    const recent = this.touchMessages
      .filter((m) => m.role === 'user' && m.zone)
      .slice(-6)
      .map((m) => ({ zone: m.zone, action: m.action }))

    const system = buildSystemPrompt({
      config: cfg,
      persona: truncate(readText(dataPaths(cfg).persona, ''), 6000),
      important: truncate(readText(dataPaths(cfg).important, ''), cfg.memory.importantMaxChars),
      dailySummaries: [],
      conversationSummaries: [],
      channel: 'pet-touch',
      state: this.publicState(),
      emotion: emotionGuidance(this.publicState()),
    })
    const user = touchUserPrompt({
      zone, streak: this.state.streak, gapSec, recent,
      mood: this.state.mood, affection: this.state.affection, energy: this.state.energy,
    })
    const messages = [
      { role: 'system', content: system },
      ...this.touchMessages.slice(-8).map((m) => ({ role: m.role, content: m.content })),
      { role: 'user', content: user },
    ]

    let raw = ''
    try {
      const r = await this.llm.call(messages, { maxTokens: 320, temperature: 1.1 })
      raw = r.text
    } catch (err) {
      this.log(`[pet] 抚摸互动调用失败：${err.message}`)
      const fallback = this.fallbackTouch(zone, this.state.streak)
      this.pushTouch(zone, fallback.text, fallback.actions)
      return { ok: true, ...fallback, state: this.publicState(), degraded: true }
    }

    const parsed = extractJson(raw)
    let text = String(parsed?.text ?? raw ?? '').trim()
    let actions = Array.isArray(parsed?.actions) ? parsed.actions.filter((a) => ACTION_TAGS.includes(a)) : []
    if (!actions.length) actions = [inferAction(text, zone)]
    if (!text) text = this.fallbackTouch(zone, this.state.streak).text
    text = truncate(text.replace(/^["“]|["”]$/g, ''), 120)
    const moodDelta = clamp(parsed?.moodDelta ?? 1, -8, 8)
    const affDelta = clamp(parsed?.affectionDelta ?? 1, -5, 6)
    this.state.mood = clamp(this.state.mood + moodDelta)
    this.state.affection = clamp(this.state.affection + affDelta)
    if (this.state.streak >= 3) this.state.affection = clamp(this.state.affection - 1)
    this.saveState()
    this.pushTouch(zone, text, actions)

    return { ok: true, text, actions: actions.slice(0, 2), state: this.publicState() }
  }

  pushTouch(zone, text, actions = []) {
    const at = Date.now()
    this.touchMessages.push({ role: 'user', content: `[桌宠互动] ${zone}`, zone, action: actions[0], at })
    // Keep the action tags in the assistant turn too: the next touch sees what
    // he actually did last time, which is what makes repeated pats get stale.
    this.touchMessages.push({
      role: 'assistant',
      content: JSON.stringify({ text, actions: actions.slice(0, 2) }),
      at,
    })
    this.touchMessages = this.touchMessages.slice(-24)
    this.saveTouchContext()
  }

  fallbackTouch(zone, streak) {
    if (streak >= 5) {
      return { text: '暂停一下。我要把这页书读完。', actions: ['shy'] }
    }
    if (streak >= 3) {
      return { text: '第三次了。换我出一道题吧。', actions: ['shy'] }
    }
    const table = {
      head: { text: '头发又翘起来了。你负责梳。', actions: ['pet_head'] },
      ear: { text: '耳鳍能听见水里的声音。', actions: ['pet_ear', 'shy'] },
      'ear-l': { text: '左边收到了。像小雷达吧？', actions: ['pet_ear', 'shy'] },
      'ear-r': { text: '右边也听见了。别捏哦。', actions: ['pet_ear', 'shy'] },
      tail: { text: '小心，尾巴摆起来会溅水。', actions: ['pet_tail', 'shy'] },
      cheek: { text: '别戳。脸会被你戳变形的。', actions: ['shy'] },
      hand: { text: '击掌。今天也加油。', actions: ['pet_hand'] },
      'hand-l': { text: '左手击掌，算你赢。', actions: ['pet_hand'] },
      'hand-r': { text: '击掌。约好了。', actions: ['pet_hand'] },
      back: { text: '我坐直了。你呢？', actions: ['pet_head'] },
    }
    return table[zone] ?? table.head
  }
}
