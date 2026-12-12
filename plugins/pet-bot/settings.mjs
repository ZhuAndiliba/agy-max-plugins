export const PET_BOT_DEFAULTS = Object.freeze({
  petBotEnabled: false,
  petVisible: true,
  petScale: 1,
  petWorkspaceDir: '',
  petModel: 'flash',
  petNotifyMode: 'card',
  petQuietFrom: '23:00',
  petQuietTo: '08:00',
  petMaxProactivePerDay: 8,
  petAllowAllOps: true
});

export const PET_BOT_KEYS = Object.freeze(Object.keys(PET_BOT_DEFAULTS));

export const PET_NOTIFY_MODE_OPTIONS = Object.freeze(['card', 'system', 'off']);
export const PET_SCALE_MIN = 0.6;
export const PET_SCALE_MAX = 1.4;
const QUIET_TIME_RE = /^(?:[01]\d|2[0-3]):[0-5]\d$/;
const PET_MODEL_RE = /^[a-zA-Z0-9._:/ ()+-]{1,120}$/;

// Registered with the core settings store while the plugin is loaded (see module.json settingsSchema).
export const PLUGIN_SETTINGS = Object.freeze({
  defaults: PET_BOT_DEFAULTS,
  validate(key, value) {
    if (key === 'petNotifyMode') return PET_NOTIFY_MODE_OPTIONS.includes(value);
    if (key === 'petScale') return typeof value === 'number' && Number.isFinite(value) && value >= PET_SCALE_MIN && value <= PET_SCALE_MAX;
    if (key === 'petWorkspaceDir') return typeof value === 'string' && value.length <= 512 && !/[\x00-\x1f]/.test(value);
    if (key === 'petModel') return typeof value === 'string' && PET_MODEL_RE.test(value.trim());
    if (key === 'petQuietFrom' || key === 'petQuietTo') return typeof value === 'string' && (value.trim() === '' || QUIET_TIME_RE.test(value.trim()));
    if (key === 'petMaxProactivePerDay') return Number.isInteger(value) && value >= 0 && value <= 100;
    return typeof value === 'boolean';
  },
  coerce(key, value) {
    if (key === 'petScale') return Math.round(value * 100) / 100;
    if (key === 'petWorkspaceDir' || key === 'petQuietFrom' || key === 'petQuietTo') return value.trim();
    if (key === 'petModel') return value.trim() || 'flash';
    return value;
  }
});
