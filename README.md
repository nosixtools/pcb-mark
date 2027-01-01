# PCB Mark

PCB Mark 用于识别 PCB 焊盘、标注测点和记录阻值。客户端支持导入截图和 BVR3 板图，并可将图纸与测量记录保存为 `.pcbpoints` 工程。

| 目录 | 内容 |
| --- | --- |
| [client](client/) | 桌面客户端、浏览器版、识别算法、测试与文档 |
| [server](server/) | 预留的云端服务目录，计划支持工程保存和分享 |

## 开发与构建

- [桌面客户端说明](client/desktop/README.md)涵盖 Tauri 构建、图纸管理和串口测量。
- [浏览器版说明](client/README.md)涵盖 Python 环境、识别接口和标注操作。
- [工程格式](client/docs/pcbpoints-format.md)说明了客户端保存的数据结构。

在 GitHub Actions 中手动运行 **Build macOS DMGs** 可构建 Intel 和 Apple Silicon 两个版本。构建使用临时签名，未进行苹果公证。普通推送不会触发构建。
