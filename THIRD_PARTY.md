# 第三方组件和数据

第三方数据及程序按各自的许可使用。原始许可和必要的声明随扩展一起提供，位于 `extension/licenses/`。安装 ZIP 中对应的位置是 `licenses/`。

| 组件 | 使用方式 | 声明与来源 |
| --- | --- | --- |
| ECDICT | 从 ecdict.csv 提取英文词头、音标、中文释义和词形，按词头分片为 JSON。当前有 399,200 条。 | [skywind3000/ECDICT](https://github.com/skywind3000/ECDICT)，MIT，见 ECDICT.txt |
| ipa-dict | 保留原始音标表 ipa-en_US.txt、ipa-en_UK.txt。另按小写词头提取每种口音的首个读音，生成 64 份本地查询索引 | [open-dict-data/ipa-dict](https://github.com/open-dict-data/ipa-dict)，见 ipa-LICENSE 及 ipa-README.md 中的各项数据来源 |
| 英式音标 | 随包附带可阅读的原始文本 | [ipacards](https://github.com/leoboiko/ipacards)，见 UK-GPL3.txt |
| 美式音标 | 随包附带可阅读的原始文本 | [cmudict-ipa](https://github.com/lingz/cmudict-ipa)、[CMUdict](https://github.com/cmusphinx/cmudict)，见 US-cmudict-ipa.txt 和 US-cmudict.txt |
| Tesseract.js 6.0.1 | 本地浏览器脚本与 worker | [naptha/tesseract.js](https://github.com/naptha/tesseract.js)，见 tesseract.js.md、tesseract.min.js.LICENSE.txt 和 worker.min.js.LICENSE.txt |
| tesseract.js-core 6.0.0 | 随包附带 LSTM 的通用和 SIMD 版本 | [naptha/tesseract.js-core](https://github.com/naptha/tesseract.js-core)，见 tesseract-core.txt |
| 英文 OCR 模型 | @tesseract.js-data/eng 1.0.0 的 4.0.0_best_int | [语言包](https://www.npmjs.com/package/@tesseract.js-data/eng)、[Tesseract 英文模型](https://github.com/tesseract-ocr/tessdata_fast)，见 eng-model-Apache.txt |

其他随 OCR 构建产物附带的声明见 buffer-MIT.txt、ieee754-BSD.txt、regenerator-runtime.txt 和 zlibjs.txt。

本版本词典原始 CSV 的 SHA-256 为 `d1ecbdf9ee2b920afb6f430ca6b6bb9f559588cf0dff86e04bd255f9390843cc`。

DeepSeek 和 MiniMax 是可选的在线服务。服务提供方的模型、音色和密钥均不随本软件分发。
