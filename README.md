# 腾讯视频 Orbis 连接器插件

可导入 [Orbis](https://orbis.4-ox.com/) 的腾讯视频 `video` 媒体连接器（Orbis `apiVersion: "0.1"`）。
按 [Hi-Orbis/orbis-connector-starter](https://github.com/Hi-Orbis/orbis-connector-starter) 的 SDK v1.4.0 / Orbis 0.1 规范实现，运行时只使用标准 ECMAScript 与宿主注入的 `host.*` 能力，不依赖 Node、DOM 或第三方库。

## 直接安装

1. 下载 [`dist/tencent-video-orbis.zip`](dist/tencent-video-orbis.zip)（或 `releases`/本地打包产物）。
2. 在 Orbis 中进入 **我的 → 来源管理 → 安装插件**，选择该 ZIP。
3. 确认清单声明的 7 项 HTTPS 域名权限后安装，即可在搜索中检索腾讯视频内容并播放。

> 已支持**发现页频道推荐流**（`browse` / `latest`）；暂未声明多维筛选（`filters`）。

## 功能

- **发现页推荐流**：`latest({page})` 调用腾讯视频频道 `getPage` 推荐流（默认首页推荐，实测首页返回 22 个条目，支持翻页；可在设置中切换电视剧/电影/综艺/动漫/纪录片/少儿/免费短剧频道）。
- **搜索**：`search({query, page})`，只返回腾讯视频可播放的合集正片：合并 `normalList` 与 `areaBoxList`，过滤爱奇艺/优酷等外部平台独占结果与明显解说/片花合集；仅在没有合集时回退单视频。带分页、封面、演职员与简介。
- **详情**：`detail({itemId})`，支持合集 `cid` 与单视频 `vid:<vid>`；合集返回简介、演员、导演、年份、类型、总集数与标签。
- **选集**：`chapters({itemId, page})`，按腾讯视频 `vsite_episode_list` 分页（实测 46 集分 `30 + 16` 两页），自动过滤预告；单视频返回单个“正片”章节。
- **播放与画质/音质**：`resolve({itemId, chapterId, preferredLevel})` 返回多档线路（如 720P / 480P / 270P；会员账号可出更高档），同时请求 **HLS**（`application/vnd.apple.mpegurl`）和 **MP4**，HLS 优先、MP4 兜底；每条线路标签显示实际**音频码率**；支持首选画质、`H.264 / H.265` 编码偏好、试看时长与字幕轨映射。若某个网络下播放器仍不开始，可在 Orbis 的「解析协议」里切换 HLS / MP4。
  - 腾讯网页 VOD 公开接口没有独立音质档位，音频码率随视频清晰度变化；选择更高清晰度通常会获得更高音频码率（如 270P≈31kbps、480P≈48kbps、720P≈63kbps）。
  - 兼容宿主把 `vid:` 前缀或合集 ID 作为 `chapterId` 传入；合集未选集时自动回退首集。
- **试看识别**：未登录/无会员的 VIP 内容会返回 `trial: true` 的试看线路（实测《庆余年》试看 220 秒）。
- **弹幕**：`features: ["danmaku"]`，实现 `searchDanmaku`（按视频/集搜索）与 `getDanmaku`（按 `vid` 拉取分段弹幕）；并发 4 拉取、去重、按时间排序，并按 4000/10000/20000 条上限在时间上均匀抽样以覆盖全片（实测 10000 档得到 9090 条、覆盖 2748 秒）。
- **账号**：`loginUi()` 使用腾讯视频网页 `https://v.qq.com/` 完成 QQ/微信登录（扫码或密码），由宿主捕获同域 Cookie；提供 `profile()`、`accountProfile()`、`logout()`。
- **观看历史**：`library({page})` 读取腾讯视频观看历史并分页（按合集折叠、保留最近观看记录）。
- **自动同步观看进度**：`features: ["accountSync:progress", "accountSync:history"]`，实现 `syncAccountState()`，把播放进度写入腾讯视频观看历史；隐私模式由宿主自动跳过。
- **分享链接**：`resolveShareUrl()` 支持 `v.qq.com/x/cover/<cid>[/<vid>].html`、`x/page/<vid>.html` 等链接。

## 清单与权限

- `id`: `org.orbis.tencentvideo`，`mediaType`: `video`，`version`: `1.3.0`，`apiVersion`: `0.1`
- `features`: `browse`、`account`、`accountProfile`、`library`、`accountSync:progress`、`accountSync:history`、`danmaku`
- `permissions.network.origins`：
  - `https://v.qq.com` — 登录页与主站
  - `https://*.video.qq.com` — 搜索/详情/选集/播放/弹幕/历史接口与字幕
  - `https://*.tc.qq.com`、`https://*.smtcdns.com`、`https://*.gtimg.com` — 播放 CDN 与媒体流
  - `https://*.gtimg.cn`、`https://*.qpic.cn` — 封面与图片资源

## 设置

| 设置项 | 可选值 | 说明 |
| --- | --- | --- |
| 首选画质（含音质） | 自动 / 臻彩MAX 4K / 4K / 1080P / 720P / 480P / 270P | 实际可用受片源与账号会员权限限制 |
| 编码偏好 | H.264（推荐） / H.265 | 部分设备可能不支持 H.265 |
| 弹幕条数上限 | 4000 / 10000（默认） / 20000 | 超过时按时间均匀抽样覆盖全片 |
| 发现页频道 | 首页推荐（默认）/ 电视剧 / 电影 / 综艺 / 动漫 / 纪录片 / 少儿 / 免费短剧 | 切换发现页 `latest()` 的推荐频道 |

## 开发与测试

需要 Node.js ≥ 20。仓库自带运行离线测试所需的精简 SDK（来自 `Hi-Orbis/orbis-connector-starter`，MIT）。

```sh
npm test
```

离线夹具测试覆盖：发现页 `latest()` 映射/翻页/频道设置、搜索正片过滤（含 `areaBoxList`、外部平台与解说合集过滤）与分页、合集/单视频详情、选集分页与预告过滤、多画质/HLS 与 MP4 双协议/试看/首选画质/字幕、分享链接、弹幕搜索与抽样、账号资料、观看历史分页、进度写入，以及历史接口拒绝自定义请求头后的无头重试。

### 已完成的实测（2026-12-26，当前网络环境）

- 离线单测：16/16 通过（`node --test test/tencent-video.test.mjs`）
- 官方仓库 `npm test`：186/186 通过；`npm run check` 通过
- 实网 smoke（腾讯视频公开接口，sandbox 模式）：4/4 阶段通过；发现页 `latest=24` 项、搜索 `仙逆`=7 项；《仙逆》详情/第 01 话 `4` 条线路，首选 `720P · 准高清 · 音频 63kbps · HLS`，HLS m3u8 探测 `HTTP 200`（24.5 KB）；另测《庆余年》46 集分页与 MP4 Range `HTTP 206`、弹幕 10000 档 9090 条覆盖全片
- ZIP 打包校验通过：`dist/tencent-video-orbis.zip`（源码与测试同仓库；ZIP 仅含 `manifest.json` 与 `index.js`）

### 已知边界

- 腾讯视频搜索会混入爱奇艺/优酷等外部平台结果（如 `sdp...` 且 `playSites` 非 `qq`）；这些合集在腾讯视频无法播放，插件会过滤。没有腾讯版权的剧集不会返回搜索结果。
- **登录后的观看历史与进度写入**按腾讯视频网页历史页的接口实现，并通过离线夹具和匿名探测验证（未登录时接口返回 `ret=15006`）；真实腾讯账号的登录、历史读取与写入尚未在真机 Orbis 中实测。导入后请先登录并在播放页确认一次。
- **音质**只能随清晰度档位选择；未绕过 VIP、DRM 或多音轨分离限制，不支持仅 VIP 可用的独立音质档位。
- 未在真机 Orbis App 内实际导入 ZIP；验证基于官方 SDK 的清单/结果校验、离线夹具测试和实网 smoke。
- 腾讯视频接口与页面版本可能变化；若上游调整，需要更新接口参数与版本。本项目仅用于个人访问有权观看的内容，请遵守腾讯视频服务条款与所在地法律，不应用于分发受版权保护的内容或规避访问控制。

## 许可证

MIT（见 [LICENSE](LICENSE)）。`sdk/` 目录来自 [Hi-Orbis/orbis-connector-starter](https://github.com/Hi-Orbis/orbis-connector-starter)（MIT）。Orbis 名称与客户端软件不在 MIT 商标授权范围内。
