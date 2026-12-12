import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import vm from 'node:vm';
import { coreUrl } from '../scripts/core-path.mjs';

const busSource = readFileSync(coreUrl('packages/core/client-bus.js'), 'utf8');
const panelsSource = readFileSync(coreUrl('lib/native-panels.js'), 'utf8');
const telemetrySource = readFileSync(new URL('../plugins/telemetry/telemetry-panels.js', import.meta.url), 'utf8');

function createHarness() {
  const storage = new Map();
  const states = [];
  let cursor = 0;
  const h = (type, props, ...children) => ({ type, props: props || {}, children: children.flat(Infinity).filter(c => c != null && c !== false) });
  const R = {
    Fragment: Symbol('Fragment'),
    createElement: h,
    useState(init) {
      const i = cursor++;
      if (!(i in states)) states[i] = typeof init === 'function' ? init() : init;
      return [states[i], next => { states[i] = typeof next === 'function' ? next(states[i]) : next; }];
    },
    useEffect() {},
    useRef: value => ({ current: value }),
    useMemo: fn => fn(),
    useCallback: fn => fn,
    useId: () => 'id-1',
    useSyncExternalStore: (_sub, get) => get()
  };
  const Simple = ({ children, ...rest }) => h('div', rest, ...(Array.isArray(children) ? children : [children]));
  const ctx = vm.createContext({
    __agyInstalledModules: ['telemetry'],
    React: R,
    localStorage: { getItem: key => storage.get(key) ?? null, setItem: (key, value) => storage.set(key, String(value)) },
    document: { head: { append() {} }, createElement: () => ({ dataset: {}, style: {}, setAttribute() {}, remove() {} }) },
    Intl,
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    HC: Simple, IC: Simple, JC: Simple, KC: Simple, GC: Simple,
    Uy: ({ children, ...p }) => h('button', p, ...(Array.isArray(children) ? children : [children])),
    XP: p => h('input', { type: 'checkbox', ...p }),
    UP: ({ label, description, rightElement, ...p }) => h('div', p, label, description, rightElement),
    TP: Simple, VP: Simple,
    dq: ({ name }) => h('span', null, name),
    k0: Simple, Sy: Simple, kT: Simple, lT: Simple, mT: Simple, nT: Simple
  });
  ctx.__agyDashboard = {
    modelIdentity: value => value,
    timestampToMs: value => value,
    resolveWeeklyQuotaWindow: () => null,
    dateRange: () => ({ start: 0, end: 1 }),
    summarizeRequests: () => ({ requests: [], models: [], points: [] }),
    subscriptionIdentity: () => ({ family: 'pro', style: 'pro', label: 'Pro' }),
    distributionModels: () => [],
    annotateCacheAnomalies: () => new Map(),
    annotateCacheDrops: () => new Map()
  };
  vm.runInContext(busSource, ctx);
  vm.runInContext(panelsSource, ctx);
  vm.runInContext(telemetrySource, ctx);
  const options = { enabled: true, language: 'en', overviewRange: 'weeklyQuota', liveBurnEnabled: false };
  const panels = ctx.__agyPanels({
    t: value => value,
    version: '2.1.0',
    defaults: options,
    options: () => options,
    settingsError: () => '',
    state: () => null,
    dashboard: () => null,
    account: () => null,
    estimates: () => [],
    capabilities: () => ({ models: [] }),
    subscribe: () => () => {},
    revision: () => 0,
    loadDashboard: async () => {},
    modules: () => [{ id: 'telemetry', active: true, displayName: { 'zh-CN': '统计与额度', en: 'Telemetry & Quota' }, description: { 'zh-CN': '统计' }, bytes: 0 }],
    hasModule: () => true,
    hasModuleCenter: true,
    consumeRequestedTab: () => ''
  });
  return { ctx, panels, storage };
}

function expand(node) {
  if (node == null || typeof node === 'boolean') return node;
  if (typeof node === 'string' || typeof node === 'number') return String(node);
  if (Array.isArray(node)) return node.map(expand);
  if (typeof node.type === 'function') return expand(node.type({ ...(node.props || {}), children: node.children }));
  return { ...node, children: (node.children || []).map(expand) };
}

function find(node, testId) {
  if (!node || typeof node !== 'object') return null;
  if (Array.isArray(node)) {
    for (const child of node) { const hit = find(child, testId); if (hit) return hit; }
    return null;
  }
  if (node.props?.['data-testid'] === testId) return node;
  for (const child of node.children || []) { const hit = find(child, testId); if (hit) return hit; }
  return null;
}

test('telemetry panel registers its overview tab and settings group, and unload removes both without throwing', () => {
  const { ctx, panels, storage } = createHarness();

  const tabs = ctx.__agyModuleBus.listTabs();
  assert.ok(tabs.some(spec => spec.id === 'overview' && spec.moduleId === 'telemetry'));
  const groups = ctx.__agyModuleBus.listSettingsGroups();
  assert.ok(groups.some(spec => spec.moduleId === 'telemetry' && spec.groups.length === 2));

  const page = expand(panels.Page({}));
  assert.ok(find(page, 'agy-tab-overview'));
  assert.ok(find(page, 'agy-refresh-dashboard'));

  storage.set('agy-max:settings-cat', 'telemetry');
  const settings = expand(panels.Settings({}));
  assert.ok(find(settings, 'agy-setting-row-contextRing'));
  assert.equal(find(settings, 'agy-module-drawer')?.props?.['data-module-id'], 'telemetry');

  const unload = ctx.__agyModuleBus.unload('telemetry');
  assert.equal(unload.ok, true);
  assert.equal(ctx.__agyModuleBus.listTabs().length, 0);
  assert.equal(ctx.__agyModuleBus.listSettingsGroups().length, 0);

  const pageAfter = expand(panels.Page({}));
  assert.equal(find(pageAfter, 'agy-tab-overview'), null);
  const settingsAfter = expand(panels.Settings({}));
  assert.equal(find(settingsAfter, 'agy-setting-row-contextRing'), null);
  assert.equal(find(settingsAfter, 'agy-module-drawer'), null);
});
