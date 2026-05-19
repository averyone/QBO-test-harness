/**
 * QuickBooks Online — API Test Harness (frontend)
 *
 * - Settings persist in localStorage.
 * - Each endpoint button POSTs to the local proxy at /api/qbo,
 *   then downloads the raw JSON and renders it in the results panel.
 */

type Environment = 'sandbox' | 'production';

interface QBOSettings {
  clientId: string;
  clientSecret: string;
  accessToken: string;
  realmId: string;
  environment: Environment;
  startDate: string;
  endDate: string;
}

interface ProxyResponse {
  ok: boolean;
  status?: number;
  statusText?: string;
  url?: string;
  body?: unknown;
  error?: string;
}

interface EndpointDef {
  id: string;
  label: string;
  hint: string;
}

const STORAGE_KEY = 'qbo-test-harness:settings:v1';

const ENDPOINTS: EndpointDef[] = [
  { id: 'companyinfo', label: 'Business Info', hint: 'CompanyInfo' },
  { id: 'vendors', label: 'Vendors', hint: 'SELECT * FROM Vendor' },
  { id: 'invoices', label: 'Invoices', hint: 'Invoice + date range' },
  { id: 'bills', label: 'Bills', hint: 'Bill + date range' },
  { id: 'payments', label: 'Payments', hint: 'Payment + date range' },
  { id: 'expenses', label: 'Expenses', hint: 'Purchase (Cash/CreditCard)' },
  { id: 'transactionlist', label: 'Transaction List', hint: 'TransactionList report' },
];

function defaultSettings(): QBOSettings {
  const today = new Date();
  const yyyy = today.getFullYear();
  const mm = String(today.getMonth() + 1).padStart(2, '0');
  const dd = String(today.getDate()).padStart(2, '0');
  const todayStr = `${yyyy}-${mm}-${dd}`;
  // Default range: ~90 days back
  const past = new Date(today);
  past.setDate(past.getDate() - 90);
  const pYyyy = past.getFullYear();
  const pMm = String(past.getMonth() + 1).padStart(2, '0');
  const pDd = String(past.getDate()).padStart(2, '0');
  return {
    clientId: '',
    clientSecret: '',
    accessToken: '',
    realmId: '',
    environment: 'sandbox',
    startDate: `${pYyyy}-${pMm}-${pDd}`,
    endDate: todayStr,
  };
}

function loadSettings(): QBOSettings {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return defaultSettings();
    const parsed = JSON.parse(raw) as Partial<QBOSettings>;
    return { ...defaultSettings(), ...parsed };
  } catch {
    return defaultSettings();
  }
}

function saveSettings(s: QBOSettings) {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(s));
}

function downloadJson(filename: string, data: unknown) {
  const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}

function ts(): string {
  const d = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  return (
    `${d.getFullYear()}${pad(d.getMonth() + 1)}${pad(d.getDate())}_` +
    `${pad(d.getHours())}${pad(d.getMinutes())}${pad(d.getSeconds())}`
  );
}

function h<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  attrs: Record<string, string> = {},
  children: (Node | string)[] = []
): HTMLElementTagNameMap[K] {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') el.className = v;
    else if (k === 'for') (el as unknown as HTMLLabelElement).htmlFor = v;
    else el.setAttribute(k, v);
  }
  for (const c of children) {
    el.append(c instanceof Node ? c : document.createTextNode(c));
  }
  return el;
}

function renderApp() {
  const root = document.getElementById('app')!;
  root.innerHTML = '';
  let settings = loadSettings();

  // ----- Header -----
  const header = h('header', { class: 'app-header' }, []);
  header.append(
    h('div', {}, [
      h('h1', {}, ['QuickBooks Online — API Test Harness']),
      h('div', { class: 'subtitle' }, ['Local proxy + browser UI. Settings persist in your browser.']),
    ]),
    h('div', { class: 'subtitle' }, ['v3 REST · minorversion=70'])
  );
  root.append(header);

  // ----- Settings panel (left) -----
  const settingsPanel = h('aside', { class: 'panel settings' }, []);
  settingsPanel.append(h('h2', {}, ['Settings']));

  const fields: Array<{
    key: keyof QBOSettings;
    label: string;
    type?: string;
    helper?: string;
  }> = [
    { key: 'clientId', label: 'Client ID' },
    { key: 'clientSecret', label: 'Client Secret', type: 'password' },
    { key: 'accessToken', label: 'Access Token', type: 'password', helper: 'OAuth 2.0 bearer token. Get one from Intuit\'s OAuth 2.0 Playground.' },
    { key: 'realmId', label: 'Realm ID (Company ID)', helper: 'Required for every QBO API call.' },
  ];

  const inputs: Partial<Record<keyof QBOSettings, HTMLInputElement | HTMLSelectElement>> = {};

  for (const f of fields) {
    const label = h('label', { for: `f-${f.key}` }, [f.label]);
    const input = h('input', {
      id: `f-${f.key}`,
      type: f.type || 'text',
      value: String(settings[f.key] ?? ''),
      autocomplete: 'off',
      spellcheck: 'false',
    });
    input.addEventListener('input', () => {
      (settings as unknown as Record<string, unknown>)[f.key] = input.value;
      saveSettings(settings);
    });
    inputs[f.key] = input;
    settingsPanel.append(label, input);
    if (f.helper) settingsPanel.append(h('div', { class: 'helper' }, [f.helper]));
  }

  // Environment
  const envLabel = h('label', { for: 'f-environment' }, ['Environment']);
  const envSelect = h('select', { id: 'f-environment' });
  for (const opt of [
    { v: 'sandbox', t: 'Sandbox (https://sandbox-quickbooks.api.intuit.com)' },
    { v: 'production', t: 'Production (https://quickbooks.api.intuit.com)' },
  ]) {
    const o = document.createElement('option');
    o.value = opt.v;
    o.textContent = opt.t;
    if (settings.environment === opt.v) o.selected = true;
    envSelect.append(o);
  }
  envSelect.addEventListener('change', () => {
    settings.environment = envSelect.value as Environment;
    saveSettings(settings);
  });
  inputs.environment = envSelect;
  settingsPanel.append(envLabel, envSelect);

  // Date range
  settingsPanel.append(h('label', {}, ['Date Range (for txn/report endpoints)']));
  const dateRow = h('div', { class: 'row' });
  const startInput = h('input', { id: 'f-startDate', type: 'date', value: settings.startDate });
  const endInput = h('input', { id: 'f-endDate', type: 'date', value: settings.endDate });
  startInput.addEventListener('input', () => {
    settings.startDate = startInput.value;
    saveSettings(settings);
  });
  endInput.addEventListener('input', () => {
    settings.endDate = endInput.value;
    saveSettings(settings);
  });
  dateRow.append(startInput, endInput);
  settingsPanel.append(dateRow);
  settingsPanel.append(h('div', { class: 'helper' }, ['YYYY-MM-DD. Used for Invoice/Bill/Payment/Expense queries and TransactionList.']));

  // Actions
  const actions = h('div', { class: 'actions' });
  const clearBtn = h('button', { class: 'secondary', type: 'button' }, ['Clear all']);
  clearBtn.addEventListener('click', () => {
    if (!confirm('Clear all saved settings from this browser?')) return;
    localStorage.removeItem(STORAGE_KEY);
    location.reload();
  });
  actions.append(clearBtn);
  settingsPanel.append(actions);

  root.append(settingsPanel);

  // ----- Main column -----
  const main = h('section', { class: 'main' });

  // Endpoint buttons
  const endpointsPanel = h('div', { class: 'panel' });
  endpointsPanel.append(h('h2', {}, ['Endpoints']));
  const grid = h('div', { class: 'endpoint-grid' });

  const statusLine = h('div', { class: 'status-line' });
  const statusPill = h('span', { class: 'status-pill warn' }, ['idle']);
  const urlLine = h('div', { class: 'url-line' }, ['']);
  statusLine.append(statusPill, urlLine);

  const resultsPanel = h('div', { class: 'panel' });
  resultsPanel.append(h('h2', {}, ['Last Response']));
  resultsPanel.append(statusLine);
  const results = h('pre', { class: 'results' }, ['No request yet. Fill in settings on the left, then click an endpoint.']);
  resultsPanel.append(results);

  function setStatus(kind: 'idle' | 'loading' | 'ok' | 'err', text: string, url?: string) {
    statusPill.className = 'status-pill ' + (kind === 'ok' ? 'ok' : kind === 'err' ? 'err' : 'warn');
    statusPill.textContent = text;
    urlLine.textContent = url || '';
  }

  async function callEndpoint(ep: EndpointDef, btn: HTMLButtonElement) {
    // Quick guard
    if (!settings.accessToken || !settings.realmId) {
      const msg = 'Access Token and Realm ID are required.';
      setStatus('err', 'missing config');
      results.textContent = msg;
      return;
    }

    btn.classList.add('loading');
    btn.disabled = true;
    setStatus('loading', 'loading…');
    results.textContent = `Calling ${ep.label}…`;

    try {
      const resp = await fetch('/api/qbo', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ endpoint: ep.id, settings }),
      });
      const data = (await resp.json()) as ProxyResponse;

      const ok = !!data.ok;
      const statusCode = data.status ?? resp.status;
      setStatus(
        ok ? 'ok' : 'err',
        `${statusCode}${data.statusText ? ' ' + data.statusText : ''}`,
        data.url
      );

      const payload = {
        endpoint: ep.id,
        ok,
        status: statusCode,
        statusText: data.statusText,
        url: data.url,
        body: data.body ?? data.error ?? null,
        fetchedAt: new Date().toISOString(),
      };

      results.textContent = JSON.stringify(payload, null, 2);

      const filename = `${ep.id}_${settings.realmId || 'norealm'}_${ts()}.json`;
      downloadJson(filename, payload);
    } catch (err) {
      const message = err instanceof Error ? err.message : String(err);
      setStatus('err', 'network error');
      results.textContent = `Error calling proxy: ${message}\n\n` +
        `Is the local proxy running on http://localhost:5179 ?\n` +
        `Vite proxies /api/* to it. If you started with "npm run dev", both should be up.`;
    } finally {
      btn.classList.remove('loading');
      btn.disabled = false;
    }
  }

  for (const ep of ENDPOINTS) {
    const btn = h('button', { class: 'endpoint-button', type: 'button' }, [
      h('strong', {}, [ep.label]),
      h('span', { class: 'hint' }, [ep.hint]),
    ]) as HTMLButtonElement;
    btn.addEventListener('click', () => callEndpoint(ep, btn));
    grid.append(btn);
  }
  endpointsPanel.append(grid);

  main.append(endpointsPanel, resultsPanel);
  root.append(main);
}

renderApp();
