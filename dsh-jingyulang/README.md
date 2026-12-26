# 鲸鱼郎

三头身 Q 版鲸鱼郎桌宠的 DSH 插件。现有代码包含独立窗口、聊天与记忆、六套服装清单和正面分层渲染器。六套服装已配齐分层 PNG。双击工作区根目录的 [鲸鱼郎预览.html](../鲸鱼郎预览.html) 可离线换装、检查眼动和动作。

自由活动（画画、读书、整理作品、随机主动消息）已移除；约定提醒保留。趴一会儿、坐姿抱尾巴和伸懒腰可以从角色房间、桌宠「动作与姿势」或右键菜单触发，睡眠时会持续保持趴姿。

Electron 桌宠的透明空白区域默认鼠标穿透，只有角色实际像素、按钮与展开的菜单/聊天面板会接收鼠标。窗口会按角色当前可见范围自动收紧（趴着约 300×230，站立约 300×550），不再保留整块透明框，也不再显示顶部窗口式手柄或「休息中」角标；窗口以工具窗口样式运行，避免在截图时被当成大块透明窗口选中。

## 本地检查与预览

在本目录使用 Node.js 20 以上版本运行：

```text
node --test tests/*.test.mjs
node tools/selftest.mjs
node tools/assets-run.mjs validate --allow-incomplete
node tools/preview.mjs
```

预览程序会打印本地桌宠和聊天页面地址，使用临时数据，不连接真实 DSH 账户或真实模型；按 Ctrl+C 停止。素材检查还需要安装了 Pillow 的 Python，可用 `JINGYULANG_PYTHON` 指定解释器。

## 素材

素材清单、PSD 和重建方法见 [美术文件说明](../assets/jingyulang/README.md)。独立运行 `node tools/assets-run.mjs validate` 可检查素材完整性。

安装及验证范围见 `INSTALL.md`。已用 DSH 0.3.0-rc.5 隔离配置验证角色房间和聊天抽屉，消息测试使用本地模拟回复。
