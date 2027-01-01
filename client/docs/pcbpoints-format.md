# PCBPoints 压缩工程协议 2.0.0

状态：本版本实现基线。扩展名 `.pcbpoints`，容器为标准 ZIP，JSON 使用 UTF-8，无 BOM。
对外共享的是完整、自包含的单文件工程；本地草稿不是发布协议。

## 文件布局

```
manifest.json          格式、兼容要求、工程描述、内容文件索引
 data.json             来源、坐标视图、点位、编辑状态、可选 BVR3 原始结构
 images/main.png       截图工程的独立底图（实际路径由清单声明）
 extensions/...        可选扩展附件
```

`data.json` 前没有空格，目录示意仅为排版。图片也允许 JPEG/WebP；系统截图使用 PNG，已有 PNG/JPEG/WebP 图片保留原始编码，不再次压缩损失画质。
JSON 使用 ZIP Deflate 压缩；已压缩图片使用 ZIP Store。禁止 Base64 图片进入 `data.json`。
BVR3 工程不保存生成的底图，使用冻结的坐标变换与结构数据重绘，避免图片冗余。

保存文件名采用 `品牌-型号-主板-位置.pcbpoints`。空字段使用“未填品牌”等对应占位；文件名非法字符替换为下划线，每段最多 56 个 UTF-8 字节，避免跨平台文件名超长。工程内的完整描述不截断，文件名不参与工程身份识别。

## manifest.json

```json
{
  "format": "pcbpoints",
  "protocol_version": "2.0.0",
  "min_reader_version": "2.0.0",
  "required_features": ["points.normalized.v1", "image.asset.v1"],
  "project": {
    "id": "UUID",
    "brand": "苹果",
    "model": "iPhone 13",
    "board": "主板",
    "location": "充电接口区域",
    "description": "",
    "revision": 1,
    "created_at": "2026-12-28T00:00:00.000Z",
    "updated_at": "2026-12-28T00:00:00.000Z"
  },
  "data": {"path": "data.json", "bytes": 1234, "sha256": "64位小写十六进制摘要"},
  "assets": [
    {"path": "images/main.png", "mime": "image/png", "bytes": 5678, "sha256": "64位小写十六进制摘要"}
  ]
}
```

示例的 bytes/hash 为占位值，写入器必须计算实际值。SHA-256 用于检测损坏，不是作者身份签名。

- `project` 是整个工程的描述。品牌→型号→主板→位置四级是普通字符串，最长各 200 字符，允许空字符串；不得从点位名称猜测。
- 工程 ID 导入图片/BVR3 时生成；保存、重开、重命名时保留。description 最长 4000 字符。
- revision 是非负整数。新工程为 0，每次成功交付保存结果加 1；自动草稿不增加。浏览器交付下载不代表已验证磁盘写入完成。
- created_at 不变；updated_at 在保存时更新，使用 UTC ISO 8601。
- 源文件名只是显示信息，不作为读取外部路径的指令。

## data.json

```json
{
  "source": {"type": "image", "name": "截图.png"},
  "view": {
    "coordinate_system": "normalized-image-top-left",
    "width": 1401,
    "height": 322,
    "image": "images/main.png"
  },
  "points": [
    {"id": "稳定ID", "label": "P001", "x": 0.35, "y": 0.62,
     "source": "manual", "review_status": "confirmed"}
  ],
  "editor": {"next_label": 2, "roi": null, "sample_colors": [[255,215,0]]}
}
```

坐标原点为视图左上角，x 向右、y 向下，均为 [0,1]。像素位置=x×width、y×height。
width/height 为原始视图整数尺寸，不随窗口缩放变化。点位 ID 必须唯一；点位删除、移动与重命名均以 ID 为准。
label 最长 80 字符；review_status 为 pending 或 confirmed。source 以及分组、网络、引脚、备注、复核原因等可选字段原样保留。
`editor` 仅影响操作体验，不改变点位语义。

BVR3 来源使用 `source.type="bvr3"`，required_features 使用 `boardview.bvr3.v1`，assets 必须为空，view 不含 image。
`boardview` 保留 format、parts、pins、outlines、segments、warnings、source_name 和 transform。
transform 包含 minX、maxY、scale、panel_width、padding_x、padding_y、y_axis="up"、bottom_mirrored=false。
两面并排显示且共享同一坐标视角；重绘必须使用保存的 transform 和 view 尺寸，不能因后续排版算法变化而重新归一化编辑点位。
`points[].x/y` 是当前编辑位置；board_position 与 boardview.pins 是源坐标，不因用户拖动而改写。
双面 O 引脚按 T、B 生成两个标记，共用 source_pin_index 追溯原始引脚。

## 版本与迁移规则

1. 协议版本采用 major.minor.patch，独立于客户端版本、工程 revision。
2. major 变化表示不兼容结构/语义。当前只读取 major=2；未知主版本明确拒绝，不猜测解析，也不覆盖现有工程。
3. 同 major 的 minor 可增加选填字段。只有 min_reader_version≤当前读取器版本且所有 required_features 均受支持时才可读取。
4. patch 不改变语义。增加新的必需字段或改变坐标含义，必须声明新的功能标识并提高最低读取器版本，或升级 major。
5. 支持功能：points.normalized.v1、image.asset.v1、boardview.bvr3.v1。未知必需功能拒绝读取。
6. 兼容的新 minor 工程保存时保留原协议版本，不静默降级。manifest/data/project/point 的未知 JSON 字段及 extensions/ 附件应原样保留；新增图片/视图结构须声明新必需功能。本版仅支持单视图，截图一张资源或 BVR3 零图片资源。
7. 现有 `{schema_version:1,image:"data:...",...}` 旧 JSON 按明确的 v1 迁移入口读取：补齐四级描述和工程 ID，下次保存为 v2 ZIP。旧数据不在磁盘原地改写。
8. 新增未来迁移器时，应按已知版本注册转换，转换后验证全部结构；不得用“未知版本按最新版读取”作为回退。

## 校验与限制

先检查 ZIP 目录，再解压，再校验 CRC32、资源字节数和 SHA-256，再验证 JSON 协议、坐标与点位。任意阶段失败都保留当前已打开工程。
压缩包≤40 MiB；条目≤32；单条目≤32 MiB；总解压内容≤64 MiB。禁止加密 ZIP、多卷、ZIP64、重复条目、绝对路径、空路径段、`.` 与 `..`。只支持 Store/Deflate。
只在内存解析，不将压缩包路径写到文件系统。未声明文件仅允许 extensions/ 前缀。
视图≤2400万像素，点位≤10000，BVR3 原始焊盘≤5000，板框坐标点≤20000。字段值不执行 HTML/JS。

## 库与测试

ZIP 实现随程序携带 fflate 0.8.2（MIT，许可证见 web/vendor/fflate-LICENSE.txt），运行不访问 CDN。
自动测试覆盖图片/BVR3 往返、旧 JSON 迁移、版本拒绝、未知字段保留、完整性错误和异常压缩包；UI 测试覆盖四级描述保存与再次打开。
