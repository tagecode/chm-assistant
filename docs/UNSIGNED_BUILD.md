# 未签名构建说明

> 相关文档：[distribution.md](./distribution.md)（发布流程）、[mac-install.md](./mac-install.md)（macOS 安装步骤）、[ci.md](./ci.md)（CI 构建）。

CHM 助手是个人开源项目，**发布包没有做代码签名，也没有做 Apple 公证**。所有安装包都由 GitHub Actions 从本仓库源码构建，发布在 [GitHub Releases](https://github.com/tagecode/chm-assistant/releases)。

请只从官方 Releases 页面下载安装包，不要使用来源不明的转载包。

## 为什么不做签名

代码签名需要持续购买证书：Apple Developer Program 年费 99 美元，Windows 代码签名证书同样需要按年付费，还要维护签名与公证流水线。对个人开源项目来说这是一笔固定开销，因此本项目选择不签名，并在本文档中明确说明由此带来的影响。功能更新与安全修复仍会正常发布。

## macOS

### 首次打开

未签名应用首次打开时，macOS 会提示“无法打开，因为 Apple 无法检查其是否包含恶意软件”或“无法验证开发者”，并阻止运行。这是正常现象，按下列步骤放行即可。

1. 先双击 **CHM Assistant** 尝试启动（会被系统拦截）。
2. 打开 **系统设置** → **隐私与安全性**，滚动到 **安全性** 区域。
3. 找到提示 **「已阻止 "CHM Assistant.app" 以保护 Mac」**，点击右侧 **仍要打开**。
4. 在弹出的确认对话框中再次点击 **仍要打开**（勿选「移到废纸篓」），必要时输入系统密码。

macOS 12–14 也可以 **按住 Control 点击**（或右键）应用图标，选择 **打开**，再在弹窗中确认。

![macOS 隐私与安全性中允许打开 CHM Assistant](./images/mac安装说明.png)

应用只需在首次启动时确认一次。不要为了运行应用而全局关闭 Gatekeeper。

### 提示「已损坏，无法打开」

如果从浏览器下载后系统提示应用「已损坏」（常见于严格 Gatekeeper 设置或旧版 macOS），先确认安装包来自官方 Releases，再移除隔离属性：

```bash
xattr -dr com.apple.quarantine "/Applications/CHM Assistant.app"
```

然后重新打开应用。

### 自动更新

未签名构建**无法通过应用内自动更新完成升级**：macOS 的更新机制会校验应用签名，未签名的更新会被系统拒绝。设置页「检查更新」若显示“更新检查失败”，在未签名构建上属于预期现象，不影响当前版本使用。

请手动升级：

1. 从 [Releases](https://github.com/tagecode/chm-assistant/releases) 下载最新 `.dmg`；
2. 打开 dmg，将 **CHM Assistant** 拖入「应用程序」并确认替换旧版本；
3. 用户数据（配置、会话等）保存在 `~/Library/Application Support/chm-assistant`，覆盖安装不会删除。

## Windows

### 首次运行

未签名程序可能触发 SmartScreen 提示 **「Windows 已保护你的电脑」**，发布者显示为“未知发布者”。处理方式：

1. 点击提示中的 **更多信息**；
2. 点击 **仍要运行**。

如果浏览器把安装包标记为“不常见下载”，请在确认文件来自本项目官方 Releases 后选择保留。

### 自动更新

Windows 的 NSIS 安装包会通过应用内 electron-updater 检查并下载新版本，本项目未固定签名发布者，因此安装时不做证书校验，通常可以直接完成更新；安装过程中 SmartScreen 仍可能再次提示。

如果自动更新失败，请从 Releases 手动下载新的 `setup.exe` 覆盖安装。「绿色版」（portable）不支持自动更新，请直接下载新版本替换。

用户数据位于 `%APPDATA%\chm-assistant`，覆盖安装不会删除。

## Linux

AppImage 下载后需要添加可执行权限：

```bash
chmod +x "CHM-Assistant-v*-linux-*.AppImage"
./"CHM-Assistant-v*-linux-*.AppImage"
```

deb 包可使用软件中心安装，或执行：

```bash
sudo apt install ./CHM-Assistant-v*-linux-*.deb
```

Linux 不会像 macOS / Windows 那样对未签名应用给出系统级拦截提示。应用内更新可能因包类型或权限失败，最稳妥的方式是下载新安装包替换；用户数据位于 `~/.config/chm-assistant`。

## 安全说明

未签名意味着系统无法通过证书验证发布者身份。建议：

- 只从本项目的官方 GitHub Releases 下载；
- 核对 Release 的 tag 与源码提交是否一致；
- 对安全敏感的环境，直接从源码构建（见 README 的开发说明）。

## 常见问题

- **macOS 提示“无法验证开发者”**：按「首次打开」步骤在系统设置中放行。
- **macOS 提示“已损坏”**：按上文移除 `com.apple.quarantine` 后再打开。
- **检查更新失败**：未签名构建在 macOS 上无法自动更新，请按「自动更新」一节手动升级。
- **为什么发布包里没有签名**：见「为什么不做签名」；签名与公证是付费流水线，个人开源项目不承担这笔开销。
