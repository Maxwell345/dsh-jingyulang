# 鲸鱼郎 · 运行时素材目录

事实源是 `manifest.json`。本目录只放最终运行时的透明分层素材与校验/构建产物，不放参考图、女版图片或用户记忆。

## 当前素材

六套正面立绘、口型及姿势已入库。[原图、PSD 和重建说明](../../assets/jingyulang/README.md) 记录了各层用途。`sprites/` 中是按透明边缘裁小的运行时副本，位置由 `sprites/index.json` 保存。缺少副本时可直接使用完整画布 PNG。

## 交付规格

- 画布：`2048×3072`，PNG-32 RGBA，透明背景，同组同画布。
- 锚点：底部中心 `(1024, 3072)`；面部/眼球/尾巴/手臂的坐标写在 `manifest.json` 的 `bodies.chibi.face`。
- 三头身 Q 版只使用 `character/chibi/`，主发冠至下巴和主发冠至鞋底为 1∶3。
- 六套服装各有 `costume_base.png`、`costume_overlay.png`、`accessory.png`、`preview.png`；`preview.png` 只用于 UI。
- 每套服装 32 个标准层（由 `manifest.json` 的 `layers` 完全列出）：
  - 头发：`hair/back_hair.png`、`hair/front_hair.png`、`hair/side_hair_l.png`、`hair/side_hair_r.png`
  - 身体：`base/body.png`、`base/neck.png`、`base/head_base.png`（`head_base` 是同一张脸，六套服装共用；鼻尖位于 `face.nose`）
  - 耳鳍：`ears/ear_l.png`、`ears/ear_r.png`
  - 眼睛：`eyes/eye_white_l.png`、`eye_white_r.png`、`iris_l/r.png`、`pupil_l/r.png`、`highlight_l/r.png`、`eyelid_upper_l/r.png`、`eyelid_lower_l/r.png`、`brow_l/r.png`
  - 嘴：`mouth/mouth_neutral.png`（必交）；`mouth_small.png`、`mouth_open.png`、`mouth_surprised.png`、`mouth_smile.png`（表情差分）
  - 身体部件位于 `body/` 的尾巴与双手，以及各服装目录下的 `arm_l.png`、`arm_r.png`（衣袖）
- 姿势层（`complete` 必需，缺省时核心分层仍可渲染，但两种姿势不会启用）：
  - `costume/<id>/lie_down.png`（趴姿整图，切换后暂时停止眨眼/追踪）
  - `costume/<id>/tail_wrap_body.png` 和 `tail_wrap_front.png` 分别为坐姿身体和遮在前面的衣袖、膝盖、鞋子。`character/chibi/poses/tail_wrap_tail.png` 是完整鲸尾，`tail_wrap_hand.png` 是放在尾巴上的双手。
- 共用骨架已按素材校准。后续重绘请同步更新 `face` 的锚点。

## 眼睛 / 眨眼图层约定

- 眼白、虹膜、瞳孔、高光、上下眼皮必须是独立透明图层；前发不得遮死眼睛。
- `iris_*`、`pupil_*`、`highlight_*` 只画各自形状并保持眼睛原始位置，运行时会一起在眼白范围内平移（水平约 30% 眼白宽，垂直 22% 高）。
- `eyelid_upper_*` 是下垂后能形成上眼睑/睫毛线的透明层，`eyelid_lower_*` 是下眼睑层；运行时在眨眼时向下/向上移动它们，并裁掉开口之外的虹膜/眼白。请不要把眼白和眼皮画在同一张不透明图里。
- 高光独立于瞳孔，跟随瞳孔移动；不要求高光单独再分文件。

## 校验与预览

```powershell
npm run assets:validate        # 严格：未完全齐备会以非 0 退出
npm run assets:validate:plan   # 规划期：允许未齐备，也输出报告
npm run assets:build           # 核心层齐备后合成预览、rigs 与预览页
```

输出在 `assets/build/`（不修改源 PNG）：

- `report.json`：缺文件、尺寸/alpha、图层顺序、锚点校准状态；
- `previews/<outfit>.png`：每套服装的合成预览；
- `rigs/chibi--<outfit>.json`：素材管线导出的静态 rig；
- `preview.html`：本地换装预览页（无 CDN、无外部请求）。

运行时另由 `lib/assets.js` 直接读取 `manifest.json` 判定 `coreReady / complete`，以免出现过期的构建产物。

## 相关文件

- 规格：工作区根目录 [`ASSETS.md`](../../ASSETS.md)
- 锚点与提示词：[`ART_PROMPTS.md`](../../ART_PROMPTS.md)
- 参考图（不入运行时）：工作区根目录 `assets/costume_conference/`
