#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/desktop"
export PATH="$HOME/.cargo/bin:/opt/homebrew/bin:/usr/local/bin:$PATH"
export MACOSX_DEPLOYMENT_TARGET=15.0
export CARGO_TARGET_DIR="$PWD/src-tauri/target"
[[ "$(uname -s)" == Darwin ]] || { echo '需要在 macOS 或 GitHub macOS runner 上执行。'; exit 1; }
xcrun --sdk macosx --show-sdk-path >/dev/null || { echo '请先运行 xcode-select --install'; exit 1; }
for tool in python3 npm rustup cargo; do
  command -v "$tool" >/dev/null || { echo "缺少 $tool，请安装 Python 3、Node.js 和 rustup 后重试。"; exit 1; }
done
npm ci
python3 -X utf8 prepare_frontend.py
mkdir -p ../dist
for arch in x86_64 aarch64; do
  target="$arch-apple-darwin"
  cpu=x86_64
  if [[ "$arch" == aarch64 ]]; then cpu=arm64; fi
  rustup target add "$target"
  npm run build -- --target "$target" --bundles app
  app="$CARGO_TARGET_DIR/$target/release/bundle/macos/HileuPCBMarker.app"
  bin=$(/usr/libexec/PlistBuddy -c 'Print :CFBundleExecutable' "$app/Contents/Info.plist")
  lipo -verify_arch "$cpu" "$app/Contents/MacOS/$bin"
  codesign --force --sign - "$app"
  codesign --verify --deep --strict "$app"
  stage=$(mktemp -d)
  ditto "$app" "$stage/HileuPCBMarker.app"
  ln -s /Applications "$stage/Applications"
  dmg="../dist/HileuPCBMarker-0.16.0-macOS-$cpu.dmg"
  hdiutil create -ov -volname "HileuPCBMarker $cpu" -srcfolder "$stage" -format UDZO "$dmg"
  hdiutil verify "$dmg"
  shasum -a 256 "$dmg"
done
echo "安装包已生成于 $(cd ../dist && pwd)"