import type { TrackerConfigResponse } from '../types/tracker';

interface Props {
  config: TrackerConfigResponse | null;
}

export function ConfigDocsView({ config }: Props) {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
          Configuration, Security &amp; Trade-offs
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          Runtime properties loaded from <span className="font-mono text-xs">src/main/resources/application.properties</span> with startup Bean Validation (<span className="font-mono text-xs">@Validated</span>).
        </p>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <div className="px-5 py-3.5 border-b border-slate-200 bg-slate-50/70">
          <h2 className="text-sm font-semibold text-slate-900">Active TrackerProperties</h2>
        </div>
        <table className="w-full text-left border-collapse text-sm">
          <thead>
            <tr className="border-b border-slate-200 text-xs font-medium text-slate-500">
              <th className="py-2.5 px-5">Property</th>
              <th className="py-2.5 px-5 text-right">Value</th>
              <th className="py-2.5 px-5">Validation Constraint</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 font-mono text-xs">
            <tr>
              <td className="py-2.5 px-5 text-slate-900">tracker.dataset-size</td>
              <td className="py-2.5 px-5 text-right tabular-nums text-slate-800">{config?.datasetSize.toLocaleString() ?? '35,000'}</td>
              <td className="py-2.5 px-5 font-sans text-slate-600">@Min(0) @Max(100000), &lt;= maxDatasetCapacity</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-slate-900">tracker.max-dataset-capacity</td>
              <td className="py-2.5 px-5 text-right tabular-nums text-slate-800">{config?.maxDatasetCapacity.toLocaleString() ?? '50,000'}</td>
              <td className="py-2.5 px-5 font-sans text-slate-600">@Min(1) @Max(200000)</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-slate-900">tracker.default-page-size</td>
              <td className="py-2.5 px-5 text-right tabular-nums text-slate-800">{config?.defaultPageSize ?? 25}</td>
              <td className="py-2.5 px-5 font-sans text-slate-600">@Min(1) @Max(500), &lt;= maxPageSize</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-slate-900">tracker.max-page-size</td>
              <td className="py-2.5 px-5 text-right tabular-nums text-slate-800">{config?.maxPageSize ?? 200}</td>
              <td className="py-2.5 px-5 font-sans text-slate-600">@Min(1) @Max(1000)</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-slate-900">tracker.max-page-number</td>
              <td className="py-2.5 px-5 text-right tabular-nums text-slate-800">{config?.maxPageNumber.toLocaleString() ?? '5,000'}</td>
              <td className="py-2.5 px-5 font-sans text-slate-600">@Min(1) @Max(100000)</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-slate-900">tracker.max-query-length</td>
              <td className="py-2.5 px-5 text-right tabular-nums text-slate-800">{config?.maxQueryLength ?? 120}</td>
              <td className="py-2.5 px-5 font-sans text-slate-600">@Min(1) @Max(500)</td>
            </tr>
            <tr>
              <td className="py-2.5 px-5 text-slate-900">tracker.correlation-header</td>
              <td className="py-2.5 px-5 text-right text-slate-800">{config?.correlationHeader ?? 'X-Correlation-ID'}</td>
              <td className="py-2.5 px-5 font-sans text-slate-600">^[A-Za-z][A-Za-z0-9-]*$</td>
            </tr>
          </tbody>
        </table>
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Security Safeguards</h2>
          <ul className="space-y-2 text-sm text-slate-600 leading-relaxed">
            <li>Stack traces, exception class names, and internal SQL messages are never sent in HTTP responses; Spring Boot default error attributes are disabled.</li>
            <li>Incoming correlation IDs are strictly matched against <span className="font-mono text-xs">^[A-Za-z0-9._-]+$</span> with bounded length to block log injection.</li>
            <li>Sort fields are checked against a static allowlist comparator map; no dynamic reflection or expression parsing is performed.</li>
            <li>Diagnostic fault-injection routes are feature-flagged via <span className="font-mono text-xs">tracker.expose-diagnostics-endpoints</span>.</li>
          </ul>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-3">
          <h2 className="text-base font-semibold text-slate-900">Design Trade-offs</h2>
          <ul className="space-y-2 text-sm text-slate-600 leading-relaxed">
            <li>An in-memory <span className="font-mono text-xs">ReadWriteLock</span> store yields repeatable sub-10ms CI benchmarks without external DB setup, at the cost of ephemeral state across restarts.</li>
            <li>Secondary <span className="font-mono text-xs">ArrayList</span> buckets keep memory overhead low and scans fast on 35,000 rows, while updates/deletes incur linear bucket removal cost.</li>
            <li>RFC 7807 Problem Details envelopes add a small JSON overhead in exchange for standardized client interoperability and structured <span className="font-mono text-xs">fieldErrors</span>.</li>
          </ul>
        </div>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
        <h2 className="text-base font-semibold text-slate-900">Run Locally with Java 21 &amp; Maven</h2>
        <p className="text-sm text-slate-600">
          Use the bundled <span className="font-mono text-xs">Download ZIP</span> button in the top bar, extract the archive, and run:
        </p>
        <pre className="mt-2 p-4 text-xs font-mono text-slate-100 bg-slate-900 rounded-lg overflow-x-auto">{`chmod +x run.sh
./run.sh                # build, verify tests + 35k benchmarks, and start on :8080
./run.sh --test-only    # compile and run JUnit 5 + MockMvc tests only
./run.sh --port 9090    # start on a custom port`}</pre>
      </div>
    </div>
  );
}
