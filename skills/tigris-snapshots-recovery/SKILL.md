---
id: tigris-snapshots-recovery
name: tigris-snapshots-recovery
type: skill
version: 1.0.0
domain:
  - infra
platform:
  - none
task:
  - diagnostics
  - incident-response
maturity: draft
owner: "@kaiohenricunha"
created: 2026-12-21T00:00:00.000Z
updated: 2026-12-21T00:00:00.000Z
description: |
  Recover deleted or overwritten objects in Tigris object storage from snapshots or a point in time, and plan snapshot or soft-delete protection for a bucket. Read-only until the user approves an exact write. Triggers on: "restore a Tigris object", "recover a deleted object", "undo an overwrite in the bucket", "Tigris snapshot", "enable snapshots on a bucket", "point-in-time recovery".
argument-hint: "<bucket>[/<key or prefix>] [when it was last good]"
tools: Read, Grep, Glob, Bash
model: sonnet
dotbabel:
  compute:
    mode: inherit
    binding: consumer
---

# Tigris snapshots and recovery

Adapted from `tigrisdata/skills` and corrected against CLI 3.20.0 and the Tigris docs.
See `references/upstream.md` for the source, the license, and the corrections.

## Safety rules

- Run only read commands until the user approves the exact write: bucket, key or prefix, and source version.
- Read the project's own storage rules first. A project can have key-scoping, one-writer, or retention rules.
- Restore out of place first (a local file or a fork). Write to the live bucket only after a check of the content.
- Never run `buckets disable-snapshots`, `snapshots delete`, or `buckets purge` during a recovery.
- Never print an access key or a secret.

## Facts that decide the plan

- Snapshots can be enabled on an existing bucket with `tigris buckets enable-snapshots <name>`. The caller needs the Editor or Admin role.
- The bucket must not use lifecycle or expiration (TTL) rules. Snapshot buckets do not support object expiration.
- On a snapshot bucket, a read accepts any UNIX nanosecond timestamp. A named snapshot is only a bookmark.
- The docs do not say that versions from before snapshots were enabled are readable. Assume that they are not.
- Snapshots cost nothing by themselves, but each kept object version is billed as storage.
- A delete of a specific version removes that version from all snapshots too.
- Soft delete is a separate feature. It covers deletes and bucket deletion. The docs do not say that it covers overwrites.

## 1. Check the bucket

```bash
tigris buckets get <bucket> --json   # Snapshots Enabled, Soft Delete
tigris snapshots list <bucket>
```

If snapshots were off when the data was lost, this skill cannot restore it from a snapshot.
Check soft delete, another copy, and the producer of the data. Say this plainly.

## 2. Find the last good version

Use a named snapshot version from the list, or make a version from a time:

```bash
version="$(date -u -d '2026-03-17T14:00:00Z' +%s)000000000"   # GNU date
tigris stat t3://<bucket>/<key> --snapshot-version "$version"
tigris ls <bucket>/<prefix>/ --snapshot-version "$version"
```

`ls` returns pages. Follow `--page-token` to the end before you report a count.

## 3. Restore out of place

One object:

```bash
tigris objects get <bucket> <key> --snapshot-version "$version" --output ./recovered.bin
```

Many objects: a fork gives a separate, writable bucket at that version. It is a write to the account, so get approval.

```bash
tigris buckets create <new-bucket> --fork-of <bucket> --source-snapshot "$version"
```

Compare the recovered data with the live data: size, checksum, and content.

## 4. Write back, after approval

1. Take a snapshot of the live bucket: `tigris snapshots take <bucket> before-restore-<date>`.
2. Copy the approved objects: `tigris cp ./recovered.bin t3://<bucket>/<key>`.
3. Check the content type and cache headers. A copy from a local file can lose them.
4. Read the object back and compare the checksum.

Do not use `tigris objects restore` for this. It makes an archived-tier object readable; it does not undo a change.

## Protect a bucket that has no snapshots

1. Read the lifecycle rules: `tigris buckets lifecycle list <bucket>`. If the bucket has any, stop and report the conflict.
2. Check the retention duties. Kept versions can hold data that a privacy or prune rule must remove.
3. Give the user the commands and wait for approval:

```bash
tigris buckets enable-snapshots <bucket>
tigris buckets set <bucket> --soft-delete enable --retention-days 30   # 7 to 90 days
```

Soft delete does not take effect at once. An object deleted before it is active is not recoverable.

For code, read `references/sdk-examples.md`.
