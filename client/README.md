# PCB 焊盘识别与手动标记 0.2

本机 Python 识别模块 + 浏览器标注界面。支持 macOS / Windows 使用相同代码；本次已在 macOS 实测，Windows 尚未运行。不是原生桌面安装包，不需要云服务或 GPU。当前实现独立使用 OpenCV，没有复制 PRISM 源码。

## 使用

安装 `dist/pcb_point_detector-0.2.0-py3-none-any.whl`：

```sh
python -m pip install dist/pcb_point_detector-0.2.0-py3-none-any.whl
python -m pcb_point_detector.server
```

也可以在项目目录 `python -m pip install .`，然后运行 `pcb-annotate`。程序会打开 http://127.0.0.1:8765 。只监听本机，按 Ctrl+C 停止。使用 `--port 8766` 可更换端口。

1. 导入 PNG/JPEG/WebP，或直接粘贴截图。
2. PCB 金色焊盘图选“金色焊盘”；其他配色选“在图上取焊盘颜色”，再点击焊盘内部。亮色/暗色模式用于对比明显的图片。
3. 可框选分析区域，点击“自动识别焊盘”。候选不代表已经确认的真实测点。
4. 选择“手动补点”后点击图片；选择模式拖动修正；删除模式点击删除。支持撤销、重做、名称编辑。
5. 测点显示红色实心点；选中点有闪动光圈。滚轮缩放，右键或空格拖动平移。列表标识待确认/已确认。
6. 保存 `.pcbpoints` 项目包含底图与点位，可在另一台运行该程序的电脑打开；导出 JSON 仅含点位。浏览器 IndexedDB 自动保存当前草稿，正式留档请保存项目。

默认每个连通焊盘一个点，大面积 GND 铜面内的通孔不拆点。需要逐孔操作时才启用“按通孔拆分测点”。同一个电气网络可能有多个不相连的图形，程序不会推断电气连接；GND 名称需人工确认。

自动识别在指定区域内替换未确认的自动候选，保留手动点、已确认点和区域外点。重新识别会为新候选分配新编号；稳定测点应先确认。手动删除的候选若再次识别仍可能出现。

## Python 客户端接口

```python
from pcb_point_detector import detect_pads
import cv2
image = cv2.imread('board.png')  # uint8 BGR
result = detect_pads(image, mode='gold', split_holes=False)
# 其他配色：mode='sample', sample_rgb=[234,199,135], tolerance=35
for p in result['candidates']:
    print(p['x'], p['y'], p['bbox_px'])
```

坐标为整图宽高的归一化坐标，ROI 不改变坐标基准。每点提供候选 ID、位置、包围框、来源和待确认状态。几何规则不产生可信概率，score 为 null。已有 `detect_points()` 和 `pcb-detect` 接口继续支持亮度、HSV 与模板匹配。

## 当前截图测试

用户提供图片 4480×1994，金色截图模式得到 **238 个候选**。左右四块大面积 GND 焊盘各 1 个点，孔内部不另标。输出见 `examples/user-board.detected.png`、`user-board.points.json` 和 `user-board.pcbpoints`。GND 标签依据用户说明添加，算法不推断网络。

这不是准确率评估：没有逐点人工真值，尚未保证所有真实焊盘均被识别。金色模式使用特定 HSV 范围，会排除板框等偏黄绿色区域，也可能漏掉相似颜色焊盘；取色模式用于其他配色。粘连焊盘默认视作一块，截图断裂可能产生多个候选，需要人工修正。大于 2400 万像素的图需先裁切。

验证：10 项 Python 测试通过；实际浏览器验证导图、238 点识别、补点、拖动、改名、撤销/重做、重新识别保留人工点、项目保存与重开。Windows 未验证。阻值登记尚未包含在本次功能中。

```sh
python -m unittest discover -s tests -v
python scripts/test_user_board.py
```

测试与用户示例文件保留在源码包，wheel 仅包含识别模块与界面。

## 芯片区域编号与键盘切换（0.2.1）

- 新的自动候选默认使用相邻点连续顺序，减少全板按行扫描时的跳跃；这不是自动识别芯片归属。
- 精确组织芯片测量：先用“框选识别区域”圈住一个芯片的焊盘，再填写组名如 U1，选择外围逆时针、外围顺时针或相邻点连续，然后点击“为框选焊盘分组编号”。
- 编号变为 U1-01、U1-02 等；若事先点选区域内的焊盘，则从该点开始，否则外围顺序从左上角方向开始。
- 编号只表示测量顺序，不代表数据手册的真实引脚号。按图形位置排序不能推断芯片的 1 脚。
- 同组编号在列表中连续排列。测点 UUID 不变，原名称保存在 original_label；组名、组内顺序随项目保存。操作支持撤销与重做。
- 已有项目打开时不会自动改号；需要用户主动框选并编号。重复组名若涉及框外点或与其他点名称冲突会提示处理。
- ↑↓←→ 按图上方向切换相邻点，默认限制在当前组；取消“方向键限制在当前组”即可跨组。
- [ / ] 或“上一个 / 下一个”按钮按组内编号移动，不循环越过首尾。
- 输入名称、搜索或选择参数时，方向键保留原本的文本/选项操作。选点后红色闪动跟随；目标离开视野时自动定位。

验证：`node tests/test_navigation.cjs` 和 `node tests/test_annotation_flow.cjs`。无需 npm 依赖；这些是算法与事件处理测试，不替代真实浏览器外观检查。

### 自选颜色识别定位图

选择“自选颜色＋形状”后，直接连续点击焊盘内部取色，无需额外按钮。
可重复取样，最多 12 种颜色，点击色块可移除。颜色容差默认 10；识别遗漏时可适当提高。
点击“自动识别焊盘”后按圆形、矩形筛选，并尝试合并被横向读数条遮挡的细长焊盘。
所选颜色随项目保存；导入新图片会清空旧取样。金色、银色预设仍可直接使用。
银色预设适合灰色图纸，并不保证识别反光照片。异形焊盘可用“单色连通区域”或“＋ 手动补点”；
手动点和已确认点在重新识别时保留。自动识别结果需要人工确认，不包含 OCR。

定位图识别已改用局部遮挡合并，保留贴边候选，并在列表标注“边缘 / 遮挡修复 / 异形”。
算法依据及验证边界见 [detection-strategy.md](detection-strategy.md)。候选评分不是正确概率，不能替代人工复核。

### BVR3 导入

点击“导入 BVR3”，选择明文 `.bvr` 或 `.bvr3`（文件头 `BVRAW_FORMAT_3`）。
自动读取元件、引脚、网络、板框以及正反面；引脚相对坐标叠加元件原点。
两面并排显示，反面采用相同坐标视角，不额外镜像；双面引脚在两侧各显示一个可编辑标记。
可搜索元件、引脚和网络，选择后查看网络信息，并补点、拖动、重命名和分组。
BVR3 已提供坐标，无需再运行图片识别。

“保存项目”导出 `.pcbpoints`（JSON），包含生成的底图、当前点位及 `boardview` 原始结构信息；
“打开项目”可恢复继续编辑。“导出点位 JSON”仍不包含底图，适合数据交换，不作为完整项目重新打开。
`points[].x/y` 是当前编辑坐标，`board_position` 和 `boardview.pins` 保留原始 BVR3 坐标供追溯。
截图导入与标注流程保持可用。本次不提供 BVR3 回写或阻值登记。

支持 `OUTLINE_POINTS`、`OUTLINE_SEGMENTED`；自定义焊盘外形字段保留原文，预览采用圆形。
单次最多 8 MB、5000 个原始引脚；仅解析公开明文格式，不支持其它板图格式。

格式语义参考 [OpenBoardView BVR3File.cpp](https://github.com/OpenBoardView/OpenBoardView/blob/master/src/openboardview/FileFormats/BVR3File.cpp)，解析器独立实现。

### 压缩工程协议 2.0.0

新的“保存项目”输出 ZIP 容器的 `.pcbpoints`，内部使用 JSON，不使用 Protobuf。
左侧“工程描述”填写品牌、型号、主板、位置；信息随工程保存。
截图底图独立保存，BVR3 只保存结构并按冻结变换重绘。旧 JSON `.pcbpoints` / `.json` 可直接打开并迁移。
协议定义与升级规则见 [docs/pcbpoints-format.md](docs/pcbpoints-format.md)；以该文档为准，前文旧版 Base64 存储描述仅适用于旧 JSON 和本机草稿。
格式依赖 fflate 0.8.2（MIT），已随源码携带，不需要联网加载。
运行验证：`node tests/test_project_format.cjs`。

### 截图后自动识别

点击“截图识别”截取其他软件中的图纸，完成选区后自动识别。macOS 桌面使用系统框选截图；Windows 桌面提供选区窗口；浏览器会先请求选择屏幕/窗口，再允许裁切。
导入或粘贴后默认自动识别，可取消勾选。仍可改用自选颜色和手动标点。性能和平台验证范围见 [docs/recognition-performance.md](docs/recognition-performance.md)。
