# Changelog

All notable changes to oh-my-dsh-slim. Format loosely follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/); versions match npm
package releases where applicable.

## [0.8.15] — DSH 0.4.0-rc.1 compatibility

DSH 0.4.0-rc.1 was published as the new `latest` and the previous `engines.dsh` upper bound
`<0.4.0-0` caused the host plugin gate to disable every row of this package (issue #20).

- **Admit the 0.4 line.** `MAX_HOST_VERSION_EXCLUSIVE` is now `0.5.0-0`;
  `ADMITTED_PRERELEASE_CORES` adds `0.4.0`; `VERIFIED_HOST_VERSIONS` adds `0.4.0-rc.1`; both manifests
  carry the matching `engines.dsh` and peer ranges.
- **Host-row audit.** DSH 0.4.0 removed the `tool-workflow` and `workflow-ptc` rows from `dsh-base`;
  the audit no longer lists them as deliberate absences (the preset still composes neither).
- **Test fixtures for the 0.4 host shapes.** The stock `dsh-tool-subagent` source now reads
  `parent.model.current()`, so the runtime fixture provides that reader; and Cordis 4.3 removed the
  boolean shorthand for `prepend`, so the model-switch smoke passes `{ prepend: true }`.
- **Verification.** On 0.4.0-rc.1: T0 (including the host-row audit), 217 tests, and nine smokes.

## [0.8.14] — DSH 0.2.2+/0.3 fixed-selection compatibility for role models

DSH 0.2.2+ (including 0.3) fixes each step's model selection in `preStep`; `prepareRequest()`
rejects any provider/model/reasoning-effort change returned from the `agent/request` waterfall
(`use agent.model.select() before step preparation`). The role request hook rewrote those fields,
so a pinned-route role could fail before any model call after a live config change — issue #18
(effort) and its pinned provider/model follow-up (Council seats, or a model saved after process
start; previously only a full DSH restart avoided it).

- **Selection synced before step preparation.** On hosts exposing `agent.model.select()`, role
  children synchronize the live configuration at `agent/created` (new delegations/retries),
  in a per-child `agent/pre-step` listener (subsequent steps), and in `tools/post-execute`
  (immediately after tool execution, before the next request). Scope guards and a small cache
  limit the work to this preset's role children.
- **Request hook only adjusts controls.** On selection-verifying hosts, `agent/request` keeps
  the step's fixed provider/model/effort and applies only temperature/maxTokens; hosts without
  `agent.model.select()` keep the original request-hook patch path.
- **Metadata failure is fail-closed.** An unverified effort is no longer written into the request
  when model metadata cannot be resolved; the resolved selection is kept.
- **Tests.** New `test/selection-sync-smoke.cjs` runs real host validation (no interception) for
  a fresh child with stale spawn options, a pinned provider/model saved after mount, and an
  in-flight provider/model/effort change during a tool call. Unit coverage expanded to 216 tests;
  smokes now number nine.
- **Known boundary.** A fresh delegation and an in-flight next step pick up the new selection
  immediately; an idle child woken after a config edit keeps its already-fixed selection for its
  first step and switches on the following step.
- **Credit and verification.** Reported by hyee (#18) and shh072414 (pinned-route follow-up).
  Verified on 0.3.0-rc.4 and 0.2.2-rc.5: T0, 216 tests, nine smokes.

## [0.8.13] — subagent_result optional-service lookup; Windows test portability

- **`subagent_result` optional-service lookup.** Resolving a model-facing subagent name that was
  not in the caller's own `subagent/catalog` (notably in a forked session, whose `ownEvents()`
  excludes the inherited prefix) fell through to `ctx.subagents` before `ctx.get('subagents')`.
  The row injects only `tools` and `loader`, and Cordis throws on an undeclared property read, so
  the raw `cannot get property "subagents" without inject` error reached the model. The lookup now
  reads the optional service through `ctx.get` first (as `roles.js` does) and only falls back to
  direct property access on plain/legacy contexts without `get`.
- **Credit.** Reported by hyee in issue #17.
- **Windows test portability.** `test/client-card.test.mjs` now normalizes line endings when it
  reads the client bundle and the legacy baseline, fixing the historical-helper comparison on a
  CRLF (`core.autocrlf`) checkout; the bundle is unchanged.
- **Verified** on DSH 0.3.0-rc.4: T0 (including the host-row audit), 208 tests, and all eight
  smokes.

## [0.8.12] — DSH 0.3 model catalog in the settings card

- **Settings card model catalog on DSH 0.3.** DSH 0.3 moved the catalog Remote API from
  `remote.session.modelCatalog()` to `remote.models.catalog()`. The card still probed only the old
  method, so every role model selector showed「模型目录不可用」even though the host's own model
  picker worked. The card now probes the optional `remote.models` namespace through `ctx.get`
  (kept out of the hard `inject` list so 0.2 hosts are unaffected), falls back to
  `remote.session.modelCatalog()`, normalizes both `RemoteResult<ModelCatalog>` response shapes,
  and ignores a late result after unmount.
- **Credit.** Reported and fixed by Jason6809 in PR #16.
- **Verified** against 0.3.0-rc.4 and 0.3.0-rc.1: T0 (including the host-row audit), 207 tests,
  and all eight smokes on both lines.

## [0.8.11] — On-demand verification planning; DSH 0.3.0-rc.1

- **Bundled Markdown skill.** The main agent of the built-in preset or a named OMDS profile can
  load `verification-planning` with DSH's native `skill` tool. The guide helps turn a complex change
  into observable behavior and a focused verification plan before implementation.
- **Simplification reviews.** Oracle now identifies the behavior a suggested simplification must
  preserve and proposes a minimal regression check.
- **Reassess accumulating patches.** The main agent revisits the approach when repeated fixes
  add exceptions, compatibility shims, or parallel paths.

### DSH 0.3.0-rc.1

0.3.0 is the first release of a new minor line, so it was refused by admission until this release
named it. The required APIs survived; three host-side moves did not.

- **Host range covers the 0.3 line.** `engines.dsh` and all eight peers widen to
  `>=0.2.0-rc.2 <0.4.0-0`, `ADMITTED_PRERELEASE_CORES` gains `0.3.0`, and
  `VERIFIED_HOST_VERSIONS` gains `0.3.0-rc.1`. `0.3.1` prereleases stay refused until a release
  admits them.
- **ToolRuntime name read.** 0.3 replaced `view(scope).restrictableNames` with
  `names(scope).restrictable` (and dropped `schemas()`/`executable()`). Role composition reads
  whichever shape the running host exposes, so a configured role filter is still normalized
  against what the child can inherit before `restrict()` sees it.
- **Route sentence restored.** 0.3 moved the child-model-selection sentence out of the delegation
  description and into the `provider`/`model`/`reasoning_effort` parameter descriptions. The role
  wrapper now states the omission rule itself when the host carries no known marker, instead of
  shipping a description with no route guidance at all.
- **Skill catalog stripped for restricted roles.** 0.2.2 gated its catalog on
  `tools.get('skill', agent)`; 0.3 publishes it from the preset composition scope without that
  check, so a read-only seat was told to call a tool its own filter had removed. A role child whose
  surface cannot offer `skill` now drops `skill-catalog` messages in its own `agent/pre-step`.
- **Host rows and fixtures.** The 0.3 base patch renames `tool-executor-*` to `tool-registry-*`,
  replaces `tool-working-directory` with `working-directory-context`, drops the `tool-fs`
  `applyPatch` key and the `tool-subagent-list-agents` row entirely. The row audit stays green with
  the `list_agents` row silently omitted (already the 0.8.7 behavior); fixtures learn the 0.3
  shapes (`profileContext.overlayPaths`, `agent.model` route reads, `webserver/entry-url` login
  URL, `tools.include` catalog registration).
- **Verified** against 0.3.0-rc.1 and 0.2.2-rc.5: T0 (including the host-row audit), 207 tests and
  all eight smokes on both lines.


## [0.8.10] — DSH 0.2.2-rc.2–rc.4: children are named, not numbered

0.8.9 verified the 0.2.2 core on rc.1 only. From 0.2.2-rc.2 the host changed the delegation
contract again, in ways that are admitted by the 0.2.2 core allow-list but silently degrade two
preset features.

- **Delegation results carry an agent name.** The stock tool now returns
  `{ kind: 'activation', name: 'agent-1' }` and renders `started subagent agent-1` where rc.1
  returned a Session id. `early-close-context` could no longer register a child, so the
  running-lane block and the "a report is not a settlement" reminder disappeared; `subagent_result`
  called `readSurface(SessionId('agent-1'))` and failed. Both now read the parent's own
  `subagent/catalog` event, which records the name and child id at creation and needs no
  `sessionQuery` service; `subagents.resolveName()` stays as a fallback, and `subagent_result`
  accepts either an id or a name. The UUID path is unchanged for earlier hosts.
- **Activation spec flattened.** `startActivation` moved `parent`, `prompt`, and `maxDepth` from
  `spec.request` to the top level. Production code never calls it; the four opt-in smokes did, so
  `test/host-shape.cjs` now shapes the spec for the installed host line and all smokes run on both.
- **Host base disables `interrupt_agent`.** 0.2.2-rc.2 adds `interrupt: false` to its own
  `tool-subagent-control` row. This preset's persona and ledger contract around that tool, and the
  package still defaults it on, so the row declares `interrupt: true` explicitly and
  `scripts/audit-host-rows.mjs` records the reasoned divergence.
- **Third stock route sentence.** The delegation description now says "Omit `provider`, `model`,
  and `reasoning_effort` …"; the role wrapper recognizes it alongside the two earlier markers.
- **Verified hosts** gain `0.2.2-rc.4`. rc.4's new surface (`mcp-manager`, Team mode, CUA, Office)
  leaves the default composition unchanged; the per-agent MCP path still uses `dsh-mcp-client`.
- Verification: T0 and the host-row audit on rc.4 and rc.1; 204 unit tests; all eight smokes
  (seven named plus the symlink web smoke) on both lines. The live-MCP path on 0.2.2 remains
  unexercised by the suite, as before.

## [0.8.9] — DSH 0.2.2-rc.1: tools leave the assembly waterfall

[#13](https://github.com/ninipa/oh-my-dsh-slim/issues/13): after upgrading to DSH 0.2.2-rc.1 all
three preset entries were rejected by the host gate. The gate refusal was the declared policy — a
new patch core's prereleases need a release that admits them — but the host also changed the prompt
tool contract, so admitting it was not a one-line change.

- **0.2.2 admits its prereleases.** `ADMITTED_PRERELEASE_CORES` gains `0.2.2`,
  `VERIFIED_HOST_VERSIONS` gains `0.2.2-rc.1`, and 0.2.3 prereleases stay refused. The effort
  vocabulary and every exported symbol this preset consumes (`dsh-llm`, `dsh-subagent`,
  `dsh-tool-subagent`, `dsh-agent-preset-registry`, `dsh-session`, `dsh-settings`, `dsh-persona`)
  are unchanged from rc.5.
- **The step tool set is now resolved before assembly.** `dsh-agent-loop` calls `tools.resolve()`
  before `systemPrompt.assemble()` and the waterfall payload carries only `sections`, `contexts` and
  `variables`; tool declarations stay provider-owned and are attached after the waterfall. The old
  MCP path (wait inside `system-prompt/assemble`, then push fresh `mcp__*` schemas into
  `assembly.tools`) therefore threw `TypeError: ... reading 'some'` for every MCP-enabled role and
  could no longer influence the step at all. `role-mcp` now detects the 0.2.2+ shape and waits for
  its clients in the serial `agent/created` dispatch instead — same 20 s cap, still failure-open —
  so registrations land before `tools.resolve()`. Earlier lines keep the assembly-waterfall path.
- **Renamed child-model-selection sentence.** The stock delegation tool no longer says "Child LLM
  selection is optional."; it appends "Supply `provider` and `model` together." when the switch is
  on. The role-description wrapper now preserves either marker instead of pinning one host line.
- **`tool-fs` gains `applyPatch: false`.** 0.2.2 adds the key to the host row; the schema default is
  already false, so the preset row keeps omitting it and the host-row audit records the reason as a
  conditional divergence (only a host that declares the key creates one).
- **Host-fixture updates.** 0.2.2 fixes the model selection before assembly, so the smoke fixtures
  give their parent a route; smoke observation reads admitted tools from `context.toolSet` when the
  waterfall has none; the stock-registration test awaits the now-async stock apply and reads the
  projection handle returned by `sessionProjections.register()`.
- **Verification.** T0 plus the 194-test suite and all seven smokes pass on **0.2.2-rc.1 and
  0.2.1-rc.5** (194/194 on both lines, 7/7 on both lines); the MCP suite covers both assembly
  shapes, including the 20 s bound and failure-open behavior on the new path. Isolated hosts were
  installed from the npm tarballs; the desktop profile was not touched by this verification.

## [0.8.8] — The native dropdown paints its own surface

Windows/Linux report [#12](https://github.com/ninipa/oh-my-dsh-slim/issues/12): the settings card
rendered as a blank white page and its text only appeared while the pointer was over it. The theme
was fine; the `<select>` popup was not.

- **Root cause is the native popup, not a theme or host change.** On Windows and Linux, Blink draws
  the option list itself and paints it with the control's own `background-color`. The shared control
  style was `transparent`, so the list composited onto the white default canvas while the option text
  kept `--dsw-alias-label-primary` (near-white under the dark palette) — a white-on-white menu whose
  entries surfaced only under the pointer's highlight. macOS renders the same `<select>` through the
  AppKit menu, where CSS colours do not participate, which is why the desktop app could not reproduce
  it. No host difference explains it either: rc.3 → rc.5 differs only in CSS-module hashes across
  `dsh-client-ui-theme`, `dsh-client-ui-settings-shell` and `dsh-client-ui-settings-plugins`.
- **The controls now paint `var(--dsw-alias-bg-layer-3)`.** The card already sits on that token, so a
  closed select, input or profile picker looks exactly as before, while the popup inherits an opaque
  backdrop. `--dsw-specific-menu` is deliberately not used: it is semi-transparent in dark mode and
  Chromium still blends it with white (crbug 565453079).
- **Regression guard.** `test/client-card.test.mjs` asserts both the model and the profile select
  paint that surface, and that no control in the bundle hands `background: 'transparent'` to a native
  popup.

## [0.8.7] — A retired host row costs one tool, not the preset

DSH 0.2.1-rc.5 compatibility check, plus the failure mode behind
[#10](https://github.com/ninipa/oh-my-dsh-slim/issues/10): one upstream row that an installed host
no longer ships used to unmount the entire preset.

- **0.2.1-rc.5 asks for no effort changes.** The upstream releases are narrow: rc.4 fixes
  diagnostics leaking into ACP stdout (`console.info` → `console.error` in the DeepSeek account
  adapter), rc.5 only changes how thinking content is displayed. Compared against rc.3, the six
  packages that carry the effort surface — `dsh-llm`, `dsh-llm-deepseek`, `dsh-llm-pi-ai`,
  `dsh-subagent`, `dsh-agent-loop`, `dsh-tool-subagent` — are byte-identical, and so is
  `dsh-base/cordis.patch.yml`. The effort vocabulary (`off/low/high/max` on the DeepSeek adapter,
  `off/minimal/low/medium/high/xhigh/max` on pi-ai), `defaultEffort` derivation, the
  reject-unsupported-effort rule in `resolveCallConfig`, and the parent→child `maxTokens` copy all
  behave exactly as on rc.3, so following, pinning, falling back and clamping are untouched.
  Only ten JavaScript files differ across the whole host, all in client UI, account logging and an
  `mcp-client` `resources/list` capability guard.
- **A host-decided row follows the host's own composition.** `resolvedDefinition` resolved every
  row with `requireHost.resolve`. When upstream briefly folded `list_agents` into the
  `@deepseek-ai/dsh-tool-subagent-control` main entry, the retired `/list-agents` subpath threw
  `ERR_PACKAGE_PATH_NOT_EXPORTED` out of `apply()`, the preset entry never activated, and the user
  lost all six roles to gain nothing — not "one tool missing", the whole preset. Rows in
  `HOST_DECIDED_ROWS` now read the installed `dsh-base/cordis.patch.yml`: the row mounts only while
  the host still declares it, and disappears silently once the capability has moved upstream
  (mounting our copy would at best be redundant, at worst register `list_agents` twice). An
  unreadable base patch keeps the old behaviour rather than assuming the worst.
- **A row that escapes composition is skipped, not fatal.** If the host still declares the row but
  its entry no longer resolves (`ERR_PACKAGE_PATH_NOT_EXPORTED` or `MODULE_NOT_FOUND`), only that
  row is dropped and one warning names what was lost. Every other row keeps failing loudly: a
  preset that silently loses `tool-fs` looks healthy and is not.
- **Verified hosts.** `VERIFIED_HOST_VERSIONS` now names 0.2.1-rc.5, 0.2.1-rc.3, 0.2.1-rc.2 and
  0.2.0-rc.2. The seven installed-host smokes pass on 0.2.1-rc.5, including `model-switch` (route
  rewrite, effort fallback, `maxTokens` clamp) and `web-host` (all six profile endpoints, bundled
  save, restart persistence).

## [0.8.6] — The output cap belongs to the model, not the role

Follow-up to 0.8.5: removes the last role-level guess about a model capability — how many output
tokens it can produce.

- **No shipped `maxTokens`.** `RUNTIME_DEFAULTS` keeps only `temperature`; the six delegation
  roles and the council family no longer carry a default output cap. A followed role uses the
  session's cap, a pinned route uses the target model's own default. The old values (oracle
  128000, fixer 96000, …) had no upstream counterpart — oh-my-opencode-slim has no `maxTokens`
  concept at all — and every "role budget exceeds the model limit" failure traced back to them.
- **A pinned route never inherits the session's cap.** The host copies the parent's `maxTokens`
  into the child unconditionally; when the pinned route names another model, the request now
  drops that cap instead of sending a value that belongs to a different model. A cap the user
  names explicitly still wins, clamped to the target model's declared default.
- **Card.** The advanced "Max tokens" field starts empty and says what empty means in both
  states (follow, or a pinned model using its own default). The advanced disclosure is now a
  labelled button rather than an icon-only one, and the glyphs resolve on 0.2.1 hosts: those
  export `Icon…Outline(Medium|Regular)` with no `16`/`14` suffix, and the primitive proxy used
  to answer every unknown name with a stand-in component, so the name fallback chain stopped at
  its first candidate. The result was a card with no visible advanced section at all — the
  only way to set an output cap — plus invisible warning glyphs. Both are fixed, and the card
  suite now pins all three host generations.
- **Card layout.** The shared `Field` defaults to the horizontal control row; reused inside a
  column container its `1 1 160px` became a 160px-tall floor, leaving a band of empty space under
  the seat-prompt box (and in the new-profile dialog). Fields in a column now opt out. The prompt
  textarea also stops inheriting the single-line `height: 30` and the content-box width that made
  it hug the top and spill past the card padding, and the synthesizer's prompt is labelled as a
  synthesis prompt rather than a seat prompt.
- **Council warnings now weigh the seat prompts.** "Repeat sample" was derived from the model
  alone, so once roles began inheriting the session model the card warned on every default
  configuration — even with three genuinely different seat prompts. Identical models AND
  identical prompts now produce the plain warning; distinct prompts downgrade it to
  "the angles differ, but samples from one model stay correlated". The seat-prompt hint also
  states what an empty field means (the main model assigns a focus per task).
- **Saving the card no longer dead-ends on a stale revision fence.** The write used the
  revision captured in React state; an accepted mutation bumps it, and the settings row restart
  that follows can bump it again before the next render. The next save was then rejected as
  "changed in another window" — and every retry after that, even after the user removed the
  value that looked like the trigger. The fence is now read live from the scope, retried once on
  rejection, and a failed attempt resyncs the snapshot, so a manual retry starts from what the
  host actually holds. The message no longer tells the user to reload by hand.
- **A typed output cap is written as a number.** The advanced inputs report strings, and the
  config document requires a positive integer (`Number.isSafeInteger`), so `maxTokens` used to
  be written verbatim as `"384000"` — the host rejected the WHOLE document and the card looked
  unable to save anything, including after the field was cleared (which wrote `''`). The planner
  now coerces both numeric advanced fields and treats an emptied box as `unset`.
- **Upgrade.** Profiles that set `maxTokens` explicitly keep it. Roles that relied on the
  removed defaults use the session's cap when following and the model default when pinned; no
  migration step.
- **Verification.** 184 tests (184 pass / 0 skipped against an installed host) and `T0`. The
  model-switch suite pins the new rules: a pinned route on another model drops the session cap, a
  pinned route on the session model keeps it, and an explicit role cap is applied and clamped to
  the target model's declared default — including on the first request of a session, where no
  reroute runs. Every smoke passes on three host lines — 0.2.0-rc.2,
  0.2.1-rc.2 and 0.2.1-rc.3 — namely `host-smoke`, `role-composition`, `council`,
  `council-resume`, `real-role-row`, `model-switch` and `web-host` (21/21 on a re-run before
  release). The card suite covers the four defects this patch shook out (host icon generations,
  the column `Field`, the stale write fence, string-typed numeric fields).
- **Desktop verification (0.2.1-rc.3, `omds-test` + bundled profile).** Following adopted the
  session route/level/cap in a live conversation (`glm-5.3-flash` 131072 → `deepseek-v4.1-flash`
  384000, no new session). A pinned route to another model stopped inheriting the session cap
  (`mimo-v2.6-pro` ran at its own 131072 instead of 384000). Explicit caps behaved: 200000 kept,
  384000 on `mimo-v2.6-pro` clamped to 131072, 500000 on `deepseek-v4.1-flash` clamped to 384000.
  Saving the card, including the advanced fields, no longer dead-ends.

## [0.8.5] — Roles inherit the session model by default

Patch release implementing [ninipa/oh-my-dsh-slim#11](https://github.com/ninipa/oh-my-dsh-slim/issues/11):
subagents follow the session's main model unless the user pins one for a role, matching the
oh-my-opencode-slim default.

- **No shipped route, no shipped effort.** `defaults.json` no longer sets `provider`/`model` OR
  `effort` on the six delegation roles (deny, mcps and the council family are unchanged). A fresh
  install delegates on the session's model and effort; pinning, say, oracle to a stronger model or
  a deeper level stays a per-profile choice.
- **"Inherit session model" is a first-class option.** The role model dropdown starts with it, so
  an unconfigured role shows what it actually does instead of the catalog notice ("no models
  found…"), which is now a disabled entry rather than the selected value. Picking it clears BOTH
  halves — the only way back from a model pinned earlier — and, as default coupling, sets the
  role's effort to "follow" in the same edit, so a stale fixed level cannot meet the next main
  model.
- **A route is provider AND model, or neither.** `config.js` drops a half route (notifying once
  per role on stderr), `roles.js` forwards `agentOptions.provider`/`model` only as a pair, and
  `subagent-roles` keeps the host-resolved route when either half is missing — one provider's id
  is never paired with another provider's model id.
- **Effort rides the route, and degrades instead of failing.** A role's effort is no longer
  pinned into the child's spawn options when the role inherits its model; it is applied per
  request. The host preflights spawn-time child options against the effective model and rejects
  the delegation on an unsupported level, so a new session on a main model without the role's
  level used to fail the tool call outright. Now a supported level is applied, an unsupported one
  falls back to the session's own level when that model declares it, and only then to the model
  default — with one warning. Pinned routes may still carry an explicit level to the host (the
  card validates it against that exact model). The dropdown's `none` entry reads "Follow session
  (unspecified)" and `off` reads "Thinking off" — the raw tokens looked like model levels, while
  only `off` actually disables thinking. Its explanatory line is route-aware: an inherited route
  follows the session level, a pinned route uses the model default (the host drops the inherited
  level on a route change). The "Select…" row is now a disabled mismatch marker rendered only
  when the stored level is missing from the selected model's declarations; it can no longer be
  picked as a way to clear the setting. The same rule now covers `maxTokens`: an inherited route
  leaves the session's own output cap in place (the card disables the advanced field), while a
  pinned route keeps the role's budget. Temperature, tools, prompts and MCP stay per role.
- **Following is live, not just for new sessions.** A role with no route re-reads the delegating
  session's current route, effort and output cap from the parent's request header on every
  request (the child session records `parentSession`; the header is the same source the host uses
  to resolve a child at spawn). Without this, the role tool's mount-time `agentOptions` would keep
  the old pin for the whole conversation, so switching a role to "inherit" looked like a no-op
  until a new session. The pinned-route reroute already worked this way; following now matches it.
  A missing or unreadable parent falls back to the route the host already resolved.
- **Upgrade.** Profiles and JSON documents that pin a route or a level keep them. Roles left
  unpinned — and levels left unset — follow the session model and effort after upgrading; no
  migration step. Switching a role to "inherit" in the card clears its fixed level.
- **Verification.** 179 tests (179 pass / 0 skipped against an installed host; 173 pass /
  6 skipped without one) and `T0`. The card gained issue-#11
  checks (inherit option, clearing both halves, half-route drafts, catalog notice);
  `package.test` pins the new default and the half-route drop; `host-smoke`/`web-host-smoke` now
  pin pairs so they exercise a valid route. `model-switch.test` covers mid-session following
  (route, level and cap adopted from the parent; stale values dropped; unreadable parent
  tolerated). Every smoke passes on three host lines — 0.2.0-rc.2, 0.2.1-rc.2 and 0.2.1-rc.3 —
  namely `host-smoke`, `role-composition`, `council`, `council-resume`, `real-role-row`,
  `model-switch` and `web-host` (all `WEB_*` sentinels). `model-switch-smoke` also pins the three
  host primitives the follow path reads: `parentSession`, `agents.get`, the parent request header.
  The smoke harness now links the installed host's `@deepseek-ai` scope into its temp profile;
  without it every bare host import resolved against an empty profile and `host-smoke` stopped at
  version detection — the 0.8.4 baseline failed identically, which is what proved the gap was
  harness-only rather than a product regression. Desktop verification: three live delegations
  across two main-model switches of the same conversation followed the session route, effort and
  output cap.

## [0.8.4] — Effort compatibility when a role model changes

Patch release fixing [ninipa/oh-my-dsh-slim#9](https://github.com/ninipa/oh-my-dsh-slim/issues/9),
where switching a role to a model with a narrower effort vocabulary produced an error the user could
not clear from the card.

- **The dropdown no longer shows a level the configuration does not hold.** A stored effort the
  selected model does not declare matched no `<option>`, so the browser rendered the FIRST option:
  the card showed `none` while the save would have written `max`, and re-picking `none` fired no
  change event. The mismatched value now renders a disabled "Select…" placeholder, and the error
  line names the stored level, so one pick clears it.
- **A switched-off role no longer gates saving.** The check runs only for roles that will be
  dispatched; `observer` ships disabled with `high`, and a model without that level used to lock
  every save in the card.
- **First mount degrades instead of failing.** `subagent-roles` validates the saved effort on every
  child request, not only when the route changes. A level the mounted model does not offer is
  dropped (the model default runs) with one warning per role/route/level; metadata that cannot be
  read still keeps the saved level (fail-open). This covers configuration the card cannot gate — an
  older profile, a hand-edited document, or a model whose declaration changed.
- **Verification.** 166 tests (160 pass, 6 skipped, 0 fail); `T0`; two mutation checks confirm the
  new assertions fail when the guard is removed. `test/model-switch-smoke.cjs` gained a first-mount
  act and a supported-level act (run against an installed host).

## [0.8.3] — Live role model changes

Patch release making a saved role model take effect on the current conversation,
not only on sessions created afterwards. Requested in
[ninipa/oh-my-dsh-slim#8](https://github.com/ninipa/oh-my-dsh-slim/issues/8),
where a pinned subagent model became unusable mid-conversation and the card
could not rescue the running session.

- **Route resolved per request.** `subagent-roles` compares the configured
  `provider`/`model` with the route the child inherited at mount on every
  `agent/request`; a saved change reroutes the child's next request. No new
  endpoint, config field, command, or session state.
- **Effort compatibility.** When the model changes, the role effort is checked
  against the new model's declared efforts; an unsupported level falls back to
  the model default with one warning instead of failing the request. An
  unchanged route keeps the existing strict validation.
- **Output cap.** `maxTokens` is clamped to the new model's declared
  `defaultMaxTokens` when that is smaller.
- **Fail-open metadata.** A route whose metadata cannot be resolved keeps the
  current route and warns once: metadata lookup is advisory, as upstream, and
  must not break a request that still has a working route.
- **Copy.** The settings card now says model, effort and temperature apply to
  the current session immediately after saving; token budget and role toggles
  still apply to new sessions.
- **Verification.** 157 unit/integration tests (151 pass, 6 skipped, 0 fail);
  `T0`; a new no-model host smoke on both 0.2.0 and 0.2.1 that edits the role
  configuration between two delegations and asserts the second child's route,
  effort fallback and token clamp; the role-composition, council, cold-resume
  and real-role-row smokes on 0.2.1.

## [0.8.2] — Delete a delegation configuration

Patch release adding the missing removal path for the custom configurations the
settings card creates (`/omds` profiles). Requested in
[ninipa/oh-my-dsh-slim#7](https://github.com/ninipa/oh-my-dsh-slim/issues/7).

- **`profile-delete` endpoint.** Only a record in this package's own profile dict
  can be removed. Every other case is an explicit refusal, never a silent
  no-op: the bundled `oh-my-dsh-slim` preset and any id outside the `profile-`
  namespace (the host's native `standard` included) answer `PROFILE_UNSUPPORTED`,
  the current new-session default answers `PROFILE_IS_DEFAULT` so no session can
  point at an identity that no longer exists, a missing record answers
  `PROFILE_NOT_FOUND`, and `expectedRevision` is required and compared exactly
  like `save`'s concurrency fence.
- **No manual unregister.** Deleting drops the dict entry only:
  `configEditor.edit` rewrites the profile patch and restarts the registry row,
  whose own effect disposes the previous `register()` handles and re-registers
  what is left. The preset therefore leaves the host registry too; the web smoke
  asserts `agentPresets.resolve()` rejects after the delete rather than trusting
  the `/omds` roster alone.
- **Card UI.** The action is offered only for a persisted custom profile, and it
  confirms in its own dialog because the removal is final. Deleting the profile
  being edited falls back to the bundled preset; unsaved edits of that profile
  are called out in the dialog; the three refusal codes map to distinct copy
  instead of one generic failure, and the current default is refused before the
  round trip with the "set another configuration as the default first" hint.
- **Contract test.** `test/package.test.mjs` cross-checks the card's
  `PROFILE_RPC_METHODS` literal against the host's `/omds` method table, so an
  endpoint added on one side alone fails without a running host.
- **Verification.** 146 unit/integration tests, 0 failures; `T0` and the host-row
  audit pass; the web-host smoke adds the delete path (refusals, unregistration
  in the host registry, roster reload, restart persistence) and passes on both
  admitted host lines (0.2.0-rc.2, 0.2.1-rc.2) in the normal and npm-global
  symlink anchor modes. The role-composition, council, cold-resume and
  real-role-row smokes pass on 0.2.1.

## [0.8.1] — CLI settings visibility and default-profile saves

Patch release for the two regressions reported against 0.8.0 on DSH
0.2.1-rc.2, plus a settings-card version badge.

- **The settings page appears on npm-global CLI hosts again.** `loadHostSchema`
  used `process.argv[1]` directly as the `createRequire` anchor; an npm-global
  `dsh` is a symlink, so the host's `@deepseek-ai/schemastery` was never found,
  `Config` became `undefined`, and the host silently dropped the namespace
  (the card's `whileServed` guard never registered it). The anchor now
  resolves the real path for path entries and keeps a packaged host's `file:`
  base untouched. A failed anchored resolution still never falls back to a
  profile-local copy.
- **The default delegation configuration can be edited.** The host's native
  default preset is `standard` (dsh-base), which is not one of this package's
  profiles. The card used that id as its dropdown selection while the editor
  fell back to the bundled profile, so Save took the custom-profile branch and
  failed with `profileSaveFailed`. `normalizeProfileRoster` now only reports
  known ids, `resolveInitialSelection` validates both the current and wanted
  selections against the roster, and `profileSaveMode` requires the resolved
  profile to be the selected id. A roster reconciliation effect drops edits
  that belonged to a profile which disappeared.
- **Rejected settings writes are visible.** DSH 0.2.x resolves
  `ConfigForm.mutate()` with `false` on a rejected revision (0.1.5 resolved
  `undefined` on success); the bundled save path now treats only an explicit
  `false` as a conflict, catches transport errors, keeps the draft, and no
  longer reports "saved" for a write the host refused.
- **Version badge.** The settings card header shows `v0.8.1`; `T0` and the
  client-card test compare the literal with `package.json` so a release bump
  cannot leave the badge stale.
- **Verification.** 140/140 unit/integration tests on 0.2.0-rc.2 and
  0.2.1-rc.2; base, role-composition, council, cold-resume and real-role-row
  smokes on both lines; web-host smoke in normal and npm-global symlink modes
  on both lines, including bundled settings save and restart persistence.
  `T0` and the host-row audit pass.

## [0.8.0] — Council: multi-model seats and a tool-less synthesizer

omo-s Council arrives as a fixed three-seat roster plus one synthesis-only
agent. It is configuration-driven and off by default; a council is active only
when at least two seats are enabled.

- **Seats are read-only by construction.** `councillor-alpha/beta/gamma` run
  with a `read`/`glob`/`grep` allow list pinned in `ROLE_TABLE`; a user may
  narrow it but never add `bash`, writes, network access or delegation.
- **The synthesizer has no user switch.** `council` mounts only when two or
  more seats are enabled, and its `synthesisOnly` role always compiles to
  `tools.restrict({ allow: [] })`. A stale tool cannot turn it into a
  tool-bearing child.
- **Council Mode is a dynamic section.** `council-mode.js` injects the
  dispatch-and-synthesis procedure for the top-level agent only, and only while
  at least two seat tools plus the synthesizer tool are actually mounted.
- **Personas adapt omo-s 2.2.18** (`COUNCILLOR_PROMPT` / `COUNCIL_AGENT_PROMPT`)
  to DSH tools; the report shape (Council Response / Per-Councillor Details /
  Council Summary with a consensus level) is preserved.
- **Config surface.** The settings card gains a Council group; the synthesizer
  row has no enable switch; each seat carries an appended prompt
  (`advanced.roles.<role>.personaAppend`). Council roles reject `mcps`, because
  MCP tools are appended to the assembly outside `tools.restrict`.
- **Security and compatibility fixes in the same release.** A role disabled
  mid-session no longer skips its child composition (a stale tool used to be
  able to create an unrestricted child); role persona sections render with
  `interpolate: false`, so a user `{{variable}}` can no longer abort a
  strict-interpolation host turn (it is rejected at validation instead); named
  profiles now pass the profile id into `role-composition`, so seat filters and
  prompts apply under a custom profile; the card inherits missing roles from
  the shipped base, so upgrading cannot silently enable a role added by a
  release.
- **Verification.** New `test/council-config.test.mjs`,
  `test/council-security.test.mjs`, `test/council-mode.test.mjs`,
  `test/council-smoke.cjs` and `test/council-resume-smoke.cjs`; upstream parity
  tests are scoped to the six upstream roles. Base/web host smokes and the
  cold-resume smoke pass on 0.2.0-rc.2 and 0.2.1-rc.2.
- **Fail closed when a role tool is not intercepted.** If the host registers a
  role tool through a path the wrapper cannot patch, the row now refuses to
  mount instead of keeping an unlabelled tool; a child created by that tool
  would have no role id and would skip the read-only composition.
- **Default-path model warning.** The card warns when council seats inherit the
  session model (the shipped default), not only when explicit routes are
  identical; the README states the same trap.
- **Council Mode wording.** The orchestrator is told to let the seats read the
  code instead of pre-dispatching explorer lanes, and to present the synthesizer
  report verbatim (sections, consensus level and per-seat details intact).
- **Visible diagnostics.** A council that is configured active but unusable
  (missing seat or synthesizer tool, invalid config) is logged once per reason
  instead of looking identical to "not enabled".
- **More zero-model coverage.** `test/real-role-row-smoke.cjs` mounts the
  production role row, calls its tool, and asserts the wrapper label, the seat
  persona and the exact read/glob/grep ceiling; the suite is 138/138 and all
  six host smokes pass on both 0.2.0-rc.2 and 0.2.1-rc.2.

## [0.7.0] — DSH 0.2.1: role carrying moves into the child scope

DSH 0.2.1 removed `persona`/`toolFilter` from `dsh-tool-subagent`'s config and
rejects both at the top of `apply()`; a child's composition is an Agent Preset
now. This release moves role carrying into the preset's own runtime channel, so
one artifact serves 0.2.0 and 0.2.1 alike.

- **Single path.** `stockConfig()` no longer forwards `persona`/`toolFilter` on
  either host line. `role-composition.js` applies the same
  `systemPrompt.section('deployment:persona-prefix')` + `tools.restrict()` calls
  the host used to make for us, on the child's scope at `agent/created`.
- **One identity signal.** The role tool wrapper writes
  `"<roleId> · <description>"` before delegating; the host persists it in
  `subagent/descriptor.label` inside `setup()`, so `agent/created` resolves the
  role for a live child and a cold resume from the same read. The old persona
  marker stays as a fallback for children created by 0.6.x. The ALS-based
  association and the `subagents` service proxy are gone.
- **Per-role effort/temperature and per-role MCP keep working**:
  `subagent-roles.js` and `role-mcp.js` are unchanged; the label reader restores
  the role id they already consumed.
- **Wording follows the tool shape**: `run_in_background` exists only on the
  0.2.0 tool, so role descriptions and the orchestrator's background paragraph
  describe the behavior instead of naming a missing parameter. `backgroundMode:
  'continuable'` stays (0.2.0 needs it; 0.2.1 ignores it).
- **Admission**: prereleases are admitted per core (`0.2.0`, `0.2.1`), so
  `0.2.1-rc.2` is `ok` while `0.2.2-rc.1` still needs a new release.
  `engines.dsh` is unchanged.
- **Prompt text no longer carries `{{cwd}}`**: 0.2.1 interpolates prompt
  sections strictly and registers only `provider` and `model`, so the 0.5.3
  persona opener (`… Your working directory is {{cwd}}.`) aborted every turn
  with `unknown prompt variable "{{cwd}}"`. The host now supplies the working
  directory through its required `working-directory` context; the persona
  opener matches the 0.2.1 first-party one. A new
  `host-smoke` assertion renders the shipped persona through the host's own
  renderer, so this class of break cannot ship silently again.
- **Tests**: both host smokes run on 0.2.0 and 0.2.1; a new
  `test/role-composition-smoke.cjs` proves the runtime channel end to end
  (descriptor label, first prompt, child-only restriction, parent isolation).

## [0.6.3] — host-row ownership: restore web_fetch, stop copying host prose

The declarative port rebuilt the agent plane row by row, and one copied value
changed meaning in the process: a preset row is a *definition*, not a patch. On
0.1.x, `tool-web: { fetch: false }` was inert — the host plane's own `fetch:true`
row won and production ran with `web_fetch` (measured 18 → 2 `web_search` calls
per librarian research run). On 0.2.0 the same value became effective, so every
0.6.x preset session silently lost `web_fetch` in web mode.

- **`tool-web` declares `fetch: true`** again, restoring the effective 0.5.3
  behavior; `web_search` is unaffected.
- **`plan-mode` no longer ships a frozen copy of the host's prompt.** The mounted
  definition reads the current section from the installed `dsh-base` base patch
  (the host rewrote a sentence of it after 0.5.3); the shipped string remains
  only as the baseline for hosts whose base patch cannot be read.
- **New host-row audit** (`scripts/audit-host-rows.mjs`, run by T0 whenever a
  reference host is installed): every preset row sharing an id with the host's
  base bundle must match it unless listed with a reason; rows the host hands to
  the agent plane must be composed or listed as a deliberate absence; the
  inherited plan-mode text must stay byte-identical to the host's own parse.
  T0 also pins the two intent values, so the dead 0.5.3 declaration cannot come
  back unnoticed.
- **The web host smoke composes bundles like a real profile** (dsh-base, then
  dsh-web-app, then this package). The earlier shape wrote the base rows into
  the profile root, where they outranked every bundle patch — so dsh-web-app's
  `disabled: true` entries never landed and the plane split this preset depends
  on was not exercised. The smoke now asserts the host's `tool-web` row stays
  off and that the preset's row yields both `web_search` and `web_fetch`.

## [0.6.2] — plugin settings page on the DSH 0.2 desktop

- The configuration card registers into the settings shell's `settings.section`
  slot, the convention the DSH 0.2 desktop renders (its own General/Models pages
  and third-party cards such as dsh-better-sidebar use it). The former
  `plugins.item` registration is not rendered by that UI, so the card had no
  visible entry.
- Verified on an isolated DSH 0.2.0-rc.2 host with the plugin market installed:
  the settings navigation shows the 极简角色委派 page.
- The card opens expanded: on this host it is a settings page, so the content is visible
  on entry instead of behind an extra click. Primitive lookups tolerate host generations
  that rename or drop components (an unknown name renders nothing instead of crashing the
  section), and the model catalog is probed defensively because 0.2 provides no nested
  `remote.session` service.

## [0.6.1] — continuable tool-filter fix

Released as `0.6.1`; the contributor's `0.6.1-native.1/2/3` labels were pre-release iterations of
this same release. Independently reproduced on an isolated DSH 0.2.0-rc.2 host installed through
plain npm/CLI: preset roster and settings entry, `/omds` HTTP list/create/set-default plus restart
persistence, 101 tests, and both installed-host smokes.

Second review follow-up:
- Fix `/omds` route ownership: call the exported native connection registration method with the injected companion child as explicit owner, preserving the host authentication fence, RPC protocol and route cleanup. The former `rpc.handle` captured a provider context without `webServer` injection.
- Add focused transport lifecycle tests and opt-in full web-composition HTTP smoke; the former base-only smoke called profile endpoints directly and did not validate the transport layer.
- Give the unchanged preset/profile-registry plugins exported package subpaths and keep only the companion on the package-root entry. rc.2 client-module discovery rejects multiple path-based Loader sources for one `dsh.client` package during a full web restart; explicit non-client subpaths avoid duplicate client ownership without changing plugin implementations.
- Pin development-only `semver` and require its npm-acceptance cross-check on clean checkouts; remove remaining canonical-repository fork wording.

First PR review follow-up (same unreleased version):
- Admit the bounded DSH 0.2 compatibility line instead of pinning rc.2; only rc.2 is currently host-tested.
- Raise the runtime host floor to rc.2 with actionable guidance for older hosts before native registry access.
- Replace development-branch installation examples with pinned official release instructions, explicitly pending publication.
- Vendor byte-verified upstream baseline fixtures so tests work without Git history; preserve all historical archives.

- Fix unknown tool names surviving the background delegation path: rc.2 `startContinuable` carries the filter under `spec.request.toolFilter`, not on the top-level spec. Filter both direct and nested request shapes without mutating stock requests or removing valid restrictions.
- Correct the restrictable-tool lookup to the real rc.2 `tools.view(scope).restrictableNames` API. The former nonexistent `tools.restrictableNames()` call silently disabled filtering, and the test double incorrectly supplied it.
- Extend actual rc.2 stock-tool execution regressions (direct and injected scopes, foreground and background starts) to exercise unknown `skill` entries in both allow and deny lists, plus actual ToolRuntime view/restrict execution and empty-allow preservation. The original native.2 acceptance did not cover this nested filter path; its successful smoke tests were not live delegation acceptance.
- Verified 89/89 regressions with zero skipped. Isolated installed-ASAR smoke passes five explicit sentinels, including `NATIVE_TOOL_FILTER_START_PASS`, exercising the real installed ToolRuntime restriction API and scoped adapter request. This does not invoke a live provider.
- The user installed native.3, retested a Chinese todo-page task without delegation instructions, and accepted the desktop result as successful. This is user acceptance, not a full tool-trace audit or live MCP validation. The implementation checks did not modify desktop files.

## [0.6.1-native.2] — compatibility-only correction

Verified: 88/88 regression tests, zero skipped; installed rc.2 isolated-host smoke passes all four success sentinels. Independent final runtime review found no new confirmed blocking defect. No desktop installation was updated.

- Restore exact 0.5.3 orchestrator/role personas, plan-mode text and role descriptions instead of shortened rewrites.
- Restore upstream deepseek-v4-flash defaults, configuration merge behavior, orchestrator values, temperature/effort semantics and full-history result scanning.
- Preserve the original force-disabled observer rule; this is not a new restriction.
- Preserve 98 original developer scripts, examples, historical documents and custom-client source in the isolated `legacy/v0.5.3` archive with verified Git blob ids.
- Add immutable-baseline persona/config/tool-wording regression tests and raw-byte archive checks; expanded tests also cover named-profile conflicts, live reads and native settings priority.
- Correct desktop installation instructions: the desktop profile is managed only by its plugin manager, not CLI profile commands.
- Retract the unverified claim that the native settings schema automatically renders the old GUI. Restore the historical custom card via rc.2 configForms/slots and revision-fenced settings writes; restore `/omds` named-profile authoring with host ConfigEditor persistence and native default selection. Isolated installed-host validation passes create/save/conflict/live-read/isolation/default/reboot contracts; browser rendering is not claimed tested.
- Named records now use the active profile patch rather than copied directories. Uninstall stops their definition registration; legacy directories remain untouched and are not automatically imported. The persona-rewrite migration is a no-op for new declarative records, not a directory importer.
- Restore baseline MCP mode selection and first-assembly startup semantics: continuable only, a 20-second bounded first wait, failure-open, and refreshed first tool snapshot. The eight scoped lifecycle regressions pass; live remote MCP connectivity remains unverified.
- Protect archived source bytes from Windows line-ending conversion and test all 98 Git blob identities directly, without clean-filter normalization.
- Do not automatically update the user's installed desktop plugin. Earlier provider tests do not substitute for corrected-release acceptance; live MCP remains unverified.

## [0.6.1-native.1] — Henry-916 native fork

> Historical migration entry below: superseded claims about autogenerated UI and complete behavior preservation are corrected above. This migration changed more than required host compatibility.

> Branch: `feat/dsh-0.2-native`. **Tested target only: DSH 0.2.0-rc.2.**
> Install from `github:Henry-916/oh-my-dsh-slim#feat/dsh-0.2-native`, not upstream npm.
> A later installation or update requires a full DSH restart. No installation into the running
> user's desktop/profile was performed during this work. **Real-provider and live-MCP E2E have
> not been performed.**

### Added / restored

- Native configuration form autogenerated by DSH from the companion's volatile `Config` fields
  under the `oh-my-dsh-slim` namespace; edits persist in the active profile. This replaces the
  file-only user-facing configuration claim, without restoring the obsolete custom GUI card or
  `/omds` profile-authoring RPC.
- Validated, revision-checked legacy JSON import **only into an empty native user layer**.
  Existing native user settings are not overwritten. The source JSON is never modified, renamed,
  archived or deleted, including on successful import.
- Role-scoped MCP through the host's official `@deepseek-ai/dsh-mcp-client`, mounted in each
  selected role Agent context. Readiness failures are surfaced before its model step; native
  lifecycle disposal and role-scope isolation replace the old "declared but not mounted" limit.
  Agent-local MCP tools are exempt from inherited `toolFilter`: read-only built-in-tool policies
  do not make arbitrary configured MCP servers read-only. Added an explicit server/tool trust warning.
- Expanded unit/contract suites for settings, migration safety, role routing, request/result
  handling, lifecycle and MCP scope. Mocked provider/MCP behavior is not real-provider E2E.

### Changed / provenance

- Configuration precedence: explicit test/CI file, legacy profile snapshot, native plugin settings,
  legacy JSON fallback, then bundled defaults. No custom named native-profile creation is claimed.
- Host imports use official loader module resolution, packaged ASAR anchoring and host-owned module
  instances; stock composition rows resolve to absolute host URLs before native registration.
- E2E-AK-OI native-foundation changes incorporated by cherry-pick, with original attribution
  preserved. Lyrissonare's discovery workaround was studied as a reference, **not introduced as a
  dependency**. The upstream ninipa port and original alvinunreal persona attribution remain.
- Bilingual documentation now identifies this fork, branch installation and restart requirement;
  replaces stale MCP/file-only-settings claims; separates unit tests from packaged-host smoke and
  unperformed provider/MCP E2E.

### Validation scope

- Actual packaged **DSH 0.2.0-rc.2 no-network smoke passed** using the installed ASAR under
  Electron 44 / Node 24 and an isolated `DSH_HOME`. dsh-base, native preset registry, companion and
  full preset composition loaded; role roster and `registry.resolve` were healthy with no broken
  rows. No desktop user profile changes or LLM/provider/MCP network calls were made.
- This smoke is separate from repository unit/contract tests. It is not a live plugin installation,
  real-provider acceptance run, or remote MCP transport/tool verification. Those E2E checks remain
  outstanding; compatibility with other DSH versions is not asserted.

## Historical upstream releases

The entries below preserve upstream release history and its original reported results. They do
**not** establish validation for the Henry-916 native fork. In particular, old custom GUI,
file-only configuration, namespace removal and missing role-MCP statements describe those older
releases, not 0.6.1-native.1.

## [0.6.0] — 2026-09-30

> **Upstream reported target: DSH 0.2.0-rc.2** — upstream reported end-to-end verification;
> not independently repeated for this fork.
> **This release needs DSH ≥ 0.2.0-rc.2, and DSH 0.2.0 needs this release.** DSH 0.2.0 replaced
> directory agent presets with **declarative** ones, so 0.5.x installs there and then never appears,
> and 0.6.x cannot run on the 0.1.x lines at all. On DSH ≤ 0.1.5-rc.2 stay on 0.5.3; the 0.1.6–0.1.x
> line is supported by neither — 0.6.0 targets the *released* declarative seam.
> **Upgrading requires a DSH restart** (plugin code mounts once per host process).

### Changed

- **The preset is declarative — the directory preset is gone.** `cordis.patch.yml` (shipped at the
  repo root and inside `npm-package/`) now inserts two loader rows: `preset-oh-my-dsh-slim` →
  `preset/preset.js`, an `@deepseek-ai/dsh-agent-preset` row whose `config.plugins` **is** the whole
  agent plane (the six role tools, the orchestrator persona, the planning and compaction rows and
  the delegation group — 19 top-level rows), plus `omds-seeder` (`lib/index.js`) as the bundle's
  reporting companion. Nothing is seeded into `$DSH_HOME` any more, so there is nothing left to
  clean up on uninstall.
- **Install, update and uninstall are `dsh plugin`.** `dsh plugin --profile <name> add
  oh-my-dsh-slim` pnpm-installs the package into the profile and reconciles it into the profile's
  `dsh.profile.bundles` layer list, which is what makes the loader read this package's bundle
  patch. `engines.dsh` and the eight optional peer ranges are `"0.2.0-rc.2 || 0.2.0"`.
- **Configuration is file-based again.** DSH 0.2.0 removed the 0.1.x settings-namespace API, so the
  channels are `$OH_MY_DSH_SLIM_CONFIG` (tests/CI) → `profile.json` beside the mounted copy →
  `$DSH_HOME/oh-my-dsh-slim.json` → the bundled `defaults.json`. All four share one document shape
  and one merge rule (user values win key by key; arrays replace whole).
- **The default role models follow the 0.2.0 `deepseek-official` catalog**: `deepseek-v4-flash` →
  `deepseek-flash` for designer, fixer, explorer, librarian and observer; oracle keeps
  `deepseek-v4-pro`.
- **Per-role model parameters come from a standing listener.** `effort-by-role.js` is replaced by
  `preset/subagent-roles.js`: one `agent/request` listener covering all six roles. It identifies the
  role from the persona marker the child persists in its `subagent/descriptor` event (written before
  the child's first request), re-reads the configuration on **every** delegation, and validates a
  configured effort against the model's declared list through `llm.resolveModelInfo` — naming the
  role, the model and the fix, before the host would reject it at dispatch time.
- **`omds-seeder` reports instead of gating.** A thrown row now aborts the whole preset mount, so the
  row logs the host verdict (warning on `older` / `directory` / `legacy-preset-model`) instead of
  calling `assertHostCompatible()`.

### Fixed

- **Relative row names silently never started.** A row name resolves against the *declaring patch's*
  `baseUrl`, not the preset's directory, so all nine package-local rows — the five role rows behind
  `./roles.js` plus `./subagent-result.js`, `./subagent-roles.js`, `./early-close-context.js` and
  `./sandbox-strip.js` — audited as `never started` while the preset still reported itself mounted.
  Every package-local row now carries an absolute `file:` URL built from `import.meta.url`, and a
  test forbids relative row names outright.
- **`defaults.json` was read from the wrong directory.** `readDefaults()` joined the package root
  while the file ships in `preset/`, so every host without a user config file failed with
  `oh-my-dsh-slim: invalid JSON configuration at …/npm-package/defaults.json: ENOENT`.
- **The bundled role table was discarded whenever no user file existed.** `selectUserRoles()` read
  only `user.presets[<name>]` and ignored `defaults.presets[<name>]`, where the shipped table
  actually lives — leaving every role with nothing but the temperature/maxTokens floor: no provider,
  no model, no effort, no deny list. The three role layers now merge key by key, so a user file that
  overrides only `model` keeps the shipped `deny` list instead of erasing it.
- **Per-role `effort` never reached the host.** `resolveRole()` set `agentOptions.model`,
  `.provider` and `.maxTokens` but never `.reasoningEffort`, so every shipped effort value was dead
  configuration. It is now forwarded, and the host's own delegation preflight resolves it through
  `llm.resolveCallConfig`.
- **The role wrapper did not declare the services the host implementation reads.** It declared only
  `inject = ['loader']` while delegating straight into `@deepseek-ai/dsh-tool-subagent`, which reads
  `ctx.tools`, `ctx.subagents`, `ctx.systemPrompt` and `ctx.sessionProjections`; the mount threw
  `cannot get property "tools" without inject` and not one role tool registered. The wrapper now
  declares all five and reads `tools` through `ctx.get('tools')` with a `Reflect` fallback.
- **The role wrapper dropped `toolName`.** The stock plugin registers a tool named `config.toolName`,
  and the stock-shaped config the wrapper handed back omitted it — so every role row registered the
  default `subagent` tool instead of `subagent_oracle` / `subagent_designer` / …, and the role name
  never reached the orchestrator model. `toolName` is now forwarded.
- **The effort-mismatch error pointed at a card that no longer exists.** It told the user to open
  *Settings → Plugins → oh-my-dsh-slim*; it now names the configuration file that was actually read.

### Added

- `test/package.test.mjs` (`npm test`) — eight structural tests that need no DSH install: the two
  bundle patches agree row for row; the patch declares exactly one agent-preset row and it points at
  `preset/preset.js`; no preset row may name a relative path, and every package-local row resolves
  to an existing absolute `file:` URL under `npm-package/preset/` that is not YAML; the six role rows
  are found through the shared `roles.js` URL and their personas round-trip through
  `composeRolePersona` → `roleIdFromEvents`; the wrapper declares the five services and hands back a
  stock config that keeps `toolName` and leaks no `definition`; the bundled `defaults.json` reaches
  every role with no user file present; a *partial* user override keeps the shipped `provider`,
  `effort`, `deny` and `maxTokens`; and every role carries its shipped route into the host's
  `agentOptions`.
- `npm-package/preset/bridge.js` — the one way these rows reach the host's own module instances
  (`ctx.loader.internal.import` under the host's base URL), because a bare `@deepseek-ai/*` import
  from a preset row resolves a stale copy out of the user's global `node_modules`.
- `npm-package/package.json` gained a `prepare` step that copies the repository README and
  CHANGELOG into the published package. The docs keep a single source of truth (the repository root)
  while `npm publish` from `npm-package/` still ships a complete tarball; the generated copies are
  gitignored.

### Removed

- The entire directory-preset path: `agent.cordis.yml` and `preset.yml`, `preset/` at the repo root,
  `config-loader.js`, `settings-schema.js`, `oh-my-dsh-slim.schema.json`, `GUI-TEST-TASKS.md`,
  `examples/omo-probe-baseline/`, the whole `scripts/` probe and self-test kit, `npm-package/client/`
  (the GUI settings card), the duplicated `npm-package/preset/` copies of the docs, patch, manifest
  and LICENSE-adjacent files, and the 0.1.x modules that only made sense there: the tool-subagent
  fork `role-subagent.js` and `effort-by-role.js`.
- The 0.1.x host settings namespace, the GUI settings card, the `/omds` RPC routes and the
  multi-preset profile directories (`$DSH_HOME/.agent-presets/profile-<prefix>-<hash>/`). DSH 0.2.0
  has no seam for any of them: its preset registry neither scans directories nor accepts preset
  paths.
## [0.5.3] — 2026-09-28

> **Supported DSH: 0.1.2-rc.1 … 0.1.5-rc.2** — both host lines are verified end to end.
> **DSH 0.1.6 and newer are refused** (see below): 0.1.7 replaced directory agent presets with
> declarative ones, which this release does not implement yet.
> **Upgrading requires a DSH restart** (plugin code mounts once per host process).

### Changed

- **DSH 0.1.6 and newer are refused up front (ceiling added).** DSH 0.1.7 replaced directory agent
  presets with **declarative** ones declared by plugin bundles, and the host design explicitly
  rejected keeping both sources ("preset 不再有独立路径"). This preset line delivers a directory
  preset, so on such a host it would install cleanly and then never appear — a silent no-op. The
  host gate now carries a ceiling beside its floor — the whole 0.1.6 line is refused, prereleases
  included, since it was never verified: plugin rows refuse to mount, the seeder seeds nothing and
  leaves existing files untouched, and the reason plus the fix appears on the
  **oh-my-dsh-slim-compat** settings page. `engines.dsh` and the optional peer ranges were
  tightened to match. A release for the declarative preset model is in development; compatibility
  probing on a newer host can set `OMDS_ALLOW_NEW_HOST=1`.

### Fixed

- **A prerelease → release upgrade now re-seeds the bundled preset directory.** The seeder decided
  with its own `compareVersions` that parsed only major.minor.patch, so a marker left at `<v>-0` by
  a local transition package compared EQUAL to the released `<v>` and the "up to date" branch won.
  On 2026-09-18 that was cosmetic (the directory's code was byte-identical to the release; only its
  docs and version strings lagged), but an rc→final step that carries changes would have left the
  preset directory silently on the older plugin code while the package reported the new version.
  The decision now uses the prerelease-aware `compareSemver` the seeder already imports for the DSH
  floor, and `test-preset-seeder` covers the prerelease case.

## [0.5.2] — 2026-09-18

> **Supported DSH: 0.1.2-rc.1 … 0.1.5-rc.2** — both host lines are verified end to end
> (the 0.1.5 line re-verified on rc.2; no host-facing contract changed in this release).
> **Upgrading requires a DSH restart** (plugin code mounts once per host process).

### Fixed

- **A reasoning-effort level a model genuinely declares can now be saved.** The settings card
  derives the effort dropdown from the live model catalog, while the configuration paths
  validated the value against a fixed vocabulary (`none/off/low/medium/high/max`) — so a level
  outside that list (e.g. `xhigh`, which `intelalloc/gpt-5.6-sol` declares) was selectable in the
  GUI but rejected on save with `effort is invalid`, and on the bundled profile the host's
  settings schema rejected it the same way.

### Changed

- **Effort values are shape-checked, not vocabulary-checked.** Effort ids are adapter-owned and
  open-ended, so the writers now reject only malformed tokens; the question "does this model
  accept this level" moved to where it can actually be answered — `llm.resolveModel` at the first
  delegation, which fails with a readable error naming the model's declared levels and adapter
  default. Unavailable metadata (provider not imported, model unknown, host still starting) fails
  open and is re-checked later, so a configuration stays readable and writable offline and on
  another machine.

## [0.5.1] — 2026-09-10

> **Supported DSH: 0.1.2-rc.1 … 0.1.5-rc.1** — both host lines are verified end to end.
> **Upgrading requires a DSH restart** (plugin code mounts once per host process).

### Added

- **One-click migration for custom configurations on DSH 0.1.5.** DSH 0.1.3-alpha.2 renamed the
  persona configuration field (`text` → `prefix`). A configuration directory copied before that
  change carries the old field alone, and DSH 0.1.5 rejects the whole preset mount. The settings
  card now flags such a configuration and rewrites the row in place — the original
  `agent.cordis.yml` is kept as a backup beside it, and re-running the migration is a no-op.
- `scripts/run-real-models.mjs`: one-command real-model acceptance whose model is a flag
  (`--provider/--model/--effort`); `scripts/probe-omds-web.mjs`: web-mode transport probe;
  `scripts/test-omds-rpc.mjs`: transport unit test.

### Fixed

- **DSH 0.1.5: the preset could not mount at all.** The persona row now carries both the `text`
  and `prefix` keys, so one preset artifact serves the 0.1.2 and 0.1.5 host lines; previously
  every new 0.1.5 session failed its preset mount.
- **DSH 0.1.5: the settings card's configuration list is back.** The card's `/omds` channel was
  registered through an API that 0.1.5 resolves differently, so it silently never appeared — the
  card still rendered (with working model pickers) while reporting "Failed to read the
  configuration list" and disabling save.
- **Coded profile-API errors now reach the card as their real message** (name conflicts and
  stale-revision conflicts included) instead of an opaque envelope parse failure.

## [0.5.0] — 2026-09-04

> **Requires DSH 0.1.2-rc.1 or newer.** DSH changed substantially in 0.1.2; this release is
> **not compatible with older DSH versions** — on DSH 0.1.1 or below, stay on 0.4.0.
> **Upgrading requires a DSH restart** (plugin code mounts once per host process).

### Changed

- **Target DSH 0.1.2**: adapt to the removal of `registerContinuableSetup` (agent/created
  observer rework), retire the preset's own `web_fetch` layer and the `web-fetch-gate` plugin
  (the host ships `web_fetch` with SSRF protection since 0.1.2), and read the settings card's
  model list from the host's remote model catalog
- **Delegation discipline tightened from real-session observations** (multi-model GUI runs):
  delegation ownership rule (`self-first`/`delegate-first`, no overlapping re-work inside a
  running lane's scope), foreground runs only on explicit user request, end the turn with a
  brief status note after dispatching background lanes, treat interim reports as "not settled"
- **Delegation lifecycle driven by live host events**: the early-close ledger is updated
  synchronously from `agent/inbox/inserted` (host vocabulary `agent-message` relay vs
  `subagent-settled` notice) with settled-child tombstones; the render scan remains only for
  cold recovery
- **Orchestrator persona aligned with oh-my-opencode-slim 2.2.18**: adds Todo continuity,
  Scope check before writing (compare running-lane scopes before dispatching writers or editing
  locally; interrupt is not rollback; a cancelled generation does not cancel required
  validation), a Delegation contract (every delegation names a validation owner and scope),
  a Verify step (reconcile all writer lanes before final validation; reuse still-valid
  evidence), and a Communication section (clarity over assumptions, concise execution,
  no flattery, honest pushback)
- **"Decision point" reminder rewritten**: after dispatching, end the turn with a brief status
  note; keep the turn only to dispatch further independent lanes — never redo the delegated
  scope
- **`run_in_background` parameter schema aligned with the strict foreground rule**: the host
  stock wording ("Set false when your next action depends on it") intermittently pulled models
  into foreground runs against the discipline; the schema now repeats the strict rule and is
  guarded by unit tests. Note: plugin code changes require a **DSH restart** to take effect
- **Effort dropdown scoped to the selected model's declared reasoning efforts** (from the host
  model catalog): unsupported levels are hidden, explicit mismatches warn inline and block save
  (the DeepSeek adapter accepts `off/low/high/max`; `medium` is rejected upstream)
- **GUI-TEST-TASKS.md rewritten as a user-facing self-test list** (T1–T7: routing, scheduling
  and integration scenarios with prompts and expected behavior; T3 uses the bundled
  `examples/omo-probe-baseline`)

### Added

- **Old-host compatibility guards** (0.5.0-14): the npm package declares `engines.dsh` and
  optional lockstep `peerDependencies` on every touched `@deepseek-ai/dsh-*` package (the
  marketplace and dsh-market render these as the plugin's DSH requirement and can filter
  mismatches); the seeder detects the running DSH version and, below the floor, stays fully
  inert — it never touches an existing preset directory, keeps the settings channel alive, and
  registers a compatibility notice page under Settings → Plugins; the preset plugins fail fast
  with a readable error instead of mounting half-working on old hosts
- **Host-contract probe battery** (`scripts/run-host-probes.mjs`): 8 probes / 9 phases against
  a real DSH 0.1.2 host with the real preset mounted — zero model calls, no credentials;
  the standing smoke after every DSH upgrade (see `scripts/TEST-INVENTORY.md` for the pinned
  host facts)
- New unit suites: settings schema, sandbox-strip helpers, early-close ledger state machine,
  preset seeder state machine, `/omds` profile RPC endpoints, and the settings-card client
  bundle (including the per-model effort regression)

## [0.4.0] — 2026-09-02

### Added

- **Multiple named configurations (multi-preset)**. The settings card's top
  row is now a **Delegation configuration** dropdown managing named
  configurations; each configuration is a real native agent preset created
  through the seeder's `/omds` profile RPCs (`profile-list` /
  `profile-create` / `profile-save` / `profile-set-default`):
  - "＋ New configuration" edits an in-place draft copied from the
    configuration being edited; nothing is persisted until **Save**, which
    asks for a display name only (the internal id is derived from the name and
    never changes).
  - A saved configuration materializes as
    `$DSH_HOME/.agent-presets/profile-<prefix>-<hash>/` (whole-directory copy
    of the bundled preset) plus its own `profile.json` snapshot, so
    configurations are isolated from each other and from the bundled one; the
    per-preset snapshot is the sole config source for that preset (verified by
    unit tests and a real-host standing-mount smoke with two profiles).
  - **Set as default for new sessions** writes DSH's native agent-presets
    default setting — the same write the Agent preset picker performs, so the
    card and the picker always agree. Only new sessions are affected.
  - Bundle: the bundled profile (`极简角色委派`) keeps its settings-namespace
    channel unchanged; custom profiles never read the global channels.
  - Failure safety: a profile creation that fails validation or writing rolls
    the copied directory back (no half-authored roster entries); saves carry
    an `expectedRevision` fence so two concurrent writers cannot silently
    overwrite each other.
- **Profile RPC endpoints unit-tested end to end**
  (`scripts/test-profile-rpc.mjs`: list/create/save/rename/set-default, plus
  every failure path) and the card helpers/extensions covered by the client
  card test (roster normalization, name validation, snapshot serialization,
  RPC adapter, sentinel dropdown).

### Fixed

- **A profile created FROM another profile silently inherited the bundled
  defaults except the edited field.** The create flow serialized the draft
  against the *source profile's* effective values, so every field it inherited
  was dropped as "no difference"; the new profile then resolved against the
  bundled defaults (its actual base) and showed only the one edited field
  (reported on the GUI as "saved flash-fixer, got default content"). The
  create snapshot now serializes against the new profile's own base
  (`bundled defaults ⊕ {}`), fixing the snapshot to the full copied
  configuration. A regression test asserts the old baseline drops inherited
  fields (it fails against the old code).
- **Settings card opened on the bundled profile instead of the new-session
  default.** The dropdown now opens on the new-session default once the roster
  is loaded, never overriding a manual selection, and falls back to the
  bundled profile when the roster is unavailable.
- **The bundled profile had no "Set as default for new sessions" entry** (the
  action was shown only for non-default custom profiles), making it impossible
  to switch the default back; the action now appears for every non-default
  profile (including the bundled one) but never for the new-config draft.
- **Redundant selected-name badge** beside the dropdown removed (the dropdown
  already shows the selection, including the "new-session default" marker).

## [0.3.5] — 2026-09-01

### Fixed

- **Preset could hang at load when zsh is installed (`zsh -lic "npm root -g"`
  probe)**. All five preset plugins resolve the host DSH install by probing
  `npm root -g`, falling back to `zsh -lic "npm root -g"`. A login+interactive
  zsh sources the user's shell config and can hang (reported on Linux,
  zsh 5.5.1-6.el8.2: the 极简角色委派 preset mode became unusable while
  standard mode kept working — these probes only run inside the preset
  plugins). `execSync` had no timeout, so a hanging zsh blocked the plugin
  mount indefinitely. Fix: every probe is now bounded (2 s timeout, child
  killed on expiry), silent on stderr (the `/bin/sh: zsh: 未找到命令` noise
  when zsh is absent is gone), and the zsh fallback only runs when plain
  `npm root -g` fails (first success wins). The same hardening applies to the
  `command -v dsh` probe and the shipped diagnostic scripts. Verified:
  timeout kills a hung child (ETIMEDOUT at ~2 s), T0 gained a static guard
  (bounded probes enforced for all five plugins), full unit battery green.


## [0.3.4] — 2026-09-01

### Added

- **`effort: "none"` — per-role opt-out of the `reasoningEffort` parameter**
  (settings card + schema + runtime). Local LLMs (e.g. Llama/Qwen served
  without a reasoning-effort field) reject `reasoningEffort` and break
  delegation (reported as issue #2). Previously every role shipped a default
  effort and the preset always injected it. `none` means "do not send
  `reasoningEffort` at all" — deliberately distinct from `off`, which still
  sends `reasoningEffort: "off"` (explicitly disabling reasoning on models
  that support the parameter). The GUI effort select gained a `none` option
  (first item) with an inline explanation; the settings schema, the editor
  schema (`oh-my-dsh-slim.schema.json`) and the runtime injector
  (`effort-by-role.js`) all accept it; `temperature` injection is unaffected.
  Defaults are unchanged (`high`), so existing configurations behave
  identically. Verified: runtime injection test (`none` omits
  `reasoningEffort`, keeps role temperature), settings-schema acceptance,
  GUI write-plan tests (set / no-op / reset), and production GUI acceptance.
- **Fixer card description updated**: "定向修复" → "代码实现、修复与重构" /
  "Targeted fixes" → "Code implementation, fixes, and refactoring" — the role
  covers bounded implementation, bug fixes and refactoring, not only fixes.

### Changed

- Settings card wording: "思考档" → "思考强度" (reasoning effort) in zh, en
  and the effective-effect hint; the card no longer shows a placeholder
  option labelled "思考档" in the effort select (the select now always shows
  a real value, `none` included).
- Docs: effort vocabulary (incl. `none`) documented in the public/npm
  READMEs; zh public README gained the missing "early close" known-limit
  entry (parity with en).


## [0.3.3] — 2026-08-31

### Changed

- **`early-close-context` three-state ledger — reported ≠ finished**.
  Real-project usage exposed a boundary: the orchestrator treated a child's
  **report** ("Background subagent X reported:") as its completion and
  announced "the subagent is done" before the finish notice arrived (up to
  tens of seconds early). The host's own vocabulary separates the two:
  `subagent-report` (a relayed content message that neither concludes the
  child's turn nor changes its Activation lifetime — the child may keep
  working and report again) vs `subagent-settled` (the unconditional finish
  notice every established child eventually gets, covering completion,
  failure, cancellation and token-ceiling paths alike).
  The plugin now tracks three states — `running` → `reported` → `settled` —
  driven by an incremental scan of the parent session's inbox-splice events
  keyed on the message `source.kind` (authoritative, no text matching):
  - the injected system-prompt block renders reported children distinctly
    ("已回报内容，等待正式完成通知（reported ≠ 完成）") and warns against
    collectively summarizing multiple subagents;
  - the delegation Decision-point reminder now states that a report may
    arrive before the finish notice, and only the finish notice settles the
    child;
  - the persona clause gains "a report is not completion" + per-subagent
    status reporting;
  - the `listChildren` refresh stays as the settle fallback, so a lost
    finish notice can never pin the ledger.
  Verified: unit tests extended to 20 cases (delivery classification /
  extraction / three-state transitions / distinct rendering) — all green;
  headless run confirms `report` and `settled` deliveries are recognized by
  `source.kind` and the ledger clears on settle. Production GUI (real
  project, after restart): the delegation turn now says "已提交报告，但还
  没有正式结束；我会把它视为仍在运行" and defers network work until the
  finish notice ("已正式结束"), in direct contrast to the pre-0.3.3
  early-close behaviour; a multi-report session (report ×2 → integrate →
  finish → confirm) also behaves correctly.


## [0.3.2] — 2026-08-31

### Added

- **`early-close-context` preset plugin — first-phase mitigation for the
  "orchestrator closes early" failure**: a main model can emit a final
  conclusion while a background subagent it delegated is still running
  (claiming "done" without integrating the child's result). DSH offers no
  mechanism-level wait barrier (turn-based loop; mechanism research in the
  repo's HANDOFF §5), so the plugin supplies the model with FACTS instead:
  1. a live **"currently running background subagents" block** injected into
     the system prompt on every assembly (same dynamic `systemPrompt.context`
     mechanism as the host's `sandbox:policy`), fed by a light ledger of
     delegated children (`ctx.subagents.listChildren`, lazy refresh — async
     refresh, sync render, at most one turn of staleness);
  2. a **`Decision point` reminder** attached to every successful delegation
     tool result ("do not output a final conclusion until you receive its
     settle notice").
  Plus a persona clause: never claim completion while a delegated subagent is
  unsettled.
  Verified headless (intelalloc gpt-5.6-luna: induced-scenario control 3/3
  claimed-done vs fixed 3/3 honest "still running / waiting for the settle
  notice"; natural scenario 2/3 claimed-done vs 2/2 honest; fast-subagent
  delivery → wake-up → integration intact; parallel multi-subagent boundary
  fixed) and on the production GUI (gpt-5.6-sol/medium: the delegation turn
  now says "still running; cannot output a final conclusion yet" and waits
  for the settle notice instead of closing early).
  Known boundary: the model may still end its turn while the child runs
  (turn-based constraint — no force-wait), but it no longer misreports
  completion; the settle notice wakes it to integrate the result.


## [0.3.1] — 2026-08-29

### Added

- **`sandbox-strip` top-level handling**: the plugin now also strips DOOMED
  escalation shapes (empty justification, single-field pairs, non-widening
  modes — judged with the host's WIDER_MODES table) from top-level tool calls
  in this preset's own sessions. Legitimate escalation requests (strictly
  wider mode + non-empty justification) are kept and still prompt for
  approval. Non-preset sessions never load the plugin (unchanged behavior).
  Verified headless with gpt-5.6-luna (natural injection stripped + note),
  a legitimate-escalation control (kept, approval path intact) and a stock
  preset control (zero stripping).

## [0.3.0] — 2026-08-28

### Added

- **`sandbox-strip` preset plugin — workaround for stray sandbox escalation
  fields on delegated children**: DSH fixes a delegated child's file policy and
  approval state at startup, but the `bash`/`edit`/`write` tool schemas still
  expose optional `sandbox_permissions` / `justification` fields. Some models
  fill them unprompted, producing `invalid justification` /
  `not strictly wider` parameter-validation errors. The plugin removes the two
  fields from role-subagent child tool calls at the `tools/pre-execute`
  waterfall and appends a `[sandbox: stripped ...]` note to the tool result
  (visible to the model, diagnosable in logs). Top-level sessions are
  untouched. Scope guard: `agent.options.dshRoleId` (role-subagent-spawned
  children only); if a future DSH version lets children escalate, revisit the
  guard. This is a preset-level workaround — the real fix is upstream (DSH
  should not expose escalation fields to children with a fixed permission
  scope). A persona-level wording of the same rule was first shipped and then
  removed: headless testing showed gpt-5.6-luna ignores the instruction
  (14/14 calls still carried the fields), so the rule no longer pollutes role
  personas; T0 keeps the strip plugin's presence and logic assertions instead.

## [0.2.1] — 2026-08-27

### Added

- **`web_fetch` GUI toggle** (`webFetch` setting on the settings namespace) with
  the accompanying `web-fetch-gate` preset plugin: when enabled and a fetch
  provider is registered, the real `web_fetch` tool mounts for preset sessions
  via the host's own `applyWebFetchTool`; when no provider is detected the
  toggle is disabled with an install hint (README "Advanced configuration").
  The seeder's read-only `/omds` RPC endpoint reports provider status to the
  card. Takes effect after restarting DSH (gate evaluates once when the preset
  composition mounts; role-model/effort/temperature settings remain
  apply-immediately). Provider stays a host-level opt-in (SSRF primitive — see
  README).
- Settings card UX: header re-aligned with built-in cards (two-line layout,
  15px title, chevron on the right); save/reset actions moved to the top of the
  expanded card (persistent, dirty state shows an unsaved note and enables
  Save); new description text.

### Fixed

- **Empty `tools` from the settings namespace no longer hides every inherited
  tool from subagents.** The host settings service resolves user documents
  through schemastery, whose omitted array fields default to `[]`; the
  resolved snapshot therefore carried `tools: []` for any role whose user
  layer omitted it, and role-subagent turned that into `allow: []` — DSH's
  `tools.restrict()` treats an existing allow list as exhaustive, so delegated
  children lost every inherited tool (only self-registered report/MCP
  survived) and surfaced `unknown tool` errors for prompted-but-absent tools.
  config-loader now normalizes empty `tools` back to unset (empty allow list =
  not configured = deny-only). Regression test locked in
  `scripts/test-config-loader.mjs`.
- **Preset-scope plugins could not read the settings namespace.** Standing mounts
  resolve a settings instance whose `get(ns)` sees no namespace (registrations
  live on the host plane), so config-loader silently fell back to the legacy
  JSON channel — GUI-card overrides (models, effort) never reached delegated
  roles. config-loader now backstops with the raw published settings document
  (`settings.document[ns]`, schema-validated at write time; the default-merge
  stays idempotent). Locked by a regression test.
- **Provider status RPC envelope unwrap.** The client-side `rpc.call()` returns
  the already-unwrapped `RpcResult`, not the transport envelope; the card
  previously read `response.result`, always landing in "unknown" state.
  Unwrap is now `response.ok === true ? response.value : undefined`.

## [0.2.0] — 2026-08-26

### Added

- Host settings namespace `oh-my-dsh-slim` as the primary configuration channel
  (hot-updated; a legacy `oh-my-dsh-slim.json` is imported once into the
  namespace and archived automatically). Channel priority: `OH_MY_DSH_SLIM_CONFIG`
  test file > settings namespace > legacy JSON fallback.
- GUI configuration card under **Settings → Plugins → Plugin configuration**
  (ships with the npm package): per-role enable toggles, per-role model
  selection from the same catalog as the composer's model picker, reasoning
  effort, advanced maxTokens/temperature behind a warning sub-section, and
  reset-to-defaults (user layer only — hand-edited keys such as `mcpServers`
  are preserved).
- `settings-schema.js`: the schemastery schema is generated from defaults.json
  at runtime (role ids / effort levels / tool names keep one source of truth).

### Changed

- Effort and temperature apply to the current session immediately; model,
  token budget and role toggles apply to new sessions (running sessions stay
  locked at creation-time composition, unchanged).
- The seeder registers the namespace with the shipped defaults as the BASE
  layer: fields written back equal to the default are unset (inherit), so the
  user section only ever carries genuine overrides.

### Fixed

- Preset plugin mounts fail loud on hosts where an undeclared service is
  accessed (`inject: ['settings']` declared on role plugins).
- The npm packaging no longer embeds the repository's own `npm-package/`
  subfolder inside `preset/`.

## [0.1.1] — 2026-08-24

### Added

- npm package (`oh-my-dsh-slim`) with a preset seeder: installing via
  `dsh plugin --profile web add oh-my-dsh-slim` (or the plugin marketplace)
  materializes the full preset into `$DSH_HOME/.agent-presets/oh-my-dsh-slim`
  automatically, with timestamped backups on upgrade
- Runtime model validation: at delegation time the configured model id is
  checked against the providers imported in **Settings → Models**; unknown
  models fail loud listing every imported model and the vision-capable subset
- `enabled` flag per role (soft-disable): roles can be turned off from the user
  JSON without deleting any code; disabled roles mount nothing and their
  routing blurb disappears from the system prompt
- `examples/omo-probe-baseline` — baseline project used by the T3 acceptance task
- Upgrade probes: `probe-capabilities` (model-modality overview) and
  `probe-session-query` (composition boot + per-role filter validation), both
  zero-cost, intended as a pre-GUI checklist after every DSH upgrade

### Fixed

- Compatibility with DSH 0.1.1-rc.2: `tools.restrict()` now rejects unknown
  filter names, so role filters are fitted against the live registry at
  delegation time (previously shipped deny lists could break every child spawn)
- Cold-resumed subagents keep their role temperature/effort (previously
  classified as top-level and reset to defaults)

### Changed

- observer role is reserved but force-disabled in this release (pasted images
  cannot reach subagents yet — see README "Known limits")
- Documentation: bilingual README (English default, 简体中文), CLI install
  caveat for custom-home deployments, marketplace install instructions

## [0.1.0] — 2026-08-22

### Added

- Initial public release: orchestrator + 5 specialist roles
  (oracle/designer/fixer/explorer/librarian), background-first continuable
  delegation with settlement notices, `subagent_result` read-only retrieval,
  librarian-scoped context7/gh_grep MCP, deny-only tool permissions,
  JSON-driven configuration with schema
