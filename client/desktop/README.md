# PCB 焊盘标记 0.5.0

桌面应用使用 Tauri 2 和 Rust。image 负责图片解码，imageproc 提供亮暗模式的 Otsu 阈值，自动选色、连通区域和遮挡合并由 detector.rs 实现。应用运行时不加载 Python。浏览器版仍使用 Python 和 OpenCV，两套引擎的取色容差、通孔落点和自动识别结果可能不同。

## 本地图纸库

启动时打开上次使用的图纸，首次升级尝试恢复原来的本机草稿。看图模式可选择测点、缩放和使用方向键。点击编辑图纸后可修改四级名称和焊盘。

按 ⌘ K 或 Ctrl K 搜索，空输入列出最近使用的图纸。输入型号、位置或文件名，可用空格组合。上下键选择，回车打开图纸或补全关键词。图纸管理包含制作和管理两个标签。截屏可用 ⌘ ⇧ X 或 Ctrl Shift X，也可用系统截图后粘贴。

每次导入会新增本机记录，沿用当前的四级名称，制作时请核对。图纸保存在本机 IndexedDB。浏览器和客户端各有独立图库。移除只删除本机记录，已导出的工程文件保留。用导出工程备份或跨端传递。

## 构建

在 desktop 目录依次执行 npm ci、python3 prepare_frontend.py 和 npm run build -- --bundles app。构建需要 Rust、Node.js 和平台构建工具。Python 仅用于准备前端。macOS 包位于 src-tauri/target/release/bundle/macos。试用包面向 macOS 15 及以上 Apple Silicon，使用本地签名，未公证。Windows 尚未真机验证。

从项目根目录启动本地浏览器服务后，可用安装了 Playwright 的 Node 环境运行 node tests/library.browser.cjs。测试使用独立浏览器上下文，需要本地测试图和 BVR3 样本。

## 0.6.0 AQM DSL 连续测量

连接 AQM 双串口设备，释放被其他上位机占用的 DSL 第二串口。桌面客户端使用 921600 8N1 接收 DSL 13.8 帧，不发送控制指令。自动选择唯一匹配的尾号 1 和 3 组合中的 3 号口，亦可手选。浏览器端可看已保存的数值，串口采集仅桌面端提供。

先选起点，分组点按组内顺序测到组尾，其他点按列表顺序测到末尾。未指定起点时从首个未测点开始。后续自动跳过已测点。点击已测点再点“复测此点”，连续测量时可直接点选插入复测。记录直接写入当前图纸，可撤销。默认连续稳定 0.5 秒，可按 0.1 秒调整到 0.1 至 30 秒，并记住设置。阻值至少需要三个不同时间的有效样本。容差为 2 Ω 和起始值 2% 两者中较大值，记录前再次相对中位数核验。间隔超过 350 ms 重置稳定计时。0.7.3 起，空闲期间保持串口连接，等待接触。操作系统报告串口读取错误或手动停止时才结束监听。

一声短音表示本机写入完成，抬笔并保持 OPEN 至少 200 ms 后自动切换。连续接触 5 秒仍不稳定会响两声。待测时，设备明确上报 OPEN 并持续至设定时间，或单次上报 OPEN 后保持静默达到设定时间，记为开路。连续 OPEN 只记一次，静默或新阻值可开始下一次测量。阻值锁定后的 OPEN 只用于抬笔切换。测量中可调整稳定时间并保留有效样本。静默或阻值不稳时一直等待。点击“跳过并记为 OPEN”会保存手动开路记录，成功后切换到下一点，单点测量则结束。单值帧按 Hileu AQM 曲线换算，≈ 为估算。设备直接提供阻值时优先采用。每个点的可选 measurement 字段记录阻值、压降、来源、换算版本、采样数、稳定时间和时间戳。导出工程会包含这些记录。

## 0.6.1 导入与删除

“导入文件”支持 PNG、JPEG、WebP 和明文 BVR3（.bvr、.bvr3）。保存过的 .pcbpoints 工程和旧版 JSON 请使用“打开工程”。

重新打开图纸后，点击“编辑图纸”。选择一个点后点击“删除选中”，也可以按 Delete 或 Backspace。使用“连续点删”时，点击画布或列表中的点即可删除，按 Esc 退出。“清空全部测点”会同时清除点上的测量记录，保留底图及四级名称。在当前编辑会话中可以用撤销恢复，重新打开后撤销历史会重置。BVR3 底图中的原始引脚仍会显示。

### 离线品牌和型号

品牌支持中文、英文和部分拼音前缀。型号可按名称或设备代码查找，留空品牌时可跨品牌选型号。型号列表最多显示前 60 项，继续输入可缩小范围。方向键选中后按回车确认，直接输入后按 Tab 保留原文。本机图库中的品牌和型号也会参与联想，仅查询图纸索引。

内置数据取自 [Google Play 设备列表](https://storage.googleapis.com/play_public/supported_devices.csv)、[IPSW 设备目录](https://api.ipsw.me/v4/devices)、[Rockbox 设备表](https://github.com/Rockbox/rockbox/blob/master/tools/builds.pm) 和手工整理的常用机型。名称可能包含地区版本或系列名，不用于判断主板兼容性。构建客户端使用随附的 device-catalog.js，无需联网。更新数据时把以上三个来源依次另存为 devices.csv、apple_devices.json、rock.txt，然后执行 python desktop/build_catalog.py 数据目录。

主板及区域词库在 repair-catalog.js。设备类型只用于候选项排序，板号需要对照实物丝印。图库中的主板名称按品牌、型号匹配，区域还会参考主板。输入自定义文字后可直接按 Tab 离开。

更新扩展目录还需要在同一数据目录提供以下源文件。仅在维护词库时需要这些文件，编译和使用均直接读取已生成的本地目录。

- [联想企业目录](https://download.lenovo.com/cdrt/td/catalogv2.xml) 保存为 lenovo.xml
- [戴尔驱动包目录](https://downloads.dell.com/catalog/DriverPackCatalog.cab) 与 [惠普平台表](https://hpia.hpcloud.hp.com/ref/platformList.cab) 分别解出 DriverPackCatalog.xml 和 platformList.xml
- [ESP32](https://raw.githubusercontent.com/espressif/arduino-esp32/master/boards.txt)、[ESP8266](https://raw.githubusercontent.com/esp8266/Arduino/master/boards.txt)、[RP2040](https://raw.githubusercontent.com/earlephilhower/arduino-pico/master/boards.txt)、[Adafruit SAMD](https://raw.githubusercontent.com/adafruit/ArduinoCore-samd/master/boards.txt)、[STM32](https://raw.githubusercontent.com/stm32duino/Arduino_Core_STM32/main/boards.txt) 的板卡目录分别保存为 esp.txt、esp8266.txt、pico.txt、ada.txt、stm.txt
- 播放器及其他手工补充机型在 catalog_extra.py 中维护。
测量中可直接关闭窗口。程序停止接收新数据，等待当前记录写入完成，释放串口后退出。写入失败时保留窗口，未完成的测点不自动标为 OPEN。

### 测量对比
顶部选择“测量对比”，从图库选择标准图或打开 .pcbpoints。默认测整板，也可以点选芯片或拖框限定范围。标准 OPEN 不进入队列。没有标准值时只显示实测，标准为零时偏差使用欧姆，其他数值使用相对偏差。待测时设备上报 OPEN 仍停留在当前点，不写入对比结果。点击跳过或按空格进入下一点，未测量的点可补测，取消复测保留已有阻值。制作模式的跳过仍记录 OPEN。绿色表示已有读数，颜色不代表故障诊断。
本轮结果按本机图库条目单独保存，续测请从图库打开同一条目。重新导入文件会新建条目。新一轮在确认后清空本图的对比记录，标准工程不包含对比数据。删除图库条目时也删除其对应的对比记录。

### 画布及本机目录
底栏“保存图片”按当前可见画布生成 PNG，文件名为品牌-型号-主板-位置-年月日-时分秒。Windows 版 EXE 旁的“图片目录” 存放图片，同秒重名时追加数字。同级“图纸目录”存放标准工程副本，工程名附带图库条目标识。点击“图纸目录”可同步已有图纸并打开目录。图纸信息变更后会生成新名称的副本。删除图库条目不会删除已导出的磁盘副本。对比读数单独保存在本机数据库，可通过保存图片留存可见结果。

## 0.8.4 独立 DSL 模块
测量栏可选 AQM DSL 或独立 DSL 模块，停止测量后可切换。两种设备各自记忆端口。首次使用独立模块请手动选择正确的串口，点击开始才会发送指令。
独立模式依据 DSL_MINI 1.0.16，使用 115200 8E1。先按 100 ms 间隔发送单字节 0x01 探测已有会话，最多 10 次。没有有效帧时按 150 ms 间隔发送 PING，最多 5 次。收到校验通过的 DSL 身份后发 OK，150 ms 后发 EP，50 ms 后开始每 100 ms 轮询。探测期间直接收到有效测量帧则保留首帧并沿用当前会话。停止时对已识别会话发 DP。通信失败会停止本次测量，检查连接后重新开始。
两类设备共享帧校验和阻值估算。独立模块待测时持续 OPEN 不自动写入，图纸制作用空格手动记为 OPEN，测量对比用空格跳过并保持未测量。正常阻值保存后抬笔切点。独立设备的记录标记为 DSL MINI。

## 0.9.0 压降与阻值

图纸制作和测量对比共用测量方式选择器。阻值沿用 measurement，压降使用 voltage_measurement，单位 V。旧图纸中的阻值附带电压不自动用作压降标准。对比结果按图纸和测量方式分开存放。压降稳定窗口至少 3 次采样，允许偏差为 2 mV 和中心读数绝对值的 2% 中较大者。

AQM DSL、独立 DSL 支持两种方式。SCN 使用 115200 8N1，校验 SCN 固件版本 ≥ 6.3，必要时切换至 D 档，停止时发送 BYE。SCN 数值暂按 V 处理，未使用 DSL 分压模型推算电阻。协议依据上位机逻辑与模拟报文，需实机核对单位及抬笔信号。

## 0.9.1 同步记录

已移除测量方式选择。每次接触仅生成一条 measurement，DSL 同时保存压降和阻值，SCN 的 resistance_ohm 为 null。复测替换整条记录。旧版双记录按 captured_at 选最新一次展示。对比按点计算进度，阻值、压降分别显示偏差。
