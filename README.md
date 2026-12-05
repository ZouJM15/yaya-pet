# 鸦鸦桌宠

我做了一只会陪你用电脑的鸦鸦。你敲键盘，它会跟着啄键；你动鼠标，它也会有反应。闲下来时，它会自己发呆、唱歌或者睡觉，也可以摸摸它、捧起它，看看它会做什么。

现在先放出 **Windows x64 版**。手机和电脑浏览器也可以打开 [鸦鸦网页](https://yaya.jamiezou.cn/) 玩一下，网页里的互动是演示，桌面版才能陪着你使用电脑。

## 鸦鸦能做什么

- 跟着键盘和鼠标互动，会啄键、看向鼠标，也会对点击和滚轮作出反应。
- 摸头、单击、双击、长按捧起它，都有不同的反应；放着不管，它也会自己活动。
- 可以调整外观、声音和互动方式，也可以给部分动作换上自己的音效。
- 输密码时可以自动捂眼；遇到没有正确标记为密码框的软件，也能手动开启隐私模式。
- 桌面小窗可以置顶、移动、贴边，关闭后会留在系统托盘里。

## 怎么安装

目前提供 **Windows x64 安装包**，版本为 **v0.1.0**。Mac、Windows ARM64 和 32 位 Windows 的安装包还没有发布。

1. 打开 [鸦鸦官网](https://yaya.jamiezou.cn/)，点击“下载 Windows 版”；也可以到 [GitHub Releases](https://github.com/ZouJM15/yaya-pet/releases/latest) 下载 `yaya-pet-windows-x64-setup.exe`。
2. 下载完成后，双击安装包，按提示安装。
3. 打开鸦鸦，就可以在桌面上和它互动了。以后可以在设置里点“检查更新”。

如果暂时不安装，也可以直接打开 [鸦鸦网页](https://yaya.jamiezou.cn/)；手机浏览器也能玩。网页版的互动只发生在网页里，不会读取你在其他软件里的键盘和鼠标操作。

## 开源与交流

鸦鸦的代码已经开源。如果你发现问题，或者有好玩的想法，欢迎到 [Issues](https://github.com/ZouJM15/yaya-pet/issues) 告诉我；感兴趣的朋友也欢迎一起来玩。

代码采用 [MIT 许可证](LICENSE)。鸦鸦的角色设定、图像和音频素材不在这份许可证的授权范围内。

## 技术说明

鸦鸦桌面版使用 **Tauri 2** 制作窗口和托盘，用 **Rust** 处理桌面端的键鼠事件与系统交互；界面和互动逻辑使用 **TypeScript**，3D 鸦鸦、键盘和动画使用 **Three.js**。密码框识别使用 Windows UI Automation；音效文件保存在本地应用数据中。

如果你想在 Windows 上运行源码，需要 Node.js、Rust MSVC 工具链和 Microsoft Edge WebView2 Runtime：

```powershell
npm install
npm run tauri dev
```

运行 `npm test` 可以检查互动状态逻辑。构建 Windows 安装包使用 `npm run tauri -- build --bundles nsis`。
