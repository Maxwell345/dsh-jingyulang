# 鲸鱼郎 · 正面分层伪 Live2D

纯 Canvas 2D + 本地透明 PNG，无 Cubism、无 Pixi、无 CDN、无运行时 npm 依赖。运行时模块均为浏览器 ESM：

- `eye-tracking.js`：纯函数目标计算 + 固定子步长弹簧（stiffness 120 · damping 18 · 默认触发半径 290 CSS px · 最大位移 10 px · 头部 3.2°）。
- `motion.js`：`sampleMotion(t, options)` 纯时间函数；动作时长、眨眼、说话口型、呼吸、耳朵/尾巴/手臂/头部变换都只由 t 与动作已过时间决定。
- `avatar.js`：`AvatarRenderer`。读取 `/api/assets/rig?outfit=...`，加载分层 PNG，逐层绘制到 `<canvas>`；核心素材不齐时显示明确的「立绘待入库」卡片，不加载参考图。

## API

```js
import { AvatarRenderer } from '/dsh-jingyulang/static/live2d/avatar.js'
const avatar = new AvatarRenderer().init(container, { outfit: 'prince', fps: 30 })
await avatar.ready
avatar.setPointer(x, y)       // 容器局部 CSS 像素；null 回中
avatar.attachPointerEvents()  // 浏览器预览：监听 window.pointermove
avatar.play('pet_head')       // surprised / shy / lie_down / tail_wrap / stretch / pet_head / pet_ear / pet_hand / pet_tail / idle
avatar.setSpeaking(true)
avatar.setOutfit('suit')
avatar.renderAt(1.25, { x: 300, y: 80 }) // 确定性采样：跳转时间、吸附弹簧并重绘
avatar.destroy()
```

`container.dataset.avatarState` 为 `ready` / `art-pending` / `loading`；`avatarCapabilities` 只列出素材确实支持的动作，`avatarPoseSupport` 只列出姿势层可用的动作。

## 眼动与视差（不是整脸平移）

1. 指针相对头部中心的距离超过 `triggerRadius` 时目标为 0，进入范围才跟踪。
2. 目标方向按 `1 - distance / radius` 衰减；弹簧平滑回中。
3. 每层按 `manifest.json` 中的 `depth` 做不同位移：`tail .15`、`ear .35`、`head_base/cheek .75`、`front_hair .85`、`nose 1.0`。
4. 虹膜/瞳孔/高光另加眼白宽度 30% 的水平瞳孔行程（垂直 22%）。
5. 鼻尖额外使用从 `head_base` 提取的羽化补片，以 depth 1.0 重绘，让鼻尖位移实际大于脸颊/耳鳍，而不是只在公式里写一个 1.0。
6. 头部绕 `face.pivot` 轻微旋转；身体、手臂、尾巴、耳朵各自绕自己的锚点做局部变换。整张脸不共用一个平移。

## 逐层契约

- 眼白、虹膜、瞳孔、高光、上/下眼皮、眉毛全部独立；顺序由 `manifest.json` 检查器保证。
- 眨眼：眼白/虹膜/瞳孔/高光被裁到随 `eyeOpen` 收窄的眼裂，上眼皮向下、下眼皮向上平移；`eyeOpen` 由 4.8 秒固定周期的两次不均匀眨眼决定。
- 表情：`face.mouth` 位置通过 `mouth_small/open/surprised/smile` 差分切换；`blush` 只是程序叠加的淡色，不替代素材。
- `lie_down`：需要 `poses.lie_down` 全姿势层；无该层时该动作优雅忽略，不会假称已完成。
- `tail_wrap` 播放 4 秒。切换到坐姿躯干，头部及眼动中心按 `headOffsetY` 下移，依次叠入完整鲸尾、袖口及膝盖、双手。双手与鲸尾共用 `wrapRoot`，不露出原站姿的后尾。
- `stretch` 播放 3.6 秒。短暂蓄力后从肩部抬臂、闭眼打呵欠、放下双手。使用原有衣袖与双手层。除贵族王子外，抬臂时用 `stretch-sleeves.js` 沿肩腕轴把原来藏在躯干后的收尖区域展开为等宽臂身。袖口、花边和手掌单独衔接。校准表的每行是距肩的距离及左右透明边界，单位是 2x 画布像素。更换胳膊图层或肩腕锚点时，需重新测量对应服装。

复核方式：打开离线预览，切换五套服装并点「伸懒腰」。在 0.96、1.83、2.95 秒观察左右臂，排除腕口装饰后，沿垂直于手臂的方向量宽。抬起、放下时应没有重影，回到待机后手腕位置应复原。
- 换装只替换 `costume/*` 图层与 `accessory`；全部共用三头身 Q 版骨架、脸、头发、耳鳍、手和尾巴。

## 确定性、性能

- 动画状态不使用 `Date.now()`；实时循环用固定 fps 的虚拟时间 `_time`，从 0 递增。`renderAt(t, pointer)` 用于逐帧截图/回归：同一 t 与 pointer 得到同一帧。
- 默认活跃 30fps，可用 `opts.fps: 60`；指针离开触发范围且 idle/不说话时降到 12fps（reduced motion 8fps）。页面隐藏时取消 rAF。
- 只重绘角色 canvas，不清全屏；没有逐帧角色序列、无 CSS transition 驱动角色状态。静态图片在加载时一次缓存，鼻子补片与锚点在加载时预处理。
- `prefers-reduced-motion` 会把动作/呼吸幅度降到 22%，并降低空闲帧率；切换仍保留姿势层切换。

## 素材与预览

六套服装均使用独立趴姿。参见 [图层说明](../../assets/README.md)。工作区根目录的 `鲸鱼郎预览.html` 可离线检查换装、动作、眼动和图层。
