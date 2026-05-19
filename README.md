# QuickBooks Online — API Test Harness

A local, self-contained test harness for the QuickBooks Online v3 REST API. Frontend is a TypeScript + Vite single-screen UI. Backend is a tiny TypeScript + Express proxy (because QBO blocks browser CORS). Settings live in your browser's `localStorage`; nothing is stored on the server.

## What you get

- **Settings panel** (persisted in `localStorage`): Client ID, Client Secret, Access Token, Realm ID, environment toggle (Sandbox / Production), and a date range.
- **One button per endpoint**: Business Info, Vendors, Invoices, Bills, Payments, Expenses, Transaction List.
- On each click, the harness calls the QBO endpoint via the local proxy, **renders the raw JSON in the results panel**, and **downloads it** as `{endpoint}_{realmId}_{timestamp}.json`.

## Requirements

- Node.js **18+** (uses the built-in `fetch`)
- npm 8+ (workspaces)

## Install & run

```bash
npm install
npm run dev
```

That starts both processes:

- Proxy server: `http://localhost:5179` (Express + TypeScript via `tsx`)
- Frontend: `http://localhost:5173` (Vite, with `/api/*` proxied to the server)

Open **http://localhost:5173** in your browser.

To build for production:

```bash
npm run build
```

## How to obtain an Access Token and Realm ID

The fastest path for testing (no full OAuth flow needed) is Intuit's **OAuth 2.0 Playground**:

1. Go to https://developer.intuit.com and create (or open) a developer app.
2. From your app's **Keys & credentials** page, copy the **Client ID** and **Client Secret** for the environment you want (Sandbox or Production).
3. Open the **OAuth 2.0 Playground**: https://developer.intuit.com/app/developer/playground
4. Pick the app, select the scope `com.intuit.quickbooks.accounting`, and authorize against a Sandbox or Production company.
5. The playground will show you:
   - **Access Token** (Bearer, ~1 hour lifetime)
   - **Realm ID** (a.k.a. Company ID)
6. Paste both into the Settings panel in this app, choose the matching environment, and you're ready to click endpoints.

When the Access Token expires (~60 min), repeat the playground step to get a new one.

## Endpoints used

| Button             | Method | Path                                                                                 | Notes                                                                                       |
| ------------------ | ------ | ------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------- |
| Business Info      | GET    | `/v3/company/{realmId}/companyinfo/{realmId}`                                        | No date filter.                                                                              |
| Vendors            | GET    | `/v3/company/{realmId}/query?query=SELECT * FROM Vendor`                             | Vendor has no `TxnDate`; date range is intentionally not applied.                            |
| Invoices           | GET    | `/v3/company/{realmId}/query?query=SELECT * FROM Invoice WHERE TxnDate ...`          | Date range applied.                                                                          |
| Bills              | GET    | `/v3/company/{realmId}/query?query=SELECT * FROM Bill WHERE TxnDate ...`             | Date range applied.                                                                          |
| Payments           | GET    | `/v3/company/{realmId}/query?query=SELECT * FROM Payment WHERE TxnDate ...`          | Date range applied.                                                                          |
| Expenses           | GET    | `/v3/company/{realmId}/query?query=SELECT * FROM Purchase WHERE PaymentType IN ...`  | **Default**: Purchase entity filtered to `PaymentType IN ('Cash','CreditCard')` + date range. |
| Transaction List   | GET    | `/v3/company/{realmId}/reports/TransactionList?start_date=...&end_date=...`          | QBO report endpoint.                                                                         |

All calls send `Accept: application/json` and `minorversion=70`.

### Why `Purchase` for "Expenses"?

QBO doesn't have an `Expense` entity. The QBO UI's "Expense" activity maps to **`Purchase`** records where `PaymentType` is `Cash` or `CreditCard` (Check-type purchases show up as Checks in the UI). This harness uses that filter as a sensible default. If you want **all** Purchase records, edit `server/src/index.ts` and drop the `PaymentType` clause.

## Project layout

```
qbo-test-harness/
  package.json           # workspaces root, runs both via `npm run dev`
  server/
    package.json
    tsconfig.json
    src/index.ts         # Express proxy
  client/
    package.json
    tsconfig.json
    vite.config.ts       # /api/* -> http://localhost:5179
    index.html
    src/
      main.ts            # UI logic
      style.css
```

## Notes & gotchas

- **CORS**: The proxy exists because QBO API responses don't include CORS headers for browser origins. The proxy adds `cors()` for the local UI and forwards the call server-to-server.
- **Secrets**: Nothing is written to disk on the server. Each request carries the settings from the browser. The browser stores them in `localStorage` under the key `qbo-test-harness:settings:v1` (clear from the UI with the "Clear all" button).
- **Errors**: If QBO returns a 4xx/5xx, the proxy still responds with `200` to the UI but includes the original `status`, `statusText`, and parsed body. That makes the error path easy to inspect in the results panel.
- **Token expiry**: A 401 from QBO almost always means the Access Token has expired. Refresh it via the OAuth Playground.
- **Production environment**: Be careful. Hitting production with a real company file performs real reads. This harness is read-only (no POST/PUT/DELETE), but still: prefer Sandbox unless you know what you're doing.

## License

Use freely. No warranty.
