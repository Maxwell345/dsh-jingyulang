#!/usr/bin/env node
/**
 * 本地开发预览：用临时数据目录挂载真实 Host 路由，不读写用户数据，不改 DSH profile。
 *   node tools/preview.mjs [port]
 * 连接服务由本脚本 stub 为本地信任，便于直接用浏览器查看桌宠页与 API。
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import http from 'node:http'

const port = Number(process.argv[2] || 17890)
const home = fs.mkdtempSync(path.join(os.tmpdir(), 'jingyulang-preview-'))
process.env.DSH_HOME = home
process.env.JINGYULANG_DATA_DIR = path.join(home, 'data')

const { default: plugin, ROUTE } = await import('../lib/index.js')
const routes = []
const cleanups = []
const connection = {
  authentication: {
    authenticate: () => ({ peer: { id: 'preview-browser', principal: { kind: 'owner' } } }),
  },
}
const ctx = {
  connection,
  get: (name) => (name === 'connection' ? connection : undefined),
  webServer: {
    port,
    getOrigin: () => `http://127.0.0.1:${port}`,
    register: (r) => { routes.push(r); return () => {} },
  },
  effect: (factory) => { cleanups.push(factory()) },
}
plugin.apply(ctx)
const server = http.createServer((req, res) => routes[0].handler(req, res, { id: 'local-preview' }))
await new Promise((resolve) => server.listen(port, '127.0.0.1', resolve))
const base = `http://127.0.0.1:${port}`
const cfg = JSON.parse(fs.readFileSync(path.join(home, 'jingyulang', 'config.json'), 'utf8'))
console.log(`pet:       ${base}${ROUTE}/pet?token=${encodeURIComponent(cfg.windowToken)}`)
console.log(`chat:      ${base}${ROUTE}/chat?token=${encodeURIComponent(cfg.windowToken)}`)
console.log(`assets:    ${base}${ROUTE}/api/assets/status`)
console.log(`preview:   ${base}${ROUTE}/static/assets/build/preview.html`)
console.log(`data:      ${home}`)
console.log('三头身 Q 版 · 临时数据只在本预览进程内使用；Ctrl-C 停止并清理。')

const stop = async () => {
  for (const cleanup of cleanups) { try { cleanup() } catch {} }
  await new Promise((resolve) => server.close(resolve))
  try { fs.rmSync(home, { recursive: true, force: true }) } catch {}
  process.exit(0)
}
process.on('SIGINT', stop)
process.on('SIGTERM', stop)
