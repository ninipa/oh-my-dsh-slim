# Test inventory — 0.6.x declarative line

The 0.5.x directory-preset tooling (probes, battery, T0 of that line) is archived under
`archive/legacy-0.5.x-root/scripts/`; it targets code that no longer exists in this line and must not
be run against it.

## Layers, cheapest first

| Layer | Command | What it proves | Cost |
| --- | --- | --- | --- |
| T0 static | `node scripts/t0-validate.mjs` | manifests/export maps agree, both patches name exported subpaths, host range wiring, version and doc consistency, no directory-preset remnant, the `tool-web`/`plan-mode` intent values | 0 |
| Host-row audit | `DSH_HOST_REFERENCE_DIR=<installed host>/node_modules node scripts/audit-host-rows.mjs` | every preset row sharing an id with the host base bundle matches it or is a listed divergence; rows the host hands to the agent plane are composed or listed as a deliberate absence; the inherited plan-mode text equals the host's own parse | 0 |
| Suite | `DSH_HOST_REFERENCE_DIR=<installed host>/node_modules node --test test/*.test.mjs` | packaging, settings/import safety, role routing, request/result, lifecycle, MCP scope, legacy archive bytes, host-row audit mechanism (including its failing cases) | 0 models |
| Base host smoke | `DSH_HOST_ANCHOR=<installed host JS entry> node --expose-internals test/host-smoke.cjs` | real host boot with `dsh-base` + this package: version gate, roster, settings entry, profile endpoints (called directly), restart isolation, scope gate, tool filter, and bundled skill loading through the global tool alongside an existing host skill | 0 models |
| Role composition smoke | `DSH_HOST_ANCHOR=… node --expose-internals test/role-composition-smoke.cjs` | real host + the production `role-composition` row: descriptor label at `agent/created`, role persona in the child's first prompt, `restrict` removes write tools from the child only, `roleIdForAgent` resolves (per-role effort/MCP precondition) | 0 models |
| Model switch smoke | `DSH_HOST_ANCHOR=… node --expose-internals test/model-switch-smoke.cjs` | real host + the production `subagent-roles` row: a child keeps the mounted route, rewriting the role configuration between two delegations reroutes the next child, an unsupported effort falls back to the model default, and maxTokens is clamped to the new model | 0 models |
| Selection sync smoke | `DSH_HOST_ANCHOR=… node --expose-internals test/selection-sync-smoke.cjs` | real host strict selection validation (no interception): a fresh child with stale spawn options runs on the live configured effort from its first step, and a running child whose config changes during a tool call selects the new effort before its next request (issue #18) | 0 models |
| Council smoke | `DSH_HOST_ANCHOR=… node --expose-internals test/council-smoke.cjs` | real host + production `role-composition`/`council-mode` rows: seat tools are exactly read/glob/grep, the synthesizer child has zero tools, two seats start in one dispatch step, Council Mode appears only for the top-level agent and only with >= 2 visible seats + synthesizer | 0 |
| Real role-row smoke | `DSH_HOST_ANCHOR=… node --expose-internals test/real-role-row-smoke.cjs` | mount the production role row (not a stand-in), call its tool, and assert the wrapper label reaches the child, the seat persona applies and the child tools are exactly read/glob/grep; also exercises the fail-closed path when a registration is not intercepted | 0 |
| Council cold-resume smoke | `DSH_HOST_ANCHOR=… node --expose-internals test/council-resume-smoke.cjs` | restart the host and resume a persisted seat child: identity resolves from the label and the read-only filter reapplies | 0 |
| Web host smoke | `DSH_HOST_ANCHOR=… node --expose-internals test/web-host-smoke.cjs` | real `dsh-base` + `dsh-web-app` composition over loopback HTTP: auth fence, all six `/omds` profile methods (delete included, with the host registry losing the preset), envelope validation, the fresh native default being outside this package's roster, bundled settings save + restart persistence, route disposal, the plane split (host `tool-web` stays off) and the preset row's effective `web_search`/`web_fetch` (on 0.3.0, where the tool appears per Agent only after a Web-route check, the row's resolved `fetch` value instead) | 0 models |
| Web host smoke, symlink anchor | `OMDS_SYMLINK_ANCHOR=1 DSH_HOST_ANCHOR=<plain Node host>/lib/bin.js node --expose-internals test/web-host-smoke.cjs` | the same composition with `process.argv[1]` pointing at a symlink to the host entry (npm-global `bin/dsh` layout): asserts the `oh-my-dsh-slim` settings namespace is served and the bundled save still works | 0 models |
| Declarative host probe | see below | what the running host actually exposes: roster/broken, settings entry, client-module source count | 0 models |
| Real model run | not part of this line yet | provider/MCP E2E | needs credentials |

Notes:

- The base smoke **does not** validate `/omds` HTTP registration (it calls the profile endpoints
  directly). Only the web smoke and the HTTP probe below cover the transport.
- Base and Web smoke check skill discovery and tool execution through the actual OMDS preset
  scopes. They cover the built-in and named configurations, Oracle and Council restrictions,
  and sessions outside OMDS. Set `OMDS_SMOKE_PACKAGE_DIR` to an installed copy of the npm tarball
  to run the same checks on the candidate artifact.
- A plain `npm install --prefix` host works for both smokes, but the *base* smoke needs host packages
  resolvable from the temporary home (or an ASAR anchor where `hostBaseUrl()` applies); otherwise it
  fails at row resolution before the assertions. The web smoke resolves host rows from the anchor and
  needs no extra setup. The role-composition smoke boots `dsh-base` and therefore needs the same
  `$TMPDIR/node_modules/@deepseek-ai` link as the base smoke — point it at the host line under test.
- Run every smoke once per verified line — `0.2.0-rc.2`, `0.2.1-rc.2`, `0.2.1-rc.3`, `0.2.1-rc.5`,
  `0.2.2-rc.1`, `0.2.2-rc.4`, `0.2.2-rc.5`, `0.3.0-rc.1`, `0.3.0-rc.4`, `0.4.0-rc.1`; the role smoke is the one that
  exercises the runtime channel end to end. **0.2.2 moved tool declarations out of the
  `system-prompt/assemble` payload** (they are admitted before assembly and carried on
  `context.toolSet`), so smoke instrumentation reads the admitted set from `context.toolSet` and
  falls back to `assembly.tools` on older lines. **0.2.2-rc.2 flattened the activation spec**; the
  smokes build it through `test/host-shape.cjs` for the installed host line instead of pinning one
  shape.
- `OMDS_SYMLINK_ANCHOR=1` reproduces an npm-global CLI install by pointing `process.argv[1]` at a
  symlink to `DSH_HOST_ANCHOR`. It requires a **plain Node host** anchor: an `app.asar` target cannot
  be realpath'd outside Electron, so the mode refuses asar anchors explicitly. Run both the normal
  and the symlink web smoke; the normal macOS desktop smoke does not cover the `file:` base branch
  because `hostBaseUrl()`'s `/resources/app.asar/` marker does not match macOS's
  `Contents/Resources` spelling (the unit suite asserts the `file:` base is passed through unchanged).
- `legacy/v0.5.3/` must stay in the tree: `test/legacy-archive.test.mjs` reads it.

Reference host for T0's audit, the suite, and both smokes:

```bash
npm install --prefix /tmp/dsh-host @deepseek-ai/dsh@0.2.0-rc.2     # once
export DSH_HOST_REFERENCE_DIR=/tmp/dsh-host/node_modules
export DSH_HOST_ANCHOR=/tmp/dsh-host/node_modules/@deepseek-ai/dsh/lib/bin.js
# Web smoke, normal and npm-global symlink shapes:
node --expose-internals test/web-host-smoke.cjs
OMDS_SYMLINK_ANCHOR=1 node --expose-internals test/web-host-smoke.cjs
```

The audit alone reads only `@deepseek-ai/dsh-base` and `@deepseek-ai/dsh-web-app` (`cordis.patch.yml`
plus `package.json` each), which can also be extracted from a packaged desktop's `app.asar`
(`dsh/node_modules/@deepseek-ai/...`). The base smoke additionally needs the host packages resolvable
from the temporary home: with a non-ASAR anchor, symlink each `@deepseek-ai/*` into
`$TMPDIR/node_modules/@deepseek-ai/` or it fails at row resolution before the assertions.

## Declarative host probe

`scripts/probe-declarative-host.mjs` is a **row module**: insert it through a profile patch and read
the single `PROBE_DECLARATIVE_HOST` JSON line from the host log.

```yaml
# profiles/<name>/cordis.patch.yml
- insert:
    - id: probe-declarative-host
      name: 'file:///absolute/path/to/scripts/probe-declarative-host.mjs'
```

```bash
OMDS_PROBE_DELAY_MS=12000 DSH_HOME=<scratch home> dsh web --no-open --host 127.0.0.1 --port 0
```

Wait for the delay: the companion row has a top-level `await`, so an early read shows an empty roster
and no settings entry — that is a timing artifact, not a defect.

## `/omds` over HTTP (manual acceptance)

```bash
PORT=<from the boot line>; TOK=<token from the boot URL>
curl -s -o /dev/null -c jar "http://127.0.0.1:$PORT/?token=$TOK"          # mints the browser cookie
curl -s -b jar -X POST "http://127.0.0.1:$PORT/omds/profile-list" \
  -H 'content-type: application/json' \
  -d '{"type":"client-request","rpcId":"1","method":"profile-list","payload":{}}'
```

Expected: `401 unauthorized` without the cookie; with it a `server-response` envelope whose
`result.ok` is true and whose value lists the bundled profile. `profile-create`, `profile-save`,
`profile-set-default` and `profile-migrate` take the same shape; an unknown endpoint returns
`UNKNOWN_ENDPOINT`, and a method/endpoint mismatch returns the host's `gateway/bad-request`.
