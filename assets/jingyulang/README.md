# 鲸鱼郎 · 三头身 Q 版

打开工作区根目录的 [鲸鱼郎预览.html](../../鲸鱼郎预览.html)。页面直接读取相邻的插件目录，无需启动 DSH。选择六套衣服，移动鼠标，点动作按钮，展开「逐层查看」可检查各层。

[六套总览](overview.png) · [比例量尺](ruler.png) · [各套测量数据](measurements.json) · [分层 PSD](psd/) · [运行截图](screenshots/)

## 素材与绑定

内置 imagegen 的 [提示词记录](prompts.json) 采用西装目录的正面 Q 版素材。chibi_*.png 是生成底图，chibi_parts.png 提供拆件。rest_one 和 rest_two 是趴姿底图。原图留作拆分来源，导出时分开校准头、衣袖、躯干、手与鞋底。最终立绘以插件 assets/costume 各目录的 preview.png 为准。

唯一骨架为 chibi。所有站姿共用脸、发、耳鳍、尾巴、口型、双手及一套面部和关节锚点。衣柜只替换衣服、袖子和配件。西装耳机和小男仆头饰随头部移动。趴姿合成使用共同头和鲸尾，按衣服输出各自的整张姿势层。绕尾时隐藏 tail、hand_r，改用 tail_wrap_tail、tail_wrap_hand。四个口型备选层用于替换 mouth。

六份 PSD 均为 2048×3072、32 个常规图层和 7 个默认隐藏的口型与姿势层。各层按小幅动作预留遮盖，适合正面伪 Live2D。把手改结果按 manifest.json 的路径导出为完整画布透明 PNG。重新运行 split.py 会从底图重建，先保留手改文件。

## 测量和复现

以透明度通道数值达到 128 的第一个像素行作为上边界，最后一行的下一坐标为下边界。脚本测量前发顶部、脸下缘、下装鞋底并复核站姿合成图。六套均从 96 到 1056 再到 2976，头高 960，总高 2880。头饰位于发冠下方。

在 F:\MaleDS 运行。Python 需要 Pillow、NumPy 和 OpenCV。运行时不需要这些工具。

```text
python -B assets\jingyulang\split.py
python -B assets\jingyulang\export_psd.py
python -B assets\jingyulang\overview.py
node dsh-jingyulang\tools\assets-run.mjs build
node assets\jingyulang\preview.mjs
```

在 dsh-jingyulang 目录运行检查。

```text
node --test tests/*.test.mjs
node tools/selftest.mjs
node tools/assets-run.mjs validate
```

## 验证范围

- 离线页验证六套换装。每套采样待机、眨眼、左右看及八个动作，检查透明度、帧差异和同一时间重复输出。
- 本机 DSH 0.3.0-rc.5 在隔离 web 配置中通过本地插件流程加载。检查四个设置页签、六套换装、预览图加载、未登录拒绝和聊天抽屉。未更改日常 profile。
- Electron 测试打开透明窗口和聊天抽屉。drawer-local.png 是隔离 DSH 中的本地模拟消息测试，覆盖发送、接收、收起和单轮总结，未使用付费模型。
- 模型回复合并后检查，再交给聊天窗显示。提示词与本地过滤不能保证外部模型的任意回复都安全，外部模型实聊有待测评。
