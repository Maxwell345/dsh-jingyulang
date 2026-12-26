#!/usr/bin/env node
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AssetCatalog } from '../lib/assets.js'
import { findBrowser, findElectron } from '../lib/window-shell.js'

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const checks = []
const ok = (name, detail = '') => checks.push({ ok: true, name, detail })
const info = (name, detail = '') => checks.push({ ok: true, name, detail, info: true })
const bad = (name, detail = '') => checks.push({ ok: false, name, detail })

for (const rel of [
  'package.json', 'cordis.patch.yml', 'icon.svg', 'locale/zh.json', 'locale/en.json',
  'lib/index.js', 'lib/client.js', 'lib/assets.js', 'lib/prompts.js', 'lib/pet.js',
  'web/pet.html', 'web/pet.css', 'web/pet.js', 'web/chat.html', 'web/chat.js', 'web/chat.css',
  'web/activity.html', 'web/activity.js', 'web/activity.css',
  'pet/electron-app/main.js', 'pet/electron-app/preload.js',
  'pet/live2d/avatar.js', 'pet/live2d/eye-tracking.js', 'pet/live2d/motion.js',
  'assets/manifest.json', 'persona-template.md', 'README.md', 'INSTALL.md',
  'tools/assets/build_assets.py',
]) {
  const file = path.join(ROOT, rel)
  try {
    const stat = fs.statSync(file)
    if (stat.isFile() && stat.size > 40) ok(rel, `${stat.size} B`)
    else bad(rel, `文件过小：${stat.size} B`)
  } catch { bad(rel, '不存在') }
}

const catalog = new AssetCatalog({ assetRoot: path.join(ROOT, 'assets') })
const status = catalog.status()
if (status.ok) ok('manifest 结构校验', `${(status.costumes || []).length} 套服装`)
else bad('manifest 结构校验', (status.manifestErrors || []).join('；') || status.error)
if (status.complete && status.costumes.every(c => c.body === 'chibi' && c.headUnits === 3)) ok('最终分层美术', '三头身 Q 版 · 六套服装与姿势层齐备')
else if (status.anyCoreReady) bad('最终分层美术', `部分可用 · 核心缺口 ${status.missingCoreFiles} 项 · 姿势/表情待补`)
else bad('最终分层美术', `尚未入库（核心缺口 ${status.missingCoreFiles} 项）—— 房间与桌宠会显示「立绘待入库」`)

const dataRoot = process.env.JINGYULANG_DATA_DIR || 'F:\\MaleDS\\data'
const electron = findElectron(dataRoot)
if (electron) ok('Electron 运行时', electron)
else info('Electron 运行时', '未找到；可运行 tools/install-electron.ps1，或将使用 Edge 回退')
const browser = findBrowser()
if (browser) info('浏览器回退', browser)
else info('浏览器回退', '未找到；如果 Electron 可用则不受影响')

const failed = checks.filter((item) => !item.ok)
for (const item of checks) {
  const mark = item.ok ? (item.info ? '·' : '✓') : '✗'
  console.log(`${mark} ${item.name}${item.detail ? ` — ${item.detail}` : ''}`)
}
console.log('')
if (failed.length) {
  console.log(`有 ${failed.length} 项基础自检未通过。`)
  process.exitCode = 1
} else if (status.anyCoreReady) {
  console.log('基础自检通过。进入 DSH「设置 → 鲸鱼郎」检查角色房间并打开桌宠。')
} else {
  console.log('代码与配置自检通过；最终分层美术仍待入库。运行 npm run assets:validate:plan 查看缺口清单。')
}
