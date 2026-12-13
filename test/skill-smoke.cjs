// Shared installed-host checks, called from the Base and Web smoke profiles.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { randomUUID } = require('node:crypto');

const SKILL = 'verification-planning';
const HOST_SKILL = 'omds-host-skill-fixture';
const HOST_SKILL_BODY = 'This skill belongs to the host independent of OMDS.';

function seedHostSkill(root) {
  const dir = path.join(root, HOST_SKILL);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'SKILL.md'),
    `---\nname: ${HOST_SKILL}\ndescription: A host-provided skill for testing native discovery.\n---\n\n${HOST_SKILL_BODY}\n`);
}

async function verifySkillScope({ ctx, hostImport, workDir, packageDir, namedId, foreignId, base = false }) {
  const { agentEvents } = await hostImport('@deepseek-ai/dsh-agent');
  const { createUserMessage } = await hostImport('@deepseek-ai/dsh-llm');
  const agents = ctx.get('agents');
  const presets = ctx.get('agentPresets');
  const skills = ctx.get('skills');
  const tools = ctx.get('tools');
  const skillPath = path.join(packageDir, 'preset', 'skills', SKILL, 'SKILL.md');
  const cwd = path.join(workDir, 'skill smoke workspace');
  fs.mkdirSync(path.join(cwd, '.git'), { recursive: true });

  const root = async presetId => (await agents.create({
    sessionId: randomUUID(),
    meta: { cwd },
    setup: presetId === undefined ? undefined : async agentCtx => {
      await presets.mount(agentCtx, presetId);
    },
  })).agent;
  // The host applies this composition and descriptor before agent/created
  // when spawning a delegated role. Run that setup without waking a model.
  const child = async (parent, role) => (await agents.create({
    sessionId: randomUUID(),
    parentAgent: parent,
    meta: { cwd, origin: 'subagent', parentSession: parent.id, delegationDepth: 1 },
    setup(childCtx, agent) {
      presets.composeFrom(childCtx, parent.ctx);
      agent.session.append('subagent/descriptor', { mode: 'continuable', provider: 'spawn', label: role + ' · skill smoke' });
    },
  })).agent;
  const preStep = async (agent, text) => {
    const messages = [createUserMessage({ source: { kind: 'user' }, content: [{ type: 'text', text }] })];
    const decision = await agentEvents(ctx, agent).waterfall('agent/pre-step', {
      turn: 1, step: 1, messages, signal: new AbortController().signal,
    }, async () => ({ kind: 'enter', messages }));
    assert.equal(decision.kind, 'enter');
    return decision.messages;
  };
  const catalog = messages => messages.filter(message => message.source.kind === 'skill-catalog');
  const injected = messages => messages.filter(message => message.source.kind === 'skill-invocation');
  const call = async (agent, name) => {
    const callId = randomUUID();
    const signal = new AbortController().signal;
    // 0.2.2 added the batch `execute({ calls })` beside the per-call method; 0.3.0
    // removed both `executable` and the per-call shape. `visible()` is the 0.3
    // marker, so either signal means this host takes a batch.
    if (typeof tools.executable === 'function' || typeof tools.visible === 'function') {
      const batch = await tools.execute({
        agent, signal,
        calls: [{ type: 'tool-call', id: callId, name: 'skill', arguments: JSON.stringify({ name }) }],
      });
      return batch.results[0].result;
    }
    return tools.execute({ agent, signal, callId, name: 'skill', arguments: { name } });
  };

  const globalTool = tools.get('skill');
  assert.equal(Boolean(globalTool), base, 'the Base loader is global and the Web loader is preset-scoped');
  const bundled = await root('oh-my-dsh-slim');
  const named = await root(namedId);
  for (const agent of [bundled, named]) {
    const ownTool = tools.get('skill', agent);
    assert.ok(ownTool, 'the OMDS root exposes the native tool');
    if (base) assert.equal(ownTool, globalTool, 'reuse the Base tool without its competing pre-step hooks');
    const records = await skills.list({ scope: agent, cwd });
    assert.equal(records.filter(skill => skill.name === SKILL).length, 1);
    const record = await skills.get(SKILL, { scope: agent, cwd });
    assert.equal(record.path, fs.realpathSync(skillPath));
    assert.equal(record.invocation.userInvocable, false);
    const result = await call(agent, SKILL);
    assert.equal(result.isError, false, JSON.stringify(result.error));
    assert.equal(result.value.content, record.content);
    const messages = await preStep(agent, '/' + SKILL);
    assert.deepEqual(injected(messages), [], 'the slash gesture does not inline the Markdown');
    const [published] = catalog(messages);
    assert.equal(catalog(messages).length, 1, 'the skill is advertised once');
    assert.equal(published.source.entries.filter(entry => entry.name === SKILL).length, 1);
    const catalogText = published.content.filter(block => block.type === 'text').map(block => block.text).join('\n');
    assert.ok(catalogText.includes(record.description), 'the catalog includes the skill summary');
    assert.ok(!catalogText.includes(record.content.split('\n')[0]), 'the catalog omits the Markdown body');
    if (base) {
      assert.ok(published.source.entries.some(entry => entry.name === HOST_SKILL));
      const hostInvocations = injected(await preStep(agent, '/' + HOST_SKILL));
      assert.equal(hostInvocations.length, 1, 'the host slash gesture is still usable and contributes one message');
      assert.equal(hostInvocations[0].source.name, HOST_SKILL);
      assert.ok(JSON.stringify(hostInvocations[0].content).includes(HOST_SKILL_BODY));
    } else {
      assert.ok(!published.source.entries.some(entry => entry.name === HOST_SKILL));
    }
  }

  for (const role of ['oracle', 'councillor-alpha', 'council']) {
    const agent = await child(named, role);
    assert.equal(tools.get('skill', agent), undefined, `${role} cannot see the inherited tool`);
    const result = await call(agent, SKILL);
    assert.equal(result.isError, true);
    assert.match(result.error.message, /unknown tool "skill"/i);
    const messages = await preStep(agent, '/' + SKILL);
    assert.deepEqual(catalog(messages), [], `${role} receives no skill catalog`);
    assert.deepEqual(injected(messages), [], `${role} receives no skill body via slash gesture`);
  }

  const foreign = await root(foreignId);
  assert.ok(tools.get('skill', foreign), 'the unrelated session retains its own loader');
  assert.ok(!(await skills.list({ scope: foreign, cwd })).some(skill => skill.name === SKILL));
  assert.equal(await skills.get(SKILL, { scope: foreign, cwd }), undefined);
  const foreignResult = await call(foreign, SKILL);
  assert.equal(foreignResult.isError, true);
  assert.match(foreignResult.error.message, /unknown or no longer available/i);
  const foreignMessages = await preStep(foreign, '/' + SKILL);
  const foreignEntries = catalog(foreignMessages).flatMap(message => message.source.entries);
  assert.ok(!foreignEntries.some(entry => entry.name === SKILL));
  assert.ok(foreignEntries.some(entry => entry.name === HOST_SKILL), 'the unrelated catalog retains its host skill');
  assert.deepEqual(injected(foreignMessages), []);
}

module.exports = { seedHostSkill, verifySkillScope };
