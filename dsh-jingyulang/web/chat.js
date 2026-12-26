const $ = (selector) => document.querySelector(selector)
const log = $('#chatLog')
const input = $('#input')
const sendBtn = $('#btnSend')
const typing = $('#typing')
const badge = $('#awakeBadge')
const sub = $('#chatSub')
const API = '/dsh-jingyulang/api'
const params = new URLSearchParams(location.search)
const isPanel = params.get('panel') === '1' || window.self !== window.top

const EMPTY_MARK = '<svg viewBox="0 0 64 64" aria-hidden="true"><path d="M7 36c4-11 13-17 24-16 8 .4 14 4 18 10 4-.5 7-2.5 9-6 .8 5 .3 10-1.7 14 2.2 1 4.3 2.8 6.2 5-5.8-1.5-11.2-1.4-16.5.8C39.5 50 31 53 22 51.6 12.5 50.2 6.5 44.5 6 36Z" fill="#4d88d2"/><circle cx="23" cy="28.5" r="2.6" fill="#10264a"/><circle cx="24" cy="27.7" r=".8" fill="#fff"/><path d="M32 39c3 2 6 2.5 9 1.6" fill="none" stroke="#19417a" stroke-width="2" stroke-linecap="round"/></svg>'

if (isPanel) document.body.classList.add('panel-mode')

let streaming = false
let controller = null
let sendSeq = 0
let currentAssistant = null
let currentText = ''
let emptyEl = null

function scrollBottom() { log.scrollTop = log.scrollHeight }

function clearEmpty() {
  if (emptyEl) { emptyEl.remove(); emptyEl = null }
}

function createEmpty() {
  const wrap = document.createElement('div')
  wrap.className = 'chat-empty'
  wrap.id = 'chatEmpty'
  const mark = document.createElement('div')
  mark.className = 'empty-mark'
  mark.innerHTML = EMPTY_MARK
  const title = document.createElement('p')
  title.textContent = '和鲸鱼郎说点什么。'
  const muted = document.createElement('p')
  muted.className = 'muted'
  muted.textContent = '他记得重要的事。合上聊天时，这一轮会沉成「单轮对话总结日记」。'
  wrap.append(mark, title, muted)
  return wrap
}

function showEmpty() {
  clearEmpty()
  emptyEl = createEmpty()
  log.appendChild(emptyEl)
}

function timeText(at) {
  try { return new Date(at).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' }) } catch { return '' }
}

function appendMessage(role, text, { proactive = false, at = Date.now() } = {}) {
  clearEmpty()
  const wrap = document.createElement('div')
  wrap.className = `msg ${role}${proactive ? ' proactive' : ''}`
  const who = document.createElement('div')
  who.className = 'who'
  who.textContent = role === 'assistant' ? '鲸' : '你'
  const body = document.createElement('div')
  body.className = 'bubble'
  body.textContent = text
  const meta = document.createElement('div')
  meta.className = 'meta'
  meta.textContent = timeText(at)
  const col = document.createElement('div')
  col.append(body, meta)
  wrap.append(who, col)
  log.appendChild(wrap)
  scrollBottom()
  return { wrap, body, meta }
}

function showTyping(on) {
  typing.hidden = !on
  if (on) scrollBottom()
}

async function api(path, options = {}) {
  const response = await fetch(API + path, {
    ...options,
    headers: { accept: 'application/json', ...(options.body ? { 'content-type': 'application/json' } : {}), ...(options.headers || {}) },
    credentials: 'same-origin',
  })
  const data = await response.json().catch(() => ({}))
  if (!response.ok) throw new Error(data.error || `HTTP ${response.status}`)
  return data
}

function notifyParentSpeaking(on) {
  try {
    if (window.parent !== window) window.parent.postMessage({ type: 'jingyulang:speaking', speaking: Boolean(on) }, location.origin)
  } catch {}
}

async function loadHistory() {
  try {
    const r = await api('/chat/history?channel=pet-chat&limit=120')
    log.replaceChildren()
    emptyEl = null
    if (!r.messages?.length) { showEmpty(); return }
    for (const message of r.messages) {
      if (message.role !== 'user' && message.role !== 'assistant') continue
      appendMessage(message.role, message.content, { proactive: Boolean(message.proactive), at: message.at })
    }
  } catch (err) {
    showEmpty()
  }
}

async function loadStatus() {
  try {
    const r = await api('/status')
    const s = r.status
    badge.textContent = s.awake ? '醒着' : '休息中'
    badge.className = `chat-badge${s.awake ? '' : ' off'}`
    sub.textContent = [s.awake ? '在线' : '正在休息', s.llm.configured ? s.llm.model : '模型未配置'].filter(Boolean).join(' · ')
  } catch {}
}

function markInterrupted(reason) {
  if (!currentAssistant) return
  if (!currentText.trim()) {
    const span = document.createElement('span')
    span.className = 'interrupted'
    span.textContent = reason === 'new' ? '（被新消息打断）' : '（被打断）'
    currentAssistant.body.replaceChildren(span)
  } else {
    const span = document.createElement('span')
    span.className = 'interrupted'
    span.textContent = reason === 'new' ? '（被新消息打断）' : '（被打断）'
    currentAssistant.body.append(document.createElement('br'), span)
  }
}

function abortCurrent(reason = 'barge') {
  if (controller) { try { controller.abort() } catch {} controller = null }
  if (streaming) {
    streaming = false
    showTyping(false)
    markInterrupted(reason)
    notifyParentSpeaking(false)
  }
  currentAssistant = null
  currentText = ''
}

async function sendMessage(rawText) {
  const text = String(rawText || '').trim()
  if (!text) return
  if (streaming) abortCurrent('new')
  const mySeq = ++sendSeq
  input.value = ''
  autoSize()
  appendMessage('user', text)
  showTyping(true)
  currentText = ''
  currentAssistant = null
  const ctrl = new AbortController()
  controller = ctrl
  streaming = true
  notifyParentSpeaking(true)
  try {
    const response = await fetch(`${API}/chat/send`, {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'content-type': 'application/json', accept: 'text/event-stream' },
      body: JSON.stringify({ channel: 'pet-chat', text, stream: true }),
      signal: ctrl.signal,
    })
    if (!response.ok) {
      const txt = await response.text()
      throw new Error(txt.slice(0, 300) || `HTTP ${response.status}`)
    }
    const reader = response.body.getReader()
    const decoder = new TextDecoder()
    let buffer = ''
    let done = false
    while (!done) {
      const { value, done: readerDone } = await reader.read()
      if (readerDone) break
      buffer += decoder.decode(value, { stream: true })
      let idx
      while ((idx = buffer.indexOf('\n\n')) >= 0) {
        const block = buffer.slice(0, idx)
        buffer = buffer.slice(idx + 2)
        for (const line of block.split(/\r?\n/)) {
          if (!line.startsWith('data:')) continue
          const data = line.slice(5).trim()
          if (!data) continue
          let event
          try { event = JSON.parse(data) } catch { continue }
          if (event.type === 'delta') {
            if (!currentAssistant) {
              showTyping(false)
              currentAssistant = appendMessage('assistant', '')
            }
            currentText += event.text
            currentAssistant.body.textContent = currentText
            scrollBottom()
          } else if (event.type === 'done') {
            if (!currentAssistant) currentAssistant = appendMessage('assistant', event.text || '')
            else currentAssistant.body.textContent = event.text || currentText
            currentText = event.text || currentText
            done = true
          } else if (event.type === 'aborted') {
            done = true
          } else if (event.type === 'error') {
            throw new Error(event.error || '模型错误')
          }
        }
      }
    }
    if (currentAssistant?.meta) currentAssistant.meta.textContent = timeText(Date.now())
    showTyping(false)
  } catch (err) {
    if (err.name === 'AbortError') {
      markInterrupted('barge')
    } else {
      showTyping(false)
      if (currentAssistant) currentAssistant.body.textContent = `（连接不上：${err.message}）`
      else appendMessage('assistant', `（连接不上：${err.message}）`)
    }
  } finally {
    notifyParentSpeaking(false)
    if (mySeq === sendSeq) {
      streaming = false
      controller = null
      currentAssistant = null
      currentText = ''
      showTyping(false)
    }
    loadStatus()
  }
}

function autoSize() {
  input.style.height = 'auto'
  input.style.height = `${Math.min(120, input.scrollHeight)}px`
}
input.addEventListener('input', autoSize)
input.addEventListener('keydown', (event) => {
  if (event.key === 'Enter' && !event.shiftKey) {
    event.preventDefault()
    sendMessage(input.value)
  }
})
sendBtn.addEventListener('click', () => sendMessage(input.value))

async function foldChat() {
  if (isPanel && window.parent !== window) {
    window.parent.postMessage({ type: 'jingyulang:fold-chat' }, location.origin)
    return
  }
  try { await fetch(`${API}/chat/close`, { method: 'POST', credentials: 'same-origin', headers: { 'content-type': 'application/json' }, body: '{}' }) } catch {}
  try { window.close() } catch {}
  setTimeout(() => { try { window.close() } catch {} }, 200)
}
$('#btnCloseChat').addEventListener('click', foldChat)

window.addEventListener('pagehide', () => {
  if (isPanel) return
  try {
    navigator.sendBeacon(`${API}/chat/close`, new Blob(['{}'], { type: 'application/json' }))
  } catch {}
})

function connectEvents() {
  try {
    const source = new EventSource(`${API}/chat/events`)
    source.onmessage = (event) => {
      try {
        const data = JSON.parse(event.data)
        if (data.type === 'message' && data.message) {
          appendMessage('assistant', data.message.content, { proactive: true, at: data.message.at })
        }
      } catch {}
    }
  } catch {}
}

await loadStatus()
await loadHistory()
connectEvents()
setInterval(loadStatus, 10000)
try { input.focus({ preventScroll: true }) } catch {}
