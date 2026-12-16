# 藏起来！哔哩哔哩 (bilimini v2)

+ 小窗口、极简无边框
+ 窗口总在最前（支持设置页一键开关）
+ 支持全局老板键隐藏窗口（隐藏时自动暂停视频并静音防漏音）
+ 支持窗口透明度实时调节（不重载视频）
+ 支持 Windows / macOS / Linux

本项目基于 [chitosai/bilimini](https://github.com/chitosai/bilimini) 适配更新至最新版 Bilibili 网页与现代 Electron 内核。

### 下载地址（Windows x64 v2.0.0）

- 绿色便携版（免安装，双击即用）：[bilimini-2.0.0-portable.exe](https://github.com/HideoooKojima/bilimini/releases/download/v2.0.0/bilimini-2.0.0-portable.exe)
- 安装版（NSIS 安装包）：[bilimini.Setup.2.0.0.exe](https://github.com/HideoooKojima/bilimini/releases/download/v2.0.0/bilimini.Setup.2.0.0.exe)

![demo](images/demo.gif)

## v2.0.0 更新内容

- **Electron 底座全面升级**：从 Electron 13 升级至 Electron 45（现代 Chromium 内核），彻底移除废弃的 `remote` 模块与旧事件，改用标准 Preload + IPC 通信。
- **真实浏览器 UA 与登录持久化**：替换旧版伪造 UA，支持软件内正常扫码/密码登录（自动适配窄窗的 `passport.bilibili.com/login`），持久化保存 Cookie 解锁高画质与个人动态。
- **5 类 B 站页面全面适配**：
  1. **移动版首页 (`m.bilibili.com`)**：强力去除 App 下载横幅、悬浮按钮与引导弹窗；登录入口自动切桌面扫码登录。
  2. **普通视频页 (`www.bilibili.com/video/...`)**：适配新版 `bpx-player` 自动网页全屏、顶栏弹幕开关、方向键音量调节、`ESC` 返回。
  3. **分P / 视频合集 / 番剧选集**：通过官方接口解析普通多P、UGC 视频合集与番剧分集，修复番剧选集跳转路径（`/bangumi/play/ep...`）；默认仅点亮顶栏 `P` 按钮按需展开。
  4. **动态页 (`t.bilibili.com/?tab=video`)**：默认进入投稿视频动态流，隐藏顶栏与左右侧边栏，窄窗单列流畅浏览。
  5. **直播间 (`live.bilibili.com`)**：适配新版 HTML5 直播播放器，自动网页全屏并默认折叠右侧聊天栏（保留展开按钮按需开启）。
- **交互增强**：
  - 老板键勾选「自动暂停并静音」后，隐藏即暂停视频并对内嵌页面静音，呼出自动恢复声音。
  - 透明度实时调节不再销毁重建窗口；设置页新增「窗口总在最前」开关。
  - 跳转框支持 `BV` / `av` / `ep` / `ss` / `lv` 直播间号 / `b23.tv` 短链 / 完整 B 站网址。

## 开发与打包

```bash
npm install
npm start
```

使用 `electron-builder` 打包：

```bash
# Windows x64 安装包 (NSIS)
npm run win64

# Windows x64 绿色便携版 (Portable)
npm run win64:portable

# Windows x64 同时构建安装包与便携版
npm run win64:all

# macOS / Linux
npm run mac
npm run linux
```

## 致谢

原项目作者：[@千歳 (chitosai)](https://github.com/chitosai/bilimini)
