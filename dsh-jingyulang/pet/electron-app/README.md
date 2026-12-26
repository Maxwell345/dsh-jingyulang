# 鲸鱼郎 Electron 透明单窗口壳

由 `lib/window-shell.js` 启动：一个透明、无边框、置顶的 `BrowserWindow`，同时承载桌宠与聊天抽屉。没有原生标题栏、没有第二个叉号。

- 左键轻点角色互动区 = 抚摸；按住并移动 = 拖动窗口；右键 = 菜单。
- 透明区域默认鼠标穿透：只有角色实际像素、按钮、打开的菜单与聊天面板会接收鼠标；空白区域的点击和滚轮直接落到后面的窗口。窗口刚打开时也处于穿透态，光标移到角色身上才会接管鼠标。
- 顶部拖拽品牌条只在浏览器预览中显示；Electron 桌宠默认完全隐藏窗口式手柄，直接按住角色即可拖动。
- 窗口以 Windows 工具窗口（`type: 'toolbar'`）创建，不进入 Alt+Tab，并会在姿势、菜单、气泡变化后按角色实际像素范围收紧宽高（底部/水平中心保持锚定），不再维持一块 380×600 的透明空气框。
- 收紧宽高时使用固定的底部与水平中心锚点；只在动作切换、状态/菜单/气泡变化时重新测量，不跟随呼吸逐帧改尺寸，所以静置时不会自己往旁边“走”。
- 「休息中」角标已移除；睡眠状态由趴姿本身表达。
- 主进程每 33ms 读取一次当前屏幕的鼠标指针，通过 IPC 发给渲染器的视线追踪。
- **没有爬墙**：窗口不会自动吸附或被拖到边缘后上移。
- 透明窗口使用 `transparent: true` 的逐像素 alpha；Edge `--app` 的洋红抠色只作为回退。

## 运行时

`tools/install-electron.ps1` 默认把 Electron 安装到 `F:\MaleDS\data\pet-shell\electron\electron.exe`；如果本机已有旧的通用 Electron 运行时（`F:\DeepSeekBot\whale-companion\pet-shell\electron\electron.exe`），插件会直接复用它，不复制女版角色素材。

环境变量（由插件宿主进程传入）：

- `JINGYULANG_URL`：带窗口令牌的桌宠页面 URL
- `JINGYULANG_WIDTH` / `JINGYULANG_HEIGHT`：初始尺寸
- `JINGYULANG_X` / `JINGYULANG_Y`：可选窗口位置
- 启动前会移除 `ELECTRON_RUN_AS_NODE`

## 调试钩子

- `JINGYULANG_TEST_TOUCH=1`：加载后点击摸头热区
- `JINGYULANG_TEST_DRAG=1`：模拟按住拖动
- `JINGYULANG_TEST_OPENCHAT=1`：点击打开聊天
- `JINGYULANG_AUTOCLOSE=1` + `JINGYULANG_CAPTURE=路径`：截图后关闭，并输出页面诊断 JSON
