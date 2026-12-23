# Log Viewer

A read-only Aides component for inspecting UTF-8 text and JSON Lines on the workspace host. Requires Aides 0.8.0 or newer with the log profiles of host file v1. The client and server must both support this capability. Use the official signed catalog for production.

## Access and retention

Enable the installation in the intended Area and bind **Local logs** on the workspace host. Select one external file with read access or one directory with list and read access. Only select a directory if every direct child can be listed. Do not grant writes, output, transfer, full disk access or an account. A different machine cannot read through this binding.

The host lists file names in batches and reads a file only after selection. A query inspects at most 256 KiB. It returns up to 100 matching lines, possibly none even if another page exists. Time bounds are inclusive ISO 8601 instants with an offset. Source and message filters are literal, case-insensitive and run on the redacted projection. This component cannot execute logs or send them to a service. Redaction is conservative and cannot guarantee removal of every sensitive detail.

Revoking the binding, disabling the Area or uninstalling stops access. The component has no database, persistent file copy or migration. Original files remain under your control. Host activity and any Chat history have their own retention. Keep the previous verified version if an upgrade fails. After a host restart or grant change, reselect the file.

## Development

Use Node.js 24.12 or newer. Set AIDES_COMPONENT_CLI to the absolute path to cli/index.mts in a reviewed checkout of [Aides component tools](https://github.com/Aides-Project/components). Keep the two workflow pins synchronized. Run these checks in a clean checkout with an empty dist folder.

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
