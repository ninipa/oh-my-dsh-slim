// subagent-result.js — oh-my-dsh-slim companion plugin (PLAN-BACKGROUND-DELEGATION 方案 4).
//
// A single read-only tool `subagent_result`: return the final assistant
// message of an already-settled subagent WITHOUT resuming it. The stock
// alternatives both cost a model turn: `send_message` wakes the child and
// starts a new turn, and the settlement notice only delivers once. OMO's
// equivalent is its `task_result` tool.
//
// This file MUST stay a standalone singleton row in the preset's row list. It
// must never be folded into roles.js: that file is applied once per role
// row (6x), and registering the same globally-named tool twice throws
// `tool "..." is already registered` (dsh-tools NamedEntries), which fails the
// whole preset mount.
//
// Data path (verified by the now-retired scripts/probe-session-query.js,
// 2026-08-21):
// ctx.get('sessionQuery') is mounted by dsh-base (session-query-sqlite,
// openAt: never) — exact reads work everywhere, only full-text search is
// disabled. readSurface(id) resolves live-preferred and falls back to session
// persistence after the child left the store; sessions are never auto-deleted.
// Authorization compares the header's parentSession against the calling
// agent's own session id, so a session can only read lanes it spawned itself.
//
// Dependency resolution goes through ./bridge.js: a preset row cannot
// bare-import @deepseek-ai/* without resolving a stale copy out of the user's
// global node_modules, so bridge.js imports the host's own module instances
// under the host's base URL. This is safe at row-apply time for
// dsh-tools/dsh-session (both are fully loaded before any preset row applies);
// do NOT copy the pattern for packages loaded late in boot.

import { hostImport } from './bridge.js';
import { childIdForName } from './child-catalog.js';

const name = 'subagent-result';
// `loader` is the host's module loader: the only component that can resolve
// @deepseek-ai/dsh-* for a plugin that lives outside the DSH installation.
const inject = ['tools', 'loader'];

/** Durable Session id shape; anything else may be a model-facing agent name. */
const SESSION_ID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolve the handle a delegation returned to a durable Session id.
 *
 * 0.2.2-rc.2 returns the model-facing agent name (`agent-1`) where earlier
 * lines returned the Session id, so the tool must accept both. `resolveName`
 * is the host's own tree lookup and does not exist before 0.2.2-rc.2; there an
 * id passes through unchanged, and an unknown single-token name is likewise
 * returned as-is by the host so the session query reports it.
 * @param ctx - plugin context, used to reach the host's subagents service.
 * @param parent - the exact live calling agent that owns the child.
 * @param handle - the id or name the model supplied.
 * @param signal - cancellation forwarded to the catalog read.
 * @returns the Session id to read.
 */
export async function resolveSubagentTarget(ctx, parent, handle, signal) {
  if (typeof handle !== 'string' || handle.length === 0 || SESSION_ID.test(handle)) return handle;
  // The parent's own subagent catalog records name -> child id at creation;
  // that path needs no service. resolveName is the fallback and requires
  // sessionQuery, which a profile may not mount.
  const recorded = childIdForName(parent, handle);
  if (recorded !== void 0) return recorded;
  // `subagents` is not in this row's inject list, so a direct read on a Cordis
  // context throws (`cannot get property "subagents" without inject`) before a
  // `??` fallback can run. Resolve the optional service through `ctx.get`
  // first, like roles.js does; only plain/legacy contexts without `get` read
  // the property directly.
  const subagents = typeof ctx?.get === 'function' ? ctx.get('subagents') : ctx?.subagents;
  if (parent === undefined || typeof subagents?.resolveName !== 'function') return handle;
  return subagents.resolveName(parent, handle, signal);
}

export function latestOwnAssistant(snapshot) {
  // Upstream scans the complete surface, including inherited fork history.
  for (let i = snapshot.events.length - 1; i >= 0; i--) {
    const event = snapshot.events[i];
    if (event.type !== 'assistant/message') continue;
    const text = assistantText(event);
    if (text !== '') return { kind: 'result', seq: event.seq, text };
  }
  return undefined;
}

function assistantText(event) {
  const content = event?.data?.message?.content;
  if (!Array.isArray(content)) return '';
  return content.filter((block) => block.type === 'text').map((block) => block.text).join('');
}

async function apply(ctx) {
  const [tools, session] = await Promise.all([
    hostImport(ctx, '@deepseek-ai/dsh-tools'),
    hostImport(ctx, '@deepseek-ai/dsh-session'),
  ]);
  const { defineTool } = tools;
  const { SessionId } = session;
  const dispose = ctx.effect(() => ctx.tools.register(defineTool({
    name: 'subagent_result',
    description: [
      'Read-only retrieval of a background subagent\'s final message.',
      'Returns the last assistant message the subagent produced, without waking it up and without starting a new model turn (unlike send_message, which resumes the child).',
      'Use it after a settlement notice to re-read a finished lane\'s outcome, or to collect several finished lanes one by one.',
      'Only direct children of your own session can be read.',
      'If the subagent has not produced any assistant message yet, it is still running — wait for its settlement notice instead of polling.',
    ].join(' '),
    parameters: {
      subagent_id: {
        type: 'string',
        required: true,
        description: 'The durable subagent id or agent name returned when you started the background subagent.',
      },
    },
    output: {
      schema: { oneOf: [
        {
          type: 'object',
          additionalProperties: false,
          properties: {
            kind: { type: 'string', required: true, const: 'result' },
            subagentId: { type: 'string', required: true },
            seq: { type: 'number', required: true },
            text: { type: 'string', required: true },
          },
        },
        {
          type: 'object',
          additionalProperties: false,
          properties: {
            kind: { type: 'string', required: true, const: 'no-assistant-message' },
            subagentId: { type: 'string', required: true },
            capturedThroughSeq: { type: 'number', required: true },
          },
        },
      ] },
      render: (_args, value) => [{
        type: 'text',
        text: value.kind === 'result'
          ? `final message of ${value.subagentId}:\n${value.text}`
          : `${value.subagentId} has not produced any assistant message yet (log captured through seq ${value.capturedThroughSeq}); it is likely still running`,
      }],
    },
    isConcurrencySafe: () => true,
    async execute(args, exec) {
      const parent = exec.agent;
      if (!parent) throw new Error('subagent_result requires a calling agent (exec.agent was undefined)');
      const query = ctx.get('sessionQuery');
      if (query === void 0) {
        throw new Error('subagent_result: ctx.sessionQuery is not mounted (load @deepseek-ai/dsh-session-query-sqlite)');
      }
      // 0.2.2-rc.2 returns an agent name from the delegation tool; resolve it
      // through the host's own tree lookup before reading the Session surface.
      const target = await resolveSubagentTarget(ctx, parent, args.subagent_id, new AbortController().signal);
      let snapshot;
      try {
        snapshot = await query.readSurface(SessionId(target));
      } catch (error) {
        if (error?.code === 'SESSION_QUERY_SESSION_NOT_FOUND') {
          throw new Error(`subagent_result: no session "${args.subagent_id}" — check the id recorded when the subagent started`);
        }
        throw error;
      }
      // Authorization: only lanes this session spawned itself. The header is
      // immutable creation metadata, so parentSession is the spawn-time truth.
      if (snapshot.session.parentSession !== parent.id) {
        throw new Error(`subagent_result: session "${args.subagent_id}" is not a direct child of this session`);
      }
      const result = latestOwnAssistant(snapshot);
      if (result) return { ...result, subagentId: target };
      return {
        kind: 'no-assistant-message',
        subagentId: target,
        capturedThroughSeq: snapshot.capturedThroughSeq ?? 0,
      };
    },
  })), 'subagent-result: tool');
  // The tool stays registered for the fiber's lifetime; the cordis effect owns
  // disposal. `dispose` is intentionally unused afterwards.
  void dispose;
}

export { name, inject, apply };
