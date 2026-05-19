import express, { Request, Response } from 'express';
import cors from 'cors';

type Environment = 'sandbox' | 'production';

interface QBOSettings {
  clientId?: string;
  clientSecret?: string;
  accessToken: string;
  realmId: string;
  environment: Environment;
  startDate?: string;
  endDate?: string;
}

interface ProxyRequest {
  endpoint: string;
  settings: QBOSettings;
}

const MINOR_VERSION = '70';

function baseUrl(env: Environment, realmId: string): string {
  const root =
    env === 'sandbox'
      ? 'https://sandbox-quickbooks.api.intuit.com'
      : 'https://quickbooks.api.intuit.com';
  return `${root}/v3/company/${encodeURIComponent(realmId)}`;
}

function dateClause(field: string, startDate?: string, endDate?: string): string {
  const parts: string[] = [];
  if (startDate) parts.push(`${field} >= '${startDate}'`);
  if (endDate) parts.push(`${field} <= '${endDate}'`);
  return parts.length ? ` WHERE ${parts.join(' AND ')}` : '';
}

function buildRequest(endpoint: string, settings: QBOSettings): { url: string; method: 'GET' } {
  const base = baseUrl(settings.environment, settings.realmId);
  const { startDate, endDate, realmId } = settings;

  switch (endpoint.toLowerCase()) {
    case 'companyinfo': {
      // CompanyInfo has no date filter
      return {
        url: `${base}/companyinfo/${encodeURIComponent(realmId)}?minorversion=${MINOR_VERSION}`,
        method: 'GET',
      };
    }
    case 'vendors': {
      // Vendor entity does not have TxnDate; intentionally no date filter
      const q = 'SELECT * FROM Vendor';
      return {
        url: `${base}/query?query=${encodeURIComponent(q)}&minorversion=${MINOR_VERSION}`,
        method: 'GET',
      };
    }
    case 'invoices': {
      const q = `SELECT * FROM Invoice${dateClause('TxnDate', startDate, endDate)}`;
      return {
        url: `${base}/query?query=${encodeURIComponent(q)}&minorversion=${MINOR_VERSION}`,
        method: 'GET',
      };
    }
    case 'bills': {
      const q = `SELECT * FROM Bill${dateClause('TxnDate', startDate, endDate)}`;
      return {
        url: `${base}/query?query=${encodeURIComponent(q)}&minorversion=${MINOR_VERSION}`,
        method: 'GET',
      };
    }
    case 'payments': {
      const q = `SELECT * FROM Payment${dateClause('TxnDate', startDate, endDate)}`;
      return {
        url: `${base}/query?query=${encodeURIComponent(q)}&minorversion=${MINOR_VERSION}`,
        method: 'GET',
      };
    }
    case 'expenses': {
      // Sensible default: Purchase entity filtered to PaymentType IN ('Cash','CreditCard').
      // This matches the entities the QBO UI shows as "Expenses" in the activity feed.
      const whereParts = [`PaymentType IN ('Cash', 'CreditCard')`];
      if (startDate) whereParts.push(`TxnDate >= '${startDate}'`);
      if (endDate) whereParts.push(`TxnDate <= '${endDate}'`);
      const q = `SELECT * FROM Purchase WHERE ${whereParts.join(' AND ')}`;
      return {
        url: `${base}/query?query=${encodeURIComponent(q)}&minorversion=${MINOR_VERSION}`,
        method: 'GET',
      };
    }
    case 'transactionlist': {
      const params = new URLSearchParams();
      if (startDate) params.set('start_date', startDate);
      if (endDate) params.set('end_date', endDate);
      params.set('minorversion', MINOR_VERSION);
      return {
        url: `${base}/reports/TransactionList?${params.toString()}`,
        method: 'GET',
      };
    }
    default:
      throw new Error(`Unknown endpoint: ${endpoint}`);
  }
}

const app = express();
app.use(cors());
app.use(express.json({ limit: '1mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true, service: 'qbo-test-harness-proxy' });
});

app.post('/api/qbo', async (req: Request, res: Response) => {
  const body = req.body as ProxyRequest | undefined;
  try {
    if (!body || !body.endpoint || !body.settings) {
      return res.status(400).json({ ok: false, error: 'Missing endpoint or settings' });
    }
    const { endpoint, settings } = body;

    if (!settings.accessToken) {
      return res.status(400).json({ ok: false, error: 'Missing Access Token in settings' });
    }
    if (!settings.realmId) {
      return res.status(400).json({ ok: false, error: 'Missing Realm ID in settings' });
    }
    if (settings.environment !== 'sandbox' && settings.environment !== 'production') {
      return res.status(400).json({ ok: false, error: 'environment must be "sandbox" or "production"' });
    }

    const { url, method } = buildRequest(endpoint, settings);

    const qboResp = await fetch(url, {
      method,
      headers: {
        Authorization: `Bearer ${settings.accessToken}`,
        Accept: 'application/json',
      },
    });

    const text = await qboResp.text();
    let parsed: unknown = text;
    try {
      parsed = JSON.parse(text);
    } catch {
      // leave as raw text
    }

    return res.status(200).json({
      ok: qboResp.ok,
      status: qboResp.status,
      statusText: qboResp.statusText,
      url,
      body: parsed,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return res.status(500).json({ ok: false, error: message });
  }
});

const PORT = Number(process.env.PORT || 5179);
app.listen(PORT, () => {
  // eslint-disable-next-line no-console
  console.log(`[qbo-proxy] listening on http://localhost:${PORT}`);
});
