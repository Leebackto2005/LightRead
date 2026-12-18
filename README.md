# 轻译 LightRead

在 Ego Lite 的普通网页上选中英文，松开鼠标即可查词、看句子成分和中文翻译。图片中的英文可以按 **Alt + Q** 框选。朗读需要主动点击喇叭。

[下载安装包](https://github.com/Leebackto2005/LightRead/releases/latest) · [使用及数据说明](GUIDE.md) · [第三方组件](THIRD_PARTY.md)

![上卡标注英文句子成分，下卡显示中文译文。图中的绿色方块表示正在朗读中文。](docs/sentence.png)

## 三步安装

1. 下载 Releases 中的 `LightRead-EgoLite-1.1.0.zip`，解压到一个可以长期保留的文件夹。
2. 在 Ego Lite 地址栏打开 `chrome://extensions/`，开启开发者模式，点“加载未打包的扩展程序”，选中包含 `manifest.json` 的文件夹。使用源码时选仓库内的 `extension/`。
3. 刷新之前打开的网页。点击工具栏中的轻译图标，按需填写各自的密钥。只用本地查词时，两个密钥都可以留空。

| 你想做的事 | 操作 | 处理位置 |
| --- | --- | --- |
| 查词、看音标 | 双击或拖选单词 | 内置英汉词典与音标库 |
| 收藏和复习 | 点“加入生词本”，在扩展菜单内导出 CSV | 当前设备 |
| 阅读句子 | 拖选一个短语或句子 | DeepSeek 翻译与语法标注 |
| 读图片里的英文 | Alt + Q 后框选，或点工具栏里的“框选翻译” | 截图和 OCR 在本机完成，识别出的英文按上述规则处理 |
| 听读音 | 点单词旁、英文上卡或中文下卡的喇叭，点方块停止 | MiniMax 的“温柔女教师”，模型 `speech-2.8-turbo` |

### 单词和设置

<img src="docs/word.png" width="535" alt="带英美音标、本页例句与收藏按钮的单词卡"> <img src="docs/settings.png" width="273" alt="轻译设置中的语音开关和 MiniMax 密钥配置预览">

## 使用自己的密钥

翻译使用 [DeepSeek 开放平台](https://platform.deepseek.com/) 的密钥。朗读使用 [MiniMax 国内开放平台](https://platform.minimaxi.com/) 的独立 API 密钥。两个服务分别计费，自动标注会比单独翻译多发一次请求。插件不会自动朗读。按需点喇叭时才将对应的原词、英文原句或中文译文送去合成。

密钥保存在当前浏览器扩展自己的 IndexedDB 中。压缩包、示例和测试不含可用密钥。重要材料请先查看 [数据处理说明](GUIDE.md#数据和权限)。

## 开发和自测

仓库已包含分片词典、音标、英文 OCR 模型和本地脚本。日常安装和调试无需 npm install。更改文件后，在扩展程序页重新加载轻译并刷新目标网页。

使用 Node.js 22 或更新版本和 Python 3.10 或更新版本执行以下命令。测试使用模拟接口，不消耗个人 API 额度。

```sh
node --test tests/lightread.test.cjs
python tools/package.py
```

打包程序会校验清单、资源、数据和敏感信息，在 `dist/` 下生成 ZIP 和 SHA-256 校验文件。代码中 `worker.js` 处理词典、DeepSeek 和截图调度，`tts.js` 对接 MiniMax，`audio.js` 在扩展的离屏页面中播放，`content.js` 显示卡片。`speech-ui.js` 负责弹窗、网页与后台的播放状态。

本项目为独立浏览器扩展，生词本不与任何第三方学习账号同步。已在 Windows 桌面版 Ego Lite 上验证主要交互。其他浏览器与受保护页面的兼容性以本地实测为准。
