// Opt-in role-model selection smoke: boot a real host and prove that
// `subagent-roles` resolves the live role route/effort through
// `agent.model.select()` BEFORE a step captures its fixed selection.
//
// Issue #18: DSH 0.2.2+/0.3 fix the step's selection in preStep and reject any
// provider/model/effort change proposed later in the `agent/request` waterfall.
// The smoke runs the real host validation (no interception) with a fake
// adapter, so a stale request-hook patch fails here exactly as it failed for
// the reporter.
//
// Covers both paths:
//   1. a new delegated child whose spawn options predate a live config change
//      (new child must already run on the configured effort);
//   2. a running child whose config changes while a tool executes (its NEXT
//      step must select the new effort through the tool post-execute hook).
//
// Usage:
//   DSH_HOST_ANCHOR=<installed host bin.js> node --expose-internals test/selection-sync-smoke.cjs
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const assert = require('node:assert/strict');
const { createRequire } = require('node:module');
const { pathToFileURL } = require('node:url');
const { randomUUID } = require('node:crypto');
const { hostShapes, assignAgentOptions } = require('./host-shape.cjs');

const anchor = process.env.DSH_HOST_ANCHOR;
if (!anchor || !path.isAbsolute(anchor)) throw new Error('Set DSH_HOST_ANCHOR to an absolute installed DSH host JS entry');
const requireHost = createRequire(anchor);
const { activationSpec } = hostShapes(requireHost);
const temporary = fs.mkdtempSync(path.join(os.tmpdir(), 'omds-selection-sync-'));
process.env.DSH_HOME = temporary;
delete process.env.DSH_PROFILE;
process.argv[1] = anchor;
const hostImport = (name) => import(pathToFileURL(requireHost.resolve(name)).href);
const packageDir = path.resolve(__dirname, '../npm-package');
const log = (...args) => console.log('[selection-sync-smoke]', ...args);

(async () => {
  let ctx;
  try {
    const yaml = requireHost('js-yaml');
    const { boot } = await hostImport('@deepseek-ai/dsh-app-boot');
    const { LlmAdapter, createUserMessage } = await hostImport('@deepseek-ai/dsh-llm');
    const baseDir = path.dirname(requireHost.resolve('@deepseek-ai/dsh-base/package.json'));
    const JsExpr = new yaml.Type('tag:yaml.org,2002:js', { kind: 'scalar', construct: (data) => ({ __jsExpr: data }) });
    const rows = yaml.load(fs.readFileSync(path.join(baseDir, 'cordis.patch.yml'), 'utf8'), { schema: yaml.JSON_SCHEMA.extend(JsExpr) }).flatMap((p) => p.insert ?? []);
    for (const row of rows) if (['session-title-llm', 'session-query-sqlite', 'hmr'].includes(row.id)) row.disabled = true;
    const configPath = path.join(temporary, 'smoke.yml');
    fs.writeFileSync(configPath, yaml.dump(rows));
    fs.writeFileSync(path.join(temporary, 'package.json'), JSON.stringify({ name: 'omds-selection-sync-smoke', private: true }));
    const smokeHome = path.join(temporary, 'home'); fs.mkdirSync(smokeHome);
    const profileContext = { home: smokeHome, dir: temporary, patchPath: path.join(temporary, 'cordis.patch.yml'), installAnchor: anchor, name: 'omds-selection-sync-smoke', startedBundles: [], bundles: [], overlays: [], overlayPaths: [] };
    ctx = await boot('omds-selection-sync-smoke', configPath, [], (root) => { root.provide('profileContext', profileContext); }, pathToFileURL(anchor).href);
    log('booted');

    const roleConfigPath = path.join(temporary, 'roles.json');
    const writeRoles = (provider, model, effort) => fs.writeFileSync(roleConfigPath, JSON.stringify({
      roles: { oracle: { provider, model, effort, temperature: 0.1 } },
    }));
    writeRoles('fake', 'route-a', 'max');
    process.env.OH_MY_DSH_SLIM_CONFIG = roleConfigPath;
    let toolCalls = 0;
    let changedDuringTool = false;
    const modelInfo = (provider, model) => ({
      provider, id: model, name: model,
      reasoning: { efforts: [{ id: 'none', name: 'None' }, { id: 'high', name: 'High' }, { id: 'max', name: 'Max' }], defaultEffort: 'high' },
      context: { contextWindow: 200000 },
      defaultMaxTokens: 4096,
    });

    class PlainAdapter extends LlmAdapter {
      async *stream() {}
      async resolveModel(provider, model) { return modelInfo(provider, model); }
    }
    class ToolAdapter extends LlmAdapter {
      async *stream(options) {
        toolCalls++;
        log('tool-adapter stream call', toolCalls, 'effort=', options?.reasoningEffort ?? options?.config?.reasoningEffort);
        if (toolCalls === 1) {
          const args = JSON.stringify({ file_path: path.join(process.cwd(), 'package.json'), limit: 2 });
          yield { type: 'block-start', index: 0, blockType: 'tool-call' };
          yield { type: 'tool-call-delta', index: 0, id: 'call-1', name: 'read', argumentsDelta: args };
          yield { type: 'block-end', index: 0, block: { type: 'tool-call', id: 'call-1', name: 'read', arguments: args } };
          yield { type: 'finish', reason: 'tool-calls' };
        }
      }
      async resolveModel(provider, model) { return modelInfo(provider, model); }
    }

    const subagentRoles = await import(pathToFileURL(path.join(packageDir, 'preset/subagent-roles.js')).href);
    const rowCtx = {
      get: (key) => ctx.get(key),
      effect: (factory) => ctx.effect(factory),
      on: (...args) => ctx.on(...args),
      logger: ctx.logger,
    };
    subagentRoles.apply(rowCtx, {});

    const logs = new Map();
    const waiters = new Map();
    ctx.on('session/event', (session, event) => {
      const list = logs.get(session.id) ?? [];
      list.push(event);
      logs.set(session.id, list);
      for (const check of [...(waiters.get(session.id) ?? [])]) {
        if (check.event === event.type) {
          waiters.set(session.id, (waiters.get(session.id) ?? []).filter((entry) => entry !== check));
          check.resolve(event);
        }
      }
    });
    const waitFor = (sessionId, eventType, label) => new Promise((resolve, reject) => {
      const list = logs.get(sessionId) ?? [];
      const present = list.find((event) => event.type === eventType);
      if (present !== undefined) return resolve(present);
      const check = { event: eventType, resolve };
      waiters.set(sessionId, [...(waiters.get(sessionId) ?? []), check]);
      setTimeout(() => reject(new Error('timed out waiting for ' + label)), 10000);
    });
    const headersOf = (sessionId) => (logs.get(sessionId) ?? [])
      .filter((event) => event.type === 'request/header')
      .map((event) => event.data.header.config);

    await new Promise((resolve, reject) => {
      ctx.inject(['llm', 'agents', 'subagents', 'systemPrompt'], async (c) => {
        try {
          c.llm.registerAdapter(['fake', 'fake3'], new PlainAdapter());
          c.llm.registerAdapter(['fake2'], new ToolAdapter());
          const parent = (await c.agents.create({
            sessionId: 'selection-sync-root-' + randomUUID(),
            meta: { cwd: process.cwd(), parentSession: 'selection-sync-root' },
            agentOptions: { provider: 'fake', model: 'route-a', maxTokens: 4096 },
          })).agent;

          // Phase 1: fresh delegation while the configured effort is "max".
          // The parent/spawn options carry no effort; the live config does.
          const activation = await c.subagents.startActivation(activationSpec({
            provider: 'spawn',
            label: 'oracle · selection sync',
            request: { prompt: [{ type: 'text', text: 'phase one' }], parent, maxDepth: 1 },
            signal: new AbortController().signal,
            delivery: 'parent',
          }));
          const freshId = activation.childId;
          const freshEnd = await waitFor(freshId, 'turn/end', 'fresh child turn end');
          assert.notEqual(freshEnd.data.reason.kind, 'error', JSON.stringify(freshEnd.data.reason));
          const freshHeader = headersOf(freshId)[0];
          assert.equal(freshHeader?.provider, 'fake');
          assert.equal(freshHeader?.model, 'route-a');
          assert.equal(freshHeader?.reasoningEffort, 'max', 'a new child runs on the configured effort from its first step');

          // Phase 2 (issue #18 follow-up): a pinned provider/model saved after
          // the process started, with a fresh child whose spawn options still
          // name the old inherited route.
          writeRoles('fake3', 'route-pinned', 'high');
          const pinnedId = randomUUID();
          const { agent: pinned } = await c.agents.create({
            sessionId: pinnedId,
            parentAgent: parent,
            meta: { cwd: process.cwd(), origin: 'subagent', parentSession: parent.id, delegationDepth: 1 },
            agentOptions: { provider: 'fake', model: 'route-a', maxTokens: 4096 },
            setup(childCtx, agent) {
              agent.session.append('subagent/descriptor', { mode: 'continuable', provider: 'spawn', label: 'oracle · selection sync' });
            },
          });
          assignAgentOptions(pinned, { provider: 'fake', model: 'route-a', maxTokens: 4096 });
          pinned.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'pinned route' }] }));
          await pinned.whenIdle();
          const pinnedEnds = (logs.get(pinnedId) ?? []).filter((event) => event.type === 'turn/end');
          assert.ok(pinnedEnds.length > 0, 'the pinned child ended a turn');
          assert.notEqual(pinnedEnds.at(-1).data.reason.kind, 'error', JSON.stringify(pinnedEnds.at(-1).data.reason));
          const pinnedHeader = headersOf(pinnedId)[0];
          assert.equal(pinnedHeader?.provider, 'fake3', 'a pinned route saved after mount is selected before the first request');
          assert.equal(pinnedHeader?.model, 'route-pinned');
          assert.equal(pinnedHeader?.reasoningEffort, 'high');

          // Phase 3: running child, provider/model/effort change while a tool
          // executes: the next step must select the new route before preStep.
          writeRoles('fake2', 'route-b', 'high');
          toolCalls = 0;
          changedDuringTool = false;
          const liveId = randomUUID();
          const { agent: live } = await c.agents.create({
            sessionId: liveId,
            parentAgent: parent,
            meta: { cwd: process.cwd(), origin: 'subagent', parentSession: parent.id, delegationDepth: 1 },
            agentOptions: { provider: 'fake2', model: 'route-b', maxTokens: 4096 },
            setup(childCtx, agent) {
              agent.session.append('subagent/descriptor', { mode: 'continuable', provider: 'spawn', label: 'oracle · selection sync' });
            },
          });
          assignAgentOptions(live, { provider: 'fake2', model: 'route-b', maxTokens: 4096 });
          ctx.on('tools/pre-execute', async (exec, next) => {
            if (exec?.name === 'read' && !changedDuringTool) {
              changedDuringTool = true;
              writeRoles('fake3', 'route-c', 'max');
            }
            return next();
          }, { global: true });
          live.followup(createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text: 'phase two' }] }));
          await live.whenIdle();
          const liveEvents = logs.get(liveId) ?? [];
          const liveEnds = liveEvents.filter((event) => event.type === 'turn/end');
          assert.ok(liveEnds.length > 0, 'the live child ended a turn');
          assert.notEqual(liveEnds.at(-1).data.reason.kind, 'error', JSON.stringify(liveEnds.at(-1).data.reason));
          const liveHeaders = headersOf(liveId);
          assert.deepEqual(liveHeaders.map((header) => [header.provider, header.model, header.reasoningEffort]), [
            ['fake2', 'route-b', 'high'],
            ['fake3', 'route-c', 'max'],
          ], 'the next step after the in-flight change selects the new route and effort before its request');

          log('SELECTION_SYNC_SMOKE_PASS', JSON.stringify({
            fresh: [freshHeader?.provider, freshHeader?.model, freshHeader?.reasoningEffort],
            pinned: [pinnedHeader?.provider, pinnedHeader?.model, pinnedHeader?.reasoningEffort],
            live: liveHeaders.map((header) => [header.provider, header.model, header.reasoningEffort]),
          }));
          resolve();
        } catch (error) {
          reject(error);
        }
      });
    });
  } catch (error) {
    console.error('[selection-sync-smoke] FAILED', error);
    process.exitCode = 1;
  } finally {
    setTimeout(async () => {
      if (ctx) await ctx.fiber.dispose().catch(() => {});
      fs.rmSync(temporary, { recursive: true, force: true });
      process.exit(process.exitCode ?? 0);
    }, 6000);
  }
})().catch((error) => { console.error(error); process.exit(1); });
