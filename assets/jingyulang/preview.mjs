import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { AssetCatalog } from '../../dsh-jingyulang/lib/assets.js'
const dir=path.dirname(fileURLToPath(import.meta.url))
const root=path.resolve(dir,'../..')
const plugin=path.join(root,'dsh-jingyulang')
const catalog=new AssetCatalog({assetRoot:path.join(plugin,'assets')})
const rigs={}
for (const {id} of catalog.readManifest().costumes) {
  const built=catalog.buildRig(id)
  if (!built.rig) throw Error(id+JSON.stringify(built.missing))
  rigs[id]=built.rig
}
const read=file=>fs.readFileSync(path.join(plugin,'pet','live2d',file+'.js'),'utf8')
  .replace(/^import .*$/gm,'').replace(/^export (?:default|\{).*$/gm,'').replace(/^export /gm,'')
const code=[
 'const EyeTracker = (()=>{'+read('eye-tracking')+'\nreturn EyeTracker})()',
 'const {sampleMotion,ACTION_DURATIONS,ACTION_STATES} = (()=>{'+read('motion')+'\nreturn {sampleMotion,ACTION_DURATIONS,ACTION_STATES}})()',
 read('stretch-sleeves'),
 read('avatar')
].join(';\n')
const html=fs.readFileSync(path.join(dir,'viewer.template.html'),'utf8')
  .replace('/*RIGS*/',()=>JSON.stringify(rigs))
  .replace('/*RENDERER*/',()=>code)
fs.writeFileSync(path.join(root,'鲸鱼郎预览.html'),html)
console.log(Object.entries(rigs).map(([id,r])=>[id,r.complete,Object.keys(r.sprites).length]))

