# AGENTS.md · 鲸鱼郎

工作区：`F:\MaleDS`  
产品与角色事实源：`HANDOFF.md`  
素材与分层规范：`ASSETS.md`  
生图/动画提示词：`ART_PROMPTS.md`

---

## 1. 开始任何任务前

按顺序读：

1. `HANDOFF.md`
2. `ASSETS.md`
3. `ART_PROMPTS.md` 中与当前阶段相关的部分

不要凭聊天记忆猜路径、比例、服装或功能。  
不确定时先读文件，再改代码。

---

## 2. 项目边界

### 要做

- 男版 DeepSeek 拟人桌宠「鲸鱼郎」；
- 情感陪伴；
- 正面视角；
- 伪 Live2D；
- 眼睛跟随鼠标；
- 轻微转头视差；
- 六套服装；
- 抚摸互动；
- 聊天与长期记忆复用女版逻辑。

### 不要做

- 不做爬墙；
- 不做转圈；
- 不做 12 帧旋转；
- 不做 3D；
- 不做背面/多角度全身；
- 不做游戏；
- 不做任务型 Agent；
- 不复制女版角色素材；
- 不在没有要求时改造 DSH 主界面。

---

## 3. 素材规则

- 不自己“脑补”角色外观。
- 最终角色图由图像生成工具 按 `ART_PROMPTS.md` 生成，或由人工分层提供。
- Codex 不负责画最终位图；Codex 负责：
  - 素材规范；
  - 分层/裁切/对齐脚本；
  - 运行时；
  - 预览页；
  - 测试。
- 所有角色素材必须透明背景 PNG，2x 分辨率。
- 服装只替换服装层，不替换脸、发型、耳鳍、尾巴。
- 唯一角色为约 12 岁的三头身 Q 版，body ID 为 chibi，所有互动全年龄、非性化。
- 生成图只作为参考或分层底图；最终运行时使用分层 PNG。

---

## 4. 推荐目录

```text
F:\MaleDS\
  AGENTS.md
  HANDOFF.md
  ASSETS.md
  ART_PROMPTS.md
  dsh-jingyulang\    # 以下为插件内结构
  package.json
  lib\
    index.js
    prompts.js
    memory.js
    pet.js
    schedule.js
    eye-tracking.js
  web\
    pet\
    settings\
    chat\
  pet\
    electron-app\
      main.js
      preload.js
  assets\
    character\
      chibi\
        base\
        eyes\
        mouth\
        hair\
    costume\
      prince\
      suit\
      whiteshirt\
      bartender\
      shota
      maleservant
    ui\
  data\
```

实际目录可按 DSH 插件规范调整，但资产分层和命名不要随意改。

---

## 5. 运行时规则

### 确定性

- 每一帧由时间 `t` 决定；
- 不依赖实时时钟；
- 不用 CSS transition 触发状态；
- 随机数必须有固定 seed；
- 支持逐帧截图/导出。

### 动画

- 呼吸：程序变换；
- 眨眼：眼皮层；
- 注视：瞳孔 + 头部视差；
- 吓一跳：头部/耳朵/尾巴短弹簧；
- 害羞：头低、耳鳍下垂、尾巴收紧；
- 趴着：单独姿势层；
- 摸尾巴：尾巴绕前 + 手部层。

### 眼睛追踪

```text
cursor -> head center
distance < threshold
normalized direction
pupil offset
head rotation
parallax:
  nose > cheek > ear
smooth spring return
```

不要整张脸平移。  
不要所有层同幅度移动。

### 性能

- 默认 30fps；
- 光标远离时降帧/暂停；
- 不每帧重绘全屏背景；
- 不生成逐帧角色序列。

---

## 6. DSH 插件规则

- 先确认当前 DSH 版本与 slot/theme API；
- 标准模式可开发和安装插件；
- 需要运行时 inspection 时使用创造模式；
- UI 插件通过 slot 注册，不替换 app root；
- 不往 `document.body` 追加第二个应用；
- 使用 `--dsw-alias-*` 主题 token；
- 不硬编码宿主颜色；
- 不读/改其他插件 DOM；
- 插件安装用 `plugin_manager` 或 DSH 的创建流程；
- 不在未要求时修改当前 profile。

---

## 7. 参考女版插件

路径：

```text
F:\DeepSeekBot\dsh-whale-companion
```

可以复用：

- 聊天流程；
- 记忆结构；
- 提示词结构；
- 设置页模式；
- Electron 透明窗口方案；
- 资源加载。

不可以复制：

- 女性角色图；
- 爬墙；
- 转圈；
- 女性人设文本；
- QQ/游戏相关代码。

---

## 8. 代码质量

- 纯 JS/ESM 优先；
- 不引入 CDN；
- 不依赖运行时网络；
- 所有路径使用 `path.join`；
- 资源缺失时优雅降级；
- 新功能有测试或可重复验证步骤；
- 修改后运行相关测试；
- 提交前检查 `git diff --check`。

---

## 9. 验收

### 第一阶段

- 三头身 Q 版正面显示，实测发冠至下巴和发冠至鞋底严格为 1∶3；
- 透明背景；
- 呼吸/眨眼/注视；
- 眼睛跟随鼠标；
- 鼻尖 > 耳朵视差；
- 光标离开回中。

### 第二阶段

- 六套服装切换；
- 表情/姿势/抚摸；
- 六套绑定同一骨架、脸、发、鳍耳、手、尾巴和锚点，shota 只表示校服；
- 不破坏第一阶段。

### 第三阶段

- 角色房间/主题；
- 不破坏 DSH 升级；
- 性能可接受。

---

## 10. 工作方式

- 先写 `ASSETS.md` 的 manifest，再写代码；
- 先做一套服装，再扩展；
- 先做正面，再做转头；
- 先做 30fps，再做 60fps；
- 不做“看起来差不多”的占位就宣布完成；
- 完成时报告：
  - 改了什么；
  - 怎么运行；
  - 怎么验证；
  - 还缺什么。
