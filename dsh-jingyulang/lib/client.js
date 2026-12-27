/**
 * 鲸鱼郎 · DSH client half
 * Registers 「鲸鱼郎」as a native settings.section room (no iframe, no host DOM access)
 * plus a matching navigation icon. All controls use --dsw-alias-* theme tokens.
 */
window.__ModuleLoader__.load({
  id: 'dsh-jingyulang',
  factory(require) {
    const React = require('react')
    const h = React.createElement
    const { useEffect, useRef, useState } = React
    const API = '/dsh-jingyulang/api'

    const TABS = [
      { id: 'room', label: '房间' },
      { id: 'care', label: '陪伴与作息' },
      { id: 'persona', label: '人格与记忆' },
      { id: 'model', label: '模型与数据' },
    ]
    const DEFAULT_OUTFITS = [
      { id: 'prince', name: '贵族王子', body: 'chibi', headUnits: 3 },
      { id: 'suit', name: '西装', body: 'chibi', headUnits: 3 },
      { id: 'whiteshirt', name: '白衬衫', body: 'chibi', headUnits: 3 },
      { id: 'bartender', name: '调酒师', body: 'chibi', headUnits: 3 },
      { id: 'shota', name: '蓝白校服', body: 'chibi', headUnits: 3 },
      { id: 'maleservant', name: '小男仆', body: 'chibi', headUnits: 3 },
    ]
    const BODY_LABEL = { chibi: '三头身 Q 版' }
    const KIND_LABEL = { important: '重要', daily: '全天', conversation: '单轮' }
    const QUICK_TOUCH = [
      { zone: 'head', label: '摸头', icon: 'hand' },
      { zone: 'ear-l', label: '碰耳鳍', icon: 'ear' },
      { zone: 'hand-r', label: '击掌', icon: 'hand' },
      { zone: 'tail', label: '摸尾巴', icon: 'tail' },
    ]
    const POSE_ACTIONS = [
      { action: 'surprised', label: '吃惊', icon: 'spark' },
      { action: 'shy', label: '害羞', icon: 'face' },
      { action: 'lie_down', label: '趴一会儿', icon: 'moon' },
      { action: 'tail_wrap', label: '抱尾巴', icon: 'tail' },
      { action: 'stretch', label: '伸懒腰', icon: 'sun' },
    ]

    const clone = (value) => JSON.parse(JSON.stringify(value))
    function getPath(obj, path) {
      return String(path).split('.').reduce((cur, key) => (cur == null ? undefined : cur[key]), obj)
    }
    function setPath(obj, path, value) {
      const keys = String(path).split('.')
      let cur = obj
      for (let i = 0; i < keys.length - 1; i++) {
        const key = keys[i]
        if (cur[key] == null || typeof cur[key] !== 'object') cur[key] = {}
        cur = cur[key]
      }
      cur[keys[keys.length - 1]] = value
    }

    async function api(path, options = {}) {
      const body = options.body
      const res = await fetch(API + path, {
        method: options.method || (body === undefined ? 'GET' : 'POST'),
        credentials: 'same-origin',
        headers: {
          accept: 'application/json',
          ...(body === undefined ? {} : { 'content-type': 'application/json' }),
        },
        body: body === undefined ? undefined : JSON.stringify(body),
      })
      const data = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(data.error || `HTTP ${res.status}`)
      return data
    }
    function fmtBytes(n) {
      const value = Number(n) || 0
      if (value < 1024) return `${value} B`
      if (value < 1024 * 1024) return `${(value / 1024).toFixed(1)} KB`
      return `${(value / 1024 / 1024).toFixed(2)} MB`
    }
    function fmtTime(value) {
      if (!value) return ''
      const date = new Date(value)
      return Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { month: 'numeric', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''
    }

    const ICONS = {
      whale: [
        { d: 'M3 17.7c1.9-5.3 6.4-8.2 11.8-7.8 3.6.2 6.5 2 8.5 4.6 1.9-.2 3.4-1.2 4.5-2.9.5 2.8.1 5.2-1 7.3 1.2.5 2.4 1.4 3.4 2.5-3-.7-5.6-.6-8.2.4-3 2.6-7 4-11.6 3.4C5.7 24.6 2.6 21.8 3 17.7Z', fill: 'currentColor', stroke: 'none' },
        { d: 'M11.6 15.1a1.3 1.3 0 1 0 0 2.6 1.3 1.3 0 0 0 0-2.6Z', fill: '#17365f', stroke: 'none' },
      ],
      chat: [{ d: 'M4.5 5.5h15v10h-8.4l-4.2 3.4v-3.4H4.5Z' }, { d: 'M8 9.5h8M8 12.4h5' }],
      play: [{ d: 'M8 5.5v13l10-6.5Z' }],
      moon: [{ d: 'M19.3 14.6A7.8 7.8 0 0 1 9.4 4.7 7.8 7.8 0 1 0 19.3 14.6Z' }],
      sun: [{ d: 'M12 5.5v2M12 16.5v2M5.5 12h2M16.5 12h2M7.4 7.4l1.4 1.4M15.2 15.2l1.4 1.4M16.6 7.4l-1.4 1.4M8.8 15.2l-1.4 1.4' }, { d: 'M12 8.2a3.8 3.8 0 1 0 0 7.6 3.8 3.8 0 0 0 0-7.6Z' }],
      heart: [{ d: 'M12 19.5S4.5 15 4.5 9.3A3.8 3.8 0 0 1 12 7.2a3.8 3.8 0 0 1 7.5 2.1C19.5 15 12 19.5 12 19.5Z' }],
      bolt: [{ d: 'm13 2.8-7 10h5.4L10 21.2l8-11.2h-5.6Z' }],
      face: [{ d: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z' }, { d: 'M8.5 10h.01M15.5 10h.01M8.5 14.5c2.2 1.6 4.8 1.6 7 0' }],
      hand: [{ d: 'M8.2 12V6.5a1.5 1.5 0 0 1 3 0V11m0-5.7a1.5 1.5 0 0 1 3 0V11m0-4.4a1.5 1.5 0 0 1 3 0V13m0-3.5a1.5 1.5 0 0 1 3 0v5.2c0 4-2.8 6.8-6.7 6.8-3.4 0-5.3-1.6-7.3-5l-1.6-2.7a1.6 1.6 0 0 1 2.7-1.6l1 1.4' }],
      ear: [{ d: 'M6.3 14.5C3.9 11.3 4.5 7 8 4.9c3.6-2 8-.4 9.8 3.2 1.4 2.8.9 5.7-.8 8.4-1.6 2.5-3.1 5-6.1 5-2.2 0-3.9-1.4-4.6-3.5' }, { d: 'M11.2 9.3c1.5-.9 3.2-.4 3.9 1' }],
      tail: [{ d: 'M4.5 16.5c5.2.2 8.8-2.3 10.8-7.2 2.6 4.2 2.7 8.8.2 13.2-3.7-.3-6.3-2.2-7.6-5.5Z' }],
      refresh: [{ d: 'M19.5 8.5A8 8 0 1 0 20 13' }, { d: 'M19.5 4.5v4h-4' }],
      folder: [{ d: 'M3.5 6.5h6l2 2h9v9.5a2 2 0 0 1-2 2h-13a2 2 0 0 1-2-2Z' }],
      save: [{ d: 'M5 4.5h11l3 3V19.5H5Z' }, { d: 'M8 4.5v5h7v-5M8 19.5v-6h8v6' }],
      check: [{ d: 'm5 12.5 4.2 4L19 6.8' }],
      spark: [{ d: 'm12 3 1.8 5.3L19 10l-5.2 1.8L12 17l-1.8-5.2L5 10l5.2-1.7Z' }],
      info: [{ d: 'M12 3.5a8.5 8.5 0 1 0 0 17 8.5 8.5 0 0 0 0-17Z' }, { d: 'M12 11v5.5M12 7.5h.01' }],
      trash: [{ d: 'M5.5 7.5h13M9.5 7.5V5h5v2.5M7.5 7.5l.8 12h7.4l.8-12' }],
      layers: [{ d: 'm12 3.5 9 4.7-9 4.7-9-4.7Z' }, { d: 'm3 12 9 4.7 9-4.7M3 15.8 12 20.5l9-4.7' }],
    }

    function Icon({ name, size = 18 }) {
      const paths = ICONS[name] || ICONS.spark
      return h('svg', {
        width: size, height: size, viewBox: '0 0 24 24', 'aria-hidden': true, focusable: false,
        style: { display: 'block', flex: '0 0 auto', fill: 'none', stroke: 'currentColor', strokeWidth: 1.65, strokeLinecap: 'round', strokeLinejoin: 'round' },
      }, paths.map((p, index) => h('path', { key: index, ...p })))
    }

    function Button({ children, onClick, kind = '', icon = '', disabled = false, title = '', type = 'button' }) {
      return h('button', {
        type, className: `jl-btn${kind ? ` jl-btn-${kind}` : ''}`, onClick, disabled, title,
      }, icon ? h(Icon, { name: icon, size: 15 }) : null, h('span', null, children))
    }

    function Card({ title, desc, actions, children, className = '' }) {
      return h('section', { className: `jl-card ${className}`.trim() },
        (title || actions) ? h('div', { className: 'jl-card-head' },
          h('div', { className: 'jl-card-heading' },
            title ? h('h3', null, title) : null,
            desc ? h('p', { className: 'jl-desc' }, desc) : null),
          actions ? h('div', { className: 'jl-inline' }, actions) : null) : null,
        children)
    }

    function Notice({ notice }) {
      if (!notice) return null
      const icon = notice.kind === 'error' ? 'info' : notice.kind === 'success' ? 'check' : 'info'
      return h('div', { className: `jl-notice jl-notice-${notice.kind || 'info'}`, role: notice.kind === 'error' ? 'alert' : 'status' },
        h(Icon, { name: icon, size: 16 }), h('span', null, notice.text))
    }

    function Field({ label, hint, children }) {
      return h('label', { className: 'jl-field' },
        h('span', { className: 'jl-field-label' }, label),
        children,
        hint ? h('span', { className: 'jl-field-hint' }, hint) : null)
    }

    function Input({ value, onChange, type = 'text', placeholder = '', min, max, step, disabled = false }) {
      return h('input', {
        className: 'jl-input', type, value: value == null ? '' : value, placeholder,
        min, max, step, disabled,
        onChange: (event) => {
          const raw = event.target.value
          if (type === 'number' || type === 'range') onChange(raw === '' ? '' : Number(raw))
          else onChange(raw)
        },
      })
    }

    function TextArea({ value, onChange, rows = 4, placeholder = '', className = '' }) {
      return h('textarea', {
        className: `jl-textarea ${className}`.trim(), value: value == null ? '' : value,
        rows, placeholder, spellCheck: false,
        onChange: (event) => onChange(event.target.value),
      })
    }

    function Switch({ checked, onChange, label, disabled = false }) {
      return h('button', {
        type: 'button', role: 'switch', 'aria-checked': Boolean(checked), 'aria-label': label,
        className: `jl-switch${checked ? ' is-on' : ''}`, disabled,
        onClick: () => onChange(!checked),
      }, h('span', { className: 'jl-switch-knob' }))
    }

    function SwitchRow({ label, desc, checked, onChange, disabled = false }) {
      return h('div', { className: 'jl-switch-row' },
        h('div', { className: 'jl-switch-copy' },
          h('span', { className: 'jl-switch-title' }, label),
          desc ? h('span', { className: 'jl-switch-desc' }, desc) : null),
        h(Switch, { checked, onChange, label, disabled }))
    }

    function Meter({ label, value, tone }) {
      const safe = Math.max(0, Math.min(100, Number(value) || 0))
      return h('div', { className: 'jl-meter' },
        h('div', { className: 'jl-meter-head' }, h('span', null, label), h('b', null, String(Math.round(safe)))),
        h('div', { className: 'jl-meter-track' }, h('i', { className: `jl-meter-fill ${tone}`, style: { width: `${safe}%` } })))
    }

    function StageFallback({ assets }) {
      return h('div', { className: 'jl-stage-empty' },
        h('div', { className: 'jl-emblem-orb' }, h(Icon, { name: 'whale', size: 92 })),
        h('span', { className: 'jl-stage-kicker' }, 'JINGYULANG · ART PENDING'),
        h('strong', { className: 'jl-stage-title' }, '鲸鱼郎 · 立绘待入库'),
        h('p', { className: 'jl-stage-copy' }, '暂时无法读取完整的角色素材。'),
        h('div', { className: 'jl-stage-tags' },
          h('span', null, '三头身 Q 版'),
          h('span', null, assets ? `核心缺口 ${assets.missingCoreFiles}` : '读取素材状态')))
    }

    function OutfitCard({ item, info, active, busy, onSelect }) {
      const ready = Boolean(info?.coreReady)
      const complete = Boolean(info?.complete)
      return h('button', {
        type: 'button', className: `jl-outfit${active ? ' is-active' : ''}`, 'aria-pressed': active,
        onClick: () => onSelect(item.id), disabled: busy,
      },
      h('span', { className: 'jl-outfit-text' },
        h('strong', null, item.name),
        h('span', { className: 'jl-outfit-sub' }, BODY_LABEL[item.body] || item.body),
        h('span', { className: `jl-outfit-state${complete ? ' is-complete' : ready ? ' is-ready' : ''}` },
          h('i', null), complete ? '分层齐备' : ready ? '核心可渲染 · 姿势待补' : '立绘待入库')),
      active ? h('span', { className: 'jl-outfit-active-mark' }, h(Icon, { name: 'check', size: 13 })) : null)
    }

    function StatPill({ children, tone = 'neutral', dot = false }) {
      return h('span', { className: `jl-pill jl-pill-${tone}` }, dot ? h('i', { className: 'jl-pill-dot' }) : null, children)
    }

    const CSS = `
.jl-room { --jl-radius: 14px; display: flex; flex-direction: column; gap: 14px; color: var(--dsw-alias-label-primary); font-family: inherit; font-size: 13px; line-height: 1.6; }
.jl-room *, .jl-room *::before, .jl-room *::after { box-sizing: border-box; }
.jl-room button, .jl-room input, .jl-room select, .jl-room textarea { font: inherit; }
.jl-room h2, .jl-room h3, .jl-room p { margin-top: 0; }
.jl-room svg { flex: 0 0 auto; }
.jl-room-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; flex-wrap: wrap; }
.jl-title-wrap { display: flex; align-items: center; gap: 12px; min-width: 0; }
.jl-logo-tile { width: 44px; height: 44px; flex: 0 0 auto; display: grid; place-items: center; border-radius: 14px; color: #b8e3ff; border: 1px solid rgba(177, 220, 255, .42); background: radial-gradient(ellipse at 30% 10%, #4684d6, #112b57 78%); box-shadow: inset 0 1px 0 rgba(228, 244, 255, .22); }
.jl-title { margin: 0; font-size: 19px; line-height: 1.35; font-weight: 650; letter-spacing: .02em; }
.jl-subtitle { margin: 2px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.6; }
.jl-head-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.jl-pill { display: inline-flex; align-items: center; gap: 6px; padding: 3px 9px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 999px; background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.55; white-space: nowrap; }
.jl-pill-dot { width: 6px; height: 6px; border-radius: 50%; background: var(--dsw-alias-state-idle-primary); }
.jl-pill-success .jl-pill-dot { background: var(--dsw-alias-state-success-primary); }
.jl-pill-warn .jl-pill-dot { background: var(--dsw-alias-state-warn-primary); }
.jl-pill-error { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 40%, var(--dsw-alias-border-l1)); }
.jl-pill-success { color: var(--dsw-alias-state-success-primary); }
.jl-btn { display: inline-flex; align-items: center; justify-content: center; gap: 6px; min-height: 32px; padding: 0 11px; border-radius: 9px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 1.2; cursor: pointer; transition: background .14s ease, border-color .14s ease, transform .14s ease; }
.jl-btn:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 10%, var(--dsw-alias-bg-layer-2)); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l2)); }
.jl-btn:active:not(:disabled) { transform: translateY(1px); }
.jl-btn:focus-visible, .jl-input:focus-visible, .jl-textarea:focus-visible, .jl-switch:focus-visible, .jl-tab:focus-visible, .jl-outfit:focus-visible, .jl-memory-item:focus-visible { outline: 2px solid var(--dsw-alias-brand-primary); outline-offset: 2px; }
.jl-btn:disabled { opacity: .52; cursor: default; }
.jl-btn-primary { border-color: var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-weight: 600; box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 20%, transparent); }
.jl-btn-primary:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 14%, var(--dsw-alias-bg-layer-2)); border-color: var(--dsw-alias-brand-primary); color: var(--dsw-alias-label-primary); }
.jl-btn-ghost { border-color: transparent; background: transparent; color: var(--dsw-alias-label-secondary); }
.jl-btn-ghost:hover:not(:disabled) { background: var(--dsw-alias-bg-layer-2); border-color: var(--dsw-alias-border-l1); color: var(--dsw-alias-label-primary); }
.jl-btn-danger { color: var(--dsw-alias-state-error-primary); border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 42%, var(--dsw-alias-border-l2)); background: transparent; }
.jl-btn-danger:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 10%, transparent); border-color: var(--dsw-alias-state-error-primary); }
.jl-btn-small { min-height: 28px; padding: 0 9px; font-size: 12px; border-radius: 8px; }
.jl-inline { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.jl-tabs { display: flex; align-items: center; gap: 4px; padding: 4px; border-radius: 12px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); overflow-x: auto; scrollbar-width: none; }
.jl-tab { flex: 0 0 auto; padding: 7px 12px; border: 0; border-radius: 8px; background: transparent; color: var(--dsw-alias-label-secondary); font-size: 12.5px; line-height: 1.35; cursor: pointer; white-space: nowrap; }
.jl-tab:hover { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); }
.jl-tab.is-active { color: var(--dsw-alias-label-primary); background: var(--dsw-alias-bg-layer-2); font-weight: 600; box-shadow: inset 0 0 0 1px var(--dsw-alias-border-l1); }
.jl-card { min-width: 0; padding: 16px; border: 1px solid var(--dsw-alias-border-l1); border-radius: var(--jl-radius); background: var(--dsw-alias-bg-layer-1); }
.jl-card-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; margin-bottom: 11px; }
.jl-card-heading { min-width: 0; }
.jl-card h3 { margin: 0; font-size: 14px; font-weight: 600; line-height: 1.5; }
.jl-card-head > .jl-inline { flex: 0 0 auto; }
.jl-desc { margin: 3px 0 0; color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.65; }
.jl-hero { display: grid; grid-template-columns: minmax(250px, .86fr) minmax(0, 1.14fr); gap: 14px; align-items: stretch; }
.jl-stage { position: relative; min-height: 360px; overflow: hidden; display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 12px; padding: 22px 18px; border-radius: 24px; border: 1px solid rgba(147, 198, 250, .28); color: #d9edff; background: radial-gradient(ellipse at 50% 18%, rgba(74, 134, 211, .42), transparent 60%), radial-gradient(ellipse at 85% 100%, rgba(37, 79, 141, .5), transparent 55%), linear-gradient(158deg, #17345f, #091a34 78%); box-shadow: inset 0 1px 0 rgba(224, 242, 255, .15); }
.jl-stage::after { content: ""; position: absolute; width: 58%; aspect-ratio: 1; left: 50%; bottom: -32%; transform: translateX(-50%); border-radius: 50%; background: radial-gradient(closest-side, rgba(106, 188, 255, .22), transparent); pointer-events: none; }
.jl-stage-preview { position: relative; z-index: 1; display: block; width: 100%; max-height: 318px; object-fit: contain; filter: drop-shadow(0 16px 16px rgba(0, 9, 24, .38)); }
.jl-stage-empty { position: relative; z-index: 1; display: flex; flex-direction: column; align-items: center; text-align: center; gap: 6px; max-width: 320px; }
.jl-emblem-orb { width: 136px; height: 136px; display: grid; place-items: center; border-radius: 50%; border: 1px solid rgba(159, 207, 253, .3); background: radial-gradient(circle at 35% 25%, rgba(78, 144, 224, .34), rgba(10, 29, 57, .28) 70%); box-shadow: 0 0 0 12px rgba(126, 190, 250, .045), 0 0 0 24px rgba(126, 190, 250, .025); color: #95d8ff; }
.jl-stage-kicker { margin-top: 12px; color: #84b7e5; font-size: 9.5px; font-weight: 600; letter-spacing: .15em; line-height: 1.4; }
.jl-stage-title { color: #f2f9ff; font-size: 17px; font-weight: 650; line-height: 1.5; }
.jl-stage-copy { margin: 0; color: #acc6e3; font-size: 12px; line-height: 1.75; }
.jl-stage-tags { display: flex; flex-wrap: wrap; justify-content: center; gap: 5px; margin-top: 3px; }
.jl-stage-tags span { padding: 2px 8px; border-radius: 999px; border: 1px solid rgba(145, 195, 246, .22); background: rgba(8, 26, 52, .42); color: #9fc5e9; font-size: 10px; line-height: 1.6; }
.jl-room-side { display: flex; flex-direction: column; gap: 12px; min-width: 0; }
.jl-side-card { padding: 15px 16px; border-radius: var(--jl-radius); border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); }
.jl-side-title { display: flex; align-items: center; justify-content: space-between; gap: 10px; margin-bottom: 11px; }
.jl-side-title h3 { margin: 0; font-size: 13.5px; font-weight: 600; }
.jl-say { margin: 0 0 11px; padding: 10px 12px; border-left: 3px solid var(--dsw-alias-brand-primary); border-radius: 0 9px 9px 0; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 1.7; }
.jl-meters { display: flex; flex-direction: column; gap: 9px; }
.jl-meter-head { display: flex; justify-content: space-between; gap: 10px; margin-bottom: 4px; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.5; }
.jl-meter-head b { color: var(--dsw-alias-label-primary); font-weight: 600; font-variant-numeric: tabular-nums; }
.jl-meter-track { height: 6px; border-radius: 999px; overflow: hidden; background: var(--dsw-alias-bg-layer-2); }
.jl-meter-fill { display: block; height: 100%; border-radius: inherit; }
.jl-meter-fill.mood { background: var(--dsw-alias-state-warn-primary); }
.jl-meter-fill.affection { background: var(--dsw-alias-brand-primary); }
.jl-meter-fill.energy { background: var(--dsw-alias-state-success-primary); }
.jl-touch-grid { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 7px; }
.jl-subhead { display: flex; align-items: baseline; justify-content: space-between; gap: 10px; flex-wrap: wrap; margin: 14px 0 7px; }
.jl-subhead-title { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 600; line-height: 1.5; }
.jl-touch { display: flex; flex-direction: column; align-items: center; justify-content: center; gap: 4px; min-height: 58px; padding: 6px 4px; border: 1px solid var(--dsw-alias-border-l1); border-radius: 11px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 11.5px; line-height: 1.3; cursor: pointer; }
.jl-touch:hover:not(:disabled) { background: color-mix(in srgb, var(--dsw-alias-brand-primary) 11%, var(--dsw-alias-bg-layer-2)); border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l1)); }
.jl-touch:disabled { opacity: .5; cursor: default; }
.jl-outfits { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 9px; }
.jl-outfit { position: relative; display: flex; align-items: center; gap: 9px; min-width: 0; min-height: 66px; padding: 9px; text-align: left; color: var(--dsw-alias-label-primary); border: 1px solid var(--dsw-alias-border-l1); border-radius: 12px; background: var(--dsw-alias-bg-layer-2); cursor: pointer; transition: border-color .14s ease, background .14s ease; }
.jl-outfit:hover:not(:disabled) { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 55%, var(--dsw-alias-border-l1)); }
.jl-outfit.is-active { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 9%, var(--dsw-alias-bg-layer-2)); box-shadow: inset 0 0 0 1px color-mix(in srgb, var(--dsw-alias-brand-primary) 28%, transparent); }
.jl-outfit:disabled { opacity: .65; cursor: default; }
.jl-outfit-text { flex: 1 1 auto; min-width: 0; display: flex; flex-direction: column; gap: 1px; }
.jl-outfit-text strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 12px; font-weight: 600; line-height: 1.5; }
.jl-outfit-sub { color: var(--dsw-alias-label-secondary); font-size: 10.5px; line-height: 1.5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.jl-outfit-state { display: flex; align-items: center; gap: 4px; color: var(--dsw-alias-label-secondary); font-size: 10px; line-height: 1.5; white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.jl-outfit-state i { width: 5px; height: 5px; flex: 0 0 auto; border-radius: 50%; background: var(--dsw-alias-state-warn-primary); }
.jl-outfit-state.is-ready i { background: var(--dsw-alias-state-success-primary); }
.jl-outfit-state.is-complete i { background: var(--dsw-alias-brand-primary); }
.jl-outfit-active-mark { position: absolute; right: 7px; top: 7px; width: 18px; height: 18px; display: grid; place-items: center; border-radius: 50%; border: 1px solid var(--dsw-alias-brand-primary); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-primary); }
.jl-art-banner { display: flex; align-items: flex-start; gap: 9px; padding: 10px 12px; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.7; }
.jl-art-banner.is-warn { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 36%, var(--dsw-alias-border-l1)); }
.jl-art-banner svg { margin-top: 2px; color: var(--dsw-alias-state-warn-primary); }
.jl-art-banner.is-ok svg { color: var(--dsw-alias-state-success-primary); }
.jl-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; align-items: start; }
.jl-col { display: flex; flex-direction: column; gap: 14px; min-width: 0; }
.jl-field { display: flex; flex-direction: column; gap: 5px; margin-top: 10px; min-width: 0; }
.jl-field:first-child { margin-top: 0; }
.jl-field-label { color: var(--dsw-alias-label-primary); font-size: 12px; font-weight: 500; line-height: 1.5; }
.jl-field-hint { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.6; }
.jl-input, .jl-select { width: 100%; min-height: 34px; padding: 6px 9px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 9px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 1.5; outline: none; }
.jl-input::placeholder, .jl-textarea::placeholder { color: var(--dsw-alias-label-secondary); opacity: .62; }
.jl-input:hover, .jl-textarea:hover { border-color: color-mix(in srgb, var(--dsw-alias-brand-primary) 45%, var(--dsw-alias-border-l2)); }
.jl-input-strong { font-variant-numeric: tabular-nums; }
.jl-range-row { display: flex; align-items: center; gap: 10px; }
.jl-range-row .jl-input[type="range"] { flex: 1 1 auto; min-height: 0; padding: 0; accent-color: var(--dsw-alias-brand-primary); border: 0; background: transparent; }
.jl-range-value { flex: 0 0 45px; color: var(--dsw-alias-label-secondary); font-size: 12px; text-align: right; font-variant-numeric: tabular-nums; }
.jl-range-meta { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 6px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.5; }
.jl-range-state.is-error { color: var(--dsw-alias-state-error-primary); }
.jl-textarea { display: block; width: 100%; min-height: 96px; padding: 9px 10px; border: 1px solid var(--dsw-alias-border-l2); border-radius: 10px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-size: 12.5px; line-height: 1.75; outline: none; resize: vertical; }
.jl-textarea-tall { min-height: 244px; }
.jl-textarea-code { min-height: 170px; max-height: 360px; resize: vertical; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 12px; line-height: 1.7; }
.jl-switch-row { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; padding: 8px 0; border-top: 1px solid var(--dsw-alias-border-l1); }
.jl-switch-row:first-of-type { border-top: 0; padding-top: 0; }
.jl-switch-copy { display: flex; flex-direction: column; gap: 1px; min-width: 0; }
.jl-switch-title { font-size: 12.5px; line-height: 1.5; }
.jl-switch-desc { color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.6; }
.jl-switch { position: relative; flex: 0 0 auto; width: 38px; height: 22px; padding: 0; margin-top: 1px; border-radius: 999px; border: 1px solid var(--dsw-alias-border-l2); background: var(--dsw-alias-bg-layer-2); cursor: pointer; transition: background .15s ease, border-color .15s ease; }
.jl-switch-knob { position: absolute; top: 2px; left: 2px; width: 16px; height: 16px; border-radius: 50%; background: var(--dsw-alias-label-secondary); transition: transform .15s ease, background .15s ease; }
.jl-switch.is-on { border-color: var(--dsw-alias-brand-primary); background: color-mix(in srgb, var(--dsw-alias-brand-primary) 36%, var(--dsw-alias-bg-layer-2)); }
.jl-switch.is-on .jl-switch-knob { transform: translateX(16px); background: var(--dsw-alias-label-primary); }
.jl-switch:disabled { opacity: .5; cursor: default; }
.jl-note { margin: 10px 0 0; color: var(--dsw-alias-label-secondary); font-size: 11.5px; line-height: 1.7; }
.jl-notice { display: flex; align-items: flex-start; gap: 8px; padding: 9px 11px; border-radius: 11px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-layer-1); color: var(--dsw-alias-label-secondary); font-size: 12px; line-height: 1.7; overflow-wrap: anywhere; }
.jl-notice svg { margin-top: 2px; }
.jl-notice-success { border-color: color-mix(in srgb, var(--dsw-alias-state-success-primary) 42%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-state-success-primary); }
.jl-notice-warn { border-color: color-mix(in srgb, var(--dsw-alias-state-warn-primary) 42%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-state-warn-primary); }
.jl-notice-error { border-color: color-mix(in srgb, var(--dsw-alias-state-error-primary) 46%, var(--dsw-alias-border-l1)); color: var(--dsw-alias-state-error-primary); background: color-mix(in srgb, var(--dsw-alias-state-error-primary) 5%, var(--dsw-alias-bg-layer-1)); }
.jl-memory-list { display: flex; flex-direction: column; gap: 5px; max-height: 230px; overflow: auto; margin-top: 9px; }
.jl-memory-item { display: flex; align-items: center; gap: 8px; width: 100%; padding: 7px 9px; border: 1px solid transparent; border-radius: 9px; background: var(--dsw-alias-bg-layer-2); color: var(--dsw-alias-label-primary); font-size: 12px; text-align: left; cursor: pointer; }
.jl-memory-item:hover { border-color: var(--dsw-alias-border-l2); }
.jl-memory-item.is-active { border-color: var(--dsw-alias-brand-primary); }
.jl-memory-kind { flex: 0 0 auto; padding: 1px 6px; border-radius: 6px; background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-secondary); font-size: 10px; line-height: 1.6; }
.jl-memory-name { flex: 1 1 auto; min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.jl-memory-meta { flex: 0 0 auto; color: var(--dsw-alias-label-secondary); font-size: 10.5px; }
.jl-pre { margin: 10px 0 0; padding: 11px 12px; max-height: 290px; overflow: auto; border-radius: 10px; border: 1px solid var(--dsw-alias-border-l1); background: var(--dsw-alias-bg-base); color: var(--dsw-alias-label-primary); font-family: ui-monospace, SFMono-Regular, Consolas, monospace; font-size: 11.5px; line-height: 1.75; white-space: pre-wrap; overflow-wrap: anywhere; }
.jl-empty { padding: 16px 10px; text-align: center; color: var(--dsw-alias-label-secondary); font-size: 12px; }
.jl-actions-row { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: 10px; margin-top: 12px; }
.jl-footer-note { padding: 0 2px 4px; color: var(--dsw-alias-label-secondary); font-size: 11px; line-height: 1.75; }
.jl-loading { display: flex; flex-direction: column; gap: 10px; padding: 24px; }
.jl-loading-line { height: 13px; width: 42%; border-radius: 999px; background: var(--dsw-alias-bg-layer-2); }
.jl-loading-line.wide { width: 70%; }
@media (max-width: 860px) {
  .jl-outfits { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 720px) {
  .jl-hero, .jl-grid { grid-template-columns: minmax(0, 1fr); }
  .jl-stage { min-height: 270px; padding: 18px 14px; }
  .jl-stage-preview { max-height: 235px; }
  .jl-title { font-size: 18px; }
  .jl-card { padding: 14px; }
}
@media (max-width: 430px) {
  .jl-room { gap: 11px; }
  .jl-head-actions { width: 100%; }
  .jl-outfits { grid-template-columns: minmax(0, 1fr); }
  .jl-touch-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .jl-tabs { gap: 2px; }
  .jl-tab { padding: 7px 10px; font-size: 12px; }
  .jl-stage-tags span { font-size: 9.5px; }
}
@media (prefers-reduced-motion: reduce) {
  .jl-room * { transition: none !important; animation: none !important; }
}
`

    function JingyulangRoom() {
      const [tab, setTab] = useState('room')
      const [status, setStatus] = useState(null)
      const [assets, setAssets] = useState(null)
      const [config, setConfig] = useState(null)
      const [draft, setDraft] = useState(null)
      const [persona, setPersona] = useState(null)
      const [personaDraft, setPersonaDraft] = useState('')
      const [importantText, setImportantText] = useState('')
      const [memories, setMemories] = useState([])
      const [memoryPreview, setMemoryPreview] = useState(null)
      const [busy, setBusy] = useState('')
      const [notice, setNotice] = useState(null)
      const [say, setSay] = useState('')
      const [loading, setLoading] = useState(true)
      const [loadError, setLoadError] = useState('')
      const [reloadNonce, setReloadNonce] = useState(0)
      const [scaleStatus, setScaleStatus] = useState('idle')
      const scaleSync = useRef({ pending: null, sending: false, timer: 0, lastAt: 0 })

      const notify = (kind, text) => setNotice({ kind, text })

      const refreshStatus = async () => {
        const [statusRes, assetRes] = await Promise.all([api('/status'), api('/assets/status')])
        setStatus(statusRes.status)
        setAssets(assetRes.status)
        return { status: statusRes.status, assets: assetRes.status }
      }

      useEffect(() => {
        let alive = true
        setLoading(true)
        setLoadError('')
        ;(async () => {
          try {
            const [statusRes, assetRes, configRes, personaRes] = await Promise.all([
              api('/status'), api('/assets/status'), api('/config'), api('/persona'),
            ])
            if (!alive) return
            setStatus(statusRes.status)
            setAssets(assetRes.status)
            setConfig(configRes.config)
            setDraft(clone(configRes.config))
            setPersona(personaRes)
            setPersonaDraft(personaRes.text || '')
          } catch (err) {
            if (alive) setLoadError(err.message)
          } finally {
            if (alive) setLoading(false)
          }
        })()
        return () => { alive = false }
      }, [reloadNonce])

      const hasStatus = Boolean(status)
      useEffect(() => {
        if (!hasStatus) return undefined
        const timer = setInterval(() => {
          refreshStatus().catch(() => {})
        }, 8000)
        return () => clearInterval(timer)
      }, [hasStatus])

      useEffect(() => {
        if (tab !== 'persona' || !status) return
        let alive = true
        ;(async () => {
          try {
            const [importantRes, listRes] = await Promise.all([api('/memory/important'), api('/memory/list')])
            if (!alive) return
            setImportantText(importantRes.text || '')
            setMemories(listRes.items || [])
          } catch {}
        })()
        return () => { alive = false }
      }, [tab, Boolean(status), reloadNonce])

      async function run(key, fn) {
        if (busy) return undefined
        setBusy(key)
        try {
          return await fn()
        } catch (err) {
          notify('error', err.message)
          return undefined
        } finally {
          setBusy('')
        }
      }

      const setField = (path, value) => setDraft((prev) => {
        if (!prev) return prev
        const next = clone(prev)
        setPath(next, path, value)
        return next
      })
      const field = (path) => getPath(draft, path)

      const refreshPersona = async () => {
        const res = await api('/persona')
        setPersona(res)
        setPersonaDraft(res.text || '')
      }
      const loadMemoryData = async () => {
        const [importantRes, listRes] = await Promise.all([api('/memory/important'), api('/memory/list')])
        setImportantText(importantRes.text || '')
        setMemories(listRes.items || [])
      }

      const openPet = () => run('open-pet', async () => {
        const res = await api('/pet/open', { method: 'POST', body: {} })
        await refreshStatus()
        notify(res.ok ? 'success' : 'error', res.ok ? '桌宠窗口已打开。' : '没能打开桌宠窗口。')
      })
      const openChat = () => run('open-chat', async () => {
        const res = await api('/chat/open', { method: 'POST', body: {} })
        await refreshStatus()
        notify(res.ok ? 'success' : 'error', res.ok ? '聊天已打开。' : '没能打开聊天窗口。')
      })

      const chooseOutfit = (id) => run(`outfit:${id}`, async () => {
        const res = await api('/pet/outfit', { method: 'POST', body: { outfit: id } })
        const refreshed = await refreshStatus()
        const item = (refreshed.assets.costumes || DEFAULT_OUTFITS).find((entry) => entry.id === id)
        const ready = Boolean(item?.coreReady)
        notify(ready ? 'success' : 'info', ready ? `已换成「${item.name}」。` : `已选择「${item.name}」。最终分层素材入库后即会换装。`)
      })

      const toggleRest = () => run('rest', async () => {
        const asleep = Boolean(status?.pet?.asleep)
        await api(asleep ? '/wake' : '/sleep', { method: 'POST', body: {} })
        await refreshStatus()
        notify('success', asleep ? '鲸鱼郎醒了。' : '他先休息了，记忆会慢慢整理。')
      })

      const quickTouch = (zone) => run(`touch:${zone}`, async () => {
        const res = await api('/pet/touch', { method: 'POST', body: { zone, n: 1 } })
        if (res.state) setStatus((prev) => (prev ? { ...prev, pet: res.state, awake: !res.state.asleep, asleep: res.state.asleep } : prev))
        setSay(res.text || '')
        if (res.degraded) notify('warn', '模型暂时没有回复，已用本地台词兜底。')
        refreshStatus().catch(() => {})
      })
      const sendAction = (action) => run(`action:${action}`, async () => {
        const res = await api('/pet/action', { method: 'POST', body: { action } })
        const label = POSE_ACTIONS.find((item) => item.action === action)?.label || action
        if (res.delivered) notify('success', `已让桌宠播放「${label}」。`)
        else notify('warn', '桌宠窗口未打开，先点「打开桌宠」再试。')
      })

      const saveDraft = () => run('save-config', async () => {
        const res = await api('/config', { method: 'POST', body: { config: draft } })
        setConfig(res.config)
        setDraft(clone(res.config))
        await refreshStatus()
        notify('success', '设置已保存并即时生效。')
      })

      const syncScale = async () => {
        const sync = scaleSync.current
        sync.timer = 0
        if (sync.sending || sync.pending === null) return
        const value = sync.pending
        sync.pending = null
        sync.sending = true
        sync.lastAt = Date.now()
        setScaleStatus('saving')
        try {
          const res = await api('/pet/scale', { method: 'POST', body: { scale: value } })
          if (sync.pending === null) {
            const saved = Number(res.scale)
            if (Number.isFinite(saved)) {
              setConfig((prev) => {
                if (!prev) return prev
                const next = clone(prev)
                setPath(next, 'pet.scale', saved)
                return next
              })
              setDraft((prev) => {
                if (!prev) return prev
                const next = clone(prev)
                setPath(next, 'pet.scale', saved)
                return next
              })
            }
            setScaleStatus('saved')
          }
        } catch (err) {
          sync.pending = null
          setScaleStatus('error')
          notify('error', `调整桌宠大小失败：${err.message}`)
          try {
            const latest = await api('/config')
            const saved = Number(latest.config?.pet?.scale)
            if (Number.isFinite(saved)) {
              setConfig((prev) => {
                if (!prev) return prev
                const next = clone(prev)
                setPath(next, 'pet.scale', saved)
                return next
              })
              setDraft((prev) => {
                if (!prev) return prev
                const next = clone(prev)
                setPath(next, 'pet.scale', saved)
                return next
              })
            }
          } catch {}
        } finally {
          sync.sending = false
          if (sync.pending !== null) {
            const wait = Math.max(0, 60 - (Date.now() - sync.lastAt))
            sync.timer = setTimeout(() => { syncScale().catch(() => {}) }, wait)
          }
        }
      }

      const changeScale = (value) => {
        const numeric = Number(value)
        if (!Number.isFinite(numeric)) return
        const next = Math.min(1.8, Math.max(0.6, Math.round(numeric * 100) / 100))
        const update = (prev) => {
          if (!prev) return prev
          const cfg = clone(prev)
          setPath(cfg, 'pet.scale', next)
          return cfg
        }
        setConfig(update)
        setDraft(update)
        const sync = scaleSync.current
        sync.pending = next
        if (sync.sending || sync.timer) return
        const wait = Math.max(0, 60 - (Date.now() - sync.lastAt))
        sync.timer = setTimeout(() => { syncScale().catch(() => {}) }, wait)
      }

      const testLLM = () => run('llm-test', async () => {
        const res = await api('/llm/test', { method: 'POST', body: {} })
        notify(res.ok ? 'success' : 'error', res.ok ? `模型回复：${res.text}` : `连接测试失败：${res.error || '未知错误'}`)
      })

      const openFolder = (which) => run(`folder:${which}`, async () => {
        const res = await api('/open-folder', { method: 'POST', body: { which } })
        notify('info', `已打开目录：${res.dir}`)
      })

      const rotateToken = () => run('rotate-token', async () => {
        if (typeof window.confirm !== 'function' || !window.confirm('重置窗口令牌？\n旧桌宠/聊天窗口会立刻失效，需要重新打开。')) return
        await api('/window/token/rotate', { method: 'POST', body: {} })
        await refreshStatus()
        notify('success', '窗口令牌已重置，旧的独立窗口已关闭。')
      })
      const closeWindows = () => run('close-windows', async () => {
        await api('/window/close-all', { method: 'POST', body: {} })
        await refreshStatus()
        notify('success', '桌宠窗口已关闭。')
      })

      const savePersona = () => run('save-persona', async () => {
        const changed = Boolean(persona?.exists) && personaDraft.trim() !== String(persona?.text || '').trim()
        if (changed) {
          if (!window.confirm('第 1 / 3 次确认：你正在修改鲸鱼郎的人设人格卡。\n这会影响他如何理解自己、如何与你相处。确定继续吗？')) return
          if (!window.confirm('第 2 / 3 次确认：修改人设不会重写已有的记忆；旧记忆和新语气可能暂时打架。确定继续吗？')) return
          if (!window.confirm('第 3 / 3 次确认：保存后聊天与抚摸互动会立刻使用新版人设，且不会自动备份。确认修改吗？')) return
        }
        const res = await api('/persona', { method: 'POST', body: { text: personaDraft, confirmations: changed ? 3 : 0 } })
        await refreshPersona()
        notify('success', `人设已保存（${res.bytes} 字节）。`)
      })
      const loadTemplate = () => run('persona-template', async () => {
        const res = await api('/persona/template')
        setPersonaDraft(res.text || '')
        notify('info', '模板已载入编辑框，确认或修改后再点「保存人设」。')
      })
      const openMemory = (item) => run(`memory:${item.path}`, async () => {
        const res = await api(`/memory/read?path=${encodeURIComponent(item.path)}`)
        setMemoryPreview({ name: item.name, text: res.text || '（空）' })
      })
      const finalizeDay = () => run('finalize-day', async () => {
        if (!window.confirm('整理今天？\n会把今天的单轮对话总结合成「全天总结日记」。')) return
        const res = await api('/memory/finalize-day', { method: 'POST', body: {} })
        await loadMemoryData()
        notify(res.file ? 'success' : 'info', res.file ? '全天总结写好了。' : '今天还没有可整理的材料。')
      })
      const consolidate = () => run('consolidate', async () => {
        if (!window.confirm('压缩旧日记？\n超过期限的全天总结会合并进重要信息记忆，然后删除这些旧日记。')) return
        const res = await api('/memory/consolidate', { method: 'POST', body: {} })
        await loadMemoryData()
        notify('success', res.compressed ? `压缩了 ${res.compressed} 份旧日记。` : '还没有超过期限的旧日记。')
      })
      const rootStyle = h('style', null, CSS)
      if (loading) {
        return h(React.Fragment, null, rootStyle,
          h('div', { className: 'jl-room', 'aria-busy': 'true' },
            h('div', { className: 'jl-card jl-loading' },
              h('div', { className: 'jl-loading-line' }),
              h('div', { className: 'jl-loading-line wide' }),
              h('div', { className: 'jl-loading-line' }),
              h('span', { className: 'jl-desc' }, '正在读取鲸鱼郎的房间…'))))
      }
      if (loadError || !status || !assets) {
        return h(React.Fragment, null, rootStyle,
          h('div', { className: 'jl-room' },
            h('div', { className: 'jl-title-wrap' },
              h('div', { className: 'jl-logo-tile' }, h(Icon, { name: 'whale', size: 26 })),
              h('div', null, h('h2', { className: 'jl-title' }, '鲸鱼郎'), h('p', { className: 'jl-subtitle' }, '三头身 Q 版 · DeepSeek 桌宠 · 角色房间'))),
            h(Notice, { notice: { kind: 'error', text: `暂时连不上鲸鱼郎的后台：${loadError || '没有状态数据'}` } }),
            h('div', { className: 'jl-inline' }, h(Button, { kind: 'primary', icon: 'refresh', onClick: () => setReloadNonce((n) => n + 1) }, '重试'))))
      }

      const pet = status.pet || {}
      const outfitList = (assets.costumes && assets.costumes.length ? assets.costumes : DEFAULT_OUTFITS)
        .map((entry) => ({ ...(DEFAULT_OUTFITS.find((x) => x.id === entry.id) || {}), ...entry }))
      const activeOutfit = outfitList.find((item) => item.id === pet.outfit) || outfitList[0]
      const previewReady = Boolean(assets.anyCoreReady) && activeOutfit?.coreReady
      const previewUrl = previewReady && activeOutfit?.previewRel ? `/dsh-jingyulang/static/assets/${String(activeOutfit.previewRel).split('/').map(encodeURIComponent).join('/')}` : ''
      const awake = Boolean(status.awake)
      const busyAny = Boolean(busy)
      const artReady = Boolean(assets.complete)
      const coreReady = Boolean(assets.anyCoreReady)

      const renderRoom = () => h(React.Fragment, null,
        h('div', { className: 'jl-hero' },
          h('div', { className: 'jl-stage', role: 'img', 'aria-label': previewUrl ? `鲸鱼郎 · ${activeOutfit.name}` : '鲸鱼郎立绘待入库' },
            previewUrl ? h('img', { className: 'jl-stage-preview', src: previewUrl, alt: `鲸鱼郎 · ${activeOutfit.name}` }) : h(StageFallback, { assets })),
          h('div', { className: 'jl-room-side' },
            h('div', { className: 'jl-side-card' },
              h('div', { className: 'jl-side-title' },
                h('h3', null, `${pet.outfitName || activeOutfit?.name || '鲸鱼郎'} · ${BODY_LABEL[pet.outfitBody || activeOutfit?.body] || ''}`),
                h(StatPill, { tone: pet.asleep ? 'neutral' : 'success', dot: true }, pet.asleep ? '休息中' : '醒着')),
              say ? h('p', { className: 'jl-say', role: 'status' }, say) : null,
              h('div', { className: 'jl-meters' },
                h(Meter, { label: '心情', value: pet.mood, tone: 'mood' }),
                h(Meter, { label: '亲近', value: pet.affection, tone: 'affection' }),
                h(Meter, { label: '精力', value: pet.energy, tone: 'energy' })),
              h('div', { className: 'jl-actions-row' },
                h('div', { className: 'jl-inline' },
                  h(Button, { kind: 'primary', icon: 'play', onClick: openPet, disabled: busyAny, title: '在桌面上打开透明桌宠窗口' }, busy === 'open-pet' ? '正在打开…' : '打开桌宠'),
                  h(Button, { icon: 'chat', onClick: openChat, disabled: busyAny }, busy === 'open-chat' ? '正在打开…' : '打开聊天')),
                h(Button, { kind: 'ghost', icon: pet.asleep ? 'sun' : 'moon', onClick: toggleRest, disabled: busyAny }, busy === 'rest' ? '稍等…' : pet.asleep ? '唤醒' : '让他休息'))),
            h('div', { className: 'jl-side-card' },
              h('div', { className: 'jl-side-title' }, h('h3', null, '轻轻碰一下'), h('span', { className: 'jl-desc' }, '抚摸互动不需要打开聊天窗')),
              h('div', { className: 'jl-touch-grid' }, QUICK_TOUCH.map((item) => h('button', {
                key: item.zone, type: 'button', className: 'jl-touch', disabled: busyAny || pet.asleep === true,
                onClick: () => quickTouch(item.zone), title: item.label,
              }, h(Icon, { name: item.icon, size: 20 }), item.label))),
              h('div', { className: 'jl-subhead' },
                h('span', { className: 'jl-subhead-title' }, '动作与姿势'),
                h('span', { className: 'jl-field-hint' }, pet.asleep ? '睡着时一直趴着' : '在桌宠窗口里播放')),
              h('div', { className: 'jl-touch-grid' }, POSE_ACTIONS.map((item) => {
                const disabled = busyAny || pet.asleep || !status.windows?.pet
                const title = pet.asleep ? '先唤醒鲸鱼郎' : !status.windows?.pet ? '先打开桌宠窗口' : item.label
                return h('button', {
                  key: item.action, type: 'button', className: 'jl-touch', disabled,
                  onClick: () => sendAction(item.action), title,
                }, h(Icon, { name: item.icon, size: 20 }), busy === `action:${item.action}` ? '播放中…' : item.label)
              })),
              h('p', { className: 'jl-note' },
                pet.asleep
                  ? '现在是睡眠趴姿，会一直保持到醒来；醒来后可以手动点「趴一会儿」「抱尾巴」或「伸懒腰」。'
                  : '「趴一会儿」约 6 秒后自动回待机，「抱尾巴」约 4 秒，「伸懒腰」约 3.6 秒。'),
              h('p', { className: 'jl-note' }, pet.totalTouches ? `已经一起打过 ${pet.totalTouches} 次招呼。` : '轻轻摸一下，他会记得吗？')))))

      const renderScaleCard = () => {
        const scale = Math.min(1.8, Math.max(0.6, Number(config?.pet?.scale) || 1))
        const scaleText = scaleStatus === 'saving'
          ? '正在实时调整并自动保存…'
          : scaleStatus === 'error'
            ? '保存失败，请再试一次'
            : scaleStatus === 'saved' ? '已自动保存' : '拖动即生效 · 自动保存'
        const winOpen = Boolean(status.windows?.pet)
        return h(Card, {
          title: '桌宠窗口大小',
          desc: winOpen
            ? '拖动滑块时桌宠窗口会立刻跟着缩放，并自动保存；不需要再点「保存设置」。'
            : '桌宠窗口尚未打开；现在拖动也会自动保存，下次打开时按新大小显示。',
        },
        h('div', { className: 'jl-range-row' },
          h('input', {
            className: 'jl-input', type: 'range', min: 0.6, max: 1.8, step: 0.05,
            value: scale, 'aria-label': '桌宠窗口缩放',
            onChange: (event) => changeScale(event.target.value),
          }),
          h('span', { className: 'jl-range-value' }, `${scale.toFixed(2)}×`)),
        h('div', { className: 'jl-range-meta' },
          h('span', null, '0.60× 小'),
          h('span', { className: `jl-range-state${scaleStatus === 'error' ? ' is-error' : ''}` }, scaleText),
          h('span', null, '大 1.80×')))
      }

      const renderOutfits = () => h(Card, {
        title: '六套服装', desc: '六套衣服，共用同一个三头身 Q 版鲸鱼郎。',
      },
      h('div', { className: 'jl-outfits' }, outfitList.map((item) => h(OutfitCard, {
        key: item.id, item, info: item, active: pet.outfit === item.id,
        busy: busyAny, onSelect: chooseOutfit,
      }))),
      h('div', { className: `jl-art-banner${artReady ? ' is-ok' : coreReady ? '' : ' is-warn'}` },
        h(Icon, { name: artReady ? 'check' : 'info', size: 16 }),
        h('div', null,
          h('div', null, artReady ? '分层素材齐备。' : coreReady ? assets.hint : `当前为待入库态：${assets.hint}`),
          h('div', { className: 'jl-field-hint' },
            artReady ? '桌宠窗口会按当前服装加载正面分层素材。' : `核心缺口 ${assets.missingCoreFiles} 项。把最终 2048×3072 透明分层 PNG 放入插件的 assets/ 目录，再运行素材校验与预览构建即可启用；参考图不会被当成最终立绘。`))))

      const renderCare = () => h(React.Fragment, null,
        h('div', { className: 'jl-grid' },
          h('div', { className: 'jl-col' },
            h(Card, { title: '桌宠窗口', desc: '桌宠是独立透明置顶窗口；不改造 DSH 主界面。' },
              h(SwitchRow, { label: '启用桌宠互动', desc: '关闭后抚摸不回应，聊天与记忆仍然可用。', checked: Boolean(field('pet.enabled')), onChange: (v) => setField('pet.enabled', v) }),
              h(SwitchRow, { label: '窗口置顶', desc: '独立桌宠浮在其他窗口上方。', checked: Boolean(field('pet.alwaysOnTop')), onChange: (v) => setField('pet.alwaysOnTop', v) }),
              h(SwitchRow, { label: 'Edge 回退使用洋红抠色', desc: '没有 Electron 时的备用方案；出现洋红边可以关掉。', checked: Boolean(field('pet.chromaKey')), onChange: (v) => setField('pet.chromaKey', v) }),
              h('div', { className: 'jl-grid', style: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' } },
                h(Field, { label: '一句话停留（毫秒）' }, h(Input, { type: 'number', value: field('pet.speechMs'), min: 2000, max: 30000, step: 500, onChange: (v) => setField('pet.speechMs', v) })),
                h(Field, { label: '连续抚摸回应冷却（毫秒）' }, h(Input, { type: 'number', value: field('pet.touchCooldownMs'), min: 150, max: 3000, step: 50, onChange: (v) => setField('pet.touchCooldownMs', v) })))),
            h(Card, { title: '数据位置', desc: '所有设置都保存在插件自己的配置里，不修改 DSH 主设置。' },
              h('div', { className: 'jl-inline' },
                h(Button, { kind: 'ghost', icon: 'folder', onClick: () => openFolder('root'), disabled: busyAny }, '打开数据目录'),
                h(Button, { kind: 'ghost', icon: 'folder', onClick: () => openFolder('memory'), disabled: busyAny }, '打开记忆目录')),
              h('p', { className: 'jl-note' }, `人设、重要信息记忆、全天总结和对话历史都在 ${status.paths?.root || '数据目录'}。`))),
          h('div', { className: 'jl-col' },
            h(Card, { title: '作息与生物钟', desc: '休息时会合上聊天、整理当天记忆；手动唤醒可以压住生物钟 10 分钟。' },
              h(SwitchRow, { label: '启用作息', desc: '关闭 = 一直醒着。', checked: Boolean(field('schedule.enabled')), onChange: (v) => setField('schedule.enabled', v) }),
              h('div', { className: 'jl-grid', style: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' } },
                h(Field, { label: '醒来时间' }, h(Input, { type: 'time', value: field('schedule.wake'), onChange: (v) => setField('schedule.wake', v) })),
                h(Field, { label: '睡觉时间' }, h(Input, { type: 'time', value: field('schedule.sleep'), onChange: (v) => setField('schedule.sleep', v) })))),
            h(Card, { title: '约定提醒与记忆', desc: '主动消息不再随机触发，只保留你明确约好的提醒。' },
              h('p', { className: 'jl-note', style: { marginTop: 0 } }, '醒着时会检查重要信息里的日期约定，并通过桌宠聊天提醒你。'),
              h('p', { className: 'jl-note' }, '休息时会整理当天的单轮对话总结；「整理今天」「压缩旧日记」仍可在「人格与记忆」里手动操作。')))),
        h('div', { className: 'jl-actions-row' },
          h('span', { className: 'jl-field-hint' }, '本页改动先保存在草稿里，点击右侧按钮才会写入；桌宠大小在「房间」页拖动即生效。'),
          h(Button, { kind: 'primary', icon: 'save', onClick: saveDraft, disabled: busyAny }, busy === 'save-config' ? '保存中…' : '保存设置')))

      const renderPersona = () => h(React.Fragment, null,
        h('div', { className: 'jl-grid' },
          h(Card, { title: '人设人格卡（固定）', desc: '这决定鲸鱼郎是谁、如何说话、如何理解你。第一次填写直接保存；已有内容后再改需要连续确认三次。', className: '' },
            h('div', { className: 'jl-inline', style: { marginBottom: '9px' } },
              h(StatPill, { tone: persona?.exists ? 'success' : 'warn', dot: true }, persona?.exists ? '已填写' : '尚未填写'),
              persona?.updatedAt ? h('span', { className: 'jl-field-hint' }, `上次修改 ${persona.updatedAt}`) : null,
              h('span', { className: 'jl-field-hint' }, `${persona?.bytes || 0} 字节`)),
            h(TextArea, { value: personaDraft, onChange: setPersonaDraft, rows: 14, className: 'jl-textarea-tall', placeholder: '写下鲸鱼郎是谁：身份与来历 / 说话气质 / 朋友间的关心 / 在意什么、不会做什么。' }),
            h('div', { className: 'jl-actions-row' },
              h(Button, { kind: 'primary', icon: 'save', onClick: savePersona, disabled: busyAny }, busy === 'save-persona' ? '保存中…' : '保存人设'),
              h(Button, { kind: 'ghost', onClick: loadTemplate, disabled: busyAny }, '载入模板'))),
          h('div', { className: 'jl-col' },
            h(Card, { title: '重要信息记忆', desc: '只读。每次聊天前都会读；由插件在聊天结束时自动维护。' },
              h('pre', { className: 'jl-pre' }, importantText || '（还没有内容）'),
              h('div', { className: 'jl-field-hint', style: { marginTop: '7px' } }, `当前 ${fmtBytes(status.memory?.importantBytes || 0)} · 全天总结 ${status.memory?.dailyCount || 0} 份 · 今日单轮 ${status.memory?.conversationCount || 0} 份`)),
            h(Card, {
              title: '记忆文件',
              actions: h(React.Fragment, null,
                h(Button, { kind: 'small', onClick: finalizeDay, disabled: busyAny }, '整理今天'),
                h(Button, { kind: 'small', onClick: consolidate, disabled: busyAny }, '压缩旧日记')),
            },
            memories.length ? h('div', { className: 'jl-memory-list' }, memories.map((item) => h('button', {
              key: `${item.kind}:${item.path}`, type: 'button',
              className: `jl-memory-item${memoryPreview?.name === item.name ? ' is-active' : ''}`,
              onClick: () => openMemory(item),
            }, h('span', { className: 'jl-memory-kind' }, KIND_LABEL[item.kind] || item.kind), h('span', { className: 'jl-memory-name' }, item.name), h('span', { className: 'jl-memory-meta' }, fmtBytes(item.bytes))))) : h('div', { className: 'jl-empty' }, '还没有记忆文件。'),
            memoryPreview ? h('div', null,
              h('div', { className: 'jl-field-hint', style: { marginTop: '10px' } }, memoryPreview.name),
              h('pre', { className: 'jl-pre' }, memoryPreview.text)) : null))))

      const renderModel = () => h(React.Fragment, null,
        h('div', { className: 'jl-grid' },
          h(Card, { title: 'DeepSeek 连接', desc: '聊天与记忆整理共用同一个模型。模型固定为 deepseek-flash。' },
            h(Field, { label: 'Base URL' }, h(Input, { value: field('llm.baseUrl'), onChange: (v) => setField('llm.baseUrl', v), placeholder: 'https://api.deepseek.com' })),
            h(Field, { label: 'API Key', hint: '留空保存不会清掉旧 key；也可以使用 DSH 的 DeepSeek 凭据或 DEEPSEEK_API_KEY 环境变量。' }, h(Input, { type: 'password', value: field('llm.apiKey') || '', onChange: (v) => setField('llm.apiKey', v), placeholder: config?.llm?.apiKeySet ? '已设置（留空保持不变）' : '未设置' })),
            h('div', { className: 'jl-grid', style: { gridTemplateColumns: 'repeat(2, minmax(0, 1fr))', gap: '10px' } },
              h(Field, { label: '上下文窗口（tokens）' }, h(Input, { type: 'number', value: field('llm.contextLimit'), min: 8000, max: 200000, step: 1000, onChange: (v) => setField('llm.contextLimit', v) })),
              h(Field, { label: '温度' }, h(Input, { type: 'number', value: field('llm.temperature'), min: 0, max: 2, step: 0.05, onChange: (v) => setField('llm.temperature', v) })),
              h(Field, { label: '单次最大输出' }, h(Input, { type: 'number', value: field('llm.maxTokens'), min: 64, max: 8192, step: 32, onChange: (v) => setField('llm.maxTokens', v) })),
              h(Field, { label: '请求超时（毫秒）' }, h(Input, { type: 'number', value: field('llm.timeoutMs'), min: 10000, max: 600000, step: 5000, onChange: (v) => setField('llm.timeoutMs', v) }))),
            h('div', { className: 'jl-actions-row' },
              h(Button, { icon: 'refresh', onClick: testLLM, disabled: busyAny }, busy === 'llm-test' ? '测试中…' : '先保存，再测试连接'),
              h(StatPill, { tone: status.llm?.configured ? 'success' : 'warn', dot: true }, status.llm?.configured ? `已配置 · ${status.llm.model}` : '尚未配置 API Key'))),
          h('div', { className: 'jl-col' },
            h(Card, { title: '共享数据目录', desc: '人设、记忆卡、对话历史都在这里；换目录不会自动搬迁旧数据。' },
              h(Field, { label: '数据目录' }, h(Input, { value: field('dataDir'), onChange: (v) => setField('dataDir', v) })),
              h('div', { className: 'jl-inline', style: { marginTop: '10px' } },
                h(Button, { kind: 'ghost', icon: 'folder', onClick: () => openFolder('root'), disabled: busyAny }, '打开目录'))),
            h(Card, { title: '窗口与令牌', desc: '窗口令牌只用于独立桌宠/聊天窗口的本地鉴权；DSH 自己的登录态不经过它。' },
              h('div', { className: 'jl-inline' },
                h(Button, { kind: 'ghost', icon: 'refresh', onClick: closeWindows, disabled: busyAny }, '关闭所有桌宠窗口'),
                h(Button, { kind: 'danger', icon: 'refresh', onClick: rotateToken, disabled: busyAny }, '重置窗口令牌')),
              h('p', { className: 'jl-note' }, `插件版本 ${status.version || '0.2.0'} · 当前配置：${config?.pet?.outfit || 'prince'}`)))),
        h('div', { className: 'jl-actions-row' },
          h('span', { className: 'jl-field-hint' }, '模型与数据路径修改后请保存；旧窗口需要使用新令牌重新打开。'),
          h(Button, { kind: 'primary', icon: 'save', onClick: saveDraft, disabled: busyAny }, busy === 'save-config' ? '保存中…' : '保存设置')))

      return h(React.Fragment, null, rootStyle,
        h('div', { className: 'jl-room' },
          h('div', { className: 'jl-room-head' },
            h('div', { className: 'jl-title-wrap' },
              h('div', { className: 'jl-logo-tile' }, h(Icon, { name: 'whale', size: 26 })),
              h('div', null,
                h('h2', { className: 'jl-title' }, '鲸鱼郎'),
                h('p', { className: 'jl-subtitle' }, '三头身 Q 版 · DeepSeek 桌宠 · 喜欢海洋和小谜题的桌面伙伴'))),
            h('div', { className: 'jl-head-actions' },
              h(StatPill, { tone: awake ? 'success' : 'neutral', dot: true }, awake ? '醒着' : '休息中'),
              h(StatPill, { tone: artReady ? 'success' : 'warn', dot: true }, artReady ? '分层齐备' : coreReady ? '核心可渲染' : '立绘待入库'),
              h(StatPill, { tone: status.windows?.pet ? 'success' : 'neutral', dot: true }, status.windows?.pet ? '桌宠窗口已开' : '桌宠窗口未开'))),
          h(Notice, { notice }),
          h('div', { className: 'jl-tabs', role: 'tablist', 'aria-label': '鲸鱼郎设置' }, TABS.map((item) => h('button', {
            key: item.id, type: 'button', role: 'tab', 'aria-selected': tab === item.id,
            className: `jl-tab${tab === item.id ? ' is-active' : ''}`, onClick: () => setTab(item.id),
          }, item.label))),
          tab === 'room' ? h(React.Fragment, null, renderRoom(), renderScaleCard(), renderOutfits()) : null,
          tab === 'care' ? renderCare() : null,
          tab === 'persona' ? renderPersona() : null,
          tab === 'model' ? renderModel() : null,
          h('div', { className: 'jl-footer-note' },
            '打开桌宠后，移近鼠标，他会看向你。')))
    }

    function JingyulangNavIcon(props) {
      return h(Icon, { name: 'whale', size: Math.max(16, Number(props?.size) || 20) })
    }

    function apply(ctx) {
      ctx.slots.inject('settings.section', () => ctx.slots.register(
        { name: 'settings.section', id: 'jingyulang', order: 7, label: () => '鲸鱼郎' },
        JingyulangRoom,
      ))
      ctx.slots.inject('settings.section.icon', () => ctx.slots.register(
        { name: 'settings.section.icon', id: 'jingyulang' },
        JingyulangNavIcon,
      ))
    }

    return { name: 'dsh-jingyulang', inject: ['slots'], apply, JingyulangRoom }
  },
})
