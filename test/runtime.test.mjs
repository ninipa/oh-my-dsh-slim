import assert from 'node:assert/strict';
import test from 'node:test';
import { existsSync, readFileSync } from 'node:fs';
import { resolve, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';
import { hostImport } from '../npm-package/preset/bridge.js';
import { compareSemver } from '../npm-package/lib/host-version.js';
import { patchedContext, roleIdForAgent, stockConfig, fitFilterToKnown } from '../npm-package/preset/roles.js';
import { apply as applyRoleRequests } from '../npm-package/preset/subagent-roles.js';
import { apply as applyEarlyClose } from '../npm-package/preset/early-close-context.js';

const childId = '11111111-2222-3333-4444-555555555555';
const parentId = 'parent';
const tick = () => new Promise(resolve => setImmediate(resolve));
// Optional integrations use the actual host source and Cordis, without an
// install. The env root contains @deepseek-ai; a missing fixture skips only its
// host-specific tests so all seam-only behavior checks remain runnable.
const referenceDir = process.env.DSH_HOST_REFERENCE_DIR
  ? resolve(process.env.DSH_HOST_REFERENCE_DIR)
  : fileURLToPath(new URL('../../dsh-host-reference/dsh/node_modules/', import.meta.url));
const referenceFile = (packageName, file = 'lib/index.js') => join(referenceDir, '@deepseek-ai', packageName, file);
const referenceSkip = packageName => existsSync(referenceFile(packageName)) ? false
  : `Host integration unavailable at ${referenceFile(packageName)}; set DSH_HOST_REFERENCE_DIR to a host node_modules root containing @deepseek-ai (or provide the extracted dsh-host-reference sibling).`;
const skipStock = referenceSkip('dsh-tool-subagent');
const skipCordis = referenceSkip('cordis');
// 0.2.2 renamed the stock model-selection switch and its wording. The suite
// runs against every verified host line, so pick the key from the reference.
const stockHostVersion = (() => {
  try { return JSON.parse(readFileSync(join(referenceDir, '@deepseek-ai/dsh-tool-subagent/package.json'), 'utf8')).version; } catch { return undefined; }
})();
const modelSelectionKey = stockHostVersion !== undefined && compareSemver(stockHostVersion, '0.2.2-rc.1') >= 0
  ? 'modelSelection' : 'modelSelectionSettings';

test('host import uses the official loader base on CLI without an asar argv', async () => {
  const calls = [];
  const ctx = { loader: { ctx: { baseUrl: 'file:///cli/node_modules/host.js' }, internal: {
    import: async (...args) => { calls.push(args); return { host: true }; },
  } } };
  assert.deepEqual(await hostImport(ctx, 'host-package'), { host: true });
  assert.deepEqual(calls, [['host-package', 'file:///cli/node_modules/host.js', {}]]);
  ctx.loader.config = { bareModuleBaseUrl: 'file:///authoritative/host.js' };
  await hostImport(ctx, 'host-package');
  assert.equal(calls[1][1], 'file:///authoritative/host.js');
  await assert.rejects(hostImport({}, 'missing'), /base URL|loader/);
});

test('packaged host anchor wins over a profile loader context, but explicit bare base wins over both', async () => {
  const originalEntry = process.argv[1];
  const packagedRoot = resolve('fixture-packaged-host/resources/app.asar');
  const expectedBase = pathToFileURL(join(packagedRoot, 'dsh/node_modules/x/y.js')).href;
  const calls = [];
  const ctx = { loader: { ctx: { baseUrl: 'file:///profile/node_modules/entry.js' }, internal: {
    import: async (...args) => { calls.push(args); return { host: true }; },
  } } };
  try {
    process.argv[1] = join(packagedRoot, 'dsh/node_modules/@deepseek-ai/dsh/bin.js');
    // Fresh module state avoids poisoning the CLI seam's cached argv fallback.
    const { hostImport: packagedImport } = await import('../npm-package/preset/bridge.js?packaged-anchor-regression');
    assert.deepEqual(await packagedImport(ctx, 'host-package'), { host: true });
    assert.deepEqual(calls[0], ['host-package', expectedBase, {}]);
    ctx.loader.config = { bareModuleBaseUrl: 'file:///explicit/host.js' };
    await packagedImport(ctx, 'host-package');
    assert.equal(calls[1][1], 'file:///explicit/host.js');
  } finally {
    process.argv[1] = originalEntry;
  }
});

test('rc.2 own events identify a cold-resumed fork, not its parent role', () => {
  const descriptor = role => ({ type: 'subagent/descriptor', data: { persona: 'oh-my-dsh-slim-role:' + role + '.' } });
  const events = [descriptor('oracle'), descriptor('fixer')];
  assert.equal(roleIdForAgent({ session: { ownEvents: () => events.slice(1) } }), 'fixer');
  assert.equal(roleIdForAgent({ session: { inheritedEventCount: 1, snapshotEvents: from => events.slice(from) } }), 'fixer');
});

test('unknown delegated role preserves effort and fills upstream temperature', async () => {
  let listener;
  applyRoleRequests({ effect: callback => callback(), on: (event, fn) => { if (event === 'agent/request') listener = fn; }, get: () => undefined });
  const resolved = { provider: 'p', model: 'm', reasoningEffort: 'high' };
  const output = await listener({ agent: { session: { header: { origin: 'subagent' }, ownEvents: () => [] } } }, async () => resolved);
  assert.deepEqual(output, { ...resolved, temperature: 0.1 });
});

test('metadata lookup failure keeps the step selection instead of applying an unverified effort', async () => {
  let listener;
  const abort = Object.assign(new Error('cancelled'), { name: 'AbortError' });
  applyRoleRequests({ effect: callback => callback(), on: (event, fn) => { if (event === 'agent/request') listener = fn; },
    get: () => ({ resolveModelInfo: async () => { throw abort; } }) });
  const output = await listener({ agent: { session: { header: { origin: 'subagent' },
    ownEvents: () => [{ type: 'subagent/descriptor', data: { persona: 'oh-my-dsh-slim-role:oracle.' } }] } } },
    async () => ({ provider: 'unique-cancel-provider', model: 'm' }));
  assert.equal(output.reasoningEffort, undefined, 'the unverified effort is not applied');
  assert.equal(output.provider, 'unique-cancel-provider');
});

test('stock config keeps host-known keys and drops persona/toolFilter', () => {
  const filter = { deny: ['write', 'edit', 'pwsh'] };
  const options = { provider: 'p', model: 'm', reasoningEffort: 'high', maxTokens: 100 };
  const config = stockConfig({ provider: 'in-process', backgroundMode: 'continuable', definition: { roleId: 'explorer' } }, {
    agentOptions: options, persona: 'role marker', toolName: 'subagent_explorer', toolFilter: filter,
  });
  assert.equal(config.agentOptions, options);
  assert.equal(config.toolName, 'subagent_explorer');
  assert.equal(config.backgroundMode, 'continuable');
  assert.equal(config.persona, undefined);
  assert.equal(config.toolFilter, undefined);
  assert.equal(config.definition, undefined);
});

// Execute the actual installed rc.2 stock apply body with small dependency
// seams. The reference snapshot omits its peer packages; no install is needed.
function stockApply() {
  const url = pathToFileURL(referenceFile('dsh-tool-subagent'));
  const source = readFileSync(url, 'utf8').replace(/^import .*;\r?\n/gm, '').replace(/^export \{.*\};?\s*$/m, '');
  const schema = new Proxy(() => schema, { get: () => schema, apply: () => schema });
  return new Function('z', 'z$1', 'scopeOf', 'scopeChainOf', 'defineTool', 'SessionSeq', 'assertSubagentMaxDepth', 'parentAgentOptionsForDelegation', 'settleRun', 'ReasoningEffortId', source + '\nreturn apply;')(
    schema, schema, ctx => ctx.scope, scope => scope ? [scope] : [], value => value, value => value,
    () => {}, agent => agent.options, async value => value, value => value,
  );
}

for (const scoped of [false, true]) test(`actual stock registration keeps role description through ${scoped ? 'agent inject' : 'direct'} scope`, { skip: skipStock }, async () => {
  const tools = [];
  const callbacks = new Map();
  const provider = { name: 'in-process', capabilities: { depthLimit: true, agentOptions: true }, prepareContinuable() {} };
  const compositionScope = {};
  const runtime = { register: definition => { tools.push(definition); return () => {}; }, get: () => tools[0] };
  const candidate = { id: childId, session: { firstLiveSeq: 1, header: {} } };
  const ctx = {
    scope: compositionScope,
    tools: runtime,
    subagents: { getProvider: () => provider, resolveMaxDepth: () => undefined },
    // 0.2.2 keeps the accepted projection handle from register(); earlier lines
    // read stateOf from the service. Return the same reader for both shapes.
    sessionProjections: { register() { return { stateOf: () => [{ provider: 'p', model: 'm' }] }; }, stateOf: () => [{ provider: 'p', model: 'm' }] },
    systemPrompt: { section() {}, context() {}, getSectionOrder: () => 1, getContextOrder: () => 1 },
    logger: { info() {}, warn() {} },
    on: (event, fn) => { callbacks.set(event, fn); },
    effect: callback => { callback(); return () => {}; },
    get(service) { return ({ tools: runtime, agents: { list: () => [candidate] }, subagents: this.subagents, subagentModelSelection: {} })[service]; },
    inject(dependencies, fn) { assert.ok(dependencies.includes('tools') && dependencies.includes('subagents') && dependencies.includes('systemPrompt')); fn(this); return { dispose: async () => {} }; },
  };
  candidate.ctx = ctx;
  const seen = {};
  const childOptions = { provider: 'p', model: 'm', reasoningEffort: 'high', maxTokens: 100 };
  const requests = [];
  const activations = [];
  const parent = { id: parentId, options: { provider: 'parent-provider', model: 'parent-model' },
    model: { current: () => ({ provider: 'parent-provider', model: 'parent-model' }) },
    ctx: { scope: compositionScope, get: key => key === 'tools' ? {
      // 0.3.0 reads names(scope).restrictable; 0.2.x reads view(scope).restrictableNames.
      names: scope => { assert.equal(scope, compositionScope); return { restrictable: new Set(['read', 'write', 'edit', 'pwsh']) }; },
      view: scope => { assert.equal(scope, compositionScope); return { restrictableNames: new Set(['read', 'write', 'edit', 'pwsh']) }; },
    } : undefined } };
  const originalGet = ctx.get;
  ctx.get = function (key) { return key === 'llm' ? { resolveCallConfig: async () => {} } : originalGet.call(this, key); };
  // 0.2.0 starts through startContinuable/start; 0.2.1 through startActivation.
  ctx.subagents.startActivation = async spec => { activations.push(spec); return { childId }; };
  ctx.subagents.startContinuable = async spec => { requests.push(spec); return { childId }; };
  const foreground = [];
  ctx.subagents.start = async (providerName, request) => { foreground.push({ providerName, request }); return { id: 'foreground-test', result: Promise.resolve({ stopReason: 'completed', output: [] }), dispose() {} }; };
  // 0.2.2 awaits sessionProjections.register before the first registration, so
  // the stock apply body must settle before the interception is observable.
  await stockApply()(patchedContext(ctx, seen, { roleId: 'oracle', toolName: 'subagent_explorer', description: 'Readonly explorer', stock: { provider: 'in-process', backgroundMode: 'continuable' } }, undefined, undefined, ctx => ctx?.scope), {
    provider: 'in-process', toolName: 'subagent_explorer', backgroundMode: 'continuable', maxDepth: 'provider-managed', [modelSelectionKey]: scoped,
    agentOptions: childOptions,
  });
  const tool = tools.find(value => value.name === 'subagent_explorer');
  assert.ok(seen.patched);
  assert.match(tool.description, /^Delegate a self-contained task/);
  assert.match(tool.description, / Role profile: Readonly explorer/);
  if (tool.parameters.run_in_background) assert.match(tool.parameters.run_in_background.description, /only when the user explicitly asked to wait in place/);
  assert.match(tool.description, /in the background/);
  if (!tool.parameters.run_in_background) assert.doesNotMatch(tool.description, /run_in_background/);
  await tool.execute({ description: 'Search', prompt: 'Find callers' }, { agent: parent, signal: new AbortController().signal });
  const submitted = activations[0] ?? requests[0];
  assert.ok(submitted, 'the stock implementation starts the child through the host service');
  const request = submitted.request ?? submitted;
  assert.equal(request.agentOptions, childOptions);
  // 0.2.1 rejects these keys; on 0.2.0 the wrapper must not smuggle them in
  // either — role-composition applies both on the child scope.
  assert.equal(request.toolFilter, undefined);
  assert.equal(request.persona, undefined);
  assert.equal(request.parent, parent);
  assert.equal(submitted.label, 'oracle · Search');
  if (tool.parameters.run_in_background) {
    await tool.execute({ description: 'Search foreground', prompt: 'Find callers', run_in_background: false }, { agent: parent, signal: new AbortController().signal });
    assert.equal(foreground[0].providerName, 'in-process');
    assert.equal(foreground[0].request.toolFilter, undefined);
    assert.equal(foreground[0].request.parent, parent);
  }
  if (scoped) {
    // 0.2.2-rc.2 replaced "Supply provider and model together." with the
    // child-defaults sentence; both are the route contract this test guards.
    assert.match(tool.description, modelSelectionKey === 'modelSelection'
      ? /Supply `provider` and `model` together|Omit `provider`, `model`, and `reasoning_effort`/
      : /Child LLM selection/);
    // 0.2.2 registers the delegation tool once through ctx.effect and lets the
    // tool framework scope it per agent; the per-agent re-registration
    // listeners this branch used to exercise no longer exist.
    if (modelSelectionKey === 'modelSelectionSettings') {
      callbacks.get('agent/disposed')({ agent: candidate });
      callbacks.get('agent/created')({ agent: candidate });
      assert.equal(tools.filter(value => value.name === 'subagent_explorer').length, 2);
    }
  }
});

test('actual ToolRuntime restrict accepts a normalized role filter and preserves empty allow', { skip: referenceSkip('dsh-tools') }, async () => {
  const source = readFileSync(referenceFile('dsh-tools'), 'utf8');
  // `names()` also exists on the private layer class, so locate the runtime's
  // own method by its signature (and from the end of the file).
  const method = (signature, end) => {
    const at = source.lastIndexOf(`\n\t${signature}`);
    return at < 0 ? '' : source.slice(at, source.indexOf(end, at));
  };
  // Execute the actual bundled ToolRuntime methods with only layer storage seams.
  // 0.3.0 replaced `view(scope).restrictableNames` with `names(scope).restrictable`,
  // so the seam carries whichever reads this host ships and the production
  // precedence is asserted below.
  const view = source.includes('\n\tview(scope) {') ? new Function(`return { ${method('view(scope) {', '\n\t/**')} }.view;`)() : undefined;
  const names = source.includes('\n\tnames(scope) {')
    ? new Function('scopeOf', `return { ${method('names(scope) {', '\n\t/**')} }.names;`)(ctx => ctx.scope)
    : undefined;
  const restrict = new Function('scopeOf', `return { ${method('restrict(filter) {', '\n\t/**')} }.restrict;`)(ctx => ctx.scope);
  const scope = {};
  const entries = new Map(['read', 'write', 'edit'].map(name => [name, {}]));
  const restrictions = [];
  const own = { tools: new Map(), admits: () => true, names: () => [] };
  const runtime = { ctx: { scope }, view, names, restrict, modeFor: () => 'native', read: (read) => read(), layers: {
    global: { tools: entries, names: () => [...entries.keys()] }, chainLayers: () => [own], peek: () => own,
    effect: (ctx, callback) => callback({ restrictions: { append: filter => restrictions.push(filter) } }),
  } };
  assert.equal(runtime.restrictableNames, undefined);
  // 0.2.x validates both lists; 0.3.0 validates only `allow` ("deny accepts any
  // name, so a scope can deny a tool before anything offers it"). An allow name
  // the child cannot inherit is the error in both.
  assert.throws(() => runtime.restrict({ allow: ['skill'] }), /unknown (global|inherited) tool/);
  // role-composition normalizes against what the child can inherit before
  // calling restrict; unknown names are dropped, never forwarded.
  const known = typeof runtime.names === 'function'
    ? runtime.names(scope).restrictable
    : runtime.view(scope).restrictableNames;
  const filter = fitFilterToKnown({ allow: ['read', 'skill'], deny: ['write', 'skill'] }, known);
  assert.deepEqual(filter, { allow: ['read'], deny: ['write'] });
  runtime.restrict(filter);
  assert.deepEqual([...restrictions[0].allow], ['read']);
  assert.deepEqual([...restrictions[0].deny], ['write']);
  // Empty allow remains deny-all, never widened.
  runtime.restrict({ allow: [] });
  assert.equal(restrictions[1].allow.size, 0);
});

test('actual Cordis inject retains scoped service receiver and disposes registrations', { skip: skipCordis }, async () => {
  const { Context, Service } = await import(pathToFileURL(referenceFile('cordis')).href);
  const root = new Context();
  const registered = [];
  const service = { register(definition) {
    registered.push(definition);
    return this.ctx.effect(() => () => registered.splice(registered.indexOf(definition), 1));
  } };
  // Cordis traceable services associate each method call with the calling ctx.
  Object.defineProperty(service, Service.tracker, { value: { property: 'ctx', associate: 'tools' } });
  service.ctx = root;
  const provider = root.plugin({ name: 'runtime-test-provider', apply(ctx) { ctx.reflect.provide('tools', service); } });
  await provider;
  const owner = root.plugin({ name: 'runtime-test-owner', inject: ['tools'], async apply(ctx) {
    const scoped = patchedContext(ctx, {}, { toolName: 'role', description: 'specialist' });
    await scoped.inject(['tools'], inner => inner.tools.register({ name: 'role', description: 'host lifecycle' }));
  } });
  await owner;
  assert.match(registered[0].description, /^Delegate a self-contained task/);
  assert.match(registered[0].description, / Role profile: specialist/);
  await owner.dispose();
  assert.equal(registered.length, 0);
  await provider.dispose();
});

function earlyCloseHarness(rows, events = [], resolveName = undefined) {
  const handlers = new Map();
  let section;
  const ctx = {
    composition: 'test-composition',
    on: (name, callback) => handlers.set(name, callback),
    loader: { ctx: { baseUrl: 'file:///host/entry.js' }, internal: { import: async specifier => specifier === '@deepseek-ai/dsh-scope' ? ({ scopeOf: value => value?.composition, scopeChainOf: value => value === undefined ? [] : [value] }) : ({ createUserMessage: value => ({ role: 'user', ...value }) }) } },
    subagents: { listDescendants: async id => { assert.equal(id, parentId); return rows; }, ...(resolveName === undefined ? {} : { resolveName }) },
    inject: (_, callback) => callback({ systemPrompt: { context: value => { section = value; } } }),
  };
  applyEarlyClose(ctx, {});
  const agent = { ctx: { composition: 'test-composition' }, id: parentId, session: { id: parentId, snapshotEvents: from => events.filter(event => event.seq >= from) } };
  return { handlers, agent, render: () => section.text({ agent }) };
}

test('early-close listener leaves foreign composition delegations untracked', async () => {
  const harness = earlyCloseHarness([]);
  const exec = { name: 'subagent_explorer', agent: { ...harness.agent, ctx: { composition: 'foreign' } }, arguments: { description: 'Foreign search' } };
  let preCalls = 0, postCalls = 0;
  await harness.handlers.get('tools/pre-execute')(exec, async () => { preCalls++; });
  const decision = await harness.handlers.get('tools/post-execute')(exec, { content: [{ type: 'text', text: 'started subagent ' + childId }] }, async () => { postCalls++; return 'unchanged'; });
  assert.equal(preCalls, 1); assert.equal(postCalls, 1); assert.equal(decision, 'unchanged');
  assert.equal(harness.render(), '');
});

test('rc.2 direct running inventory stays active then late settle notice removes it', async () => {
  const harness = earlyCloseHarness([{ id: childId, kind: 'child', parentId, depth: 1, activity: 'running' }]);
  const exec = { name: 'subagent_explorer', agent: harness.agent, arguments: { description: 'Search files' } };
  await harness.handlers.get('tools/pre-execute')(exec, async () => {});
  const decision = await harness.handlers.get('tools/post-execute')(exec, { content: [{ type: 'text', text: 'started subagent ' + childId }] }, async () => {});
  assert.equal(decision.additionalContexts[0].source.kind, 'oh-my-dsh-slim/early-close-context');
  assert.notEqual(decision.additionalContexts[0].source.kind, 'plugin', 'format v4 rejects generic plugin message sources');
  assert.match(harness.render(), /Search files/);
  await tick();
  assert.match(harness.render(), /Search files/);
  harness.handlers.get('agent/inbox/inserted')({ agent: harness.agent, message: { source: { kind: 'agent-message', senderSessionId: childId } } });
  assert.match(harness.render(), /reported/);
  harness.handlers.get('agent/inbox/inserted')({ agent: harness.agent, message: { source: { kind: 'subagent-settled', senderSessionId: childId } } });
  assert.equal(harness.render(), '');
});

test('live inventory settles inactive or non-direct entries, not catalog presence', async () => {
  for (const row of [
    { id: childId, kind: 'child', parentId, depth: 1, activity: 'inactive' },
    { id: childId, kind: 'child', parentId: 'other-parent', depth: 2, activity: 'running' },
  ]) {
    const harness = earlyCloseHarness([row]);
    const exec = { name: 'subagent_explorer', agent: harness.agent, arguments: {} };
    await harness.handlers.get('tools/pre-execute')(exec, async () => {});
    await harness.handlers.get('tools/post-execute')(exec, { content: [{ type: 'text', text: childId }] }, async () => {});
    assert.match(harness.render(), /still running|仍在运行/);
    await tick();
    assert.equal(harness.render(), '');
  }
});

test('rc.2 snapshot replay sees the sequence-zero finish notice', async () => {
  const events = [{ seq: 0, type: 'agent/inbox/spliced', data: { inserted: [
    { source: { kind: 'subagent-settled', senderSessionId: childId } },
  ] } }];
  const harness = earlyCloseHarness([{ id: childId, kind: 'child', parentId, depth: 1, activity: 'running' }], events);
  const exec = { name: 'subagent_explorer', agent: harness.agent, arguments: {} };
  await harness.handlers.get('tools/pre-execute')(exec, async () => {});
  await harness.handlers.get('tools/post-execute')(exec, { content: [{ type: 'text', text: childId }] }, async () => {});
  assert.equal(harness.render(), '');
  await tick();
  assert.equal(harness.render(), '');
});

test('settlement preceding tool result cannot reopen ledger', async () => {
  const harness = earlyCloseHarness([{ id: childId, kind: 'child', parentId, depth: 1, activity: 'running' }]);
  const exec = { name: 'subagent_explorer', agent: harness.agent, arguments: {} };
  await harness.handlers.get('tools/pre-execute')(exec, async () => {});
  harness.handlers.get('agent/inbox/inserted')({ agent: harness.agent, message: { source: { kind: 'subagent-settled', senderSessionId: childId } } });
  await harness.handlers.get('tools/post-execute')(exec, { content: [{ type: 'text', text: childId }] }, async () => {});
  assert.equal(harness.render(), '');
  await tick();
  assert.equal(harness.render(), '');
});

test('0.2.2-rc.2 name result resolves from the parent catalog without resolveName', async () => {
  const events = [{ seq: 5, type: 'subagent/catalog', data: { version: 3, childId, name: 'agent-3', label: 'oracle · task' } }];
  const harness = earlyCloseHarness([{ id: childId, kind: 'child', parentId, depth: 1, activity: 'running' }], events);
  const exec = { name: 'subagent_explorer', agent: harness.agent, arguments: { description: 'Catalog search' } };
  await harness.handlers.get('tools/pre-execute')(exec, async () => {});
  const decision = await harness.handlers.get('tools/post-execute')(exec, { content: [{ type: 'text', text: 'started subagent agent-3' }] }, async () => {});
  assert.equal(decision.additionalContexts[0].source.kind, 'oh-my-dsh-slim/early-close-context');
  assert.match(harness.render(), /Catalog search/);
});

test('0.2.2-rc.2 name result falls back to the host tree lookup', async () => {
  const calls = [];
  const harness = earlyCloseHarness(
    [{ id: childId, kind: 'child', parentId, depth: 1, activity: 'running' }], [],
    async (caller, name, signal) => { calls.push({ caller, name, signal }); return childId; },
  );
  const exec = { name: 'subagent_explorer', agent: harness.agent, arguments: { description: 'Named search' } };
  await harness.handlers.get('tools/pre-execute')(exec, async () => {});
  const decision = await harness.handlers.get('tools/post-execute')(exec, { content: [{ type: 'text', text: 'started subagent agent-1' }] }, async () => {});
  assert.equal(calls.length, 1);
  assert.equal(calls[0].caller, harness.agent);
  assert.equal(calls[0].name, 'agent-1');
  assert.equal(decision.additionalContexts[0].source.kind, 'oh-my-dsh-slim/early-close-context');
  assert.match(harness.render(), /Named search/);
});

test('unresolvable name leaves the delegation untracked without failing', async () => {
  const harness = earlyCloseHarness(
    [{ id: childId, kind: 'child', parentId, depth: 1, activity: 'running' }], [],
    async () => { throw new Error('AGENT_NAME_NOT_FOUND'); },
  );
  const exec = { name: 'subagent_explorer', agent: harness.agent, arguments: { description: 'Lost search' } };
  await harness.handlers.get('tools/pre-execute')(exec, async () => {});
  const decision = await harness.handlers.get('tools/post-execute')(exec, { content: [{ type: 'text', text: 'started subagent agent-404' }] }, async () => 'unchanged');
  assert.equal(decision, 'unchanged');
  assert.equal(harness.render(), '');
});
