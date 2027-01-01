"""Supplement the desktop catalogue with notebook, audio and board models."""
import re
from xml.etree import ElementTree as ET


def extend(source, brands, add):
    def register(brand, *keys):
        if brand not in brands:
            brands[brand] = [list(keys), {}]

    def count():
        return sum(len(items) for _, items in brands.values())

    def entries(lines):
        for line in lines.strip().splitlines():
            header, *models = line.split('|')
            name, *keys = header.split()
            register(name, *keys)
            for model in models:
                add(name, model)

    start = count()
    for m in ET.parse(source/'lenovo.xml').iter('Model'):
        name = m.get('name', '')
        if not name.lower().startswith(('thinkpad ', 'thinkbook ', 'lenovo v', 'yoga ', 'ideapad ')):
            continue
        name = re.sub(r'(?i) (?:type )?(?:[12][0-9A-Z]{3} )*[12][0-9A-Z]{3}$', '', name)
        for code in m.findall('Types/Type'):
            add('联想', name, code.text)
    for m in ET.parse(source/'DriverPackCatalog.xml').findall('.//{*}Model'):
        name = m.get('name', '').strip()
        if re.match(r'(?i)^(Latitude|XPS (?:1[234567]|9)|Precision (?:M|[357]5)|Dell (?:Pro |Premium |Plus )?1[3456]\b)', name):
            add('戴尔', name, m.get('systemID', ''))
    for m in ET.parse(source/'platformList.xml').iter('ProductName'):
        name = m.text.removeprefix('HP ')
        if re.search(r'(?i)EliteBook|ProBook|ZBook|Notebook|Laptop|Mobile Workstation|Elite Dragonfly', name):
            add('惠普', re.sub(r' (?:Notebook PC|Mobile Workstation|Laptop PC)$', '', name))
    entries("""
Framework 模块化|Laptop 13|Laptop 16|Laptop 12
LG|gram 14Z90P|gram 16Z90P|gram 17Z90P|gram 17Z990|gram 16Z90Q
VAIO 维优|SX12|SX14|Z Canvas|Z Flip|S13|FE14
东芝|Satellite L750|Satellite L850|Satellite C660|Satellite C850|Portege Z30-A|Tecra Z50-A
Dynabook|Portégé X30L-J|Portégé X40-J|Tecra A40-J|Satellite Pro C50-H
松下|Let's note CF-SX2|Let's note CF-SZ6|Let's note CF-SV8|Toughbook CF-19|Toughbook CF-31|Toughbook FZ-55
华硕|ROG 幻 14|ROG 幻 16|ROG 枪神 7|天选 2|天选 3|天选 5 Pro|ZenBook UX305FA|ZenBook UX330UA|ZenBook UX425EA|ZenBook UX430UA|Zenbook UX3405MA|TUF Gaming FX505DT|TUF Gaming FA507NV|ROG Strix G513QM|ROG Zephyrus GU603HM
联想|小新 Pro 13|小新 Pro 16|小新 Air 15|小新 14|小新 15|拯救者 Y7000|拯救者 Y9000P|拯救者 Y9000X|拯救者 R7000P|拯救者 R9000X|ThinkPad X220|ThinkPad X201|ThinkPad T420|ThinkPad T430|ThinkPad W530
宏碁|Aspire E5-575G|Aspire V3-571G|Nitro 5 AN515-54|Nitro 5 AN515-58|Swift 3 SF314-511|Swift Go 14 SFG14-71|掠夺者 战斧 16
微星|GF63 Thin|GL65 Leopard|GE66 Raider|GS75 Stealth|GT77 Titan|Stealth 16 Studio|Prestige 14|Bravo 15
机械师 Machenike jixieshi|F117-B|F117-V|曙光 16 Pro
雷神 ThundeRobot leishen|911 Air|911 Plus|ZERO|猎刃 16
神舟|战神 K650D|战神 Z7M|战神 Z8D6|战神 G8|优雅 X4
清华同方 Tongfang qinghuatongfang|超锐 T45|超锐 T47
炫龙 Shinelon xuanlong|毁灭者 DC|炎魔 T1|耀 7000
小米|笔记本 Air 12.5|笔记本 Pro 15.6|游戏本 15.6|笔记本 Pro X 15|Book Air 13
红米|RedmiBook 13|RedmiBook 16|RedmiBook Pro 14|Redmi G|Redmi G Pro
华为|MateBook X|MateBook 13|MateBook 14s|MateBook 16|MateBook 16s|MateBook D 15|MateBook E|MateBook GT 14
荣耀|MagicBook X 14|MagicBook X 16|MagicBook 15|MagicBook V 14|MagicBook Art 14
GPD 掌机|WIN 2|WIN 3|WIN 4|WIN Max 2|Pocket 2|Pocket 3|MicroPC
CHUWI 驰为 chiwei|HeroBook Pro|CoreBook X|MiniBook X|GemiBook Pro
""")
    print('notebooks', count()-start)
    start = count()
    entries("""
索尼|NW-A35|NW-A36|NW-A37|NW-A45|NW-A46|NW-A47|NW-A56|NW-A57|NW-A100TPS|NW-A106|NW-A107|NW-A307|NW-ZX1|NW-ZX2|NW-ZX100|NW-ZX300A|NW-ZX505|NW-ZX707|NWZ-B183F|NWZ-A15|NWZ-A17|NWZ-E384|NWZ-E463|NW-E394|NW-S313|NW-WS413|NW-WS623|NW-HD1|NW-HD3|NW-HD5|NW-E003|NW-E005
飞傲|X1|X1 II|X3|X3 II|X3 Mark III|X5|X5 II|X5 III|X7|X7 Mark II|M3|M3 Pro|M7|M11S|M11 Plus LTD|M15S|M23|JM21
山灵|M1|M2|M2s|M2X|M3|M3s|M3 Ultra|M5|M5s|M5 Ultra|M6 Pro|M6 Ultra|M8|M9 Plus|M0s|M1 Plus
艾巴索|DX80|DX100|DX120|DX150|DX200|DX240|DX260|DX300 MAX|DX320 MAX Ti|DX180
Astell&Kern|AK70|AK70 MKII|AK100 II|AK120 II|AK300|AK320|AK380|KANN|KANN CUBE|KANN ALPHA|KANN MAX|SR15|SR25|SR25 MKII|SR35|SE100|SE180|SE200|SE300|SP1000M|SP2000T|SP3000T
海贝 HiBy haibei|R1|R2|R2 II|R3|R3 Pro|R3 Pro Saber|R3 II|R4|R5|R5 Saber|R5 Gen 2|R6|R6 Pro|R6 III|R6 Pro II|R8|R8 II|RS2|RS6|RS8|M300
凯音 Cayin kaiyin 斯巴克|N3|N3Pro|N3Ultra|N5|N5ii|N5iiS|N6|N6ii|N7|N8|N8ii
乐图 Lotoo letu|PAW Gold|PAW Gold Touch|PAW 5000|PAW 5000 MKII|PAW 6000|PAW Pico
乐彼 LuxuryPrecision lebi|L3|L3 Pro|L5 Pro|L6|LP5|LP6|P6|P6 Pro
爱国者 aigo aiguozhe|MP3-105|MP3-108|EROS Q|EROS K|EROS H06|EROS H09
魅族|M3 Music Card|M6 Mini Player|M6 SL|E3|E3C|X6
纽曼 Newsmy niuman|A1|A6|A33|A50|B03|F35
蓝魔 Ramos lanmo|RM970|T8|T11|T12|T13
台电|C430|C520|T51|X19|X19HD|X30
昂达|VX530|VX580|VX610|VX858|VX989
艾利和|H120|H140|H320|H340|E100|E200|E300|Clix|Clix 2|T10|T30|T60|T9|B20|S10|U10
Cowon|D2+|J3|S9|X7|X9|iAudio 7|iAudio 9|Plenue 1|Plenue D|Plenue D2|Plenue R|Plenue S
闪迪|Clip Sport|Clip Sport Plus|Clip Jam|Sansa Clip|Sansa e250|Sansa e260|Sansa e280
三星|YP-T9|YP-T10|YP-P2|YP-P3|YP-U3|YP-U6|YP-Q1|YP-Q2|YP-K3
飞利浦|GoGear SA2825|GoGear SA3245|GoGear SA6025|GoGear Vibe|GoGear Ariaz|GoGear Muse
Creative|ZEN Micro|ZEN Stone|ZEN Stone Plus|ZEN X-Fi|ZEN X-Fi2|MuVo TX FM
HiFiMAN|HM-601|HM-602|HM-603|HM-650|HM-700|HM-901|HM-901s|SuperMini|MegaMini
Hidizs 海帝思 haidisi|AP60|AP60 II|AP80|AP80 Pro|AP80 Pro-X|AP100|AP200
xDuoo 乂度 yidu|X2|X2S|X3|X3 II|X10|X20
Colorfly 七彩虹 qicaihong|C3|C4 Pro|C10|C200|U6|U8
Hidizs|AP80 Pro-X Red Copper
HIFIWalker|H2|H2 Touch
AGPTEK|A02|A02S|A20|M20|M30|A26|A29
Surfans|F20|F28|F35
ONKYO 安桥 anqiao|DP-X1|DP-X1A|DP-S1
Pioneer 先锋 xianfeng|XDP-100R|XDP-300R|XDP-30R
Questyle 旷世 kuangshi|QP1R|QP2R|QPM
""")
    print('players', count()-start)
    start = count()
    entries("""
Waveshare 微雪 weixue|RP2040-Zero|RP2040-Plus|ESP32-S3-Zero
LilyGo TTGO|T-Display|T-Display-S3|T-Beam|T-Watch 2020
Heltec|WiFi LoRa 32 V3|WiFi Kit 32
DFRobot|FireBeetle 2 ESP32-E|DFRduino UNO R3
LOLIN WEMOS|D1 mini|D1 mini Pro|D1 mini Lite
PJRC Teensy|Teensy 2.0|Teensy 3.2|Teensy 3.5|Teensy 3.6|Teensy 4.0|Teensy 4.1
BBC microbit|micro:bit V1|micro:bit V2
Arduino|Nano 33 IoT|Nano 33 BLE Sense|Nano 33 BLE Sense Rev2|Nano RP2040 Connect|Nano Matter|Micro|Leonardo ETH|Uno WiFi Rev2|Mega ADK|MKR Zero|MKR WiFi 1010|MKR WAN 1310|GIGA R1 WiFi|Portenta C33|Nicla Sense ME|Yún|Zero
树莓派|Model A+|Model B+|3 Model A+|Zero|400|500|Compute Module 3+|Compute Module 4S|Compute Module 5 IO Board
正点原子|精英 STM32F103|Mini STM32F103|领航者 STM32F407|阿波罗 STM32H743|潘多拉 STM32L475|达芬奇 FPGA|战舰 V4
野火|霸道 STM32F103|挑战者 STM32F429|征服者 STM32H743|鲁班猫 1|鲁班猫 2|鲁班猫 4|鲁班猫 5
安信可 AiThinker anxinke|ESP32-CAM|ESP32-S|ESP-01S|ESP-12F|ESP-12S|NodeMCU-32S|Ai-M61-32S
合宙 AirM2M hezhou LuatOS|Air101|Air103|Air105|Air780E|Air780EP|ESP32C3-CORE|ESP32S3-CORE
嘉立创 JLC jialichuang|梁山派 GD32F470|立创·泰山派 RK3566|立创·天空星 STM32F407VET6
香橙派|Zero|Zero Plus|Zero 2W|One|Lite|PC|PC Plus|PC 2|3B|4 LTS|5B|5 Pro|5 Max|800
Radxa|ROCK Pi 4B|ROCK 3A|ROCK 5A|ROCK 5B+|ZERO|ZERO 2 PRO|X4
FriendlyElec|NanoPi NEO|NanoPi NEO2|NanoPi M4|NanoPi R2C|NanoPi R5C|NanoPi R6S
Sipeed|Maixduino|Maix Go|MaixCAM|MaixCAM Pro|Tang Nano 1K|Tang Nano 4K|Tang Nano 9K|Tang Nano 20K|Tang Primer 20K|LicheeRV Dock
WeAct|Blue Pill Plus STM32F103C8T6|STM32H743VIT6|STM32H750VBT6
Digilent 迪芝伦|Basys 3|Arty A7-35T|Arty A7-100T|Nexys A7|Zybo Z7-10|Zybo Z7-20|Cmod A7
AMD Xilinx 赛灵思|ZCU102|ZCU104|KC705|Kria KV260|Kria KR260|VC707|VCK190
Terasic 友晶|DE0-Nano|DE1-SoC|DE10-Lite|DE10-Nano|DE2-115
Hardkernel ODROID|ODROID-C2|ODROID-C4|ODROID-N2+|ODROID-XU4|ODROID-M1
Khadas|VIM1|VIM2|VIM3|VIM3L|VIM4|Edge2
""")
    for file in ('esp', 'esp8266', 'pico', 'ada'):
        data = (source/(file+'.txt')).read_text(encoding='utf8')
        for name in re.findall(r'^[\w-]+\.name=(.+)', data, re.M):
            key, _, model = name.strip().partition(' ')
            if key in ('LOLIN(WEMOS)', 'LOLIN(WeMos)', 'WEMOS'):
                key = 'LOLIN'
            if key not in ('Waveshare Adafruit Heltec DFRobot SparkFun LOLIN LilyGo Deneyap YelloByte uPesy '
                           'Soldered Namino Arduino NodeMCU Pimoroni WIZnet Cytron Olimex Seeed iLabs '
                           'Pcbcupid Amken Makerbase Melopero DOIT Digistump Amperka').split():
                continue
            register(key)
            add(key, model)
    data = (source/'stm.txt').read_text(encoding='utf8')
    for name in re.findall(r'^\w+\.menu\.pnum\.\w+=(.+)', data, re.M):
        if name.startswith(('Nucleo ', 'STM32')) and 'Demo board' not in name:
            add('STMicroelectronics', name.replace('Nucleo ', 'NUCLEO-'))
    print('boards', count()-start)
