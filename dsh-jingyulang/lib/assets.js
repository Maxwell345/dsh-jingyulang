import fs from 'node:fs'
import path from 'node:path'

export const OUTFIT_IDS = ['prince', 'suit', 'whiteshirt', 'bartender', 'shota', 'maleservant']
export const EXPECTED_STATES = [
  'idle_breathe', 'blink', 'glance', 'surprised', 'shy',
  'lie_down', 'tail_wrap', 'stretch', 'pet_head', 'pet_ear', 'pet_hand', 'pet_tail',
]
export const EXPECTED_BODIES = { chibi: 3 }
const SAFE_RELATIVE = /^[a-zA-Z0-9_./-]+$/

/** Resolve a manifest-relative asset path without ever escaping assetRoot. */
export function resolveAssetPath(assetRoot, rel) {
  if (typeof rel !== 'string' || !rel || !SAFE_RELATIVE.test(rel)) return null
  const normalized = rel.replaceAll('\\', '/')
  if (normalized.startsWith('/') || normalized.split('/').includes('..')) return null
  const root = path.resolve(assetRoot)
  const target = path.resolve(root, ...normalized.split('/'))
  if (target !== root && !target.startsWith(root + path.sep)) return null
  return target
}

function substitute(template, body, costume = '') {
  return String(template).replaceAll('{body}', body).replaceAll('{costume}', costume)
}

/** Validate the structural contract that both the engine and the art pipeline rely on. */
export function validateManifestShape(manifest) {
  const errors = []
  const warnings = []
  const fail = (message) => errors.push(message)
  if (!manifest || typeof manifest !== 'object') return { errors: ['manifest 不是对象'], warnings }
  if (manifest.version !== 1) fail('version 必须为 1')
  if (manifest.character !== 'jingyulang') fail('character 必须为 jingyulang')
  if (manifest.canvas?.width !== 2048 || manifest.canvas?.height !== 3072) fail('画布必须为 2048×3072')
  if (manifest.anchor?.x !== 1024 || manifest.anchor?.y !== 3072) fail('锚点必须为画布底部中心 (1024, 3072)')
  if (!Array.isArray(manifest.states) || EXPECTED_STATES.some((state) => !manifest.states.includes(state))) {
    fail('states 缺少约定状态')
  }
  if (manifest.states?.some((state) => ['climb', 'spin', 'turnaround_12', 'back_view', '3d'].includes(state))) {
    fail('states 不得包含爬墙/转圈/背面/3D')
  }

  if (Object.keys(manifest.bodies || {}).join() !== 'chibi') fail('只能注册 chibi 骨架')
  for (const [bodyId, expectedUnits] of Object.entries(EXPECTED_BODIES)) {
    const body = manifest.bodies?.[bodyId]
    if (!body) { fail(`缺少体型 ${bodyId}`); continue }
    if (body.headUnits !== expectedUnits) fail(`${bodyId}.headUnits 必须为 ${expectedUnits}`)
    if (!Array.isArray(body.layers) || body.layers.length < 30) fail(`${bodyId}.layers 缺少标准图层`)
    for (const key of ['base', 'head']) {
      if (!body[key]) fail(`${bodyId}.${key} 路径缺失`)
    }
    if (!body.face) fail(`${bodyId}.face 锚点缺失`)
    if (!Array.isArray(body.face?.wrapRoot) || body.face.wrapRoot.length !== 2 || !body.face.wrapRoot.every(Number.isFinite)) fail(`${bodyId} 缺少坐姿尾根锚点`)
    if (body.anchorsCalibrated !== true) warnings.push(`${bodyId} 的头部/眼位锚点尚未由美术标记为已校准`)
    const ids = (body.layers || []).map((layer) => layer?.id)
    if (new Set(ids).size !== ids.length) fail(`${bodyId}.layers 存在重复 id`)
    for (const required of [
      'back_hair', 'body_base', 'costume_base', 'neck', 'head_base', 'ear_l', 'ear_r',
      'eye_white_l', 'eye_white_r', 'iris_l', 'iris_r', 'pupil_l', 'pupil_r',
      'highlight_l', 'highlight_r', 'eyelid_upper_l', 'eyelid_upper_r',
      'eyelid_lower_l', 'eyelid_lower_r', 'brow_l', 'brow_r', 'mouth', 'front_hair',
      'side_hair_l', 'side_hair_r', 'costume_overlay', 'arm_l', 'arm_r', 'hand_l', 'hand_r',
      'tail', 'accessory',
    ]) {
      if (!ids.includes(required)) fail(`${bodyId}.layers 缺少 ${required}`)
    }
    const index = (id) => ids.indexOf(id)
    const orderChecks = [
      ['eye_white_l', 'iris_l'], ['iris_l', 'pupil_l'], ['pupil_l', 'highlight_l'],
      ['eye_white_r', 'iris_r'], ['iris_r', 'pupil_r'], ['pupil_r', 'highlight_r'],
      ['highlight_l', 'eyelid_upper_l'], ['highlight_r', 'eyelid_upper_r'],
      ['head_base', 'front_hair'], ['front_hair', 'arm_l'], ['tail', 'costume_base'],
    ]
    for (const [before, after] of orderChecks) {
      if (index(before) >= 0 && index(after) >= 0 && index(before) >= index(after)) {
        fail(`${bodyId}.layers 顺序错误：${before} 必须在 ${after} 之前`)
      }
    }
    for (const layer of body.layers || []) {
      const wardrobe = ['costume_base','costume_overlay','accessory','arm_l','arm_r'].includes(layer.id)
      if (!layer.src?.startsWith(wardrobe ? 'costume/{costume}/' : 'character/{body}/')) fail(`图层绑定错误 ${layer.id}`)
      if (!layer.id || !layer.src) fail(`${bodyId}.layers 存在空 id/src`)
      if (!['head', 'body'].includes(layer.attach)) fail(`${bodyId}.${layer.id} attach 必须是 head/body`)
      if (!(Number(layer.depth) >= 0 && Number(layer.depth) <= 1)) fail(`${bodyId}.${layer.id} depth 超出 0..1`)
    }
    for (const [name, rel] of Object.entries(body.mouths || {})) {
      if (!SAFE_RELATIVE.test(rel || '')) fail(`${bodyId}.mouths.${name} 路径不安全`)
    }
  }

  const costumes = Array.isArray(manifest.costumes) ? manifest.costumes : []
  if (costumes.length !== 6) fail('必须正好有 6 套服装')
  const costumeIds = costumes.map((c) => c?.id)
  if (new Set(costumeIds).size !== costumes.length) fail('服装 id 重复')
  if (OUTFIT_IDS.some((id) => !costumeIds.includes(id))) fail('服装缺少约定 id')
  const basePaths = new Set()
  for (const costume of costumes) {
    if (costume.body !== 'chibi') fail(`${costume.id} 必须绑定 chibi`)
    for (const key of ['base', 'overlay', 'accessory', 'preview']) {
      if (!SAFE_RELATIVE.test(costume[key] || '') || !costume[key].endsWith('.png')) fail(`${costume.id}.${key} 必须为安全的 PNG 路径`)
    }
    if (basePaths.has(costume.base)) fail(`服装共用 costume_base：${costume.id}`)
    basePaths.add(costume.base)
  }

  for (const poseId of ['lie_down', 'tail_wrap']) {
    if (!manifest.poses?.[poseId]) fail(`poses 缺少 ${poseId}`)
  }
  if (manifest.poses?.lie_down?.mode !== 'full') fail('lie_down 必须是 full 姿势')
  const seat = manifest.poses?.tail_wrap
  if (seat?.mode !== 'overlay' || !Number.isFinite(seat.headOffsetY) || seat.headOffsetY <= 0 ||
      !Array.isArray(seat.layers) || seat.layers.map(l => l?.id).join() !== 'tail_wrap_body,tail_wrap_tail,tail_wrap_front,tail_wrap_hand' ||
      seat.layers[0].src !== 'costume/{costume}/tail_wrap_body.png' ||
      seat.layers[2].src !== 'costume/{costume}/tail_wrap_front.png' ||
      [seat.layers[1],seat.layers[3]].some(l => l.src !== `character/{body}/poses/${l.id}.png`)) {
    fail('抱尾巴需要坐姿服装、共用的前尾和双手、坐姿头部偏移')
  }
  return { errors, warnings }
}

function readPngInfo(file) {
  let fd
  try {
    const stat = fs.statSync(file)
    if (!stat.isFile() || stat.size < 33) return { exists: false, error: '文件不存在或不足 33 字节' }
    fd = fs.openSync(file, 'r')
    const head = Buffer.alloc(33)
    fs.readSync(fd, head, 0, 33, 0)
    const signature = [137, 80, 78, 71, 13, 10, 26, 10]
    if (signature.some((b, i) => head[i] !== b)) return { exists: true, error: '不是 PNG' }
    if (head.toString('ascii', 12, 16) !== 'IHDR') return { exists: true, error: '缺少 IHDR' }
    const width = head.readUInt32BE(16)
    const height = head.readUInt32BE(20)
    const bitDepth = head[24]
    const colorType = head[25]
    const hasAlpha = colorType === 6 || colorType === 4
    return { exists: true, width, height, bitDepth, colorType, hasAlpha, rgba: colorType === 6 }
  } catch {
    return { exists: false, error: '无法读取' }
  } finally {
    if (fd !== undefined) { try { fs.closeSync(fd) } catch {} }
  }
}

export class AssetCatalog {
  constructor({ assetRoot, log = () => {} }) {
    this.assetRoot = path.resolve(assetRoot)
    this.log = log
  }

  get manifestPath() {
    return path.join(this.assetRoot, 'manifest.json')
  }

  readManifest() {
    return JSON.parse(fs.readFileSync(this.manifestPath, 'utf8'))
  }

  inspectFile(rel) {
    const full = resolveAssetPath(this.assetRoot, rel)
    if (!full) return { rel, exists: false, error: '路径不安全或缺失' }
    return { rel, ...readPngInfo(full) }
  }

  _checkLayerFile(rel, canvas, errors, warnings) {
    const info = this.inspectFile(rel)
    if (!info.exists) { errors.push(`${rel}（缺失${info.error ? `：${info.error}` : ''}）`); return false }
    if (info.error) { errors.push(`${rel}（${info.error}）`); return false }
    if (info.width !== canvas.width || info.height !== canvas.height) {
      errors.push(`${rel}（尺寸 ${info.width}×${info.height}，应为 ${canvas.width}×${canvas.height}）`)
      return false
    }
    if (!info.hasAlpha) { errors.push(`${rel}（没有 alpha 通道）`); return false }
    if (!info.rgba) warnings.push(`${rel} 不是 PNG-32 RGBA，透明通道可用但请按规范导出`)
    return true
  }

  /**
   * Build one runtime rig for an outfit. Core layers gate rendering; mouth variants,
   * pose layers and previews only gate the stricter `complete` flag.
   */
  buildRig(outfitId) {
    let manifest
    try { manifest = this.readManifest() } catch (err) {
      return { ok: false, code: 'MANIFEST_INVALID', error: `manifest 读取失败：${err.message}`, missing: [] }
    }
    const staticCheck = validateManifestShape(manifest)
    if (staticCheck.errors.length) {
      return { ok: false, code: 'MANIFEST_INVALID', error: 'manifest 结构校验失败', missing: staticCheck.errors }
    }
    const costume = manifest.costumes.find((c) => c.id === outfitId)
    if (!costume) return { ok: false, code: 'UNKNOWN_OUTFIT', error: `未知服装：${outfitId}`, missing: [] }
    const body = manifest.bodies[costume.body]
    const canvas = manifest.canvas
    const coreErrors = []
    const warnings = []
    const layers = []
    for (let z = 0; z < body.layers.length; z++) {
      const source = body.layers[z]
      const rel = substitute(source.src, costume.body, costume.id)
      this._checkLayerFile(rel, canvas, coreErrors, warnings)
      layers.push({
        id: source.id, src: rel, attach: source.id === 'accessory' ? costume.accessoryAttach || source.attach : source.attach, motion: source.motion,
        depth: source.id === 'accessory' && costume.accessoryAttach === 'head' ? 0.84 : Number(source.depth), z, body: costume.body,
      })
    }
    const coreReady = coreErrors.length === 0

    const missingParts = []
    const mouths = {}
    for (const [name, template] of Object.entries(body.mouths || {})) {
      const rel = substitute(template, costume.body, costume.id)
      const info = this.inspectFile(rel)
      if (info.exists && !info.error && info.hasAlpha && info.width === canvas.width && info.height === canvas.height) {
        mouths[name] = rel
      } else {
        missingParts.push({ kind: 'mouth', name, rel })
      }
    }

    const poseErrors = []
    const poses = {}
    for (const [poseId, spec] of Object.entries(manifest.poses || {})) {
      if (spec.mode === 'full') {
        const rel = substitute(spec.sources?.[costume.body] || '', costume.body, costume.id)
        const errs = []
        this._checkLayerFile(rel, canvas, errs, warnings)
        if (errs.length) {
          poseErrors.push(...errs)
          missingParts.push({ kind: 'pose', name: poseId, rel })
          poses[poseId] = { id: poseId, label: spec.label, mode: 'full', available: false, src: rel }
        } else {
          poses[poseId] = { id: poseId, label: spec.label, mode: 'full', available: true, src: rel }
        }
      } else if (spec.mode === 'overlay') {
        const overlay = []
        const errs = []
        for (const layer of spec.layers || []) {
          const rel = substitute(layer.src, costume.body, costume.id)
          this._checkLayerFile(rel, canvas, errs, warnings)
          overlay.push({ ...layer, src: rel, available: errs.length === 0 })
        }
        if (errs.length) {
          poseErrors.push(...errs)
          for (const layer of overlay) if (!layer.available) missingParts.push({ kind: 'pose', name: poseId, rel: layer.src })
          poses[poseId] = { id: poseId, label: spec.label, mode: 'overlay', available: false, hide: spec.hide || [], layers: overlay.map((l) => ({ ...l, available: false })) }
        } else {
          poses[poseId] = { id: poseId, label: spec.label, mode: 'overlay', available: true, headOffsetY: spec.headOffsetY, hide: spec.hide || [], layers: overlay }
        }
      }
    }

    const previewInfo = this.inspectFile(costume.preview)
    const previewReady = previewInfo.exists && !previewInfo.error && previewInfo.hasAlpha
    if (!previewReady) missingParts.push({ kind: 'preview', name: 'preview', rel: costume.preview })

    const poseSupport = {
      lie_down: Boolean(poses.lie_down?.available),
      tail_wrap: Boolean(poses.tail_wrap?.available),
    }
    const complete = coreReady && missingParts.length === 0 && staticCheck.warnings.length === 0
    const missing = coreErrors.map((text) => ({ kind: 'core', text }))
    if (!coreReady) {
      return {
        ok: false, code: 'ART_PENDING', error: '核心分层素材尚未齐备，无法启用分层渲染',
        missing, warnings: [...staticCheck.warnings, ...warnings], costumeId: costume.id, body: costume.body,
        coreReady: false, poseReady: Object.values(poseSupport).every(Boolean), complete: false,
      }
    }

    // Optional compact copies preserve the original pixel offsets. Full PNGs remain authoritative.
    const sprites = {}
    try {
      const index = JSON.parse(fs.readFileSync(path.join(this.assetRoot, 'sprites', 'index.json'), 'utf8'))
      for (const [src, box] of Object.entries(index)) {
        if (!src.startsWith('character/' + costume.body + '/') && !src.startsWith('costume/' + costume.id + '/')) continue
        if (!/^[a-z_0-9/]+\.png$/.test(src) || !Array.isArray(box) || box.length !== 4) continue
        const full = fs.statSync(path.join(this.assetRoot, src), { throwIfNoEntry: false })
        const small = fs.statSync(path.join(this.assetRoot, 'sprites', src), { throwIfNoEntry: false })
        if (full && small && small.mtimeMs >= full.mtimeMs) sprites[src] = box
      }
    } catch { /* The editable, full-sized layers work without a generated index. */ }
    const rig = {
      sprites,
      version: manifest.version,
      character: manifest.character,
      id: `${costume.body}/${costume.id}`,
      outfit: costume.id,
      outfitName: costume.name,
      body: costume.body,
      headUnits: body.headUnits,
      canvas,
      anchor: manifest.anchor,
      face: body.face,
      anchorsCalibrated: body.anchorsCalibrated === true,
      layers,
      mouths: mouths.neutral ? mouths : { ...mouths },
      poses,
      poseSupport,
      states: manifest.states,
      eyeTracking: manifest.eyeTracking,
      depthScale: manifest.depthScale,
      coreReady: true,
      complete,
      warnings: [...staticCheck.warnings, ...warnings],
    }
    return {
      ok: true, rig, missing: missingParts, warnings: rig.warnings,
      coreReady: true, complete, poseReady: Object.values(poseSupport).every(Boolean),
    }
  }

  status() {
    let manifest
    try { manifest = this.readManifest() } catch (err) {
      return {
        ok: false, error: `manifest 读取失败：${err.message}`, coreReady: false, complete: false,
        anyCoreReady: false, anyComplete: false, costumes: [], missingFileCount: 0,
        hint: '补齐 assets/manifest.json 后重试',
      }
    }
    const staticCheck = validateManifestShape(manifest)
    const costumes = []
    let missingFileCount = 0
    let missingCoreFiles = 0
    for (const costume of manifest.costumes || []) {
      const built = this.buildRig(costume.id)
      const coreErrors = built.missing.filter((m) => m.kind === 'core')
      const unresolvedCore = coreErrors.length
      missingFileCount += unresolvedCore + built.missing.filter((m) => m.kind !== 'core').length
      missingCoreFiles += unresolvedCore
      costumes.push({
        id: costume.id,
        name: costume.name,
        body: costume.body,
        headUnits: manifest.bodies?.[costume.body]?.headUnits ?? null,
        coreReady: Boolean(built.coreReady),
        poseReady: Boolean(built.poseReady),
        complete: Boolean(built.complete),
        missingCoreCount: unresolvedCore,
        missingParts: built.missing.slice(0, 24).map((m) => m.rel || m.text || `${m.kind}:${m.name || ''}`),
        previewRel: built.ok ? costume.preview : null,
        available: Boolean(built.ok),
      })
    }
    const anyCoreReady = costumes.some((c) => c.coreReady)
    const anyComplete = costumes.some((c) => c.complete)
    return {
      ok: staticCheck.errors.length === 0,
      manifestErrors: staticCheck.errors,
      warnings: staticCheck.warnings,
      character: manifest.character,
      displayName: manifest.displayName,
      states: manifest.states || [],
      canvas: manifest.canvas,
      anyCoreReady,
      anyComplete,
      coreReady: costumes.length > 0 && costumes.every((c) => c.coreReady),
      complete: costumes.length > 0 && costumes.every((c) => c.complete),
      missingCoreFiles,
      missingFileCount,
      costumes,
      hint: anyCoreReady
        ? (anyComplete ? '分层素材已齐备' : '核心分层已可渲染；请补齐姿势层/表情层或校准锚点')
        : '最终分层 PNG 尚未入库：桌宠会明确显示「立绘待入库」，不会用参考图冒充成品。',
    }
  }
}

export function missingCountByKind(missing = []) {
  const out = { core: 0, pose: 0, mouth: 0, preview: 0 }
  for (const item of missing) if (out[item.kind] !== undefined) out[item.kind]++
  return out
}
