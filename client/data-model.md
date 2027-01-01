# 数据与交换格式 v1

SQLite 保存业务数据，图片存应用数据目录并按 SHA-256 去重。所有主键 UUID；时间为 UTC ISO 8601；外键启用，保存测量用事务。

| 实体 | 必需字段与关系 |
|---|---|
| board_model | id, manufacturer, model, pcb_revision |
| image_asset | id, sha256, width, height, relative_path, source_note, redistribution_permission |
| template_version | id, board_model_id, version, state(draft/published), created_at |
| board_view | id, template_version_id, side, image_asset_id；同侧可多个局部图 |
| point | id, template_version_id, label, sequence, group_name, optional component/pin/net |
| point_location | point_id, view_id, x_norm, y_norm, optional polygon；一个测点可出现在多张图 |
| measurement_spec | id, point_id, reference_point_id, mode(resistance/diode_voltage), red_probe_endpoint, base_unit(ohm/volt), lower, upper, provenance, conditions |
| measurement_session | id, template_version_id, board_serial, technician, meter_model, conditions, started_at |
| measurement_record | id, session_id, spec_id, result_kind(numeric/ol/skipped/unreachable), value_base_decimal, raw_input, entered_unit, recorded_at, supersedes_id, note |

约束：坐标在 [0,1]；location 的 view 与 point 属于同一模板；reference_point_id 明确落到一个已定义地或另一端点；两端不能相同。session 与 spec 的模板一致。numeric 要求有限非负十进制值；其他类型 value 为 null。未测代表不存在有效记录，不保存伪读数。OL 不自动解释为无穷大或故障。上下限可空，但都有时 lower <= upper。

用户输入 10.2 kΩ → base decimal 字符串 "10200"，保留原输入；禁止二进制浮点导致显示抖动。二极管档 450 mV → "0.450" volt。只接受明确单位；对逗号小数/分组符有歧义时不猜。范围比较同时匹配模式、表笔方向和已要求的测量条件。

conditions 包含：断电/电池连接状态、参考地、仪表量程、等待稳定策略、可选温度。新建任务继承模板条件，技术员确认实际条件。正常样板的单次读数标为 reference_observation，不能自动变成合格上下限。

## 可分享 .pcbmeasure 文件

ZIP 容器：`manifest.json`、`data.json`、可选 `images/<sha256>.png`。
manifest 包含 schema_version、export_id、created_at、producer_version、每个文件的 sha256、include_images。
data 保存上述实体；导出前可去除主板序列号、人员和私人备注。CSV 是辅助报表，不是无损主格式；列包括板型/版本/侧面/点号/坐标/参考端/模式/单位/值/状态/时间。

不含图片时，接收者选择本地底图；仅 SHA-256 完全一致才自动绑定，否则要求配准或人工确认。图片缺失时仍可读表格，但不能假装点位已定位。

导入：校验 schema 版本、哈希、关系和字段 → 预览 → 事务写入。拒绝路径穿越、重复路径、超限解压和未知必需 schema。UUID 相同且内容一致幂等跳过；内容不同保留独立导入副本并记录映射，不覆盖本地历史。图片与数据库失败要回滚或清理暂存文件。
