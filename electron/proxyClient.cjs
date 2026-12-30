const WebSocket = require('ws');

function createProxyClient({ backendManager, secretsStore, onWsEvent }) {
  const sockets = new Map();

  function buildAuthHeaders(extraHeaders = {}) {
    const status = backendManager.getStatus();
    const headers = { ...extraHeaders };
    if (status.isRemote) {
      const remoteKey = secretsStore.getRemoteApiKeyDecrypted();
      if (remoteKey) {
        headers.Authorization = `Bearer ${remoteKey}`;
      }
    } else {
      const sessionKey = secretsStore.getExtraSecretDecrypted('sessionApiKey');
      if (sessionKey) {
        headers['X-Session-API-Key'] = sessionKey;
      }
    }
    return headers;
  }

  async function apiRequest({ method = 'GET', path: apiPath, body, headers = {}, injectProfileId }) {
    const status = backendManager.getStatus();
    const cleanPath = apiPath.startsWith('/') ? apiPath : `/${apiPath}`;
    const url = `${status.baseUrl}${cleanPath}`;
    const reqHeaders = buildAuthHeaders({
      'Content-Type': 'application/json',
      ...headers,
    });

    // Inject LLM API key securely in main process when saving/testing settings or LLM profiles
    let outgoingBody = body;
    if (injectProfileId && outgoingBody && typeof outgoingBody === 'object') {
      const decryptedLlmKey = secretsStore.getLlmKeyDecrypted(injectProfileId);
      if (decryptedLlmKey) {
        outgoingBody = { ...outgoingBody, llm_api_key: decryptedLlmKey };
      }
    }

    try {
      const res = await fetch(url, {
        method,
        headers: reqHeaders,
        body: outgoingBody !== undefined && method !== 'GET' ? JSON.stringify(outgoingBody) : undefined,
      });

      const contentType = res.headers.get('content-type') || '';
      let data = null;
      if (contentType.includes('application/json')) {
        data = await res.json();
      } else {
        data = await res.text();
      }

      if (!res.ok) {
        const rawErr =
          (data && typeof data === 'object' && (data.detail || data.message || data.error)) ||
          `HTTP ${res.status}`;
        return {
          ok: false,
          status: res.status,
          data,
          error: secretsStore.redactSecrets(String(rawErr)),
        };
      }

      return { ok: true, status: res.status, data };
    } catch (err) {
      return {
        ok: false,
        status: 0,
        data: null,
        error: secretsStore.redactSecrets(err && err.message ? err.message : 'Backend unreachable'),
      };
    }
  }

  function connectConversationWs(conversationId) {
    disconnectConversationWs(conversationId);

    const status = backendManager.getStatus();
    const wsBase = status.baseUrl.replace(/^http:/i, 'ws:').replace(/^https:/i, 'wss:');
    const wsUrl = `${wsBase}/sockets/events/${encodeURIComponent(conversationId)}?resend_mode=all`;

    let closedByUser = false;
    let retryAttempt = 0;
    let retryTimer = null;

    const openSocket = () => {
      if (closedByUser) return;
      onWsEvent({ conversationId, state: retryAttempt > 0 ? 'reconnecting' : 'connecting' });

      const ws = new WebSocket(wsUrl, {
        headers: buildAuthHeaders(),
      });

      sockets.set(conversationId, {
        close: () => {
          closedByUser = true;
          if (retryTimer) clearTimeout(retryTimer);
          try {
            ws.close();
          } catch {
            // ignore
          }
        },
      });

      ws.on('open', () => {
        retryAttempt = 0;
        onWsEvent({ conversationId, state: 'open' });
      });

      ws.on('message', (raw) => {
        try {
          const parsed = JSON.parse(String(raw));
          onWsEvent({ conversationId, state: 'event', event: parsed });
        } catch {
          onWsEvent({ conversationId, state: 'event', event: { raw: secretsStore.redactSecrets(String(raw)) } });
        }
      });

      ws.on('error', (err) => {
        onWsEvent({
          conversationId,
          state: 'error',
          error: secretsStore.redactSecrets(err && err.message ? err.message : 'WebSocket error'),
        });
      });

      ws.on('close', () => {
        if (closedByUser) {
          onWsEvent({ conversationId, state: 'closed' });
          return;
        }
        if (retryAttempt < 5) {
          retryAttempt += 1;
          const backoff = Math.min(1000 * 2 ** (retryAttempt - 1), 8000);
          onWsEvent({ conversationId, state: 'reconnecting' });
          retryTimer = setTimeout(openSocket, backoff);
        } else {
          onWsEvent({ conversationId, state: 'closed' });
        }
      });
    };

    openSocket();
    return { ok: true };
  }

  function disconnectConversationWs(conversationId) {
    const existing = sockets.get(conversationId);
    if (existing) {
      existing.close();
      sockets.delete(conversationId);
    }
    return { ok: true };
  }

  function disconnectAll() {
    for (const id of sockets.keys()) {
      disconnectConversationWs(id);
    }
  }

  return {
    apiRequest,
    connectConversationWs,
    disconnectConversationWs,
    disconnectAll,
  };
}

module.exports = { createProxyClient };
