# Network Field Kit

[Open the AQL Translator](https://bryanbarzola7.github.io/ops/#aql) · [Run a failover check](https://bryanbarzola7.github.io/ops/#lag)

A dashboard can tell you an uplink is carrying 58 Gb/s. The question I care about is whether I can take a member down for maintenance. Try the sample in LAG Failover. One of the four links is already down, and the other three have 17 Gb/s to spare. Pull another one and you're 8 Gb/s short.

| Tool | Use it to |
| --- | --- |
| [AQL Translator](https://bryanbarzola7.github.io/ops/#aql) | See which fields a CloudVision panel reads and what to check next. |
| [Site Drift](https://bryanbarzola7.github.io/ops/#drift) | Compare intended ports, peers and VLANs with an observed snapshot. |
| [LAG Failover](https://bryanbarzola7.github.io/ops/#lag) | Find the member loss that would overload a link bundle. |
| [Counter Rates](https://bryanbarzola7.github.io/ops/#rates) | Turn 64-bit counters into traffic rates and flag resets. |
| [Error Budget](https://bryanbarzola7.github.io/ops/#slo) | Calculate the remaining failure budget across uneven traffic windows. |

## Run a check

Open `index.html` in a browser or use Node.js 20+ from this folder. Both use the same functions. The browser reads files locally. There's no API key, live switch connection or database.

```sh
node --test test.js
node tools.js aql --demo
node tools.js lag --demo
node tools.js aql dashboard.aql > review.json
node tools.js drift - < snapshots.json
```

Exit 0 means the check returned no warnings. Exit 1 means findings or skipped lines. Exit 2 means an input or usage error. The CLI emits JSON on stdout and input errors on stderr. Try `--demo` with any tool name. All bundled snapshots and identifiers are fictional.

## What the translator understands

The [reader](./aql.js) extracts one backtick-delimited dataset read per line, optionally assigned with `let`. It recognizes simple paths, wildcards, quoted field selections and a single integer or duration range. It skips blank lines and full-line # comments. See the [Arista AQL language specification](https://aql.arista.com/index_doc.html) for the full syntax.

```text
let ports = `analytics:/Devices/*/versioned-data/counts/operStatus`{"intfOperUp","intfOperDown"}
```

This asks for the latest up and down counts across matching devices. It cannot tell you which ports are down without actual results. Panel categories come from path and field keywords. A read can match more than one of the eight categories.

Functions, pipelines, complex path keys and multiline expressions are outside this reader's scope. Skipped lines appear in the report. No AQL is executed or validated against a live schema. Use one plain-text file at a time, up to 250 KB in the browser. Review exported reports before sharing because they can contain names from your input.

## Snapshot formats

See [tools.js](./tools.js) for complete examples and [checks.js](./checks.js) for calculations.

- **drift** compares `expected` and `observed` arrays keyed by unique access port. Each object has `port`, `peer`, integer `vlan` and boolean `up`. Normalize interface names before comparing sites.
- **lag** takes `loadGbps`, `minLinks` and `members` with `id`, `gbps` and `up`. Treat aggregate capacity as an upper bound. Flow hashing and shared failure domains can reduce usable capacity.
- **rates** takes `speedMbps` and increasing `samples` with `seconds`, `rx` and `tx`. Supply cumulative octets as decimal strings. A counter drop invalidates that direction for one interval. Load uses the busier direction on a full-duplex link.
- **slo** takes `targetPercent` and non-overlapping `windows` with `label`, `total` and `failed`. Budget is the floor of total requests times the allowable error fraction. It doesn't forecast future volume.

