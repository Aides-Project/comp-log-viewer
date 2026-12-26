# Log Viewer

## Overview

Use Log Viewer to investigate a failed build or watch a service log on your Aides workspace host. It reads UTF-8 text and JSON Lines. You can inspect a file locally and ask a local model about one line you approve.

## Features

- Filter by level, source, message or time. Source and message filters match literal text in the redacted results, ignoring case.
- Page through numbered lines or follow new entries while the View is visible. Pause and resume following, or jump to the top or bottom of the loaded results.
- Track errors and fatal events with the **Recent errors** Widget. It shows a count and a UTC sample time. If the Widget cannot read the file, it reports the count as unavailable.
- Use **Explain a log line** in Chat to discuss one message. After you approve it, a temporary card shows the line number and redacted message on the requesting device. Commands and links stay plain text.

## Getting started

1. Install Log Viewer from the official signed Aides catalog. Add it to the Area where you want to inspect logs and enable it.
2. On the workspace host, bind **Local logs** to one file for reading. To choose among files, bind one directory instead and allow listing and reading. The Widget requires a direct file binding.
3. Open **Log Viewer**, select the file and choose **Read from start**. Use **Next page** to keep reading. Each query scans up to 256 KiB and returns up to 100 matches. A page can be empty even when more pages are available.
4. To watch new entries, choose **Follow end**. It starts with recent complete lines. Start a new read after changing filters or if a long pause expires the cursor.

## Examples

### Find a failed build

Try either of these sample records in a test file. End each line with a newline.

~~~text
2026-01-01T00:00:00Z ERROR [build] Missing module
~~~

~~~json
{"level":"error","source":"build","message":"Missing module"}
~~~

Set **Level** to **Error**, enter `build` in **Source** and choose **Read from start**. Look for “Missing module”. Leave both time fields empty to include the undated JSON record. For the timestamped record, try setting both bounds to `2026-01-01T08:00:00+08:00`. Bounds include the endpoints and use ISO 8601 with a time zone. A time filter skips entries without a usable timestamp.

### Ask about the message

Choose **Copy line reference** for a numbered result. In the same Area, select a local model and **Local logs** in Chat. Paste the reference with “Explain this build failure”. Review the exact message and destination before approving the request. The model can receive only the line number and screened message from the connector. The card cannot run commands, open links or fetch another line. If you decline or access expires, Chat cannot retrieve the line from the card. A reference expires after 10 minutes or any file change. If a reference is unavailable, inspect the line locally. Never paste raw logs into Chat.

### Count recent errors

Bind **Recent errors** to a single file. Set **Recent lines** to a value from 1 to 200. The default is 100. The Widget counts error and fatal entries among that many recent complete lines within the last 256 KiB of the file.

### 中文使用说明

仅在工作区主机上为当前领域绑定一个只读文件，或授予一个目录列举和读取权限。无需全盘访问权限。打开“日志查看器”，选择日志文件，按时间、级别、来源和消息关键词筛选。时间使用带时区的 ISO 8601 格式。选“从头读取”可逐页检查带行号的记录。“跟随末尾”只在页面可见时检查新增内容，可暂停、继续或跳转到结果顶部和底部。日志轮换、截断、撤权或引用失效后，请核对权限并重新选择文件。

“近期错误”仅支持直接绑定单个文件，显示最近完整行中的错误和致命错误总数与采样时间。可在小组件绑定中设置最近行数（1–200），默认为 100。缺少可靠统计时不显示零。日志中的命令和链接只作为数据。需要解释构建失败时，复制一条可用的行引用，在同一领域选择本地模型和“本机日志”连接器，粘贴引用后单独核准。批准后，仅在发起设备的临时卡片中显示行号和脱敏消息。卡片无法运行命令、打开链接或读取其他行。拒绝或授权过期后，无法通过卡片取回内容。文件发生变化或超过 10 分钟需要重新选择。不要粘贴原始日志。组件不写文件，不保存日志副本，不向外部服务发送内容。卸载后原文件仍保留，聊天记录按宿主规则保留。

## Requirements

Log Viewer 1.1.0 requires Aides 0.8.3 or later. Both client and server must support the host file v1 log profiles and chatSummary v1. Keep the previous compatible release on older hosts. No service account is required. Only the Chat workflow needs a local model. The interface supports English and Simplified Chinese.

The reader waits for a newline before showing a partial line. It skips invalid UTF-8 and lines over 4,096 bytes, and flags incomplete pages. When reading from the end of a large file, line number 0 means the line number is unknown.

Reselect the file after a host restart, a grant change, rotation or truncation. If a directly bound file is replaced, grant access to the replacement separately. Keep the previous verified version if an upgrade fails.

## Permissions

The connector has read-only access on the workspace host. Each authorized device needs its own file handles and line references. A paired device cannot reuse another device’s handles or see its temporary card. The View lists file names in batches and reads lines after you select a file. Grant directory access only if every direct child may be listed. No write, output, transfer or full disk access is needed.

Log Viewer cannot execute log content or send it to an external service. Redaction may leave sensitive details. Sharing one line with a local model requires separate approval.

Revoking the binding, disabling the Area or uninstalling stops access. Log Viewer has no database, persistent copy of your logs or data migration. Your original files remain in place. Aides manages activity and Chat history separately.

## Development

English is the fallback. Add translations as separate files under `component/locales`. The native reader consumes `ui.log.*` keys directly, so static page analysis may report them as unused.

Use Node.js 24.12 or newer. Check out [Aides component tools](https://github.com/Aides-Project/components) at the revision pinned in [Checks](.github/workflows/check.yml). Set `AIDES_COMPONENT_CLI` to the absolute path to `cli/index.mts` in that checkout. The development version requires tools supporting chatSummary v1. Until the pinned revision supports it, use the reviewed development checkout for local tests and keep the published workflow pins unchanged. Run these checks in a clean checkout with an empty dist folder.

~~~sh
for check in inspect validate locales test
do
  node "$AIDES_COMPONENT_CLI" "$check" component || exit 1
done
node "$AIDES_COMPONENT_CLI" test component test/fixtures/contracts.json
node --test test/*.test.mjs
node "$AIDES_COMPONENT_CLI" package component dist
node "$AIDES_COMPONENT_CLI" verify dist/*.zip dist/*.sha256
~~~

Use the verified archive only in a disposable development host. Exercise stale grants, revoked access, oversized lines and changed files with synthetic data. A successful offline test does not authorize an installation or publication. See [AGENTS.md](AGENTS.md).

### Isolated macOS check

Use a debug AidesServer with the four log profiles, Python 3 and lsof. The test starts a new loopback host with a temporary home, creates a synthetic picker grant, pairs a second test client and removes the workspace when finished. Give it an absolute path to the debug executable and a freshly verified ZIP.

~~~sh
export AIDES_DEBUG_SERVER=/absolute/path/to/debug/AidesServer
node scripts/isolated.mjs dist/log-viewer-1.1.0.zip
~~~

Expect the host to reject cross-device handle reuse, stale references, hidden content requests and replacement links. The test checks split credentials, incomplete UTF-8, pagination, file rotation, handle release, accurate error counts and source retention after uninstall. It does not send data to any model.

## Contributing

Follow the [contribution guide](CONTRIBUTING.md) and [development checklist](AGENTS.md). Include synthetic regression cases and document any compatibility or permission changes in the [changelog](CHANGELOG.md). Keep generated archives out of Git. Official GitHub Releases provide release notes only. Independent forks manage their own distribution.

## License

[MIT](LICENSE). Retain the copyright and permission notice in copies.
