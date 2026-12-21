# Upstream source

- Repository: <https://github.com/tigrisdata/skills>
- Path: `skills/tigris-snapshots-recovery/`
- Commit: `668ea424758e52ba0da604b8d250f8d4543caa17` (2026-07-23)
- Adapted: 2026-12-21. This is an edited copy, not a verbatim one, so no sync script covers it.

## Corrections

- Upstream says that snapshots cannot be enabled on an existing bucket. They can: `tigris buckets enable-snapshots`.
- Upstream uses `buckets create --snapshot` and `snapshots take --name`. CLI 3.20.0 has `--enable-snapshots` and a positional snapshot name.
- Upstream builds a nanosecond version with number arithmetic. This copy joins strings, so no digit is lost.
- Removed: the automatic CLI install, and restore loops that write to the live bucket and skip read errors.
- Added: the approval rule, out-of-place recovery first, and soft delete.

## License

```text
MIT License

Copyright (c) 2026 Tigris Data Inc

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```
