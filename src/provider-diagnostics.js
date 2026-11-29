// Only fixed categories and validated identifiers belong in operational logs.
function categoryForStatus(status) {
  if (status === 400 || status === 422) return 'invalid_request';
  if (status === 401) return 'provider_authentication';
  if (status === 403) return 'provider_permission';
  if (status === 404) return 'provider_resource_missing';
  if (status === 429) return 'provider_rate_or_quota';
  if (status >= 500 && status <= 599) return 'provider_server_error';
  return 'provider_rejected';
}

function logProviderFailure(response, { route, requestID, logger = console.error } = {}) {
  const status = Number.isInteger(response?.status) && response.status >= 100 && response.status <= 599
    ? response.status : 0;
  const safeRoute = route === '/chat' || route === '/analyze' ? route : 'unknown';
  const safeRequestID = typeof requestID === 'string' && /^[a-f0-9-]{36}$/i.test(requestID)
    ? requestID : 'unknown';
  const rawProviderID = response?.headers?.get?.('x-request-id');
  const providerID = typeof rawProviderID === 'string' && /^req_[A-Za-z0-9_-]{1,100}$/.test(rawProviderID)
    ? rawProviderID : 'unavailable';
  logger('[provider]', `route=${safeRoute}`, `request_id=${safeRequestID}`,
    `status=${status}`, `category=${categoryForStatus(status)}`, `provider_request_id=${providerID}`);
}

module.exports = { categoryForStatus, logProviderFailure };
