import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { targetForPointer, EyeTracker } from '../pet/live2d/eye-tracking.js'
import { sampleMotion, ACTION_DURATIONS } from '../pet/live2d/motion.js'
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
    const pose=rig.poses.tail_wrap
    assert.ok(pose.available)
    const [seated, tail, fore, hands]=pose.layers
    assert.equal(seated.src, 'costume/'+rig.outfit+'/tail_wrap_body.png')
    assert.equal(fore.src, 'costume/'+rig.outfit+'/tail_wrap_front.png')
    assert.equal(tail.src, rigs[0].poses.tail_wrap.layers[1].src)
    assert.equal(hands.src, rigs[0].poses.tail_wrap.layers[3].src)
    const avatar=new AvatarRenderer()
    avatar.rig=rig
    avatar._view={ox:0,oy:0,sc:1}
    const standing=avatar._headCenterCss()
    avatar.play('tail_wrap')
    assert.equal(avatar._headCenterCss().y,standing.y+pose.headOffsetY)
    assert.ok(avatar._headCenterCss().y > rig.canvas.height/2)
    assert.ok(rig.states.includes('stretch') && ACTION_TAGS.includes('stretch'))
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
test('伸懒腰双臂抬高、闭眼打呵欠、回落，时间采样可复现', () => {
  const pose = (t,reducedMotion=false) => sampleMotion(t,{action:'stretch',actionElapsed:t,reducedMotion})
  const peak = pose(1.8)
  assert.ok(peak.armLDeg>100 && peak.armRDeg < -100)
  assert.equal(peak.eyeOpen,0)
  assert.equal(peak.mouth,'open')
  assert.ok(peak.reach > pose(.8).reach && peak.reach > pose(3.2).reach)
  assert.ok(pose(1.8,true).armLDeg < peak.armLDeg)
  assert.deepEqual(pose(1.8),peak)
  const end=ACTION_DURATIONS.stretch
  assert.deepEqual(pose(end),sampleMotion(end))
})

test('抱尾巴缺少坐姿或共用尾巴时不能用站姿替代', () => {
  for (const i of [0,1,2,3]) {
    const cfg=catalog.readManifest()
    cfg.poses.tail_wrap.layers.splice(i,1)
    assert.ok(validateManifestShape(cfg).errors.length)
  }
  const avatar=new AvatarRenderer()
  avatar.rig={poseSupport:{tail_wrap:false}}
  assert.equal(avatar.play('tail_wrap'),'idle')
  assert.equal(avatar.play('stretch'),'stretch')
})

test('DSH 客户端注册角色房间与图标，并移除自由活动入口', async () => {
  let loaded
  globalThis.window = { __ModuleLoader__: { load: (entry) => { loaded = entry } } }
  const React = { createElement: () => null, useEffect: () => {}, useRef: (value) => ({ current: value }), useState: (value) => [value, () => {}] }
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
  assert.match(petHtml, /data-action="stretch"/)
  assert.match(petHtml, /data-menu="stretch"/)
  assert.equal(fs.existsSync(new URL('../web/activity.html', import.meta.url)), false)
})
test('桌宠透明区域启用鼠标穿透，只有角色像素和真实控件接收鼠标', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
  const main = read('../pet/electron-app/main.js')
  const preload = read('../pet/electron-app/preload.js')
  const petJs = read('../web/pet.js')
  const css = read('../web/pet.css')
  assert.match(main, /setIgnoreMouseEvents\(true, \{ forward: true \}\)/)
  assert.match(main, /setIgnoreMouseEvents\(false\)/)
  assert.match(main, /jingyulang:mouse-through/)
  assert.match(preload, /setMouseThrough/)
  assert.match(petJs, /function cursorHitsCharacter/)
  assert.match(petJs, /function updateMouseThrough/)
  assert.match(css, /body\.electron \.grip \{ display: none; \}/)
  assert.match(css, /\.bubble \{[^}]*pointer-events: none;/)
})
test('Electron 桌宠以工具窗口显示，并按角色可见范围收紧窗口', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
  const main = read('../pet/electron-app/main.js')
  const preload = read('../pet/electron-app/preload.js')
  const petJs = read('../web/pet.js')
  const petHtml = read('../web/pet.html')
  const css = read('../web/pet.css')
  assert.match(main, /type: 'toolbar'/)
  assert.match(main, /jingyulang:set-content-height/)
  assert.match(main, /jingyulang:set-content-width/)
  assert.match(main, /function rememberContentAnchor/)
  assert.match(preload, /setContentHeight/)
  assert.match(preload, /setContentWidth/)
  assert.match(petJs, /function visibleCharacterBounds/)
  assert.match(petJs, /function fitWindow/)
  assert.match(petJs, /let lastAvatarAction = null/)
  assert.doesNotMatch(petJs, /setInterval\(\(\) => \{ fitWindow\(\)/)
  assert.match(petJs, /body\.classList\.contains\('chat-open'\)\) return/)
  assert.match(css, /body\.pet-body\.electron \.pet-root \{ position: absolute; left: 50%;/)
  assert.doesNotMatch(petHtml, /restingBadge|resting-badge|休息中/)
  assert.doesNotMatch(petJs, /restingBadge/)
})
test('插件声明兼容 DSH 0.4.0-rc.1，桌宠动作菜单只保留三种专属动作', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'))
  assert.equal(pkg.version, '0.2.0')
  assert.equal(pkg.engines.dsh, '^0.4.0-rc.1')
  assert.match(fs.readFileSync(new URL('../lib/index.js', import.meta.url), 'utf8'), /PLUGIN_VERSION = '0\.2\.0'/)
  const html = fs.readFileSync(new URL('../web/pet.html', import.meta.url), 'utf8')
  const menu = html.match(/<div class="action-menu" id="actionMenu"[^>]*>([\s\S]*?)<\/div>/)
  assert.ok(menu)
  assert.deepEqual([...menu[1].matchAll(/data-action="([^"]+)"/g)].map((m) => m[1]), ['tail_wrap', 'lie_down', 'stretch'])
  assert.deepEqual([...menu[1].matchAll(/<button[^>]*>([^<]+)<\/button>/g)].map((m) => m[1]), ['抱尾巴', '趴一会儿', '伸懒腰'])
  assert.doesNotMatch(menu[1], /surprised|shy|pet_head|pet_ear|pet_hand|pet_tail/)
  const petJs = fs.readFileSync(new URL('../web/pet.js', import.meta.url), 'utf8')
  assert.match(petJs, /act === 'lie_down' \|\| act === 'tail_wrap' \|\| act === 'stretch'/)
})
test('动作菜单为一行三列，换装菜单不再显示方形首字', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
  const css = read('../web/pet.css')
  const petJs = read('../web/pet.js')
  const client = read('../lib/client.js')
  assert.match(css, /\.action-menu \{[^}]*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\)/)
  assert.match(css, /\.action-item \{[^}]*text-align: center;[^}]*white-space: nowrap;/)
  assert.doesNotMatch(css, /\.action-item\[data-action="stretch"\]/)
  assert.doesNotMatch(css, /\.outfit-mark|\.jl-outfit-mark/)
  assert.doesNotMatch(petJs, /outfit-mark|button\.append\(mark, text, dot\)/)
  assert.match(petJs, /button\.append\(text, dot\)/)
  assert.doesNotMatch(client, /jl-outfit-mark/)
})
test('房间页的窗口缩放滑块拖动时实时生效并自动保存', () => {
  const read = (rel) => fs.readFileSync(new URL(rel, import.meta.url), 'utf8')
  const client = read('../lib/client.js')
  const server = read('../lib/index.js')
  const petJs = read('../web/pet.js')
  assert.match(client, /const \{ useEffect, useRef, useState \} = React/)
  assert.match(client, /const \[scaleStatus, setScaleStatus\] = useState\('idle'\)/)
  assert.match(client, /api\('\/pet\/scale', \{ method: 'POST', body: \{ scale: value \} \}\)/)
  assert.match(client, /renderRoom\(\), renderScaleCard\(\), renderOutfits\(\)/)
  assert.match(client, /title: '桌宠窗口大小'/)
  assert.match(client, /onChange: \(event\) => changeScale\(event\.target\.value\)/)
  assert.doesNotMatch(client, /窗口缩放 ·/)
  assert.match(server, /api === '\/pet\/scale' && method === 'POST'/)
  assert.match(server, /config = \{ \.\.\.config, pet: \{ \.\.\.config\.pet, scale \} \}[\s\S]{0,300}sayState\(\)/)
  assert.match(petJs, /Math\.abs\(petScale\(\) - previousScale\)/)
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
