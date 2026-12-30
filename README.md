# HDR 物理烟花（Android App）

基于 WebGL2 浮点 HDR + 多级泛光（Bloom）+ 空气阻力/重力物理 + 真实声速延迟 + 实录人声欢呼 + **原生震动反馈** 的安卓烟花互动小游戏。

## 本次新增功能
- **专属烟花 App 图标**（已生成 `mipmap-mdpi` ~ `mipmap-xxxhdpi` 及 `512x512` `icon.png`）
- **烟花爆炸原生震动反馈**（通过 `AndroidBridge.vibrate(ms, amplitude)` 调用安卓 `Vibrator` / `VibrationEffect`，按距离动态调节震动时长与强度，二次分裂弹带轻量短震）
- **全离线打包资源**（内置 `index.html`、`css/`、`js/`、`audio/cheer_1..3.mp3`，通过 `WebViewAssetLoader` 安全加载，无需联网）

## 如何在 GitHub 免费云端编译出 `.apk`

1. 打开 GitHub，新建一个空仓库（公开或私有均可），例如 `hdr-fireworks-android`。
2. 将本文件夹内的**所有文件**（注意包含隐藏文件夹 `.github/workflows/build-apk.yml`）上传/推送到仓库的 `main` 分支。
3. 打开仓库顶部的 **Actions** 标签页，等待约 **1~2 分钟** 编译完成。
4. 点击任务底部的 **Artifacts → `HDRFireworks-APK`** 即可下载 `HDRFireworks.apk`，用 **LocalSend** 发送到手机安装即可。
