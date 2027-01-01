"""Build the bundled index from local snapshots listed in README.md."""
import csv
import json
import re
import sys
from pathlib import Path

source = Path(sys.argv[1])
brands = {}
aliases = {}
# First column is the display name. Additional names are search keys.
for line in """
Apple 苹果 pingguo iPhone iPad MacBook iPod
华为 Huawei
小米 Xiaomi Mi
三星 Samsung sanxing
联想 Lenovo lianxiang ThinkPad 拯救者
OPPO 欧珀
vivo 维沃
荣耀 Honor rongyao
红米 Redmi hongmi
索尼 Sony suoni Walkman
戴尔 Dell daier Alienware 外星人
惠普 HP huipu
华硕 ASUS huashuo ROG 玩家国度
宏碁 Acer hongqi 宏基
微软 Microsoft weiruan Surface
魅族 Meizu
一加 OnePlus yijia
中兴 ZTE zhongxing
努比亚 nubia 红魔
摩托罗拉 Motorola motuoluola
Google 谷歌 guge Pixel
诺基亚 Nokia nuojiya
realme 真我 zhenwo
iQOO
POCO
LG LGE
HTC 宏达电
夏普 Sharp xiapu
松下 Panasonic songxia
海信 Hisense haixin
TCL
酷派 Coolpad kupai
海尔 Haier
台电 Teclast taidian

TECNO
Infinix
itel
Nothing
BlackBerry 黑莓 heimei
Fairphone
HMD
Archos 爱可视
Blackview
Ulefone
Doogee
Oukitel
微星 MSI weixing
雷蛇 Razer leishe
技嘉 Gigabyte jijia
神舟 Hasee shenzhou
机械革命 Mechrevo jixiegeming
东芝 Toshiba dongzhi
富士通 Fujitsu fushitong
飞利浦 Philips feilipu
闪迪 SanDisk shandi Sansa
飞傲 FiiO feiao
山灵 Shanling
艾利和 iriver ailihe
艾巴索 iBasso aibasuo
Astell&Kern AK
HiFiMAN 海菲曼
Cowon iAudio 爱欧迪
Creative 创新 chuangxin
昂达 Onda angda
Anbernic 安伯尼克
Arduino 阿杜诺
树莓派 RaspberryPi shumeipai RPi
乐鑫 Espressif lexin ESP32 ESP8266
STMicroelectronics ST 意法半导体 STM32 yifa
正点原子 ALIENTEK zhengdianyuanzi
野火 EmbedFire yehuo
香橙派 OrangePi xiangchengpai
英伟达 NVIDIA yingweida Jetson
BeagleBoard BeagleBone
Nordic nRF
Adafruit
Seeed 矽递 XIAO
BananaPi 香蕉派 xiangjiaopai
Radxa 瑞莎
FriendlyElec 友善 NanoPi
Sipeed 矽速
M5Stack
NodeMCU
WeAct
德州仪器 TI TexasInstruments
NXP 恩智浦
Microchip 微芯
大疆 DJI dajiang
佳能 Canon jianeng
尼康 Nikon nikang
富士 Fujifilm fushi
GoPro
任天堂 Nintendo rentiantang
Valve Steam
亚马逊 Amazon yamaxun
""".strip().splitlines():
    if not line: continue
    name, *keys = line.split()
    brands[name] = [keys, {}]
    for key in [name, *keys]:
        aliases[key.casefold()] = name

def add(brand, model, code=''):
    model = ' '.join(model.split())
    if not model or len(model) > 100 or model.lower() in ('unknown','null','n/a','-'):
        return
    models = brands[brand][1]
    label, codes = models.setdefault(model.casefold(), [model, []])
    if code and code.casefold() != label.casefold() and code not in codes:
        codes.append(code)

for line in """
Apple|iPhone 16 Pro Max|iPhone 15 Pro|MacBook Air M1|MacBook Air M2|MacBook Pro 13 A1708|MacBook Pro 15 A1990|MacBook Air A1466|MacBook Air A2337|iPod classic|iPod shuffle|iPod nano 7|AirPods Pro 2
华为|Mate 60 Pro|Mate 70 Pro|Mate 50 Pro|Pura 70 Ultra|Pura 70 Pro|P60 Pro|MateBook X Pro|MateBook D 14|MateBook D 16|MateBook 14|MatePad Pro
小米|14 Ultra|15 Pro|13 Ultra|12S Ultra|小米笔记本 Air 13.3|小米笔记本 Pro 15|Book Pro 14|Pad 6
三星|Galaxy S24 Ultra|Galaxy S23 Ultra|Galaxy Book4 Pro|Galaxy Book3 Ultra
联想|ThinkPad X230|ThinkPad X240|ThinkPad X250|ThinkPad T440p|ThinkPad T450|ThinkPad T460|ThinkPad T470|ThinkPad T480|ThinkPad T490|ThinkPad T14 Gen 1|ThinkPad T14 Gen 2|ThinkPad T14 Gen 3|ThinkPad T14 Gen 4|ThinkPad X1 Carbon Gen 9|ThinkPad X1 Carbon Gen 10|ThinkPad X1 Carbon Gen 11|ThinkPad X13 Gen 2|ThinkBook 14 G2 ITL|拯救者 Y7000P|拯救者 R7000|拯救者 R9000P|小新 Pro 14|小新 Air 14|Legion 5 Pro|Yoga 9i
戴尔|XPS 13 9360|XPS 13 9380|XPS 13 9300|XPS 13 9310|XPS 13 9320|XPS 15 9550|XPS 15 9570|XPS 15 9500|XPS 15 9510|XPS 15 9520|Latitude 5400|Latitude 5410|Latitude 5420|Latitude 5430|Latitude 7400|Precision 5550|Inspiron 15 3511|G15 5511|Alienware m15 R6|Alienware x17 R2
惠普|EliteBook 840 G3|EliteBook 840 G5|EliteBook 840 G6|EliteBook 840 G7|EliteBook 840 G8|ProBook 440 G8|ProBook 450 G7|Spectre x360 14|ENVY x360 13|Pavilion 15|OMEN 16|战 66 五代|暗影精灵 9
华硕|ROG Zephyrus G14 GA401|ROG Zephyrus G14 GA402|ROG Zephyrus G15 GA503|ROG Ally RC71L|Zenbook 14 UX3402|VivoBook 15 X515|TUF Gaming A15 FA506|天选 4|灵耀 14
微软|Surface Pro 4|Surface Pro 5|Surface Pro 6|Surface Pro 7|Surface Pro 8|Surface Pro 9|Surface Laptop 3|Surface Laptop 4|Surface Laptop 5|Surface Book 2|Xbox Series X|Xbox Series S|Zune 30|Zune HD
红米|RedmiBook 14|RedmiBook Pro 15|K70 Pro|K60 Ultra
荣耀|MagicBook 14|MagicBook 16|MagicBook Pro 16|Magic6 Pro
微星|GS65 Stealth|GS66 Stealth|GE76 Raider|Modern 14|Katana GF66
宏碁|Aspire 5 A515-56|Swift 3 SF314-42|Nitro 5 AN515-57|Predator Helios 300
雷蛇|Blade 14|Blade 15|Blade 16|Blade Stealth 13
技嘉|AERO 15 OLED|AORUS 15P
神舟|战神 Z7|战神 Z8|战神 K660D
机械革命|极光 Pro|蛟龙 16 Pro|无界 14 Pro
富士通|LIFEBOOK U938|LIFEBOOK U749

索尼|NW-A55|NW-A105|NW-A306|NW-ZX300|NW-ZX507|NW-WM1A|NW-WM1Z|NW-WM1AM2|NW-WM1ZM2|PlayStation 5|PSP-1000|PSP-2000|PSP-3000|α7 III|WH-1000XM4
飞傲|M3K|M5|M6|M9|M11|M11 Pro|M11 Plus|M15|M17
山灵|M0|M0 Pro|M1s|M3X|M6|M7|M9
艾巴索|DX160|DX170|DX220|DX300|DX320
Astell&Kern|AK100|AK120|AK240|SP1000|SP2000|SP3000
Arduino|Uno R3|Uno R4 Minima|Uno R4 WiFi|Mega 2560 Rev3|Nano|Nano Every|Nano 33 BLE|Nano ESP32|Leonardo|Pro Mini|Micro|Due|Portenta H7
树莓派|5|4 Model B|3 Model B+|3 Model B|2 Model B|Zero W|Zero 2 W|Pico|Pico W|Pico 2|Pico 2 W|Compute Module 4|Compute Module 5
乐鑫|ESP32-DevKitC V4|ESP32-S3-DevKitC-1|ESP32-C3-DevKitM-1|ESP32-C6-DevKitC-1|ESP32-S2-Saola-1|ESP32-PICO-KIT|ESP8266-DevKitC|ESP32-WROOM-32
STMicroelectronics|NUCLEO-F103RB|NUCLEO-F401RE|NUCLEO-F411RE|NUCLEO-F446RE|NUCLEO-H743ZI2|NUCLEO-G431RB|STM32F4DISCOVERY|STM32F429I-DISC1|STM32H747I-DISCO
正点原子|探索者 STM32F407|战舰 STM32F103|阿波罗 STM32F767
野火|指南者 STM32F103|霸天虎 STM32F407
香橙派|5|5 Plus|Zero 2|Zero 3|3 LTS
英伟达|Jetson Nano|Jetson Xavier NX|Jetson Orin Nano|Jetson AGX Orin|Jetson TX2
BeagleBoard|BeagleBone Black|BeagleBone Green|PocketBeagle
Nordic|nRF52840 DK|nRF52 DK|nRF5340 DK
Adafruit|Feather M0 Express|Feather RP2040|Circuit Playground Express
Seeed|XIAO ESP32C3|XIAO ESP32S3|XIAO RP2040|XIAO nRF52840
BananaPi|BPI-M2 Zero|BPI-M5
Radxa|ROCK 5B|ROCK 4C+|ZERO 3W
FriendlyElec|NanoPi R2S|NanoPi R4S|NanoPi R5S
Sipeed|Maix Bit|Maix Dock|Lichee Pi 4A
M5Stack|Core2|CoreS3|M5StickC Plus|Atom Lite
NodeMCU|ESP8266 DevKit V1.0|ESP32S
WeAct|Black Pill STM32F411CEU6|Black Pill STM32F401CCU6
德州仪器|MSP-EXP430G2|EK-TM4C123GXL|LAUNCHXL-F28379D
NXP|FRDM-KL25Z|FRDM-K64F|MIMXRT1060-EVK
Microchip|Curiosity Nano AVR128DA48|SAM D21 Xplained Pro
大疆|Mini 3 Pro|Mini 4 Pro|Mavic 3|Osmo Pocket 3|Osmo Action 4
佳能|EOS R5|EOS R6|EOS 5D Mark IV|EOS 70D
尼康|D750|D850|Z 6|Z 7|Z 8
富士|X-T4|X-T5|X100V|X100VI
GoPro|HERO9 Black|HERO10 Black|HERO11 Black|HERO12 Black
任天堂|Switch HAC-001|Switch Lite HDH-001|Switch OLED HEG-001|3DS
Valve|Steam Deck LCD|Steam Deck OLED
亚马逊|Kindle Paperwhite 4|Kindle Paperwhite 5|Kindle Oasis 3
""".strip().splitlines():
    brand, *models = line.split('|')
    for model in models:
        add(brand, model)

for item in json.loads((source/'apple_devices.json').read_text(encoding='utf8')):
    if item['name'].startswith(('iPhone','iPod','iPad','MacBook','Apple Watch','Apple TV')) and not re.search('Duo|M6|PROLED',item['name']):
        add('Apple', item['name'], item['identifier'])
for name in re.findall(r"name => '([^']+)'", (source/'rock.txt').read_text()):
    key, _, model = name.partition(' ')
    if key == 'iPod':
        add('Apple', name)
    elif key.casefold() in aliases:
        add(aliases[key.casefold()], model)
with (source/'devices.csv').open(encoding='utf16',newline='') as file:
    for row in csv.reader(file):
        if len(row)!=4:
            continue
        key, model, _, code = (s.strip() for s in row)
        brand = aliases.get(key.casefold())
        if brand and key and key.casefold() not in ('mi','st','ak','ti'):
            clean = re.sub('^'+re.escape(key)+r'\s+', '', model, flags=re.I)
            add(brand, clean or code, code)
from catalog_extra import extend
extend(source, brands, add)
rows = [[k,a,list(m.values())] for k,(a,m) in brands.items() if m]
print(len(rows),sum(len(x[2]) for x in rows))
Path(__file__).with_name('device-catalog.js').write_text(
    'const deviceCatalog = [\n'+',\n'.join(json.dumps(row,ensure_ascii=False,separators=(',',':')) for row in rows)+'\n];\n',encoding='utf8')
