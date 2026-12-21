---
id: tigris-egress-optimizer
name: tigris-egress-optimizer
type: skill
version: 1.0.0
domain:
  - infra
platform:
  - none
task:
  - diagnostics
  - review
maturity: draft
owner: "@kaiohenricunha"
created: 2026-12-21T00:00:00.000Z
updated: 2026-12-21T00:00:00.000Z
description: |
  Find and reduce wasted transfer and requests on Tigris object storage: bill breakdown, cache headers, proxied downloads, repeated listings, and full reads where metadata is enough. Read-only: reports findings and proposes changes. Triggers on: "Tigris bill", "Tigris cost", "reduce egress", "too many bucket requests", "cache headers on the bucket", "slow public assets from Tigris".
argument-hint: "[bucket or code path]"
tools: Read, Grep, Glob, Bash
model: sonnet
dotbabel:
  compute:
    mode: inherit
    binding: consumer
---

# Tigris transfer and request optimizer

Adapted from `tigrisdata/skills` and corrected against CLI 3.20.0 and the Tigris docs.
See `references/upstream.md` for the source, the license, and the corrections.

**Tigris does not charge for egress.** Requests and storage make the Tigris bill.
Less transfer still helps latency, and it helps the bill of another provider that proxies the data.

This skill is read-only. Do not change a bucket, a header, or code until the user approves the change.

## 1. Measure

```bash
tigris usage --json | jq -r '.charges[] | select(.quantity > 0) | [.name, .quantity, .unit, .total] | @tsv'
tigris usage --month <YYYY-MM> --json   # an earlier month, to compare
tigris stat t3://<bucket>
```

`usage` covers the whole organization and needs an OAuth login. It does not divide the cost by bucket.
Rank the charges by `total`. If the total is small, say so, and stop unless latency is the goal.

## 2. Find the cause in the code

| Pattern                          | Look for                                                       | Effect                                        |
| -------------------------------- | -------------------------------------------------------------- | --------------------------------------------- |
| Repeated listings                | `ListObjectsV2` or `list()` in a loop, a timer, or an exporter | Class A requests, the more expensive class    |
| Existence check with a full read | `get` where only size or presence is used                      | Transfer and latency                          |
| No cache header on upload        | `put` or `PutObject` without `CacheControl`                    | Clients request the object again              |
| Download through the app server  | the server reads the object and streams it out                 | Transfer at the app host, which can be billed |
| Large original for a small image | one size served to every client                                | Transfer and slow pages                       |
| Many small reads in a batch job  | one `get` for each key                                         | Class B requests                              |

Cite `file:line` for each finding. A pattern in a rare code path is not a finding.

## 3. Check what the client receives

```bash
curl -sI https://<public-host>/<key> | grep -iE 'cache-control|etag|content-length|server-timing'
```

- Tigris honors the `Cache-Control` value set when the object is written.
- Without one, static asset types in a public bucket get `public, max-age=3600`. The docs state no default for other types, such as JSON.
- Public reads use a bucket hostname or a custom domain, not the `t3.storage.dev` API endpoint.

## 4. Propose the smallest fix

| Cause                         | Fix                                                          |
| ----------------------------- | ------------------------------------------------------------ |
| Versioned or hashed key       | `public, max-age=31536000, immutable`                        |
| Mutable pointer or index file | A short `max-age`. Never `immutable`                         |
| Private or personal data      | `private, no-store`, and a presigned URL with a short expiry |
| Existence or size check       | `HeadObject` or `head()`                                     |
| Repeated listing              | A manifest or an index object, or a longer interval          |
| Batch of small reads          | `tigris bundle <bucket> --keys keys.txt --output out.tar`    |
| Proxied private download      | A redirect to a presigned URL                                |
| Large images                  | Store the resized variant at upload time                     |

Limits:

- Never make a bucket public to reduce transfer. That is an access decision for the user.
- A presigned URL skips the app's later access checks until it expires. Keep the check before you sign.
- Changing the bucket location can increase storage cost: dual-region is billed for each region.

## 5. Report and verify

Report the measured cost, each cause with `file:line`, the fix, and the expected change in requests or bytes.
After the user ships a fix, compare `tigris usage` for equal periods and check the header again with `curl -sI`.
