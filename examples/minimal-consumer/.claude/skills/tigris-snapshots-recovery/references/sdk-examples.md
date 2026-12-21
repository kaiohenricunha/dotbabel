# Snapshot reads from code

Adapted from `tigrisdata/skills`. These examples only read. Check them against the installed SDK version.

## TypeScript (`@tigrisdata/storage`)

```typescript
import { get, list, listBucketSnapshots } from "@tigrisdata/storage";

const snapshots = await listBucketSnapshots("my-bucket");
if (snapshots.error) throw snapshots.error;
const target = snapshots.data.find((s) => s.name === "before-deploy");
if (!target) throw new Error("Snapshot not found");

// Or a point in time. Join strings: the nanosecond value is above Number.MAX_SAFE_INTEGER.
const fromTime = `${Date.parse("2026-03-17T14:00:00Z")}000000`;

const config = { bucket: "my-bucket" };
const old = await get("config.json", "string", { snapshotVersion: target.version, config });

// Follow every page, and stop on an error. A partial list looks like a complete one.
let paginationToken: string | undefined;
do {
  const page = await list({
    prefix: "uploads/",
    snapshotVersion: fromTime,
    paginationToken,
    config,
  });
  if (page.error) throw page.error;
  for (const item of page.data.items) console.log(item.path);
  paginationToken = page.data.hasMore ? page.data.paginationToken : undefined;
} while (paginationToken);
```

## Python (`tigris-boto3-ext`)

```python
from tigris_boto3_ext import TigrisSnapshot

with TigrisSnapshot(s3, "my-bucket", version="1751631910169675092") as snap:
    content = snap.get_object(Key="config.json")["Body"].read()
```

## Go (`github.com/tigrisdata/storage-go`)

```go
obj, err := client.GetObjectAtVersion(ctx, "my-bucket", "config.json", version)
```

A project that already uses an AWS SDK does not have to change it. The Tigris docs accept a
snapshot version on `ListObjectsV2`, `GetObject`, `HeadObject`, and `CopyObject`.
