# Upstream source

- Repository: <https://github.com/tigrisdata/skills>
- Path: `skills/tigris-egress-optimizer/`
- Commit: `668ea424758e52ba0da604b8d250f8d4543caa17` (2026-07-23)
- Adapted: 2026-12-21. This is an edited copy, not a verbatim one, so no sync script covers it.

## Corrections

- Upstream treats egress as the cost driver. Tigris has no egress fee; requests and storage are billed.
- Upstream uses `buckets update --public` and `ls --recursive -l`. CLI 3.20.0 has neither form.
- Upstream uses AWS region names for `--locations`. Tigris uses its own codes, such as `iad` and `gru`.
- Removed: the automatic CLI install, the advice to make a bucket public, and the hand-made ETag example.
- Added: the bill breakdown, request-count causes, and the read-only rule.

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
