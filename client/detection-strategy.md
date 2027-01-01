# 定位图识别策略（2026-12-21）

## 调研结论

- [pcbRE](https://github.com/lukasloetkolben/pcbRE)：主要是双面图片对齐、人工放置焊盘和保存，不是自动焊盘检测模块。
- [PRISM pads.py](https://github.com/KamMalinski/PRISM/blob/main/src/schematic_generator/detection/pads.py) 与 [pad_sources.py](https://github.com/KamMalinski/PRISM/blob/main/src/schematic_generator/detection/pad_sources.py)：Hough 圆形候选、轮廓回退、局部颜色判断和去重。适用于其板图重建工作流，不能直接保证各种带读数的截图识别效果。
- [PRISM colors.py](https://github.com/KamMalinski/PRISM/blob/main/src/schematic_generator/detection/colors.py)：颜色聚类及手动铜色/背景色采样。
- [OpenCV marker watershed](https://docs.opencv.org/4.x/d3/db4/tutorial_py_watershed.html)：适合已有前景种子的粘连对象分离，但文字会带来多个种子，不能简单按每个峰值拆成焊盘。

本次借鉴候选生成、局部证据、评分与去重的分层思路；没有复制 PRISM 源码、引入其依赖，也没有新增学习模型或 watershed 步骤。

## 当前实现

1. 自选颜色在 Lab 空间生成掩膜，颜色不限于红/黄/灰；金色连通区域模式保持原逻辑。
2. 从未选中的像素估计主背景颜色，不假定背景为黑色或绿色。
3. 提取原始连通轮廓，不对整幅图做固定尺寸闭运算。
4. 局部碎片合并：同时检查宽度接近、投影对齐、相对间距、间隔背景比例和横穿的背景分隔线。分别支持横向和纵向遮挡。
5. 圆形、旋转矩形和一般区域生成候选；依据几何和颜色覆盖评分。默认最大区域比例放宽以支持裁切后的大焊盘。
6. 用厚度、与最小面积关联的短边下限抑制文字细线；抑制包含/高度重叠的碎片。
7. 裁切边缘不再直接删除，输出 `review_reasons`；`score` 是启发式优先级，不是正确概率。修复遮挡与异形也有复核标记。
8. 不生成看不见的引脚，不从颜色推断 GND/NC，不读取编号、网络或阻值。手动修正不变。

## 验证与边界

`tests/test_positioning.py` 覆盖任意颜色、多样本去重、遮挡、相邻焊盘、背景间隔、边缘、缩放及 90° 旋转。`dist/detection-evaluation.json` 保存三张用户截图在 0.5/1/1.5 倍缩放下的候选数量和耗时；不包含图片。缩放使用最近邻，最小面积按缩放平方调整。

原尺寸结果：圆形图 56；连接器图 40 个内部候选 + 1 个贴边候选；黄色图 54（其中 J8200 主体区域 35，其余为截图上部残留区域）。数量不是准确率，尚无完整逐点标注数据集。半尺寸黄色图主体出现 36 个候选，仍有碎片误识别；连接器半尺寸额外点主要位于裁切边缘。

仍需人工确认：同色文字或装饰图形可能与焊盘几何相似；严重遮挡、低分辨率、纹理背景、实际金属反光照片不保证有效。主背景估计和几何规则仍有参数，不是语义识别模型。后续若需跨来源准确率，应建立按图纸来源划分的标注/留出数据集，再评估检测模型或模板方法，不应通过单张图的数量来调参。
