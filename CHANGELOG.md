# Changelog

## 1.1.0

### Added

- Show one reviewed log line and its number in a temporary Chat card on the requesting device. The local model receives only the approved result. Commands and links remain plain text.
- Explain the review and temporary display in English and Simplified Chinese.

### Changed

- Require Aides 0.8.3 with file v1 and chatSummary v1 support. File access remains read-only.

## 1.0.0

### Added

- Scope file listing and filtered pages to a single read-only log binding on the workspace host.
- Add English and Simplified Chinese controls for paging, following, pausing and reviewing redacted lines.
- Show the latest error count and sample time for a directly bound file.
- Limit Chat to one explicitly selected, separately approved local line reference.
- Let each Widget binding select 1–200 recent complete lines, defaulting to 100.
