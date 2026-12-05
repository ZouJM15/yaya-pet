# 鸦鸦桌宠

基于 Tauri 2、Rust、TypeScript 和 Three.js 的 Windows 桌宠，也可直接在手机浏览器里互动。

代码采用 [MIT 许可证](LICENSE) 开源，欢迎感兴趣的朋友一起开发和改进。角色设定、图像与音频素材不在此许可证授权范围内。

## 已实现

- 全局键鼠输入驱动翅膀敲键、眼神追随、鼠标与滚轮动作。窗口失去焦点时仍能响应。
- 3D 自动行为：约 15 秒静置时偶尔唱歌，30 秒睡着；敲键吵醒会生气，摸头能哄好；长按 220 毫秒可捧起，摇晃后眩晕；单击星星眼、双击嘎叫。
- “声音设置”可分别上传并开关歌声、双击嘎叫声、键盘声和鼠标点击声。歌声文件最长 5 秒，唱歌状态按音频时长结束，期间普通键鼠互动不会打断；未上传歌声时静音演唱 3.5 秒。上传的音频保存在本地应用数据中。
- 隐私覆盖层：手动开关，以及 Windows UI Automation 检测焦点密码控件。密码控件的按键在原生输入线程被拦截，不会送入宠物的按键动画或气泡。应用只能识别向系统正确声明密码属性的控件。
- 透明置顶窗、宠物轮廓外的鼠标穿透、托盘菜单、单实例、窗口位置恢复与屏幕外找回。

## 使用

安装 Windows 版后，左键短击鸦鸦会亮星星眼，双击会嘎叫；在头顶轻扫可摸头；左键长按并拖动可捧起。右键拖动或 Alt 加左键拖动可移动小窗。小窗右上角按钮可以打开设置；关闭窗口会收进系统托盘，托盘菜单中可以找回、切换隐私或退出。设置中的“自动”按钮会退出固定动作预览。

隐私模式不会读取密码内容。遇到未向 Windows 报告密码属性的自定义输入控件时，请使用托盘菜单或设置中的手动隐私开关。

## 本地开发

需要 Node.js、Rust MSVC 工具链和 Microsoft Edge WebView2 Runtime。安装依赖后：

```powershell
npm install
npm run dev
```

网页预览仅处理浏览器窗口内的键鼠输入。Windows 桌面版：

```powershell
npm run tauri dev
```

构建 Windows 安装包：

```powershell
npm run tauri -- build --bundles nsis
```

安装包输出在 `src-tauri/target/release/bundle/nsis/`。执行 `npm test` 可验证自动行为状态流转。

## 发布网页

将仓库 `ZouJM15/yaya-pet` 连接到 [Cloudflare Pages](https://developers.cloudflare.com/pages/get-started/git-integration/)，项目名优先选 `yaya-pet`，成功后网站地址为 `https://yaya-pet.pages.dev`；若名称已被占用，以 Pages 实际分配的地址为准。根目录选仓库根目录，构建命令填 `npm run build`，输出目录填 `dist`。无需配置自有域名或改动 DNS。

网页的 Windows 按钮直接下载 `public/downloads/yaya-pet-windows-x64-setup.exe` 中的安装包，不要求访客进入 GitHub。每次更新 Windows 版后，重新运行上面的 NSIS 构建命令，并用新安装包替换该文件。`target/release` 只是本地优化构建目录，不等于 GitHub Release；目前版本号是 `0.1.0`。Windows 设置中的“检查更新”仍读取公开 GitHub Releases，只有在发布新的 Release 后才会提示新版本。

网页浏览和下载次数需要在 Cloudflare 创建 D1 数据库，执行 [migrations/0001_counters.sql](migrations/0001_counters.sql)，再在 Pages 项目的 **Settings → Bindings** 将该数据库绑定为 `DB` 并重新部署。未配置数据库时网页统计显示“—”，安装包仍能下载。本地 Vite 预览不会运行 Pages Function。

## 公开仓库文件

网站需要源码、`public/` 资源（含公开安装包）、`functions/`、`migrations/`、Tauri 源码和构建配置。不要上传 `.workbuddy/`、`img/` 中的个人参考图和本地截图、`node_modules/`、`dist/` 或 `src-tauri/target/`。旧的本地 Git 历史曾追踪 `.workbuddy/memory/` 和 `img/IMG_E2584.JPG`；首次公开推送应使用经过检查的全新历史，不能直接推送旧历史。
