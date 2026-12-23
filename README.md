# Log Viewer

A read-only Aides component for inspecting UTF-8 text and JSON Lines on the workspace host. Requires Aides 0.8.0 or newer with the log profiles of host file v1. The client and server must both support this capability. Use the official signed catalog for production.

## Access and retention

Enable the installation in the intended Area and bind **Local logs** on the workspace host. Select one external file with read access or one directory with list and read access. Only select a directory if every direct child can be listed. Do not grant writes, output, transfer, full disk access or an account. A different machine cannot read through this binding.

The host lists file names in batches and reads a file only after selection. A query inspects at most 256 KiB. It returns up to 100 matching lines, possibly none even if another page exists. Time bounds are inclusive ISO 8601 instants with an offset. Source and message filters are literal, case-insensitive and run on the redacted projection. This component cannot execute logs or send them to a service. Redaction is conservative and cannot guarantee removal of every sensitive detail.

Revoking the binding, disabling the Area or uninstalling stops access. The component has no database, persistent file copy or migration. Original files remain under your control. Host activity and any Chat history have their own retention. Keep the previous verified version if an upgrade fails. After a host restart or grant change, reselect the file.

## Inspect a failed build

1. In **Log Viewer**, select the file. Enter a level, a literal source or message fragment, or inclusive time bounds such as 2026-01-01T08:00:00+08:00. Empty bounds cover all times. A bounded query skips lines without a usable timestamp when a time bound is set.
2. Choose **Read from start** to inspect numbered lines and continue through pages. **Follow end** starts with recent complete lines and checks for additions while visible. Pause, resume, or jump to the top or bottom of the loaded results. Start a new read after changing filters. A long pause can expire the cursor. After rotation or truncation, stop and reselect the file. A directly bound replacement needs a new grant.
3. For example, use synthetic text `2026-01-01T00:00:00Z ERROR [build] Missing module` or JSON Lines `{"level":"error","source":"build","message":"Missing module"}` with a final newline. Filter for **Error** and **build**. Expect the message “Missing module”. Partial lines wait for the next newline. Invalid UTF-8 and lines over 4096 bytes are skipped. An incomplete page is flagged. Large files viewed from the end may have unknown line numbers.
4. To discuss a line, copy its reference, choose a **local model** and **Local logs** in the same Area, then paste the reference with “Explain this build failure”. Review the exact message and destination before approving. Only the line number and screened message can be returned. The reference expires in 10 minutes and becomes invalid after any file change. If no reference is available, check the line locally. Never paste the raw log into Chat.
5. The **Recent errors** Widget requires one directly bound file. It counts error and fatal levels among the most recent complete lines in the last 256 KiB. Set **Recent lines** to 1–200 in the Widget binding. The default is 100. The time is the UTC sampling time. An unavailable count is not zero.

The English dictionary is the fallback. Simplified Chinese ships alongside it. Add languages as separate files in component/locales. The native reader consumes the ui.log.* entries directly. Static page analysis can list these as unused.

## 中文使用说明

仅在工作区主机上为当前领域绑定一个只读文件，或授予一个目录列举和读取权限。无需全盘访问权限。打开“日志查看器”，选择日志文件，按时间、级别、来源和消息关键词筛选。时间使用带时区的 ISO 8601 格式。选“从头读取”可逐页检查带行号的记录。“跟随末尾”只在页面可见时检查新增内容，可暂停、继续或跳转到结果顶部和底部。日志轮换、截断、撤权或引用失效后，请核对权限并重新选择文件。

“近期错误”仅支持直接绑定单个文件，显示最近完整行中的错误和致命错误总数与采样时间。可在小组件绑定中设置最近行数（1–200），默认为 100。缺少可靠统计时不显示零。日志中的命令和链接只作为数据。需要解释构建失败时，复制一条可用的行引用，在同一领域选择本地模型和“本机日志”连接器，粘贴引用后单独核准。文件发生变化或超过 10 分钟需要重新选择。不要粘贴原始日志。组件不写文件，不保存日志副本，不向外部服务发送内容。卸载后原文件仍保留，聊天记录按宿主规则保留。

## Development

Use Node.js 24.12 or newer. Set AIDES_COMPONENT_CLI to the absolute path to cli/index.mts in a reviewed checkout supporting the Aides 0.8.0 host contract of [Aides component tools](https://github.com/Aides-Project/components). Keep the two workflow pins synchronized. Run these checks in a clean checkout with an empty dist folder.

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
node scripts/isolated.mjs dist/log-viewer-1.0.0.zip
~~~

Expect the host to reject cross-device reads, stale references, hidden content requests and replacement links. The test checks split credentials, incomplete UTF-8, pagination, file rotation, handle release, accurate error counts and source retention after uninstall. It does not send data to any model.
