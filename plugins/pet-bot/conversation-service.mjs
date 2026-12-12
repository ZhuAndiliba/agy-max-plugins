// Antigravity's local ConversationService, reached with the address and CSRF token the language server
// hands to its sidecars. The plugin runs inside that sidecar, so it reads them from its own environment.
const LOOPBACK_ADDRESS_RE = /^(?:127\.0\.0\.1|localhost|\[::1\]):\d{1,5}$/i;

export function createConversationService(env = process.env, fetcher = globalThis.fetch) {
  const endpoint = () => {
    const addr = String(env.ANTIGRAVITY_LS_ADDRESS || '').trim();
    const csrf = String(env.ANTIGRAVITY_CSRF_TOKEN || '').trim();
    return csrf && LOOPBACK_ADDRESS_RE.test(addr) ? { addr, csrf } : null;
  };
  return {
    available: () => Boolean(endpoint()),
    async call(method, body = {}, { timeoutMs = 15000 } = {}) {
      const target = endpoint();
      if (!target) throw new Error('Antigravity ConversationService 不可用');
      const cleanMethod = String(method || '').replace(/^\/+/, '');
      if (!/^[A-Za-z][A-Za-z0-9]*$/.test(cleanMethod)) throw new Error(`无效的 ConversationService 方法名: ${cleanMethod}`);
      const res = await fetcher(`http://${target.addr}/product.v1.ConversationService/${cleanMethod}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'Connect-Protocol-Version': '1', 'x-antigravity-csrf-token': target.csrf },
        body: JSON.stringify(body && typeof body === 'object' ? body : {}),
        signal: AbortSignal.timeout(Math.max(1000, Number(timeoutMs) || 15000))
      });
      const text = await res.text();
      let data = {};
      if (text) {
        try { data = JSON.parse(text); } catch { data = { message: text.slice(0, 300) }; }
      }
      if (!res.ok) throw new Error(data?.message || data?.error || `ConversationService/${cleanMethod} HTTP ${res.status}`);
      return data;
    }
  };
}
