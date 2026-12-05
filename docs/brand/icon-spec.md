# 图标规范（暖色品牌）

> 背景：图标是暖棕/金（色相 28–70°），界面主色原为冷板岩蓝（色相 255°），相差约 200°。
> 2026-12-05 起界面 token 改为暖色系（`src/index.css`），与图标共用同一品牌色相。

## 当前图标

- `resources/icons/icon.png`：原始插画（书页 + 羽毛 + CHM 字样），保留原画稿，仅将外部白底转透明
  - 1254×1254，RGBA，四角与外部区域 alpha = 0，约 45% 像素透明
  - 处理方式：从四边泛洪填充去除近白背景，并对紧邻透明区的浅色像素做 alpha 软化，避免白边
- `build/` 下 `icon.icns`、`icon.ico`、`icon.png`、`icons/*` 均由 `pnpm run icons:generate` 生成并提交

## 品牌色板（取自图标）

| 名称 | 值 | 用途 |
|---|---|---|
| 深咖 | `#4E2E17` | 方形底、文字 |
| 棕 | `#7C4A22` | 方形主体 |
| 纸 | `#F4EAD9` | 书页 |
| 羽金 | `#D8A45C` | 羽毛、强调 |
| 墨 | `oklch(0.42 0.06 55)` | 界面主按钮/链接（`src/index.css:13`） |

## 平台尺寸

| 平台 | 产物 | 尺寸 |
|---|---|---|
| macOS | `build/icon.icns` | 16–1024（10 档） |
| Windows | `build/icon.ico` | 16/32/48/64/128/256 |
| Linux | `build/icons/*.png` | 16–512 |
| 通用回退 | `build/icon.png` | 1024 |

## 后续修改规则

1. 保留原始插画的暖棕/金配色；新增元素优先使用上表四色
2. 源图必须透明底；若新源图带白底，按「四边泛洪 + 边缘 alpha 软化」处理后再生成
3. 不修改 `build/` 下产物以外的打包配置；electron-builder 通过 `buildResources` 自动取用
4. 替换后跑 `pnpm run icons:generate`，再提交 `resources/icons/icon.png` 与 `build/` 变更

## 替换流程

1. 替换 `resources/icons/icon.png`（1024+ 正方形、透明底）
2. `pnpm run icons:generate`
3. `npx electron-builder --mac --dir` 抽查 `.app/Contents/Resources/icon.icns` 与 `build/icon.icns` 哈希一致
4. 提交并跑 `pnpm test`
