// Zero-cost unit test for the settings card client bundle
// (../npm-package/client/client.js). Materializes the hand-written
// ModuleLoader bundle under a mocked window/host (react + ui primitives +
// settingsScope + slots) and asserts the export face, the card registration
// contract, the old-host degradation guard, and the pure write-planner.
import { readFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { validateConfigDocument } from '../npm-package/preset/config.js';

const clientPath = join(dirname(fileURLToPath(import.meta.url)), '..', 'npm-package', 'client', 'client.js');
// Normalize line endings at read time: a Windows checkout (core.autocrlf) turns
// the bundle into CRLF, and the historical helper extraction below matches
// LF-delimited source text before helperRegion() ever sees it.
const source = readFileSync(clientPath, 'utf8').replaceAll('\r\n', '\n');

let failures = 0;
const check = (ok, msg) => {
  console.log(`  ${ok ? 'PASS' : 'FAIL'}  ${msg}`);
  if (!ok) failures++;
};

// ---------------------------------------------------------------- mock host
const mockReact = { createElement: (type, props, ...children) => ({ type, props, children }) };
function makePrimitives({ drop = [] } = {}) {
  const full = {
    Button: {}, Input: {}, Toast: {}, Modal: {},
    IconCheckOutline16: {}, IconWarningOutline16: {}, IconChevronDownOutline14: {},
  };
  for (const name of drop) delete full[name];
  return full;
}

function materialize({ primitives }) {
  const registrations = [];
  globalThis.window = { __ModuleLoader__: { load: (registration) => registrations.push(registration) } };
  try {
    new Function(source)();
  } finally {
    delete globalThis.window;
  }
  check(registrations.length === 1, 'bundle registers exactly one ModuleLoader entry');
  const bundle = registrations[0];
  const requireMock = (spec) => {
    if (spec === 'react') return mockReact;
    if (spec === '@deepseek-ai/dsh-client-ui-primitives') return primitives;
    throw new Error(`unexpected require("${spec}") — bundle purity: only platform seeds may be required`);
  };
  const exports = bundle.factory(requireMock);
  return { bundle, exports };
}

// ------------------------------------------------------------ export face
console.log('\n[export face]');
const { exports: card } = materialize({ primitives: makePrimitives() });
check(card.name === 'oh-my-dsh-slim', `name matches the package id (${card.name})`);
const rootVersion = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'package.json'), 'utf8')).version;
check(card.VERSION === rootVersion, `card header version matches package.json (${card.VERSION})`);
check(Array.isArray(card.inject) && ['slots', 'locale', 'connection'].every((s) => card.inject.includes(s)),
  `inject declares slots/locale/connection: ${JSON.stringify(card.inject)}`);
check(!card.inject.includes('remote.models'),
  'remote.models is optional, not a hard inject dependency that would park the card on older 0.2 hosts');
check(card.inject.includes('remote.session'),
  'legacy remote.session stays injected for the 0.2 fallback');
check(typeof card.apply === 'function', 'apply exported');
check(Array.isArray(card.REQUIRED_PRIMITIVES) && card.REQUIRED_PRIMITIVES.includes('Button'), 'REQUIRED_PRIMITIVES exported');
check(typeof card.missingPrimitives === 'function' && card.missingPrimitives(makePrimitives()).length === 0,
  'missingPrimitives: full host → no gaps');
check(card.missingPrimitives(makePrimitives({ drop: ['Button', 'Toast'] })).join(',') === 'Button,Toast',
  'missingPrimitives: reports dropped components');
check(typeof card.planUserOps === 'function' && typeof card.buildDraft === 'function',
  'pure helpers exported for tests');
check(source.includes("const EFFORTS = ['none', 'off', 'low', 'medium', 'high', 'max'];"), 'effort options include explicit none mode');
check(source.includes('effortFollowHint') && source.includes('effortModelDefaultHint'), 'the follow choice carries a route-aware explanation');

// Issue #9: a stored effort the selected model cannot take used to render as
// the FIRST option (the browser falls back to option 0 when `value` matches no
// option), so the card showed "none" while the configuration still held "max".
// The error line and the control disagreed, and re-picking "none" fired no
// change event — the only escape was picking an unrelated level first.
const thirdParty = [{
  id: 'third-party', name: 'Third party',
  models: [{
    id: 'v4-flash', name: 'v4-flash',
    reasoning: { efforts: [{ id: 'off' }, { id: 'low' }, { id: 'medium' }, { id: 'high' }] },
  }],
}];
check(card.effortMismatch('max', thirdParty, 'third-party', 'v4-flash') === true,
  'a four-level model rejects a stored "max"');
check(!card.effortOptionsFor(thirdParty, 'third-party', 'v4-flash').some((option) => option.value === 'max'),
  'the dropdown offers only the levels the selected model declares');
check(card.effortMismatch('high', thirdParty, 'third-party', 'v4-flash') === false,
  'a declared level is accepted');
const noReasoning = [{ id: 'plain', name: 'Plain', models: [{ id: 'text-only', name: 'text-only' }] }];
check(card.effortOptionsFor(noReasoning, 'plain', 'text-only').map((option) => option.value).join(',') === 'none',
  'a model without reasoning declares only "none"');
check(card.effortMismatch('high', noReasoning, 'plain', 'text-only') === true,
  'a reasoning-less model reports a stored level as unsupported');
check(source.includes('value: effortSelectValue(role, effortBad)'),
  'the select value comes from the shared helper (mismatch → placeholder, unset → follow-session)');
check(source.includes("effortBad ? React.createElement('option', { value: '', disabled: true }, t('effortPlaceholder')) : null"),
  'the placeholder is a disabled mismatch marker, never a selectable option');
check(source.includes("t('effortMismatch').replace('{effort}', String(role.effort))"),
  'the error line names the level the configuration still holds');
// The save gate is a pure decision so it can be asserted directly: a disabled
// role must never gate the card (observer ships disabled with effort "high").
const gateRole = (patch) => ({ enabled: true, provider: 'third-party', model: 'v4-flash', effort: 'max', ...patch });
check(typeof card.effortGatesSave === 'function', 'effortGatesSave exported for tests');
check(card.effortGatesSave(gateRole({}), thirdParty) === true,
  'an enabled role with an unsupported level gates saving');
check(card.effortGatesSave(gateRole({ enabled: false }), thirdParty) === false,
  'a disabled role never gates saving');
check(card.effortGatesSave(gateRole({ effort: 'high' }), thirdParty) === false,
  'a supported level does not gate saving');
check(card.effortGatesSave({ provider: 'third-party', model: 'v4-flash', effort: 'max' }, thirdParty) === true,
  'an absent enabled flag means enabled');
check(source.includes('const effortBad = effortGatesSave(role, groups)'),
  'the row renders the same gate decision as the save check');
check(source.includes('|| effortGatesSave(role, models.groups)'),
  'the save check uses the shared gate decision');

// ------------------------------------------------------- apply + slot wiring
console.log('\n[apply: card registration]');
function runApply(cardExports) {
  const events = { localeRegisters: [], boundSpecs: [], slotInjects: [], registrations: [], serviceReads: [], warnings: [] };
  const originalWarn = console.warn;
  console.warn = (message) => events.warnings.push(String(message));
  try {
    const mockScope = { getSnapshot: () => ({ writable: true, value: {}, base: {}, user: {} }), subscribe: () => () => {}, write: async () => {} };
    const scoped = {
      configForms: {
        get: (ns) => { events.boundSpecs.push({ namespace: ns }); return mockScope; },
        whileServed: (names, callback) => { events.served = names; callback(); return () => { events.disposed = true; }; },
      },
      slots: {
        inject: (slotName, registerFn) => { events.slotInjects.push(slotName); registerFn(); },
        register: (options, componentFactory) => { events.registrations.push({ options, componentFactory }); return () => {}; },
      },
    };
    const ctx = {
      effect: (fn) => { const dispose = fn(); if (typeof dispose === 'function') (events.disposers ??= []).push(dispose); return () => {}; },
      locale: {
        register: (ns, dicts) => events.localeRegisters.push({ ns, dicts }),
        bind: (ns) => (key) => `${ns}:${key}`,
      },
      connection: { api: {} },
      get: (name) => { events.serviceReads.push(name); return undefined; },
      configForms: scoped.configForms,
      slots: scoped.slots,
    };
    cardExports.apply(ctx);
    return events;
  } finally {
    console.warn = originalWarn;
  }
}

{
  const events = runApply(card);
  check(events.localeRegisters.length === 1 && events.localeRegisters[0].ns === 'oh-my-dsh-slim',
    'locale dictionaries registered under the namespace');
  check(events.localeRegisters[0].dicts.zh && events.localeRegisters[0].dicts.en, 'zh + en dictionaries present');
  check(events.boundSpecs[0]?.namespace === 'oh-my-dsh-slim', 'settings scope bound to the namespace');
  check(events.slotInjects[0] === 'settings.section', 'card injected into the settings-page slot');
  const entry = events.registrations[0];
  check(entry.options.id === 'oh-my-dsh-slim' && entry.options.name === 'settings.section',
    'slot entry claims the namespace (host × card intersection)');
  check(entry.options.order === 100, 'slot entry order=100 sorts the card after built-ins');
  check(entry.options.locale === 'oh-my-dsh-slim', 'slot entry carries the locale namespace');
  const element = entry.componentFactory();
  check(typeof element.type === 'function' && element.props.scope && element.props.t && element.props.connection,
    'component factory yields the card with scope/t/connection props');
  check(typeof element.props.getService === 'function',
    'component factory hands the card an optional-service reader');
  element.props.getService('remote.models');
  check(events.serviceReads.includes('remote.models'),
    'optional-service reader delegates to ctx.get without declaring a hard injection');
}

console.log('\n[apply: old-host degradation]');
{
  const degraded = materialize({ primitives: makePrimitives({ drop: ['DisclosureRow'] }) });
  // DisclosureRow is NOT in REQUIRED_PRIMITIVES (the card stopped using it) —
  // verify with a genuinely required one instead.
  const events = runApply(materialize({ primitives: makePrimitives({ drop: ['Button', 'Toast'] }) }).exports);
  check(events.warnings.some((w) => w.includes('settings card disabled')), 'missing primitives disables the card with a warning');
  check(events.localeRegisters.length === 0 && events.slotInjects.length === 0, 'degraded apply registers nothing');
}

// ----------------------------------------------------- model catalog APIs
// DSH 0.3 moved the catalog from `remote.session.modelCatalog()` to
// `remote.models.catalog()`. The new namespace is optional on the older 0.2
// hosts this bundle still supports, so it must be probed rather than required.
console.log('\n[model catalog remote generations]');
{
  const reasoning = { efforts: [{ id: 'off', name: 'Off' }, { id: 'high', name: 'High' }] };
  const catalog = [{
    id: 'deepseek-official', name: 'DeepSeek',
    models: [{ id: 'deepseek-v4-flash', name: 'DeepSeek V4 Flash', reasoning }],
  }];
  const ok = { ok: true, value: { groups: catalog } };
  const ready = (state) => state.status === 'ready' && state.groups.length === 1
    && state.groups[0].id === 'deepseek-official' && state.groups[0].name === 'DeepSeek'
    && state.groups[0].models[0].id === 'deepseek-v4-flash'
    && state.groups[0].models[0].name === 'DeepSeek V4 Flash'
    && state.groups[0].models[0].reasoning === reasoning;
  const unavailable = (state) => state.status === 'error' && Array.isArray(state.groups) && state.groups.length === 0;

  let calls = [];
  const modernRemote = {
    session: { modelCatalog: () => { calls.push('session.modelCatalog'); return Promise.resolve({ ok: false }); } },
  };
  const modern = await card.loadModelCatalog(modernRemote, (name) => {
    calls.push(`probe:${name}`);
    return name === 'remote.models'
      ? { catalog: () => { calls.push('models.catalog'); return Promise.resolve(ok); } }
      : undefined;
  });
  check(ready(modern),
    'DSH 0.3: remote.models.catalog() fills the card with groups, models and reasoning metadata');
  check(calls.join(',') === 'probe:remote.models,models.catalog',
    'DSH 0.3: the models namespace is preferred and the legacy call is not made');

  calls = [];
  const legacyRemote = {
    session: { modelCatalog: () => { calls.push('session.modelCatalog'); return Promise.resolve(ok); } },
  };
  const legacy = await card.loadModelCatalog(legacyRemote, (name) => {
    calls.push(`probe:${name}`);
    if (name === 'remote.models') throw new Error('cannot get property "models" without inject');
    return undefined;
  });
  check(ready(legacy),
    'DSH 0.2: a throwing remote.models probe falls back to remote.session.modelCatalog()');
  check(calls.join(',') === 'probe:remote.models,session.modelCatalog',
    'DSH 0.2: the legacy session call supplies the catalog after the modern probe misses');

  calls = [];
  const missingCatalogMethod = await card.loadModelCatalog({
    session: { modelCatalog: () => { calls.push('session.modelCatalog'); return Promise.resolve(ok); } },
  }, (name) => name === 'remote.models' ? { catalog: 'not-a-function' } : undefined);
  check(ready(missingCatalogMethod) && calls.join(',') === 'session.modelCatalog',
    'a remote.models namespace without a callable catalog still falls back to the legacy method');

  const throwingSession = Object.defineProperty({}, 'session', {
    get() { throw new Error('nested service unavailable'); },
  });
  const modernOnly = await card.loadModelCatalog(throwingSession, (name) =>
    name === 'remote.models' ? { catalog: () => Promise.resolve(ok) } : undefined);
  check(ready(modernOnly),
    'the 0.3 API works without touching the legacy session namespace, even when probing it would throw');

  const legacyWithoutLookup = await card.loadModelCatalog({
    session: { modelCatalog: () => Promise.resolve(ok) },
  }, undefined);
  check(ready(legacyWithoutLookup),
    'an absent optional-service reader does not prevent the legacy catalog from loading');

  const noApi = await card.loadModelCatalog({ session: {} }, () => undefined);
  check(unavailable(noApi),
    'a host exposing neither catalog API degrades to the error notice, not to an empty catalog');

  const rejected = await card.loadModelCatalog({}, (name) =>
    name === 'remote.models' ? { catalog: () => Promise.reject(new Error('offline')) } : undefined);
  const syncThrown = await card.loadModelCatalog({}, (name) =>
    name === 'remote.models' ? { catalog: () => { throw new Error('unmounted'); } } : undefined);
  check(unavailable(rejected) && unavailable(syncThrown),
    'a rejected or synchronously throwing catalog call degrades to the error notice');

  let legacyAfterFailure = false;
  const remoteFailure = await card.loadModelCatalog({
    session: { modelCatalog: () => { legacyAfterFailure = true; return Promise.resolve(ok); } },
  }, (name) => name === 'remote.models'
    ? { catalog: () => Promise.resolve({ ok: false, error: { code: 'denied', message: 'no' } }) }
    : undefined);
  check(unavailable(remoteFailure) && !legacyAfterFailure,
    'a Remote failure envelope from the preferred API stays an error and does not double-call the legacy API');
}

// ------------------------------------------------------------- planUserOps
console.log('\n[planUserOps]');
// Fixture mirrors a plausible base shape: every role carries enabled/provider/
// model/effort. The SHIPPED defaults no longer pin a route (issue #11, roles
// inherit the session model); this base exists to exercise the planner's
// set/unset mechanics against a base that does carry one.
const roleDefaults = (provider, model, effort) => ({ enabled: true, provider, model, effort });
const seatDefaults = () => ({ enabled: false, tools: ['read', 'glob', 'grep'], mcps: [] });
const BASE = {
  preset: 'p',
  presets: {
    p: {
      oracle: roleDefaults('prov', 'm1', 'high'),
      designer: roleDefaults('prov', 'm1', 'high'),
      fixer: roleDefaults('prov', 'm1', 'high'),
      explorer: roleDefaults('prov', 'm1', 'low'),
      librarian: roleDefaults('prov', 'm1', 'high'),
      observer: roleDefaults('prov', 'm1', 'high'),
      'councillor-alpha': seatDefaults(),
      'councillor-beta': seatDefaults(),
      'councillor-gamma': seatDefaults(),
      council: { enabled: false, mcps: [] },
    },
  },
  advanced: { roles: {} },
};
const effective = (user) => JSON.parse(JSON.stringify({
  ...BASE,
  presets: { p: { ...BASE.presets.p } },
  advanced: JSON.parse(JSON.stringify(user.advanced ?? { roles: {} })),
}));
const draftFrom = (user, patchRole = {}, patchAdvanced = {}) => {
  const merged = effective(user);
  merged.presets.p.oracle = { ...merged.presets.p.oracle, ...patchRole };
  merged.advanced.roles.oracle = { ...(merged.advanced.roles.oracle ?? {}), ...patchAdvanced };
  return card.buildDraft(merged, merged.advanced);
};
const opsFor = (user, patchRole = {}, patchAdvanced = {}) =>
  card.planUserOps(BASE, user, draftFrom(user, patchRole, patchAdvanced));

{
  const ops = opsFor({});
  check(ops.length === 0, `clean draft against clean user layer plans nothing (${JSON.stringify(ops)})`);

  const ops2 = opsFor({ presets: { p: { oracle: { model: 'old' } } } }, { model: 'm1' });
  check(ops2.length === 1 && ops2[0].op === 'unset' && ops2[0].path.join('.') === 'presets.p.oracle.model',
    'override equal to base plans unset (inherit)');

  const ops3 = opsFor({}, { model: 'm2' });
  check(ops3.length === 1 && ops3[0].op === 'set' && ops3[0].value === 'm2' && ops3[0].path.join('.') === 'presets.p.oracle.model',
    'override different from base plans set');

  const userWithSame = { presets: { p: { oracle: { model: 'm2' } } } };
  check(opsFor(userWithSame, { model: 'm2' }).length === 0, 'draft equal to existing user layer plans nothing');

  const ops4 = opsFor({}, { enabled: false });
  check(ops4.length === 1 && ops4[0].op === 'set' && ops4[0].path.join('.') === 'presets.p.oracle.enabled' && ops4[0].value === false,
    'enabled toggle plans a set on the preset layer');

  const ops5 = opsFor({}, {}, { maxTokens: 999 });
  check(ops5.length === 1 && ops5[0].op === 'set' && ops5[0].path.join('.') === 'advanced.roles.oracle.maxTokens' && ops5[0].value === 999,
    'advanced maxTokens plans a set on the advanced layer');

  const ops6 = opsFor({ advanced: { roles: { oracle: { maxTokens: 999 } } } }, {}, { maxTokens: undefined });
  check(ops6.length === 1 && ops6[0].op === 'unset' && ops6[0].path.join('.') === 'advanced.roles.oracle.maxTokens',
    'cleared advanced field plans unset');

  const both = opsFor({}, { model: 'm2', effort: 'max' }, { temperature: 0.3 });
  check(both.length === 3, `independent changes plan one op each (${both.length})`);

  const noneOps = opsFor({}, { effort: 'none' });
  check(noneOps.length === 1 && noneOps[0].op === 'set' && noneOps[0].value === 'none'
    && noneOps[0].path.join('.') === 'presets.p.oracle.effort',
    'effort none plans a set on the preset layer (differs from base high)');

  const noneUser = { presets: { p: { oracle: { effort: 'none' } } } };
  check(opsFor(noneUser, { effort: 'none' }).length === 0, 'effort none equal to user layer plans nothing');

  const noneReset = opsFor(noneUser, {});
  check(noneReset.length === 1 && noneReset[0].op === 'unset' && noneReset[0].path.join('.') === 'presets.p.oracle.effort',
    'restoring base effort plans unset of the stored none override');

}

console.log('\n[buildDraft]');
{
  const value = {
    preset: 'p',
    presets: { p: { oracle: { enabled: false, provider: 'x', model: 'y', effort: 'low' }, observer: {} } },
    advanced: { roles: { fixer: { maxTokens: 5 } } },
  };
  const draft = card.buildDraft(value, value.advanced);
  check(draft.preset === 'p', 'preset name carried');
  check(draft.roles.oracle.enabled === false && draft.roles.oracle.model === 'y', 'preset-layer fields surfaced');
  check(draft.roles.observer.enabled === true, 'without a base, a missing role still defaults enabled');
  check(draft.roles.fixer.maxTokens === 5 && draft.roles.oracle.maxTokens === undefined, 'advanced layer surfaced per role');

  // Upgrade safety: a settings document written before a role existed must
  // inherit that role's SHIPPED enabled bit, never default it to on. Otherwise
  // the first unrelated save silently enables every role added in the release.
  const oldDocument = { preset: 'p', presets: { p: {} }, advanced: { roles: {} } };
  const newBase = JSON.parse(JSON.stringify(BASE));
  newBase.presets.p.oracle = { ...newBase.presets.p.oracle, enabled: false };
  const upgraded = card.buildDraft(oldDocument, oldDocument.advanced, newBase);
  check(upgraded.roles.oracle.enabled === false, 'missing role inherits the shipped enabled bit from the base');
  const upgradeOps = card.planUserOps(newBase, {}, upgraded);
  check(upgradeOps.length === 0, `an upgrade draft against the base plans no writes (${JSON.stringify(upgradeOps)})`);
  // A partial role object still inherits per-field (enabled present, model absent).
  const partial = { preset: 'p', presets: { p: { oracle: { enabled: true } } }, advanced: { roles: {} } };
  const partialDraft = card.buildDraft(partial, partial.advanced, BASE);
  check(partialDraft.roles.oracle.model === 'm1' && partialDraft.roles.oracle.effort === 'high',
    'a partial role entry inherits provider/model/effort field by field');
}

console.log('\n[council card]');
{
  check(source.includes('const COUNCILLOR_ROLE_IDS = [\'councillor-alpha\', \'councillor-beta\', \'councillor-gamma\'];'), 'seat roster declared once');
  check(source.includes("const ROLE_IDS = [...UPSTREAM_ROLE_IDS, ...COUNCILLOR_ROLE_IDS, COUNCIL_ROLE_ID];"), 'role roster composes the council family');
  check(source.includes('councilGroup') && source.includes('councilNeedsSeats') && source.includes('councilSameModel'),
    'council group and warnings are part of the card bundle');
  check(source.includes('councilInheritedModels'), 'the inherited-model warning is part of the card bundle');
  check(source.includes("UPSTREAM_ROLE_IDS.filter((roleId) => roleId !== 'observer')")
    && source.includes('const roleRows = [...upstreamRows, councilGroup, observerRow];'),
    'the Council group sits between librarian and the parked observer row');
  check(typeof card.councilWarningKeys === 'function', 'warning derivation is exported for tests');

  const warnDraft = (seats) => ({ preset: 'p', roles: Object.fromEntries(
    [...['oracle', 'designer', 'fixer', 'explorer', 'librarian', 'observer', 'council'].map((id) => [id, { enabled: id === 'council' ? false : true }]),
     ...Object.entries(seats)]) });
  check(card.councilWarningKeys(warnDraft({ 'councillor-alpha': { enabled: true } })).join(',') === 'councilNeedsSeats',
    'one seat warns that a council needs two');
  check(card.councilWarningKeys(warnDraft({ 'councillor-alpha': { enabled: true }, 'councillor-beta': { enabled: true } })).join(',') === 'councilInheritedModels',
    'two seats with inherited models warn about the repeat sample');
  check(card.councilWarningKeys(warnDraft({
    'councillor-alpha': { enabled: true, provider: 'a', model: 'm1' },
    'councillor-beta': { enabled: true, provider: 'b', model: 'm2' },
  })).length === 0, 'distinct explicit models warn about nothing');
  check(card.councilWarningKeys(warnDraft({
    'councillor-alpha': { enabled: true, provider: 'a', model: 'm1' },
    'councillor-beta': { enabled: true, provider: 'a', model: 'm1' },
  })).join(',') === 'councilSameModel', 'identical explicit models warn about the repeat sample');
  check(card.councilWarningKeys(warnDraft({
    'councillor-alpha': { enabled: true, provider: 'a', model: 'm1' },
    'councillor-beta': { enabled: true },
  })).join(',') === 'councilInheritedModels', 'a mixed set still warns about the inherited seat');

  // "Repeat sample" needs identical models AND identical seat prompts: three
  // seats on one model with three different prompts differ in angle, so the
  // plain warning overstated the case (and fired on every default config once
  // roles began inheriting the session model).
  const distinctSeats = {
    'councillor-alpha': { enabled: true, personaAppend: '发布工程与回滚风险' },
    'councillor-beta': { enabled: true, personaAppend: '产品价值与用户预期' },
    'councillor-gamma': { enabled: true, personaAppend: '正确性与安全边界' },
  };
  check(card.councilWarningKeys(warnDraft(distinctSeats)).join(',') === 'councilInheritedModelsDistinct',
    'distinct seat prompts downgrade the inherited-model warning');
  check(card.councilWarningKeys(warnDraft({
    ...distinctSeats,
    'councillor-alpha': { ...distinctSeats['councillor-alpha'], provider: 'a', model: 'm1' },
    'councillor-beta': { ...distinctSeats['councillor-beta'], provider: 'a', model: 'm1' },
    'councillor-gamma': { ...distinctSeats['councillor-gamma'], provider: 'a', model: 'm1' },
  })).join(',') === 'councilSameModelDistinct', 'distinct seat prompts downgrade the same-model warning');
  check(card.councilWarningKeys(warnDraft({
    ...distinctSeats,
    'councillor-beta': { ...distinctSeats['councillor-beta'], personaAppend: '发布工程与回滚风险' },
  })).join(',') === 'councilInheritedModels', 'a duplicated seat prompt keeps the plain warning');
  check(card.councilWarningKeys(warnDraft({
    ...distinctSeats,
    'councillor-gamma': { ...distinctSeats['councillor-gamma'], personaAppend: '   ' },
  })).join(',') === 'councilInheritedModels', 'a blank seat prompt keeps the plain warning');
  check(source.includes("councilInheritedModelsDistinct: '有席位未配置模型") && source.includes('councilSameModelDistinct:'),
    'the downgraded warnings are localized');
  check(source.includes('personaAppend') && source.includes('textarea'), 'seat prompt input is part of the card bundle');
  check(source.includes('DERIVED_ENABLED_ROLES'), 'derived-enabled roles are declared');

  const clean = card.buildDraft(effective({}), effective({}).advanced, BASE);
  check(clean.roles['councillor-alpha'].enabled === false && clean.roles.council.enabled === false,
    'shipped council roles render disabled');

  // A seat prompt persists on the advanced layer.
  const withPrompt = card.buildDraft(effective({}), effective({}).advanced, BASE);
  withPrompt.roles['councillor-alpha'].personaAppend = 'Focus on failure recovery.';
  const promptOps = card.planUserOps(BASE, {}, withPrompt);
  check(promptOps.length === 1 && promptOps[0].op === 'set'
    && promptOps[0].path.join('.') === 'advanced.roles.councillor-alpha.personaAppend'
    && promptOps[0].value === 'Focus on failure recovery.', `seat prompt plans one advanced write (${JSON.stringify(promptOps)})`);
  const promptDoc = card.draftToConfig(withPrompt, {}, BASE);
  check(promptDoc.advanced.roles['councillor-alpha'].personaAppend === 'Focus on failure recovery.',
    'seat prompt serializes into the profile document');
  const cleared = card.buildDraft(effective({ advanced: { roles: { 'councillor-alpha': { personaAppend: 'old' } } } }), undefined, BASE);
  cleared.roles['councillor-alpha'].personaAppend = undefined;
  const clearedOps = card.planUserOps(BASE, { advanced: { roles: { 'councillor-alpha': { personaAppend: 'old' } } } }, cleared);
  check(clearedOps.some(op => op.op === 'unset' && op.path.join('.') === 'advanced.roles.councillor-alpha.personaAppend'),
    'clearing a seat prompt plans an unset');

  // Enabling seats must never persist the derived synthesizer bit.
  const seatsOn = card.buildDraft(effective({}), effective({}).advanced, BASE);
  seatsOn.roles['councillor-alpha'].enabled = true;
  seatsOn.roles['councillor-beta'].enabled = true;
  seatsOn.roles.council.enabled = true;
  const seatOps = card.planUserOps(BASE, {}, seatsOn);
  check(!seatOps.some(op => op.path.join('.') === 'presets.p.council.enabled'), 'the derived synthesizer bit is never written');
  check(seatOps.some(op => op.path.join('.') === 'presets.p.councillor-alpha.enabled' && op.value === true), 'seat toggles are written');

  // A prompt with an unregistered variable is rejected by validation.
  let rejected = false;
  try { validateConfigDocument({ roles: { 'councillor-alpha': { personaAppend: '{{model}}' } } }); } catch { rejected = true; }
  check(rejected, 'the host-side validation also rejects {{...}} in a seat prompt');
}

// -------------------------------------------------------------- profiles
console.log('\n[profile roster]');
{
  const initial = card.initialProfileRoster({ preset: 'p' });
  check(initial.profiles.length === 1 && initial.profiles[0].id === 'oh-my-dsh-slim', 'initial roster carries exactly the bundled profile');
  check(initial.profiles[0].kind === 'bundled' && initial.profiles[0].isDefaultForNewSessions === true, 'bundled profile is the default for new sessions');

  const payload = {
    defaultProfileId: 'profile-gpt-abc',
    profiles: [
      { id: 'oh-my-dsh-slim', displayName: 'Minimal Role Delegation', isDefaultForNewSessions: false },
      { id: 'profile-gpt-abc', displayName: 'GPT 系列', isDefaultForNewSessions: true, revision: 'r1', needsMigration: true, config: { preset: 'p', roles: { oracle: { model: 'gpt' } } } },
      { id: '__new__', displayName: 'ignored' },
      { id: 'some-other-preset', displayName: 'not ours — filtered by host' },
    ],
  };
  const roster = card.normalizeProfileRoster({ preset: 'p' }, payload);
  check(roster.profiles.length === 2, `roster keeps bundled + custom, drops foreign ids (${roster.profiles.length})`);
  check(roster.profiles[0].id === 'oh-my-dsh-slim', 'bundled first');
  const gpt = roster.profiles.find((entry) => entry.id === 'profile-gpt-abc');
  check(gpt?.isDefaultForNewSessions === true && gpt.kind === 'custom' && gpt.revision === 'r1', 'default marker and revision carried');
  check(gpt?.config?.roles?.oracle?.model === 'gpt', 'profile config document carried');
  check(gpt?.needsMigration === true, 'roster keeps the host migration flag (0.1.5 persona rewrite)');
  check(roster.profiles[0].needsMigration === false, 'profiles without the host flag default to no migration');
  check(roster.profiles.every((entry) => entry.isDefaultForNewSessions === (entry.id === 'profile-gpt-abc')), 'default is exactly one profile');

  const fallback = card.normalizeProfileRoster({ preset: 'p' }, undefined);
  check(fallback.profiles.length === 1 && fallback.profiles[0].isDefaultForNewSessions === true, 'no payload → bundled-only roster');

  // dsh-base ships the native default "standard"; it is not one of this
  // package's profiles. Marking the bundled profile as default in that case
  // would both misstate the setting and select the wrong editor target.
  const foreign = card.normalizeProfileRoster({ preset: 'p' }, {
    defaultProfileId: 'standard',
    profiles: [
      { id: 'oh-my-dsh-slim', displayName: 'Minimal Role Delegation', isDefaultForNewSessions: false },
      { id: 'profile-x', displayName: 'X', isDefaultForNewSessions: false, revision: 'r1' },
    ],
  });
  check(foreign.defaultProfileId === undefined, 'foreign native default is not reported as one of this roster’s profiles');
  check(foreign.profiles.every((entry) => entry.isDefaultForNewSessions === false), 'foreign native default marks no profile as default');
}

console.log('\n[mergeProfileConfig]');
{
  const BASE = {
    preset: 'p',
    presets: { p: { oracle: { enabled: true, provider: 'prov', model: 'm1', effort: 'high' }, fixer: { enabled: true, provider: 'prov', model: 'm1' } } },
    mcpServers: { context7: { transport: 'streamable-http', url: 'https://x' } },
    advanced: { roles: { oracle: { maxTokens: 100 } } },
  };
  const doc = { preset: 'p', roles: { oracle: { model: 'm2', effort: 'max' } }, advanced: { roles: { oracle: { temperature: 0.5 } } } };
  const merged = card.mergeProfileConfig(BASE, doc);
  check(merged.presets.p.oracle.model === 'm2' && merged.presets.p.oracle.provider === 'prov', 'compact role override merges over the base role');
  check(merged.presets.p.fixer.model === 'm1' && merged.presets.p.fixer.enabled === true, 'untouched role keeps the base');
  check(merged.advanced.roles.oracle.maxTokens === 100 && merged.advanced.roles.oracle.temperature === 0.5, 'advanced layer merges over the base advanced');
  check(merged.webFetch === undefined && merged.mcpServers.context7.url === 'https://x', 'merge drops the legacy webFetch key and keeps mcpServers');

  const legacy = card.mergeProfileConfig(BASE, { preset: 'p', presets: { p: { oracle: { model: 'm3' } } } });
  check(legacy.presets.p.oracle.model === 'm3', 'legacy presets-map shape merges too');
}

console.log('\n[validateProfileName / draftToConfig]');
{
  const roster = {
    profiles: [{ id: 'oh-my-dsh-slim', displayName: '极简角色委派' }, { id: 'profile-x', displayName: 'GPT 系列' }],
  };
  check(card.validateProfileName('  新配置  ', roster.profiles).valid === true, 'trimmed non-empty name is valid');
  check(card.validateProfileName('', roster.profiles).reason === 'required', 'empty name rejected');
  check(card.validateProfileName('x'.repeat(65), roster.profiles).reason === 'too-long', 'over-64 name rejected');
  check(card.validateProfileName('gpt 系列', roster.profiles).reason === 'conflict', 'duplicate name (case-insensitive) rejected');
  check(card.validateProfileName('极简角色委派', roster.profiles, 'oh-my-dsh-slim').valid === true, 'same profile renaming to its own name is allowed');

  const BASE = {
    preset: 'p',
    presets: { p: { oracle: { enabled: true, provider: 'prov', model: 'm1', effort: 'high' } } },
    advanced: { roles: {} },
  };
  const effective = card.mergeProfileConfig(BASE, {});
  const draft = card.buildDraft(effective, effective.advanced);
  draft.roles.oracle.model = 'm2';
  const doc = card.draftToConfig(draft, {}, effective);
  check(doc.preset === 'p' && doc.presets.p.oracle.model === 'm2', 'override written into the legacy document shape');
  check(doc.presets.p.oracle.provider === undefined && doc.presets.p.oracle.effort === undefined, 'base-equal fields omitted (unset = inherit)');
  const resetDoc = card.draftToConfig(card.buildDraft(effective, effective.advanced), {}, effective);
  check(resetDoc.presets.p === undefined || Object.keys(resetDoc.presets.p).length === 0, 'defaults draft serializes to an empty document (no overrides)');
}

console.log('\n[create-from-profile snapshot baseline]');
{
  // A profile created FROM another custom profile must snapshot the source's
  // overrides against the NEW profile's own base (bundled defaults), not
  // against the source's effective values — otherwise every field inherited
  // from the source is dropped and the new profile silently becomes the
  // bundled defaults plus the one edited field (the flash-fixer report).
  const BASE = {
    preset: 'p',
    presets: {
      p: {
        oracle: { enabled: true, provider: 'prov', model: 'm1', effort: 'high' },
        designer: { enabled: true, provider: 'prov', model: 'm1', effort: 'high' },
        fixer: { enabled: true, provider: 'prov', model: 'm1', effort: 'high' },
      },
    },
    advanced: { roles: {} },
  };
  const gptDoc = {
    preset: 'p',
    roles: {
      oracle: { model: 'gpt-pro', effort: 'max' },
      designer: { model: 'gpt', effort: 'max' },
      fixer: { model: 'gpt' },
    },
  };
  const gptEffective = card.mergeProfileConfig(BASE, gptDoc);
  const draft = card.buildDraft(gptEffective, gptEffective.advanced);
  draft.roles.fixer.model = 'flash';
  const defaultsEffective = card.mergeProfileConfig(BASE, {});
  const doc = card.draftToConfig(draft, gptDoc, defaultsEffective);
  check(doc.presets.p.oracle?.model === 'gpt-pro' && doc.presets.p.oracle?.effort === 'max',
    'create-from-profile: source oracle overrides snapshotted');
  check(doc.presets.p.designer?.model === 'gpt' && doc.presets.p.designer?.effort === 'max',
    'create-from-profile: source designer overrides snapshotted');
  check(doc.presets.p.fixer?.model === 'flash', 'create-from-profile: the edited field wins');
  const buggy = card.draftToConfig(draft, gptDoc, gptEffective);
  check(buggy.presets.p?.oracle === undefined && buggy.presets.p?.designer === undefined,
    'regression guard: comparing against the source effective drops inherited overrides (the fixed bug)');
}

console.log('\n[profile RPC adapter]');
{
  const responses = [];
  let forced;
  const connection = {
    rpc: {
      call: (path, method, payload) => {
        responses.push({ path, method, payload });
        if (forced !== undefined) return Promise.resolve(forced);
        const table = {
          'profile-list': { ok: true, value: { profiles: [], defaultProfileId: 'oh-my-dsh-slim' } },
          'profile-create': { ok: true, value: { id: 'profile-x-123', displayName: 'X', revision: 'none' } },
          'profile-save': { ok: true, value: { id: 'profile-x-123', revision: 'r2' } },
          'profile-set-default': { ok: true, value: { profileId: 'profile-x-123' } },
          'profile-migrate': { ok: true, value: { profileId: 'profile-x-123', changed: true, backup: 'agent.cordis.yml.bak-pre-015-persona' } },
        };
        return Promise.resolve(table[method]);
      },
    },
  };
  const adapter = card.createProfileAdapter(connection);
  check(typeof adapter?.list === 'function', 'adapter built over the rpc channel');
  const listed = await adapter.list();
  check(listed.defaultProfileId === 'oh-my-dsh-slim', 'list unwraps the envelope value');
  check(responses[0].path === '/omds' && responses[0].method === 'profile-list', 'calls /omds with the endpoint name');
  const saved = await adapter.save({ id: 'profile-x-123' });
  check(saved.revision === 'r2', 'save unwraps the envelope value');
  const created = await adapter.create({ displayName: 'X', config: {} });
  check(created.id === 'profile-x-123', 'create unwraps the envelope value');
  const migrated = await adapter.migrate('profile-x-123');
  check(migrated.changed === true, 'migrate unwraps the envelope value');
  const migrateCall = responses[responses.length - 1];
  check(migrateCall.method === 'profile-migrate' && migrateCall.payload?.profileId === 'profile-x-123',
    'migrate calls /omds profile-migrate with the profile id');
  check(card.unwrapProfileRpc({ ok: true, value: 42 }) === 42, 'unwrap: ok/value');
  check(card.unwrapProfileRpc({ result: { ok: true, value: 7 } }) === 7, 'unwrap: legacy result envelope');
  check(card.unwrapProfileRpc({ profiles: [] }) !== undefined, 'unwrap: raw roster passthrough');
  check(card.unwrapProfileRpc({ ok: false, error: {} }) === undefined, 'unwrap: error envelope yields undefined');
  forced = { ok: false, error: { code: 'PROFILE_CONFLICT', message: 'stale revision' } };
  let thrown;
  const failing = card.createProfileAdapter({ rpc: { call: () => Promise.resolve(forced) } });
  await failing.list().catch((error) => { thrown = error; });
  check(thrown?.code === 'PROFILE_CONFLICT', 'adapter converts RPC errors into coded errors');
  check(card.createProfileAdapter({}) === undefined, 'no rpc channel → no adapter (bundled-only degradation)');
}

console.log('\n[ProfileSelect sentinel]');
{
  const element = card.ProfileSelect({
    profiles: [{ id: 'oh-my-dsh-slim', displayName: '极简角色委派', isDefaultForNewSessions: true, kind: 'bundled' }],
    selectedId: 'oh-my-dsh-slim',
    onChange: () => {},
    disabled: false,
    t: (key) => key,
  });
  const options = element.children.flat();
  const values = options.map((child) => child?.props?.value).filter(Boolean);
  check(values.join(',') === 'oh-my-dsh-slim,__sep__,__new__',
    `dropdown always carries the new-config sentinel after a separator (${values.join(',')})`);
  check(options[0]?.children?.[0] === '极简角色委派 · newSessionDefault', 'default-for-new-sessions marker rendered on the bundled option');
  check(options[1]?.props?.disabled === true, 'separator option is disabled (visual divider)');
  check(options[2]?.children?.[0] === '+ newProfile（newProfileHint）' && element.props.value === 'oh-my-dsh-slim', 'sentinel label carries the editable hint; select shows the current profile');
  check(element.props.style.background === 'var(--dsw-alias-bg-layer-3)',
    'the profile select paints an opaque surface (the native popup inherits it — issue #12)');
}

console.log('\n[select popup surface (issue #12)]');
{
  // Windows/Linux Blink draws the <select> popup itself and paints it with the
  // control's own background-color; `transparent` composited the option list
  // onto white while the option text stayed light, so entries only appeared
  // under the pointer's highlight. macOS uses the AppKit menu and never showed
  // it, which is why the desktop app could not reproduce the report.
  check(!/background:\s*'transparent'/.test(source),
    'no control paints `transparent` behind a native popup');
}

console.log('\n[default action + initial selection]');
{
  check(card.canSetDefault({ kind: 'custom', isDefaultForNewSessions: false }) === true, 'custom non-default → "set as default" action shown');
  check(card.canSetDefault({ kind: 'bundled', isDefaultForNewSessions: false }) === true, 'bundled non-default → action shown (default can be switched back)');
  check(card.canSetDefault({ kind: 'bundled', isDefaultForNewSessions: true }) === false, 'current default → no action');
  check(card.canSetDefault({ kind: 'draft', isDefaultForNewSessions: false }) === false, 'new-profile draft → no action (nothing exists yet)');
  check(card.canSetDefault(undefined) === false, 'no profile → no action');

  check(card.canDeleteProfile({ kind: 'custom', revision: 'r1' }) === true, 'persisted custom profile → delete action shown');
  check(card.canDeleteProfile({ kind: 'custom', revision: '' }) === false, 'custom profile without a revision → no delete action');
  check(card.canDeleteProfile({ kind: 'bundled' }) === false, 'bundled preset → no delete action (no record to remove)');
  check(card.canDeleteProfile({ kind: 'draft' }) === false, 'new-profile draft → no delete action');
  check(card.canDeleteProfile(undefined) === false, 'no profile → no delete action');
  check(card.deleteErrorKey({ code: 'PROFILE_IS_DEFAULT' }) === 'is-default', 'default refusal maps to its own hint');
  check(card.deleteErrorKey({ code: 'PROFILE_NOT_FOUND' }) === 'not-found', 'missing record maps to "already gone"');
  check(card.deleteErrorKey({ code: 'PROFILE_CONFLICT' }) === 'conflict', 'stale revision maps to the conflict copy');
  check(card.deleteErrorKey(new Error('boom')) === 'failed', 'unknown failure falls back to a generic message');

  const bundled = { id: 'oh-my-dsh-slim', kind: 'bundled' };
  const a = { id: 'profile-a', kind: 'custom', revision: 'r1' };
  const b = { id: 'profile-b', kind: 'custom', revision: 'r1' };
  const roster = (profiles, defaultProfileId) => ({ profiles, defaultProfileId });

  check(card.resolveInitialSelection('oh-my-dsh-slim', roster([bundled, a], 'profile-a')) === 'profile-a',
    'roster loaded → dropdown opens on the known new-session default');
  check(card.resolveInitialSelection('oh-my-dsh-slim', roster([bundled, a], 'standard')) === 'oh-my-dsh-slim',
    'foreign native default (standard) never becomes a selection');
  check(card.resolveInitialSelection('oh-my-dsh-slim', roster([bundled], 'oh-my-dsh-slim')) === 'oh-my-dsh-slim',
    'bundled default → stays on the bundled profile');
  check(card.resolveInitialSelection('profile-a', roster([bundled, a, b], 'profile-b')) === 'profile-a',
    'manual selection is never overridden by the default');
  check(card.resolveInitialSelection('standard', roster([bundled, a], 'profile-a')) === 'profile-a',
    'stale foreign current heals to the known default');
  check(card.resolveInitialSelection('profile-gone', roster([bundled, a], undefined)) === 'oh-my-dsh-slim',
    'removed custom profile falls back to bundled');
  check(card.resolveInitialSelection('__new__', roster([bundled, a], 'profile-a')) === '__new__',
    'new-profile draft is never replaced');
  check(card.resolveInitialSelection('oh-my-dsh-slim', undefined) === 'oh-my-dsh-slim',
    'unknown roster → bundled fallback (no default data)');
  check(card.selectionInRoster('profile-a', roster([bundled, a])) === true, 'selectionInRoster accepts a roster profile');
  check(card.selectionInRoster('standard', roster([bundled, a])) === false, 'selectionInRoster rejects a foreign id');
  check(card.selectionInRoster('__new__', roster([bundled])) === true, 'selectionInRoster keeps the draft sentinel');
}

console.log('\n[profile save mode]');
{
  check(card.profileSaveMode('oh-my-dsh-slim', { id: 'oh-my-dsh-slim', kind: 'bundled' }) === 'bundled', 'bundled save mode');
  check(card.profileSaveMode('profile-a', { id: 'profile-a', kind: 'custom', revision: 'r1' }) === 'custom', 'custom save mode requires a revision');
  check(card.profileSaveMode('profile-a', { id: 'profile-a', kind: 'custom' }) === 'invalid', 'custom without revision is invalid');
  check(card.profileSaveMode('__new__', { id: '__new__', kind: 'draft' }) === 'create', 'draft opens the naming dialog');
  check(card.profileSaveMode('standard', { id: 'oh-my-dsh-slim', kind: 'bundled' }) === 'invalid', 'fallback profile saved under a foreign id is invalid (the 0.8.0 bug)');
  check(card.profileSaveMode('profile-a', undefined) === 'invalid', 'missing profile is invalid');
}

console.log('\n[settings write result]');
{
  const ok = await card.writeSettings({ mutate: async () => true }, [], 1);
  check(ok.ok === true, 'mutate true → success');
  const legacyOk = await card.writeSettings({ mutate: async () => undefined }, [], 1);
  check(legacyOk.ok === true, 'mutate undefined (0.1.5 success) → success');
  const conflict = await card.writeSettings({ mutate: async () => false }, [], 1);
  check(conflict.ok === false && conflict.reason === 'conflict', 'mutate false → conflict, not success');
  const thrown = await card.writeSettings({ mutate: async () => { throw new Error('transport'); } }, [], 1);
  check(thrown.ok === false && thrown.reason === 'error', 'thrown transport error → save failure');
}

console.log('\n[model-scoped effort options (flash+medium regression)]');
{
  // Catalog mirrors the real host shape: per-model reasoning.efforts carry
  // the adapter-authoritative supported levels (DeepSeek = Off/Low/High/Max,
  // no medium) plus defaultEffort; some models declare no reasoning at all.
  const CATALOG = {
    groups: [
      {
        id: 'deepseek-official', name: 'DeepSeek', models: [
          { id: 'deepseek-v4-flash', name: 'Flash', reasoning: { efforts: [
            { id: 'off', name: 'Off' }, { id: 'low', name: 'Low' }, { id: 'high', name: 'High' }, { id: 'max', name: 'Max' }], defaultEffort: 'high' } },
          { id: 'deepseek-v4-pro', name: 'Pro', reasoning: { efforts: [
            { id: 'low', name: 'Low' }, { id: 'max', name: 'Max' }] } },
        ],
      },
      {
        id: 'intelalloc', name: 'IntelAlloc', models: [
          { id: 'gpt-5.6-sol', name: 'Sol', reasoning: { efforts: [
            { id: 'low' }, { id: 'medium' }, { id: 'high' }, { id: 'xhigh' }, { id: 'max' }] } },
        ],
      },
      { id: 'generic', name: 'Generic', models: [{ id: 'local-model', name: 'Local' }] },
    ],
  };
  const values = (provider, model) => card.effortOptionsFor(CATALOG.groups, provider, model);
  const labels = (provider, model) => card.effortOptionsFor(CATALOG.groups, provider, model).map((o) => o.label).join(',');
  const ids = (provider, model) => card.effortOptionsFor(CATALOG.groups, provider, model).map((o) => o.value).join(',');

  check(ids('deepseek-official', 'deepseek-v4-flash') === 'none,off,low,high,max',
    'flash offers only its adapter-supported levels with none FIRST — medium excluded (the fixed bug)');
  check(labels('deepseek-official', 'deepseek-v4-flash') === 'none,Off,Low,High,Max',
    'labels show the host-provided names while values stay ids');
  check(ids('deepseek-official', 'deepseek-v4-pro') === 'none,low,max', 'per-model sets differ (pro has no off/high)');
  check(ids('intelalloc', 'gpt-5.6-sol') === 'none,low,medium,high,xhigh,max',
    'host levels beyond the preset fixed list (xhigh) are offered, order preserved');
  check(values('intelalloc', 'gpt-5.6-sol').every((o) => typeof o.value === 'string' && typeof o.label === 'string'),
    'name-less efforts fall back to their id as label');
  check(ids('generic', 'local-model') === 'none', 'known model without declared reasoning offers only none');
  const fixedFallback = card.effortOptionsFor(CATALOG.groups, 'ghost-provider', 'ghost-model').map((o) => o.value).join(',');
  check(fixedFallback === 'none,off,low,medium,high,max', 'unknown model/provider → fixed-list fallback (behavior unchanged)');
  check(card.effortOptionsFor([], undefined, undefined).length === 6, 'catalog loading/error (empty groups) → fixed-list fallback');

  // The `none` token is the plugin's "do not specify" choice, not a model
  // level (`off` is the level that disables thinking). The dropdown says what
  // it does instead of echoing the raw token.
  const labelFor = (key) => key;
  check(card.effortLabel({ value: 'none', label: 'none' }, labelFor) === 'effortInherit',
    'the none token renders as "follow session", not as a model level');
  check(card.effortLabel({ value: 'off', label: 'Off' }, labelFor) === 'effortOff',
    'the off level renders as "thinking off"');
  check(card.effortLabel({ value: 'high', label: 'High' }, labelFor) === 'High',
    'other adapter levels keep the catalog label');

  // The placeholder is a disabled mismatch marker, never a choice. An unset
  // effort is the same runtime state as none, so the control selects the
  // follow-session option instead of showing "Select…".
  check(card.effortSelectValue({ effort: undefined }, false) === 'none',
    'an unset effort selects the follow-session option');
  check(card.effortSelectValue({ effort: 'high' }, false) === 'high', 'a declared level selects itself');
  check(card.effortSelectValue({ effort: 'max' }, true) === '', 'a mismatched level selects the disabled placeholder');

  // The line under the control must not claim "follows the session" when the
  // route is pinned: the host drops the inherited level on a route change, so
  // nothing is sent and the model's own default applies.
  check(card.effortHintKey({ effort: 'none', provider: undefined, model: undefined }) === 'effortFollowHint',
    'follow under an inherited route explains the session level');
  check(card.effortHintKey({ effort: 'none', provider: 'p', model: 'm' }) === 'effortModelDefaultHint',
    'follow under a pinned route explains the model default');
  check(card.effortHintKey({ effort: 'high', provider: 'p', model: 'm' }) === undefined,
    'a concrete level carries no follow hint');

  // Default coupling: choosing "inherit" clears the role's own effort in the
  // same edit, so a stale fixed level cannot meet the next main model.
  const inheritPatch = card.roleModelPatch(undefined, undefined);
  check(inheritPatch.provider === undefined && inheritPatch.model === undefined
    && inheritPatch.effort === 'none' && inheritPatch.maxTokens === undefined,
    'switching a role to inherit also clears its effort and output cap');
  const pinnedPatch = card.roleModelPatch('p', 'm');
  check(pinnedPatch.provider === 'p' && pinnedPatch.model === 'm' && !('effort' in pinnedPatch),
    'picking a concrete model leaves the effort alone');
  check(source.includes('disabled: locked || !routed') && source.includes("t('maxTokensFollowHint')"),
    'the output cap is inert and explained while the model is inherited');
  check(source.includes("t('maxTokensEmptyHint')"),
    'a pinned role with an empty cap explains that the model default applies');

  const mismatch = (effort, provider, model) => card.effortMismatch(effort, CATALOG.groups, provider, model);
  check(mismatch('medium', 'deepseek-official', 'deepseek-v4-flash') === true, 'flash + medium flagged as mismatch');
  check(mismatch('high', 'deepseek-official', 'deepseek-v4-flash') === false, 'flash + high is fine');
  check(mismatch('none', 'deepseek-official', 'deepseek-v4-flash') === false, 'none never mismatches');
  check(mismatch(undefined, 'deepseek-official', 'deepseek-v4-flash') === false, 'empty effort (inherit) never mismatches');
  check(mismatch('medium', 'ghost-provider', 'ghost-model') === false, 'unknown model → fallback list → no mismatch block');
  check(mismatch('high', 'generic', 'local-model') === true, 'no-reasoning model + explicit level flagged (only none allowed)');
  check(mismatch('high', 'intelalloc', 'gpt-5.6-sol') === false, 'sol + high fine (catalog-driven, not preset-list-driven)');

  // The link that was missing (2026-09-18): every level the card OFFERS must be
  // writable by the configuration paths. The card derives options from the live
  // model catalog while the writers gated on a fixed vocabulary, so a level a
  // model genuinely declares outside that list was selectable but unsaveable
  // (intelalloc xhigh: save failed with "effort is invalid").
  const unwritable = [];
  for (const group of CATALOG.groups) {
    for (const model of group.models) {
      for (const option of card.effortOptionsFor(CATALOG.groups, group.id, model.id)) {
        try {
          validateConfigDocument({
            preset: 'p',
            presets: { p: { oracle: { provider: group.id, model: model.id, effort: option.value } } },
          });
        } catch (error) {
          unwritable.push(`${group.id}/${model.id}:${option.value} (${error.message})`);
        }
      }
    }
  }
  check(unwritable.length === 0,
    `every catalog-offered level is writable by the profile RPC${unwritable.length === 0 ? '' : ` — unwritable: ${unwritable.join('; ')}`}`);
}

console.log('\n[model inherit (issue #11)]');
{
  const catalog = [{ id: 'prov', name: 'Provider', models: [{ id: 'm1', name: 'One' }, { id: 'm2', name: 'Two' }] }];
  const selectOf = (props) => card.ModelSelect({ groups: catalog, status: 'ready', t: (key) => key, ...props });
  const optionsOf = (el) => (Array.isArray(el.children) ? el.children.flat() : [el.children]).filter(Boolean);
  const inheritOption = (el) => optionsOf(el).find((node) => node.type === 'option' && node.props.value === '');

  const empty = selectOf({ provider: undefined, model: undefined, onChange: () => {} });
  check(empty.props.value === '', 'an unconfigured role selects the inherit option');
  check(empty.props.style.background === 'var(--dsw-alias-bg-layer-3)',
    'the model select paints an opaque surface (the native popup inherits it — issue #12)');
  check(inheritOption(empty)?.children?.includes('modelInherit') === true,
    'the inherit option is always present and labelled (no more "no models found" as the value)');

  const pinned = selectOf({ provider: 'prov', model: 'm1', onChange: () => {} });
  check(pinned.props.value === 'prov/m1', 'a pinned route still selects its catalog entry');

  const calls = [];
  const clearing = selectOf({ provider: 'prov', model: 'm1', onChange: (...args) => calls.push(args) });
  clearing.props.onChange({ target: { value: '' } });
  check(calls.length === 1 && calls[0][0] === undefined && calls[0][1] === undefined,
    'picking inherit clears BOTH halves (the only way back from a pinned model)');

  const chosen = [];
  selectOf({ provider: undefined, model: undefined, onChange: (...args) => chosen.push(args) })
    .props.onChange({ target: { value: 'prov/m2' } });
  check(chosen[0]?.[0] === 'prov' && chosen[0]?.[1] === 'm2', 'picking a catalog entry pins both halves');

  const broken = selectOf({ provider: undefined, model: undefined, status: 'error', onChange: () => {} });
  const notice = optionsOf(broken).find((node) => node.type === 'option' && node.props.value === '__catalog__');
  check(broken.props.value === '' && notice?.props.disabled === true && notice.children.includes('modelsError'),
    'a missing catalog is a disabled notice, not the selected value');

  const unknown = selectOf({ provider: 'ghost', model: 'g9', onChange: () => {} });
  check(unknown.props.value === 'ghost/g9', 'an off-catalog configured route still renders its current value');

  // Half a route is unreachable: the editor drafts it as inherit, and saving
  // clears both halves instead of persisting a value the runtime would drop.
  // The fixture keeps every role so the planner does not also plan unrelated
  // `enabled` writes for roles the base lacks.
  const noRouteBase = JSON.parse(JSON.stringify(BASE));
  for (const role of Object.values(noRouteBase.presets.p)) {
    delete role.provider;
    delete role.model;
  }
  const halfBase = JSON.parse(JSON.stringify(noRouteBase));
  halfBase.presets.p.oracle.provider = 'prov';
  const inheritDraft = card.buildDraft(noRouteBase, undefined, noRouteBase);
  const halfDraft = card.buildDraft(halfBase, undefined, halfBase);
  check(inheritDraft.roles.oracle.provider === undefined && inheritDraft.roles.oracle.model === undefined,
    'an unconfigured role drafts as inherit');
  check(halfDraft.roles.oracle.provider === undefined && halfDraft.roles.oracle.model === undefined,
    'half a route drafts as inherit');
  const routedUser = { presets: { p: { oracle: { provider: 'prov', model: 'm1' } } } };
  const clearOps = card.planUserOps(noRouteBase, routedUser, inheritDraft);
  check(clearOps.map((op) => `${op.op}:${op.path.join('.')}`).sort().join(',') === 'unset:presets.p.oracle.model,unset:presets.p.oracle.provider',
    'saving inherit unsets both halves in the user layer');

  const pinnedDraft = card.buildDraft(noRouteBase, undefined, noRouteBase);
  pinnedDraft.roles.oracle = { ...pinnedDraft.roles.oracle, provider: 'prov', model: 'm2' };
  const setOps = card.planUserOps(noRouteBase, {}, pinnedDraft);
  check(setOps.map((op) => `${op.op}:${op.path.join('.')}=${op.value}`).sort().join(',') === 'set:presets.p.oracle.model=m2,set:presets.p.oracle.provider=prov',
    'picking a model writes both halves');
}

// --------------------------------------------------- host icon generations
// 0.2.1 renamed every primitive glyph to `Icon…Outline(Medium|Regular)`: the
// legacy `16`/`14` suffixes and the bare `Icon…Outline` form are gone. The
// advanced toggle used to be an icon-only button, so a glyph that resolved to
// nothing left no control at all — the card simply appeared to have no
// advanced section, hiding maxTokens and temperature behind an invisible
// 8px hotspot.
console.log('\n[host icon generations]');
{
  const modern = {
    Button: {}, Input: {}, Toast: {}, Modal: {},
    IconCheckOutlineMedium: { id: 'check-medium' },
    IconWarningOutlineMedium: { id: 'warning-medium' },
    IconChevronDownOutlineMedium: { id: 'chevron-medium' },
  };
  const modernCard = materialize({ primitives: modern }).exports;
  check(modernCard.resolveIcon(modernCard.ICON_CHEVRON)?.id === 'chevron-medium',
    'the 0.2.1 chevron name resolves (OutlineMedium)');
  check(modernCard.resolveIcon(modernCard.ICON_WARNING)?.id === 'warning-medium',
    'the 0.2.1 warning glyph resolves, so role warnings are visible again');
  const legacyOnly = { Button: {}, Input: {}, IconChevronDownOutline14: { id: 'chevron-legacy' } };
  check(materialize({ primitives: legacyOnly }).exports.resolveIcon(card.ICON_CHEVRON)?.id === 'chevron-legacy',
    'a legacy 14-suffix host still resolves its own glyph');
  const bareOnly = { Button: {}, Input: {}, IconChevronDownOutline: { id: 'chevron-bare' } };
  check(materialize({ primitives: bareOnly }).exports.resolveIcon(card.ICON_CHEVRON)?.id === 'chevron-bare',
    'the bare Icon…Outline form still resolves');
  const glyphless = materialize({ primitives: { Button: {}, Input: {} } }).exports;
  check(glyphless.resolveIcon(glyphless.ICON_CHEVRON) === null,
    'a host without any known glyph yields null, not a stand-in component');
  const at = source.indexOf("'aria-label': t('advanced')");
  const toggle = at < 0 ? '' : source.slice(at, at + 800);
  check(toggle.includes("t('advanced'),") && toggle.includes('renderIcon(ui, ICON_CHEVRON'),
    'the advanced toggle carries a text label as well as the glyph');
}

// ------------------------------------------------------- advanced layout
// `Field` defaults to the horizontal control row (`flex: 1 1 160px`). Reused
// inside a COLUMN container that basis becomes a 160px-tall floor, which is
// what opened a band of empty space under the seat-prompt textarea; the
// textarea also inherited the single-line `height: 30` and a content-box
// width, so it hugged the top and spilled past the card's padding.
console.log('\n[advanced layout]');
{
  check(source.includes("flex: grow ? '1 1 160px' : '0 0 auto'"),
    'a field can opt out of the horizontal flex sizing');
  const at = source.indexOf('COUNCIL_ROLE_IDS.includes(roleId) ? React.createElement(Field');
  const block = at < 0 ? '' : source.slice(at, at + 1000);
  check(block.includes('grow: false'),
    'the seat prompt sits in a column, so it no longer reserves a 160px row');
  check(block.includes("boxSizing: 'border-box'") && block.includes("height: 'auto'"),
    'the textarea overrides the single-line height and the content-box width');
  check(source.includes("t(roleId === COUNCIL_ROLE_ID ? 'councilPrompt' : 'personaAppend')"),
    'the synthesizer names its prompt as a synthesis prompt, not a seat prompt');
  check(source.includes("councilPrompt: '合成提示词（追加）'") && source.includes("councilPrompt: 'Synthesis prompt (appended)'"),
    'the synthesis prompt is localized in both languages');
  check(source.includes("React.createElement(Field, { label: t('displayName'), grow: false }"),
    'the new-profile dialog uses the same non-growing field');
}

// ------------------------------------------------------- save fence freshness
// `run()` used to send the revision captured in React state. An accepted
// mutation bumps it, and the settings row restarts right after, which can bump
// it again: the next save was then rejected as "changed in another window" and
// stayed rejected forever — including after the user removed the value that
// looked like the trigger.
console.log('\n[save fence freshness]');
{
  check(typeof card.liveRevision === 'function', 'the fence resolver is exported for tests');
  check(card.liveRevision({ getSnapshot: () => ({ revision: 'r2' }) }, 'r1') === 'r2',
    'the live snapshot revision wins over the state copy');
  check(card.liveRevision({}, 'r1') === 'r1', 'a scope without getSnapshot falls back to the state revision');
  check(card.liveRevision({ getSnapshot: () => { throw new Error('gone'); } }, 'r1') === 'r1',
    'a throwing snapshot falls back instead of blocking the write');
  check(card.liveRevision({ getSnapshot: () => ({}) }, 'r1') === 'r1', 'a snapshot without a revision falls back');
  check(source.includes('liveRevision(scope, snap.revision)'),
    'the save path reads the fence live');
  check((source.match(/liveRevision\(scope, snap\.revision\)/g) ?? []).length >= 2,
    'a conflict is retried once with a freshly read fence');
  check(source.includes('setSnap(scope.getSnapshot());') && source.includes("t(result.reason === 'conflict' ? 'profileConflict' : 'profileSaveFailed')"),
    'a failed save resyncs the snapshot so a manual retry is not stuck');
}

// --------------------------------------------------- advanced write types
// The advanced inputs report strings; the namespace document requires positive
// integers. Writing the raw draft rejected the whole document, so the card
// looked like it could not save at all — and an emptied box wrote '' instead of
// unsetting the field.
console.log('\n[advanced write types]');
{
  const base = JSON.parse(JSON.stringify(BASE));
  const draft = card.buildDraft(base, base.advanced, base);
  draft.roles.librarian.maxTokens = '384000';
  draft.roles.librarian.temperature = '0.3';
  const ops = card.planUserOps(base, {}, draft);
  const maxSet = ops.find((op) => op.op === 'set' && op.path.join('.') === 'advanced.roles.librarian.maxTokens');
  const tempSet = ops.find((op) => op.op === 'set' && op.path.join('.') === 'advanced.roles.librarian.temperature');
  check(maxSet?.value === 384000 && typeof maxSet.value === 'number',
    'a typed maxTokens is written as a number, not the input string');
  check(tempSet?.value === 0.3 && typeof tempSet.value === 'number',
    'a typed temperature is written as a number');
  const cleared = card.buildDraft(base, base.advanced, base);
  cleared.roles.librarian.maxTokens = '';
  const unsetOps = card.planUserOps(base, { advanced: { roles: { librarian: { maxTokens: 384000 } } } }, cleared);
  check(unsetOps.some((op) => op.op === 'unset' && op.path.join('.') === 'advanced.roles.librarian.maxTokens'),
    'clearing the box unsets the field instead of writing an empty string');
  check(!unsetOps.some((op) => op.op === 'set' && op.path.join('.') === 'advanced.roles.librarian.maxTokens'),
    'no string value reaches the document');
}

console.log('\n[rc.2 contract + baseline preservation]');
{
  const events = runApply(card);
  check(card.inject.includes('configForms') && !card.inject.includes('settingsScope'), 'rc.2 configForms service replaces the removed settingsScope');
  check(events.served?.join(',') === 'oh-my-dsh-slim', 'card is registered only while its namespace is served');
  check(events.disposers?.length === 1, 'whileServed lifecycle disposer is owned by ctx.effect');
  events.disposers?.forEach((dispose) => dispose());
  check(events.disposed === true, 'disposing the client removes its whileServed registration');
  check(source.includes('writeSettings(scope, writeOps, liveRevision(scope, snap.revision))'), 'bundled settings writes pass the rc.2 revision fence (read live, not from state)');
  check(source.includes('result === false'), 'a rejected write is surfaced instead of reported as saved');
  const legacy = readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', 'legacy', 'v0.5.3', 'npm-package', 'client', 'client.js'), 'utf8').replaceAll('\r\n', '\n');
  // The 0.8.0 council UI intentionally changes RoleRow and the card layout, so
  // the historical byte comparison covers the pure helpers (write planner,
  // draft builder, profile serialization) up to RoleRow; the card itself is
  // exercised by the behavioral checks in this file.
  const helperRegion = (text) => text.slice(text.indexOf('    function parseAdvancedNumber'), text.indexOf('    function RoleRow(')).replaceAll('\r\n', '\n');
  // Whole-function substitution for helpers whose changes are intentional.
  // Field-level replaces would also eat the same identifiers elsewhere.
  const extractHelper = (text, name) => {
    const at = text.indexOf(`function ${name}(`);
    if (at < 0) return undefined;
    const comment = text.lastIndexOf('/**', at);
    const start = comment >= 0 && text.slice(comment, at).includes('*/') ? comment : at;
    const end = text.indexOf('\n    }\n', at);
    return end < 0 ? undefined : text.slice(start, end + '\n    }\n'.length);
  };
  const currentBuildDraft = extractHelper(source, 'buildDraft');
  const legacyBuildDraft = extractHelper(legacy, 'buildDraft');
  // ModelSelect has no docblock of its own; bound it at the definition line so
  // the substitution cannot swallow the helpers above it.
  const functionBlock = (text, name) => {
    const at = text.indexOf(`    function ${name}(`);
    if (at < 0) return undefined;
    const end = text.indexOf('\n    }\n', at);
    return end < 0 ? undefined : text.slice(at, end + '\n    }\n'.length);
  };
  const currentModelSelect = functionBlock(source, 'ModelSelect');
  const legacyModelSelect = functionBlock(legacy, 'ModelSelect');
  // Field gained a `grow` switch: the horizontal default became conditional so
  // a field inside a COLUMN container does not reserve a 160px-tall row.
  const currentField = functionBlock(source, 'Field');
  const legacyField = functionBlock(legacy, 'Field');
  // 0.8.6: planUserOps coerces the advanced numeric fields before writing (the
  // input reports strings, and the document requires integers) and treats an
  // emptied box as unset. Normalize back to the legacy loop.
  const currentAdvancedOps = `        for (const field of ADVANCED_FIELDS) {
          const path = ['advanced', 'roles', roleId, field];
          // The draft holds what the input element reports: a STRING, and ''
          // once the user clears it. The namespace document requires a
          // positive integer, so writing the raw value rejected the whole
          // document — the save looked impossible even after the field was
          // emptied. Coerce here (the card already gates saving on a valid
          // number) and treat an empty box as "unset".
          const raw = d[field];
          const dv = raw === undefined || raw === '' ? undefined : parseAdvancedNumber(raw, field);
          const uv = getPath(user, path);
          if (dv === undefined || dv === null) {
            if (uv !== undefined) ops.push({ op: 'unset', path });
          } else if (!deepEqualJson(uv, dv)) {
            ops.push({ op: 'set', path, value: dv });
          }
        }
`;
  const legacyAdvancedOps = `        for (const field of ADVANCED_FIELDS) {
          const path = ['advanced', 'roles', roleId, field];
          const dv = d[field];
          const uv = getPath(user, path);
          if (dv === undefined) {
            if (uv !== undefined) ops.push({ op: 'unset', path });
          } else if (!deepEqualJson(uv, dv)) {
            ops.push({ op: 'set', path, value: dv });
          }
        }
`;
  const derivedSkip = "          // council.enabled is derived from the seats; never write it.\n          if (field === 'enabled' && DERIVED_ENABLED_ROLES.has(roleId)) continue;\n";
  const derivedTextOps = "        for (const field of ADVANCED_TEXT_FIELDS) {\n          const path = ['advanced', 'roles', roleId, field];\n          const dv = d[field];\n          const uv = getPath(user, path);\n          if (dv === undefined || dv === '') {\n            if (uv !== undefined) ops.push({ op: 'unset', path });\n          } else if (!deepEqualJson(uv, dv)) {\n            ops.push({ op: 'set', path, value: dv });\n          }\n        }\n";
  const derivedTextAdvanced = "        for (const field of ADVANCED_TEXT_FIELDS) {\n          const value = role[field];\n          if (value === undefined || value === '' || deepEqualJson(value, baseRole[field])) continue;\n          advanced[field] = value;\n        }\n";
  const normalize = (text) => {
    let out = text;
    // New profile-selection/write helpers have no legacy counterpart.
    for (const name of ['selectionInRoster', 'profileSaveMode', 'writeSettings', 'canDeleteProfile', 'deleteErrorKey']) {
      const block = extractHelper(out, name);
      if (block === undefined) continue;
      const before = out;
      // Drop the block together with its surrounding blank line/indent so the
      // historical comparison sees the two neighbouring helpers adjacent.
      out = out.replace(`\n\n    ${block}\n`, '\n\n');
      if (out === before) out = out.replace(block, '');
    }
    // The default-profile selection now rejects ids outside the roster, and
    // profileSaveMode replaces the old inline bundled/custom branch.
    for (const name of ['normalizeProfileRoster', 'resolveInitialSelection']) {
      const current = extractHelper(out, name);
      const previous = extractHelper(legacy, name);
      if (current !== undefined && previous !== undefined) out = out.replace(current, previous);
    }
    return out
      // 0.8.2 adds the profile-delete RPC to the adapter; the historical call
      // shapes are unchanged.
      .replaceAll("        delete: (payload) => call(PROFILE_RPC_METHODS.delete, payload),\n", '')
      .replaceAll('await scope.mutate(writeOps, snap.revision);', 'await scope.mutate(writeOps);')
      // 0.2 primitives renamed the icon exports; the card resolves them at runtime.
      .replaceAll('renderIcon(ui, ICON_WARNING, { size: 14 })', 'React.createElement(ui.IconWarningOutline16, { size: 14 })')
      .replaceAll('renderIcon(ui, ICON_CHECK, { size: 14 })', 'React.createElement(ui.IconCheckOutline16, { size: 14 })')
      .replaceAll('renderIcon(ui, ICON_CHEVRON, ', 'React.createElement(ui.IconChevronDownOutline14, ')
      // 0.2 renders the card as a settings page; it opens expanded by default.
      .replaceAll(
      [
        "      // Expanded by default: on DSH 0.2 the card is a settings page (the",
        "      // `settings.section` slot), so the content should be visible on entry",
        "      // instead of hiding behind an extra click. The header stays a toggle.",
        "      const [cardOpen, setCardOpen] = React.useState(true);",
      ].join('\n'),
      [
        "      // Collapsed by default (GUI acceptance): the tab lays out bare slot",
        "      // cards with no host chrome — unlike built-in cards there is no",
        "      // host-provided disclosure wrapper, so the card draws its own.",
        "      const [cardOpen, setCardOpen] = React.useState(false);",
      ].join('\n'),
      )
      // DSH 0.3 moved the catalog to `remote.models.catalog()` and probes the
      // optional namespace through `ctx.get`; the behavioral checks above cover
      // both generations. Normalize the two-generation loader and its reader
      // prop back to the legacy 0.2 shape for the historical comparison.
      .replaceAll(
        '    function SettingsCard({ scope, connection, remote, getService, t }) {',
        '    function SettingsCard({ scope, connection, remote, t }) {',
      )
      .replaceAll(
      [
        "      const loadModels = React.useCallback(() => {",
        "        let alive = true;",
        "        loadModelCatalog(remote, getService).then((next) => {",
        "          if (alive) setModels(next);",
        "        });",
        "        return () => { alive = false; };",
        "      }, [remote, getService]);",
        "      React.useEffect(() => loadModels(), [loadModels]);",
      ].join('\n'),
      [
        "      const loadModels = React.useCallback(() => {",
        "        // DSH 0.1.2: the model catalog moved behind the host remote face",
        "        // (ctx.remote.session.modelCatalog()); 0.1.1's connection.api.llm is",
        "        // gone. Degrade to the error notice when the face is unavailable so",
        "        // the card still renders with configured values intact.",
        "        if (remote?.session?.modelCatalog === undefined) {",
        "          setModels({ status: 'error', groups: [] });",
        "          return;",
        "        }",
        "        Promise.resolve(remote.session.modelCatalog()).then((response) => {",
        "          if (response?.ok !== true || response.value === undefined) {",
        "            setModels({ status: 'error', groups: [] });",
        "            return;",
        "          }",
        "          const groups = (response.value.groups ?? []).map((group) => ({",
        "            id: group.id,",
        "            name: group.name,",
        "            models: group.models.map((model) => ({",
        "              id: model.id,",
        "              name: model.name,",
        "              // reasoning.efforts are the per-model supported effort levels;",
        "              // the effort dropdown and its mismatch check read them here.",
        "              ...(model.reasoning === undefined ? {} : { reasoning: model.reasoning }),",
        "            })),",
        "          }));",
        "          setModels({ status: 'ready', groups });",
        "        }).catch(() => setModels({ status: 'error', groups: [] }));",
        "      }, [remote]);",
        "      React.useEffect(() => { loadModels(); }, [loadModels]);",
      ].join('\n'),
      )
      // 0.8.0 makes the editor inherit missing roles from the shipped base (so a
      // release that adds roles cannot silently enable them) and derives the
      // council synthesizer's enabled bit from its seats. Normalize those
      // intentional changes back to the legacy text before comparing.
      .replaceAll(currentBuildDraft, legacyBuildDraft)
      // 0.8.5 (issue #11) turns "inherit the session model" into a first-class
      // option and stops rendering the catalog notice as the selected value;
      // the behavioral checks above cover the new control.
      .replaceAll(currentModelSelect, legacyModelSelect ?? currentModelSelect)
      .replaceAll(currentField, legacyField ?? currentField)
      .replaceAll(derivedSkip, '')
      .replaceAll(currentAdvancedOps, legacyAdvancedOps)
      .replaceAll("          if (field === 'enabled' && DERIVED_ENABLED_ROLES.has(roleId)) continue;\n", '')
      .replaceAll(derivedTextOps, '')
      .replaceAll(derivedTextAdvanced, '')
      .replaceAll('buildDraft(effective, effective?.advanced, baseline ?? config)', 'buildDraft(effective, effective?.advanced)')
      .replaceAll('buildDraft(editEffective, editEffective?.advanced, base)', 'buildDraft(editEffective, editEffective?.advanced)')
      .replaceAll('buildDraft(base, base?.advanced, base)', 'buildDraft(base, base?.advanced)')
      // 0.8.8 (issue #12): the shared control style paints the card surface
      // instead of `transparent`, because Windows/Linux composites the native
      // <select> popup over the control's own background-color. The closed
      // control sits on that same surface, so nothing visible changed.
      .replaceAll([
        "    // A native <select> hands its own background-color to the popup, and",
        "    // Windows/Linux Blink draws that popup itself — macOS uses the AppKit menu",
        "    // and ignores CSS, which is why the desktop app never showed the report.",
        "    // `transparent` composited the option list onto white while the option text",
        "    // stayed light: a white-on-white menu whose entries only surfaced under the",
        "    // pointer's highlight (issue #12). Painting the card surface token keeps a",
        "    // closed control visually unchanged and gives the popup a real backdrop.",
        '',
      ].join('\n'), '')
      .replaceAll("color: color.text, background: 'var(--dsw-alias-bg-layer-3)'", "color: color.text, background: 'transparent'");
  };
  const normalizedCurrent = normalize(helperRegion(source));
  const normalizedLegacy = normalize(helperRegion(legacy));
  if (normalizedCurrent !== normalizedLegacy) {
    let at = 0;
    while (at < normalizedCurrent.length && normalizedCurrent[at] === normalizedLegacy[at]) at++;
    console.log('  normalized diff at ' + at);
    console.log('  current: ' + JSON.stringify(normalizedCurrent.slice(Math.max(0, at - 120), at + 520)));
    console.log('  legacy:  ' + JSON.stringify(normalizedLegacy.slice(Math.max(0, at - 120), at + 520)));
  }
  check(normalizedCurrent === normalizedLegacy, 'historical helpers and complete card behavior are preserved apart from the rc.2 revision argument and the icon-name adaptation');
  for (const [manifestPath, expectedClient] of [['package.json', './npm-package/client/client.js'], ['npm-package/package.json', './client/client.js']]) {
    const manifest = JSON.parse(readFileSync(join(dirname(fileURLToPath(import.meta.url)), '..', manifestPath), 'utf8'));
    check(manifest.exports['./client'] === expectedClient, manifestPath + ': client export resolves the restored bundle');
    check(manifest.dsh.client.platform === 'web' && manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-plugin-manager') && manifest.dsh.client.inject.includes('@deepseek-ai/dsh-client-ui-settings'), manifestPath + ': rc.2 browser dependency owners are declared');
  }
}
console.log(failures === 0 ? '\nCLIENT CARD: ALL CHECKS PASSED' : `\nCLIENT CARD: ${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
