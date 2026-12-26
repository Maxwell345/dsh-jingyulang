import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { targetForPointer, EyeTracker } from '../pet/live2d/eye-tracking.js'
import { AvatarRenderer } from '../pet/live2d/avatar.js'
import { ACTION_TAGS, buildSystemPrompt, dailyPrompt, FRIEND_RULE, emotionGuidance } from '../lib/prompts.js'
import { friendlyText, LLMClient } from '../lib/llm.js'
import { PetService } from '../lib/pet.js'
import { AssetCatalog, validateManifestShape } from '../lib/assets.js'
import { applyIncoming, DEFAULT_CONFIG } from '../lib/config.js'
import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

test('眼睛只追踪范围内的指针，离开后平滑回中', () => {
  const center = { x: 100, y: 100 }
  assert.equal(targetForPointer(null, center).active, false)
  assert.equal(targetForPointer({ x: 500, y: 100 }, center).active, false)
  const tracker = new EyeTracker()
  tracker.setPointer({ x: 200, y: 100 }, center)
  for (let i = 0; i < 60; i++) tracker.step(1 / 30)
  assert.ok(tracker.x > 0)
  const offsets = tracker.snapshot().parallax
  assert.ok(offsets.nose.x > offsets.cheek.x && offsets.cheek.x > offsets.ear.x)
  tracker.setPointer(null, center)
  for (let i = 0; i < 90; i++) tracker.step(1 / 30)
  assert.ok(Math.abs(tracker.x) < 0.001)
})

const catalog = new AssetCatalog({ assetRoot: fileURLToPath(new URL('../assets/', import.meta.url)) })
test('六套只换衣服、袖子和配件，全套共用头、手、尾与锚点', () => {
  const status = catalog.status()
  assert.equal(status.complete, true, JSON.stringify(status.manifestErrors))
  assert.equal(status.costumes.length, 6)
  const rigs = status.costumes.map(c => catalog.buildRig(c.id).rig)
  const shared = rig => rig.layers.filter(l => !['costume_base','costume_overlay','arm_l','arm_r','accessory'].includes(l.id))
  for (const rig of rigs) {
    assert.equal(rig.body,'chibi')
    assert.equal(rig.headUnits,3)
    assert.deepEqual(rig.face, rigs[0].face)
    assert.deepEqual(shared(rig), shared(rigs[0]))
    assert.deepEqual(rig.mouths,rigs[0].mouths)
    assert.deepEqual(rig.poses.tail_wrap,rigs[0].poses.tail_wrap)
    assert.ok(rig.poses.lie_down.src.startsWith('costume/'+rig.outfit+'/'))
  }
})
test('不接受额外骨架、改绑校服或单独替换头部', () => {
  for (const modify of [
    m => { m.bodies.extra = m.bodies.chibi },
    m => { m.costumes.find(c=>c.id==='shota').body='extra' },
    m => { m.bodies.chibi.layers.find(l=>l.id==='head_base').src='costume/{costume}/face.png' }
  ]) {
    const m = catalog.readManifest()
    modify(m)
    assert.ok(validateManifestShape(m).errors.length)
  }
})
test('换装和好感度不能改变朋友边界，未知触摸不传给模型', async () => {
  for(const {id} of catalog.status().costumes) {
    const p=buildSystemPrompt({config:{},state:{outfit:id},emotion:emotionGuidance({affection:100}),channel:'pet-touch'})
    assert.ok(p.endsWith(FRIEND_RULE))
    assert.ok(p.includes('12 岁'))
  }
  assert.ok(ACTION_TAGS.includes('lie_down') && ACTION_TAGS.includes('tail_wrap'))
  assert.equal((await PetService.prototype.touch.call({}, {zone:'unknown'})).ok,false)
  assert.equal(friendlyText('我喜欢海洋。'),'我喜欢海洋。')
  assert.match(friendlyText('只 属 于 我'),/好朋友/)
})
test('自由活动已移除，旧配置与记忆迁移不再保留相关设置', () => {
  assert.equal(DEFAULT_CONFIG.free, undefined)
  assert.deepEqual(Object.keys(DEFAULT_CONFIG.schedule).sort(), ['enabled', 'sleep', 'wake'])
  const old = {
    ...DEFAULT_CONFIG,
    version: 1,
    windowToken: 'old-token',
    schedule: { wake: '07:30', sleep: '22:30', enabled: true, freeEnabled: true, freeMinGapMin: 25, freeMaxGapMin: 55, missOwnerAfterMin: 120 },
    free: { enabled: true, keepDays: 14, activities: { draw: true, readBook: true } },
  }
  const next = applyIncoming(old, { free: old.free, schedule: old.schedule })
  assert.equal(next.free, undefined)
  assert.equal(next.version, 2)
  assert.equal(next.schedule.freeEnabled, undefined)
  assert.equal(next.schedule.missOwnerAfterMin, undefined)
  assert.equal(next.schedule.wake, '07:30')
  const daily = dailyPrompt({ date: '2026-12-26', conversations: '今天聊了海洋。' })
  assert.doesNotMatch(daily, /自由活动/)
  assert.match(daily, /今天聊了海洋/)
})
test('睡着时趴姿持续保持，醒着的手动姿势会按时回待机', () => {
  const avatar = new AvatarRenderer()
  avatar.rig = { poseSupport: { lie_down: true, tail_wrap: true } }
  avatar.play('lie_down', { hold: true })
  avatar._time = 30
  avatar._advanceAction()
  assert.equal(avatar.action, 'lie_down')
  avatar.play('lie_down')
  avatar._time = 30
  avatar._advanceAction()
  assert.equal(avatar.action, 'lie_down')
  avatar._time = 36.1
  avatar._advanceAction()
  assert.equal(avatar.action, 'idle')
  avatar.play('tail_wrap')
  avatar._time = 39.9
  avatar._advanceAction()
  assert.equal(avatar.action, 'tail_wrap')
  avatar._time = 40.2
  avatar._advanceAction()
  assert.equal(avatar.action, 'idle')
})
test('DSH 客户端注册角色房间与图标，并移除自由活动入口', async () => {
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (entry) => { loaded = entry } } }
  const React = { createElement: () => null, useEffect: () => {}, useState: (value) => [value, () => {}] }
  await import('../lib/client.js')
  assert.ok(loaded)
  assert.equal(loaded.id, 'dsh-jingyulang')
  const client = loaded.factory((name) => {
    if (name === 'react') return React
    throw new Error(`unexpected require ${name}`)
  })
  const registered = []
  client.apply({
    slots: {
      inject: (_name, fn) => fn(),
      register: (meta, component) => registered.push({ meta, component }),
    },
  })
  assert.deepEqual(registered.map((entry) => entry.meta.name), ['settings.section', 'settings.section.icon'])
  assert.equal(registered[0].meta.id, 'jingyulang')
  assert.equal(registered[0].meta.label(), '鲸鱼郎')
  const source = fs.readFileSync(new URL('../lib/client.js', import.meta.url), 'utf8')
  assert.doesNotMatch(source, /自由活动|activities\/run|runActivity/)
  assert.doesNotMatch(source, /color:\s*var\(--dsw-alias-bg-base\)/)
  assert.match(source, /\.jl-btn-primary\s*\{[^}]*color:\s*var\(--dsw-alias-label-primary\)/)
  const petHtml = fs.readFileSync(new URL('../web/pet.html', import.meta.url), 'utf8')
  assert.match(petHtml, /data-action="lie_down"/)
  assert.match(petHtml, /data-action="tail_wrap"/)
  assert.equal(fs.existsSync(new URL('../web/activity.html', import.meta.url)), false)
})
test('即使跨流分块也要在展示前检查完整回复',async t=>{
  const chunks=['只属','于我'].map(content=>'data: '+JSON.stringify({choices:[{delta:{content}}]})+'\n\n').join('')
  t.mock.method(globalThis,'fetch',async()=>new Response(chunks+'data: [DONE]\n\n'))
  const llm=new LLMClient(()=>({llm:{baseUrl:'http://127.0.0.1'}}),()=> 'fixture')
  const all=[]
  for await(const event of llm.stream([{role:'user',content:'你好'}])) all.push(event.text)
  assert.ok(all.length>0)
  assert.ok(all.every(v=>v.includes('好朋友')))
})
test('严格检验所有 PNG 和实际发冠、下巴与鞋底边界', () => {
  const r = spawnSync(process.execPath,['tools/assets-run.mjs','validate'],{encoding:'utf8',cwd:fileURLToPath(new URL('..',import.meta.url))})
  assert.equal(r.status,0,r.stderr+r.stdout)
})
