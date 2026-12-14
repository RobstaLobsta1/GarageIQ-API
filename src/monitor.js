// Optional, best-effort Discord monitoring. Only fixed operational metadata is sent.
const ALLOWED_EVENTS = new Set(['received', 'completed', 'failed', 'provider_rate_limited']);
const ALLOWED_ROUTES = new Set(['/chat', '/analyze']);

function validWebhook(value) {
  try {
    const url = new URL(value);
    return url.protocol === 'https:' && !url.username && !url.password && !url.port &&
      ['discord.com', 'discordapp.com'].includes(url.hostname) &&
      /^\/api\/webhooks\/\d+\/[A-Za-z0-9_-]+$/.test(url.pathname) && !url.search && !url.hash;
  } catch { return false; }
}

function createMonitor({ webhookURL, fetchFn = globalThis.fetch, now = Date.now,
                         timeoutMs = 1500, maxPending = 20 } = {}) {
  const enabled = validWebhook(webhookURL) && typeof fetchFn === 'function';
  const queue = [];
  let inFlight = false, blockedUntil = 0;

  async function drain() {
    if (inFlight || !queue.length || now() < blockedUntil) return;
    inFlight = true;
    const message = queue.shift();
    const controller = new AbortController();
    let timer;
    try {
      // Race as well as abort: even an uncooperative transport cannot stall the queue.
      const timeout = new Promise((_, reject) => {
        timer = setTimeout(() => { controller.abort(); reject(new Error('timeout')); }, timeoutMs);
        timer.unref?.();
      });
      const response = await Promise.race([fetchFn(webhookURL, {
        method: 'POST', redirect: 'error', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(message), signal: controller.signal
      }), timeout]);
      if (response.status === 429) {
        const retry = Number(response.headers?.get?.('retry-after'));
        blockedUntil = now() + Math.min(60_000, Math.max(1000, Number.isFinite(retry) && retry > 0 ? retry * 1000 : 5000));
        queue.length = 0; // Best effort: drop rather than retry or create a backlog.
      }
    } catch {
      // Never expose webhook URLs, request payloads or transport errors in logs.
    } finally {
      clearTimeout(timer);
      inFlight = false;
      if (queue.length && now() >= blockedUntil) void drain();
    }
  }

  return {
    notify(event, route, requestID, elapsedMs) {
      if (!enabled || !ALLOWED_EVENTS.has(event) || !ALLOWED_ROUTES.has(route) ||
          typeof requestID !== 'string' || !/^[0-9a-f-]{36}$/i.test(requestID) ||
          now() < blockedUntil || queue.length + Number(inFlight) >= maxPending) return;
      // Construct a fixed string, never serialize request/response data or errors.
      const duration = Number.isFinite(elapsedMs) && elapsedMs >= 0
        ? ` duration_ms=${Math.min(86400000, Math.round(elapsedMs))}` : '';
      queue.push({ content: `GarageIQ event=${event} route=${route} request_id=${requestID}${duration}`,
                   allowed_mentions: { parse: [] } });
      void drain();
    }
  };
}

module.exports = { createMonitor, validWebhook };
