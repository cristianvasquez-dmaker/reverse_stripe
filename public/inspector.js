// Request Inspector - Vanilla JavaScript

(function() {
  'use strict';

  // State
  let requests = [];
  let selectedRequestId = null;
  let autoRefreshInterval = null;
  const AUTO_REFRESH_MS = 2000;

  // DOM Elements
  const requestList = document.getElementById('requestList');
  const emptyState = document.getElementById('emptyState');
  const detailPanel = document.getElementById('detailPanel');
  const detailEmpty = document.getElementById('detailEmpty');
  const detailContent = document.getElementById('detailContent');
  const requestCount = document.getElementById('requestCount');
  const autoRefreshCheckbox = document.getElementById('autoRefresh');
  const refreshBtn = document.getElementById('refreshBtn');
  const clearAllBtn = document.getElementById('clearAllBtn');
  const replayBtn = document.getElementById('replayBtn');
  const deleteBtn = document.getElementById('deleteBtn');
  const replaySpinner = document.getElementById('replaySpinner');

  // Initialize
  function init() {
    loadRequests();
    setupEventListeners();
    startAutoRefresh();
  }

  // Event Listeners
  function setupEventListeners() {
    autoRefreshCheckbox.addEventListener('change', toggleAutoRefresh);
    refreshBtn.addEventListener('click', loadRequests);
    clearAllBtn.addEventListener('click', clearAllRequests);
    replayBtn.addEventListener('click', replayRequest);
    deleteBtn.addEventListener('click', deleteRequest);
  }

  // API Calls
  async function loadRequests() {
    try {
      const response = await fetch('/_inspector/requests');
      const data = await response.json();
      requests = data.requests;
      renderRequestList();
      updateRequestCount(data.pagination.total);
    } catch (error) {
      console.error('Failed to load requests:', error);
    }
  }

  async function loadRequestDetails(id) {
    try {
      const response = await fetch(`/_inspector/requests/${id}`);
      if (!response.ok) throw new Error('Request not found');
      const data = await response.json();
      renderRequestDetails(data);
    } catch (error) {
      console.error('Failed to load request details:', error);
    }
  }

  async function replayRequest() {
    if (!selectedRequestId) return;

    replayBtn.disabled = true;
    replaySpinner.style.display = 'inline-block';

    try {
      const response = await fetch(`/_inspector/requests/${selectedRequestId}/replay`, {
        method: 'POST'
      });
      const data = await response.json();

      if (data.success) {
        // Reload requests to show the new replay entry
        await loadRequests();
        // Select the new replay request
        selectRequest(data.replay_id);
      } else {
        alert('Replay failed: ' + (data.error || 'Unknown error'));
      }
    } catch (error) {
      console.error('Failed to replay request:', error);
      alert('Failed to replay request');
    } finally {
      replayBtn.disabled = false;
      replaySpinner.style.display = 'none';
    }
  }

  async function deleteRequest() {
    if (!selectedRequestId) return;

    if (!confirm('Delete this request?')) return;

    try {
      const response = await fetch(`/_inspector/requests/${selectedRequestId}`, {
        method: 'DELETE'
      });
      const data = await response.json();

      if (data.success) {
        selectedRequestId = null;
        showDetailEmpty();
        await loadRequests();
      }
    } catch (error) {
      console.error('Failed to delete request:', error);
      alert('Failed to delete request');
    }
  }

  async function clearAllRequests() {
    if (!confirm('Clear all recorded requests?')) return;

    try {
      const response = await fetch('/_inspector/requests', {
        method: 'DELETE'
      });
      const data = await response.json();

      if (data.success) {
        selectedRequestId = null;
        showDetailEmpty();
        await loadRequests();
      }
    } catch (error) {
      console.error('Failed to clear requests:', error);
      alert('Failed to clear requests');
    }
  }

  // Rendering
  function renderRequestList() {
    // Remove existing items (keep empty state)
    const items = requestList.querySelectorAll('.request-item');
    items.forEach(item => item.remove());

    if (requests.length === 0) {
      emptyState.style.display = 'block';
      return;
    }

    emptyState.style.display = 'none';

    requests.forEach(request => {
      const item = createRequestItem(request);
      requestList.appendChild(item);
    });
  }

  function createRequestItem(request) {
    const item = document.createElement('div');
    item.className = 'request-item';
    if (request.id === selectedRequestId) {
      item.classList.add('selected');
    }

    const methodBadge = `<span class="badge badge-${request.method.toLowerCase()} me-2">${request.method}</span>`;
    const statusClass = getStatusClass(request.response_status);
    const statusText = request.response_status ? `<span class="${statusClass}">${request.response_status}</span>` : '<span class="text-muted">-</span>';
    const time = formatTime(request.created_at);

    item.innerHTML = `
      <div class="d-flex justify-content-between align-items-start">
        <div>
          ${methodBadge}
          <span class="request-path">${escapeHtml(request.full_path || request.path)}</span>
        </div>
        <div class="text-end">
          ${statusText}
        </div>
      </div>
      <div class="request-time mt-1">${time}</div>
    `;

    item.addEventListener('click', () => selectRequest(request.id));

    return item;
  }

  function selectRequest(id) {
    selectedRequestId = id;

    // Update selected state in list
    const items = requestList.querySelectorAll('.request-item');
    items.forEach((item, index) => {
      if (requests[index] && requests[index].id === id) {
        item.classList.add('selected');
      } else {
        item.classList.remove('selected');
      }
    });

    loadRequestDetails(id);
  }

  function renderRequestDetails(request) {
    detailEmpty.style.display = 'none';
    detailContent.style.display = 'block';

    // Method and path
    const methodEl = document.getElementById('detailMethod');
    methodEl.textContent = request.method;
    methodEl.className = `badge badge-${request.method.toLowerCase()}`;
    document.getElementById('detailPath').textContent = request.full_path || request.path;

    // Request headers
    renderHeaders('requestHeaders', request.headers || {});

    // Request body
    const requestBodySection = document.getElementById('requestBodySection');
    const requestBody = document.getElementById('requestBody');
    if (request.body && request.body.trim()) {
      requestBodySection.style.display = 'block';
      requestBody.textContent = formatBody(request.body, request.headers);
    } else {
      requestBodySection.style.display = 'none';
    }

    // Response status
    const responseStatus = document.getElementById('responseStatus');
    if (request.response_status) {
      const statusClass = getStatusClass(request.response_status);
      responseStatus.innerHTML = `<span class="${statusClass}">${request.response_status}</span>`;
    } else {
      responseStatus.innerHTML = '<span class="text-muted">No response</span>';
    }

    // Response headers
    renderHeaders('responseHeaders', request.response_headers || {});

    // Response body
    const responseBodySection = document.getElementById('responseBodySection');
    const responseBody = document.getElementById('responseBody');
    if (request.response_body && request.response_body.trim()) {
      responseBodySection.style.display = 'block';
      responseBody.textContent = formatBody(request.response_body, request.response_headers);
    } else {
      responseBodySection.style.display = 'none';
    }
  }

  function renderHeaders(tableId, headers) {
    const table = document.getElementById(tableId);
    table.innerHTML = '';

    const entries = Object.entries(headers);
    if (entries.length === 0) {
      table.innerHTML = '<tr><td class="text-muted">No headers</td></tr>';
      return;
    }

    entries.forEach(([key, value]) => {
      const row = document.createElement('tr');
      row.innerHTML = `<th>${escapeHtml(key)}</th><td>${escapeHtml(String(value))}</td>`;
      table.appendChild(row);
    });
  }

  function showDetailEmpty() {
    detailEmpty.style.display = 'block';
    detailContent.style.display = 'none';
  }

  function updateRequestCount(total) {
    requestCount.textContent = `${total} request${total !== 1 ? 's' : ''}`;
  }

  // Auto-refresh
  function toggleAutoRefresh() {
    if (autoRefreshCheckbox.checked) {
      startAutoRefresh();
    } else {
      stopAutoRefresh();
    }
  }

  function startAutoRefresh() {
    if (autoRefreshInterval) return;
    autoRefreshInterval = setInterval(loadRequests, AUTO_REFRESH_MS);
  }

  function stopAutoRefresh() {
    if (autoRefreshInterval) {
      clearInterval(autoRefreshInterval);
      autoRefreshInterval = null;
    }
  }

  // Utilities
  function getStatusClass(status) {
    if (!status) return '';
    if (status >= 200 && status < 300) return 'status-2xx';
    if (status >= 300 && status < 400) return 'status-3xx';
    if (status >= 400 && status < 500) return 'status-4xx';
    if (status >= 500) return 'status-5xx';
    return '';
  }

  function formatTime(isoString) {
    if (!isoString) return '';
    const date = new Date(isoString);
    return date.toLocaleString();
  }

  function formatBody(body, headers) {
    // Try to pretty-print JSON
    const contentType = headers && (headers['Content-Type'] || headers['content-type'] || '');
    if (contentType.includes('application/json') || looksLikeJson(body)) {
      try {
        const parsed = JSON.parse(body);
        return JSON.stringify(parsed, null, 2);
      } catch (e) {
        // Not valid JSON, return as-is
      }
    }
    return body;
  }

  function looksLikeJson(str) {
    if (!str) return false;
    const trimmed = str.trim();
    return (trimmed.startsWith('{') && trimmed.endsWith('}')) ||
           (trimmed.startsWith('[') && trimmed.endsWith(']'));
  }

  function escapeHtml(str) {
    const div = document.createElement('div');
    div.textContent = str;
    return div.innerHTML;
  }

  // Start the app
  document.addEventListener('DOMContentLoaded', init);
})();
