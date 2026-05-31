# pagePublishWork

本地多平台内容发布 MVP 工具。

## 功能

- YouTube Shorts：预留官方 YouTube Data API OAuth 和上传发布流程。
- 小红书、B站、抖音、TikTok：人工辅助发布清单、复制文案、打开发布入口、记录发布状态。
- 本地保存内容项目、发布任务和手动数据追踪。
- 不接 AI，不做自动改写。

## 启动

```powershell
npm start
```

打开：

```text
http://127.0.0.1:4317
```

## 测试

```powershell
npm test
```

## YouTube OAuth

在 Google Cloud 创建 OAuth 客户端后，将回调地址设置为：

```text
http://127.0.0.1:4317/api/youtube/callback
```

然后在工具页面填写 Client ID 和 Client Secret，再点击连接 YouTube。

本地数据默认写入 `data/db.json`，该目录已加入 `.gitignore`，避免提交 OAuth token 或本地发布记录。
