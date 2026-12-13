// Host-line shapes shared by the opt-in smokes.
//
// DSH 0.2.2-rc.2 flattened the activation spec: `parent`, `prompt`, and
// `maxDepth` moved out of `spec.request` to the top level. The same release
// renamed the model-facing delegation result from a Session id to an agent
// name. The smokes run once per verified host line, so they build the spec for
// the host under test instead of pinning either shape.

/** Parse a version and report whether activations use the flat spec. */
function flatActivation(version) {
  const match = /^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?$/.exec(version ?? '');
  if (match === null) return false;
  const core = [Number(match[1]), Number(match[2]), Number(match[3])];
  const floor = [0, 2, 2];
  for (let i = 0; i < 3; i++) {
    if (core[i] !== floor[i]) return core[i] > floor[i];
  }
  if (match[4] === undefined) return true; // 0.2.2 stable and later patches
  const rc = /^rc\.(\d+)$/.exec(match[4]);
  return rc !== null && Number(rc[1]) >= 2; // 0.2.2-rc.2+
}

/**
 * Read the installed host version and return the matching spec shaper.
 * @param requireHost - createRequire() anchored at the host entry.
 */
function hostShapes(requireHost) {
  let version;
  try { version = requireHost('@deepseek-ai/dsh/package.json').version; } catch { version = undefined; }
  const flat = flatActivation(version);
  return {
    version,
    flat,
    activationSpec: spec => flat
      ? { provider: spec.provider, label: spec.label, ...spec.request, signal: spec.signal, delivery: spec.delivery }
      : spec,
  };
}

/**
 * Read the tool names a prompt assembly actually saw, across host shapes.
 *
 * 0.2.2 detached declarations from the assembly waterfall and carried the
 * admitted Map on `context.toolSet`; 0.3.0 removed both `toolSet` and
 * `ToolRuntime.schemas()`, leaving `visible(scope)` as the restriction-aware
 * read of the same set. Older lines expose `view(scope)`/`schemas(scope)`.
 * @param context - the `system-prompt/assemble` context.
 * @returns tool names in host order (empty when no shape matches).
 */
function visibleToolNames(context) {
  const scope = context?.scope;
  const toolSetView = typeof context?.toolSet?.view === 'function' ? context.toolSet.view(scope) : undefined;
  if (typeof toolSetView?.keys === 'function') return [...toolSetView.keys()];
  if (Array.isArray(context?.tools)) return context.tools.map((tool) => tool?.name);
  const tools = context?.agent?.ctx?.tools;
  if (typeof tools?.visible === 'function') return [...tools.visible(scope).keys()];
  // 0.2.x `schemas(scope)` is the admitted step set; its `view(scope)` is the
  // restriction view without tool names, so it comes last and only when it
  // actually lists names.
  if (typeof tools?.schemas === 'function') return tools.schemas(scope).map((tool) => tool?.name);
  const view = typeof tools?.view === 'function' ? tools.view(scope) : undefined;
  if (typeof view?.keys === 'function') return [...view.keys()];
  return [];
}

/**
 * Set an Agent's route options for a fixture.
 *
 * 0.3.0 hands a model reader (`agent.model`, an AgentModel) the same options
 * object the loop captured at construction, so replacing `agent.options` would
 * leave the reader on the old, routeless object. Mutate in place instead.
 * @param agent - the fixture Agent.
 * @param patch - provider/model/effort fields to set.
 * @returns the same agent.
 */
function assignAgentOptions(agent, patch) {
  if (agent.options !== null && typeof agent.options === 'object') Object.assign(agent.options, patch);
  else agent.options = { ...patch };
  return agent;
}

module.exports = { flatActivation, hostShapes, visibleToolNames, assignAgentOptions };
