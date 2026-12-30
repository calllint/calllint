# ADR 0104 — Registry departures observed in the December 28 refresh

Status — accepted for the reviewed snapshot
Date — 2026-12-30 (UTC)

## Scope

[Ingest 52336750593](https://github.com/calllint/calllint/actions/runs/52336750593)
retained 481 of 500 names from the November 2 snapshot and admitted 19.
[CI 52338012045](https://github.com/calllint/calllint/actions/runs/52338012045/job/161873752532)
correctly required a record of the 19 departures, even though the total
stayed at 500. These findings apply to the change from `d0254466` to
`5bcb653a7fc987587d52cb77d6fcfc7795d1d15f`.

## Observations

The Official MCP Registry was checked by exact server name and the official
`isLatest` flag, including deleted records. Each row gives the version
in the old snapshot, the latest registry version, its status and
`statusChangedAt` in UTC. Dates fall after the previous snapshot and
before the new one. The statements below summarize registry metadata.
No publisher server was contacted or executed. Registry links are live.

- `ai.agentgates/mcp` was de-listed from the active cohort. Previous `1.0.0`, [latest `1.0.2`](https://registry.modelcontextprotocol.io/v0/servers?search=ai.agentgates%2Fmcp&limit=100) marked `deprecated` at `2026-11-16T19:34:09.473134Z`. The registry points to ai.agentgates/compute.
- `ai.bolthub/mcp` was de-listed from the active cohort. Previous `0.7.2`, [latest `0.7.2`](https://registry.modelcontextprotocol.io/v0/servers?search=ai.bolthub%2Fmcp&limit=100) marked `deprecated` at `2026-11-18T01:17:28.76288Z`. Maintenance ended. The notice announced a December 18 shutdown.
- `ai.draconic/market-intelligence` was de-listed from the active cohort. Previous `1.0.0`, [latest `1.0.0`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.draconic%2Fmarket-intelligence&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-18T09:07:41.850173Z`. The notice announced a November 19 shutdown.
- `ai.dinglebear/apprise-rmcp` was de-listed from the active cohort. Previous `0.1.3`, [latest `0.1.3`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:21.656006Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/arcane-rmcp` was de-listed from the active cohort. Previous `0.4.2`, [latest `0.4.2`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:22.794488Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/cortex-rmcp` was de-listed from the active cohort. Previous `3.9.1`, [latest `3.9.1`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:24.088335Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/gotify-rmcp` was de-listed from the active cohort. Previous `0.1.3`, [latest `0.1.3`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:25.297433Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/synapse-rmcp` was de-listed from the active cohort. Previous `0.5.4`, [latest `0.5.4`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:26.46635Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/tailscale-rmcp` was de-listed from the active cohort. Previous `0.1.3`, [latest `0.1.3`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:27.755528Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/unifi-rmcp` was de-listed from the active cohort. Previous `0.2.4`, [latest `0.2.4`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:28.970501Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/unraid-rmcp` was de-listed from the active cohort. Previous `0.2.3`, [latest `0.2.3`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:30.150645Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/yarr-mcp` was de-listed from the active cohort. Previous `1.1.1`, [latest `1.1.1`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:31.431164Z`. The registry review could no longer find the corresponding npm package.
- `ai.dinglebear/ytdl-rmcp` was de-listed from the active cohort. Previous `1.0.2`, [latest `1.0.2`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.dinglebear&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-22T12:04:32.662258Z`. The registry review could no longer find the corresponding npm package.
- `agency.ottobot/licensed-house-painters` was de-listed from the active cohort. Previous `0.1.2`, [latest `0.1.3`](https://registry.modelcontextprotocol.io/v0.1/servers?search=agency.ottobot%2Flicensed-house-painters&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-11-24T02:05:39.32259Z`. The demand test ended and the service was retired.
- `ai.complyme.mcp/mcp` was de-listed from the active cohort. Previous `1.0.0`, [latest `1.0.0`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.complyme.mcp%2Fmcp&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-12-06T14:28:16.747905Z`. No usable installation method was supplied.
- `ai.creationloop/creationloop` was de-listed from the active cohort. Previous `0.1.0`, [latest `0.3.0`](https://registry.modelcontextprotocol.io/v0/servers?search=ai.creationloop%2Fcreationloop&limit=100) marked `deprecated` at `2026-12-07T11:26:54.307577Z`. The registry points to ai.creationloop/members.
- `ai.augmentev/paseo` was de-listed from the active cohort. Previous `0.1.2`, [latest `0.1.3`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.augmentev%2Fpaseo&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-12-23T20:49:09.205585Z`. The service is no longer listed publicly.
- `ai.boolsai/signals` was de-listed from the active cohort. Previous `1.0.0`, [latest `1.0.0`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.boolsai%2Fsignals&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-12-25T15:10:37.062661Z`. The registry reported a DNS failure and no alternative installation method.
- `ai.djwizard/tvwizard` was de-listed from the active cohort. Previous `0.7.0`, [latest `0.7.0`](https://registry.modelcontextprotocol.io/v0.1/servers?search=ai.djwizard%2Ftvwizard&limit=100&include_deleted=true&version=latest) marked `deleted` at `2026-12-25T15:10:38.47402Z`. The registry reported TLS failures and no alternative installation method.

## Decision

Record these specific upstream lifecycle changes under ADR 0084 D4, following
ADR 0102. The active-and-latest selection rule excludes both deleted and
deprecated entries. A registry removal alone establishes neither publisher
intent nor a safety finding. Leave offline identity checks, cohort retention,
the floor, approval requirements, verdicts and fixtures unchanged. Any
reactivation or other cause of departure needs new evidence.
