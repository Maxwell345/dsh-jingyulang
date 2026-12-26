#!/usr/bin/env node
/**
 * Run tools/assets/build_assets.py with the Python shipped in the DSH runtime
 * (or JINGYULANG_PYTHON / python on PATH), forwarding all arguments.
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)))
const script = path.join(root, 'tools', 'assets', 'build_assets.py')
const home = process.env.DSH_HOME || path.join(os.homedir(), '.dsh')
const candidates = [
  process.env.JINGYULANG_PYTHON,
  process.env.DSH_PYTHON,
  path.join(home, 'dsh-runtimes', 'dsh-primary-runtime', 'dependencies', 'python', 'python.exe'),
  'python',
  'python3',
  'py',
].filter(Boolean)

let chosen = ''
for (const candidate of candidates) {
  if (candidate === 'python' || candidate === 'python3' || candidate === 'py' || fs.existsSync(candidate)) {
    const probe = spawnSync(candidate, ['-c', 'import PIL; print(PIL.__version__)'], { stdio: 'ignore', windowsHide: true })
    if (probe.status === 0) { chosen = candidate; break }
  }
}
if (!chosen) {
  console.error('找不到带 Pillow 的 Python。请设置 JINGYULANG_PYTHON，或确认 DSH 运行时包含 Pillow。')
  process.exit(2)
}
const result = spawnSync(chosen, [script, ...process.argv.slice(2)], { stdio: 'inherit', cwd: root, windowsHide: true, env: { ...process.env, PYTHONIOENCODING: 'utf-8' } })
process.exit(result.status ?? 1)
