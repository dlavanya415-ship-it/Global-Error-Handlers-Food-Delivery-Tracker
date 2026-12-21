import { useEffect, useState } from 'react';
import { RefreshCw } from 'lucide-react';
import type { ErrorEnvelope, StructuredLogEntry } from '../types/tracker';

interface ErrorScenario {
  id: string;
  label: string;
  expectedStatus: string;
  expectedCode: string;
  description: string;
  method: 'GET' | 'POST' | 'PATCH';
  url: string;
  body?: string;
  customHeader?: string;
}

const SCENARIOS: ErrorScenario[] = [
  {
    id: 'oversized-query',
    label: 'Oversized Query (>120 chars)',
    expectedStatus: '400',
    expectedCode: 'QUERY_TOO_LONG',
    description: 'Sends a 145-character search query to confirm upfront rejection before scanning 35,000 rows.',
    method: 'GET',
    url: `/api/v1/deliveries?q=${'x'.repeat(145)}`,
    customHeader: 'lab-oversized-01',
  },
  {
    id: 'wrong-type',
    label: 'Wrong Parameter Type',
    expectedStatus: '400',
    expectedCode: 'TYPE_MISMATCH',
    description: 'Passes page=abc where an integer is expected and verifies fieldErrors output.',
    method: 'GET',
    url: '/api/v1/deliveries?page=abc&size=25',
    customHeader: 'lab-type-02',
  },
  {
    id: 'out-of-bounds',
    label: 'Page Size Out of Bounds',
    expectedStatus: '400',
    expectedCode: 'INVALID_PAGE_BOUNDS',
    description: 'Requests size=999 above tracker.max-page-size=200.',
    method: 'GET',
    url: '/api/v1/deliveries?page=0&size=999',
    customHeader: 'lab-bounds-03',
  },
  {
    id: 'inverted-range',
    label: 'Inverted Amount Range',
    expectedStatus: '400',
    expectedCode: 'INVALID_FILTER_RANGE',
    description: 'Requests minAmount=250 with maxAmount=40.',
    method: 'GET',
    url: '/api/v1/deliveries?minAmount=250&maxAmount=40',
    customHeader: 'lab-range-04',
  },
  {
    id: 'not-found',
    label: 'Missing Delivery ID',
    expectedStatus: '404',
    expectedCode: 'DELIVERY_NOT_FOUND',
    description: 'Looks up DLV-99999 and expects a clean RFC 7807 not-found envelope.',
    method: 'GET',
    url: '/api/v1/deliveries/DLV-99999',
    customHeader: 'lab-404-05',
  },
  {
    id: 'bad-json',
    label: 'Malformed JSON Body',
    expectedStatus: '400',
    expectedCode: 'MALFORMED_REQUEST_BODY',
    description: 'Posts truncated JSON to test HttpMessageNotReadableException translation.',
    method: 'POST',
    url: '/api/v1/deliveries',
    body: '{"customerName": "Maya"',
    customHeader: 'lab-json-06',
  },
  {
    id: 'sql-leak-check',
    label: 'Simulated SQL / Storage Failure',
    expectedStatus: '500',
    expectedCode: 'DATA_STORE_ERROR',
    description: 'Triggers a simulated storage error to verify SQL tables, classes, and stack traces never leak.',
    method: 'GET',
    url: '/api/v1/diagnostics/simulate-sql-error',
    customHeader: 'lab-sql-07',
  },
  {
    id: 'budget-exceeded',
    label: 'Performance Budget Exceeded',
    expectedStatus: '503',
    expectedCode: 'PERFORMANCE_BUDGET_EXCEEDED',
    description: 'Simulates a query exceeding its configured latency budget.',
    method: 'GET',
    url: '/api/v1/diagnostics/simulate-budget-exceeded',
    customHeader: 'lab-budget-08',
  },
  {
    id: 'crlf-header',
    label: 'Unsafe Correlation Header',
    expectedStatus: '200',
    expectedCode: 'SANITIZED',
    description: 'Sends a header containing spaces and verifies it is replaced with a fresh UUID.',
    method: 'GET',
    url: '/api/v1/deliveries/DLV-00001',
    customHeader: 'bad header value with spaces',
  },
  {
    id: 'unmapped-route',
    label: 'Unmapped Endpoint Path',
    expectedStatus: '404',
    expectedCode: 'RESOURCE_NOT_FOUND',
    description: 'Calls an unknown API path to confirm consistent RFC 7807 routing errors.',
    method: 'GET',
    url: '/api/v1/nonexistent-endpoint',
    customHeader: 'lab-route-10',
  },
];

export function ErrorLabView() {
  const [selected, setSelected] = useState<ErrorScenario>(SCENARIOS[0]);
  const [responseStatus, setResponseStatus] = useState<number | null>(null);
  const [responseContentType, setResponseContentType] = useState('');
  const [responseCorrId, setResponseCorrId] = useState('');
  const [responseLatency, setResponseLatency] = useState('');
  const [responseBody, setResponseBody] = useState<string>('');
  const [leakChecks, setLeakChecks] = useState<Array<{ label: string; clean: boolean }>>([]);
  const [running, setRunning] = useState(false);
  const [logs, setLogs] = useState<StructuredLogEntry[]>([]);

  async function refreshLogs() {
    const res = await fetch('/api/v1/diagnostics/logs');
    if (res.ok) {
      const json = await res.json();
      setLogs(json.logs as StructuredLogEntry[]);
    }
  }

  useEffect(() => {
    void refreshLogs();
  }, []);

  async function runScenario(scenario: ErrorScenario) {
    setSelected(scenario);
    setRunning(true);
    try {
      const headers: Record<string, string> = {};
      if (scenario.customHeader) headers['X-Correlation-ID'] = scenario.customHeader;
      if (scenario.body) headers['Content-Type'] = 'application/json';

      const res = await fetch(scenario.url, {
        method: scenario.method,
        headers,
        body: scenario.body,
      });

      const text = await res.text();
      let pretty = text;
      try {
        pretty = JSON.stringify(JSON.parse(text) as ErrorEnvelope, null, 2);
      } catch {
        // leave plain text if any
      }

      setResponseStatus(res.status);
      setResponseContentType(res.headers.get('content-type') ?? '');
      setResponseCorrId(res.headers.get('x-correlation-id') ?? '');
      setResponseLatency(res.headers.get('x-execution-time-ms') ?? '');
      setResponseBody(pretty);

      setLeakChecks([
        { label: 'No stack trace frames', clean: !/stackTrace|at com\.delivery|at org\.springframework/i.test(text) },
        { label: 'No SQL table / constraint names', clean: !/PSQLException|delivery_orders_secret|fk_cust_pwd_hash/i.test(text) },
        { label: 'Correlation ID echoed', clean: Boolean(res.headers.get('x-correlation-id')) },
      ]);
      await refreshLogs();
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Global Error Handler Lab
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Trigger real edge-case requests against the API to inspect RFC 7807 envelopes, correlation ID sanitization, and structured JSON logs.
        </p>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        {/* Scenario list */}
        <div className="lg:col-span-5 bg-white border border-slate-200 rounded-xl divide-y divide-slate-100">
          {SCENARIOS.map((s) => {
            const active = selected.id === s.id;
            return (
              <button
                key={s.id}
                type="button"
                disabled={running}
                onClick={() => runScenario(s)}
                className={`w-full text-left p-4 transition-colors cursor-pointer ${
                  active ? 'bg-slate-50' : 'hover:bg-slate-50/60'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className={`text-sm font-medium ${active ? 'text-[#0F4C81]' : 'text-slate-900'}`}>
                    {s.label}
                  </span>
                  <span className="text-xs font-mono tabular-nums text-slate-500 whitespace-nowrap shrink-0">
                    HTTP {s.expectedStatus}
                  </span>
                </div>
                <p className="mt-1 text-xs text-slate-500">{s.description}</p>
              </button>
            );
          })}
        </div>

        {/* Live response & leak verification */}
        <div className="lg:col-span-7 space-y-6">
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
              <div className="text-xs font-mono text-slate-700 truncate">
                {selected.method} {selected.url}
              </div>
              <button
                type="button"
                disabled={running}
                onClick={() => runScenario(selected)}
                className="px-3 py-1.5 text-xs font-medium text-white bg-[#0F4C81] rounded-md hover:bg-[#0c3d68] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
              >
                {running ? 'Sending...' : 'Send Request'}
              </button>
            </div>

            {responseStatus === null ? (
              <div className="p-10 text-center text-sm text-slate-500">
                Select any scenario on the left to send a live request and inspect the JSON response envelope.
              </div>
            ) : (
              <div className="p-5 space-y-4">
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-600 tabular-nums">
                  <span className={responseStatus >= 500 ? 'text-red-700 font-semibold' : responseStatus >= 400 ? 'text-amber-700 font-semibold' : 'text-emerald-700 font-semibold'}>
                    Status {responseStatus}
                  </span>
                  <span>·</span>
                  <span className="font-mono">{responseContentType.split(';')[0]}</span>
                  <span>·</span>
                  <span className="font-mono">{responseCorrId}</span>
                  {responseLatency && (
                    <>
                      <span>·</span>
                      <span className="font-mono">{responseLatency} ms</span>
                    </>
                  )}
                </div>

                <div className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
                  {leakChecks.map((check) => (
                    <span
                      key={check.label}
                      className={check.clean ? 'text-emerald-700 font-medium' : 'text-red-700 font-medium'}
                    >
                      {check.clean ? 'Pass' : 'Fail'} · {check.label}
                    </span>
                  ))}
                </div>

                <pre className="p-4 text-xs font-mono leading-relaxed text-slate-100 bg-slate-900 rounded-lg overflow-x-auto max-h-80">
                  {responseBody}
                </pre>
              </div>
            )}
          </div>

          {/* Structured JSON Log Stream */}
          <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-slate-200 bg-slate-50/70">
              <h2 className="text-sm font-semibold text-slate-900">Structured JSON Logs</h2>
              <button
                type="button"
                onClick={refreshLogs}
                className="inline-flex items-center gap-1 text-xs font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                Refresh
              </button>
            </div>
            <div className="divide-y divide-slate-100 max-h-80 overflow-y-auto font-mono text-[11px]">
              {logs.slice(0, 25).map((entry, idx) => (
                <div key={`${entry.timestamp}-${idx}`} className="px-4 py-2.5 flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-2 text-slate-500">
                    <span className={
                      entry.level === 'ERROR'
                        ? 'text-red-700 font-semibold'
                        : entry.level === 'WARN'
                        ? 'text-amber-700 font-semibold'
                        : 'text-emerald-700 font-semibold'
                    }>
                      {entry.level}
                    </span>
                    <span>·</span>
                    <span>{entry.timestamp.slice(11, 23)}</span>
                    <span>·</span>
                    <span className="text-slate-700">{entry.correlationId}</span>
                    {entry.durationMs && (
                      <>
                        <span>·</span>
                        <span className="tabular-nums">{entry.durationMs}ms</span>
                      </>
                    )}
                  </div>
                  <div className="text-slate-800 break-words">{entry.message}</div>
                </div>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
