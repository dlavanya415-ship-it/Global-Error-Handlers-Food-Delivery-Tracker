import { useState } from 'react';
import { Play } from 'lucide-react';
import type { BenchmarkSuiteResponse, TrackerConfigResponse } from '../types/tracker';

interface Props {
  config: TrackerConfigResponse | null;
}

export function BenchmarksView({ config }: Props) {
  const [running, setRunning] = useState(false);
  const [suite, setSuite] = useState<BenchmarkSuiteResponse | null>(null);

  async function runBenchmarks() {
    setRunning(true);
    try {
      const res = await fetch('/api/v1/diagnostics/run-benchmarks', { method: 'POST' });
      if (res.ok) {
        setSuite(await res.json());
      }
    } finally {
      setRunning(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            35,000-Record Benchmarks
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Executes live high-resolution timings (mirroring Java&apos;s <span className="font-mono text-xs">System.nanoTime()</span>) against the configured budgets in <span className="font-mono text-xs">application.properties</span>.
          </p>
        </div>
        <button
          type="button"
          disabled={running}
          onClick={runBenchmarks}
          className="inline-flex items-center gap-1.5 px-4 py-2 text-xs font-medium text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-50"
        >
          <Play className="w-3.5 h-3.5" />
          {running ? 'Running Suite...' : 'Run Benchmark Suite'}
        </button>
      </div>

      <div className="bg-white border border-slate-200 rounded-xl overflow-hidden">
        <table className="w-full text-left border-collapse">
          <thead>
            <tr className="border-b border-slate-200 bg-slate-50/80 text-xs font-medium text-slate-600">
              <th className="py-3 px-4">Operation</th>
              <th className="py-3 px-4">Complexity</th>
              <th className="py-3 px-4 text-right">Measured (ms)</th>
              <th className="py-3 px-4 text-right">Measured (ns)</th>
              <th className="py-3 px-4 text-right">Budget (ms)</th>
              <th className="py-3 px-4">Status</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100 text-sm">
            {!suite ? (
              <tr>
                <td colSpan={6} className="py-12 px-4 text-center text-sm text-slate-500">
                  Click &ldquo;Run Benchmark Suite&rdquo; to measure seed, lookup, indexed filter, broad sort, and aggregation timings across 35,000 live records.
                </td>
              </tr>
            ) : (
              suite.results.map((item) => {
                const ratio = Math.min(100, (item.durationMs / item.budgetMs) * 100);
                return (
                  <tr key={item.name}>
                    <td className="py-3.5 px-4">
                      <div className="font-medium text-slate-900">{item.name}</div>
                      <div className="text-xs text-slate-500 mt-0.5">{item.detail}</div>
                      <div className="mt-2 h-1.5 w-full max-w-xs bg-slate-100 rounded-full overflow-hidden">
                        <div
                          className={`h-full transition-all ${item.withinBudget ? 'bg-[#0F4C81]' : 'bg-red-600'}`}
                          style={{ width: `${Math.max(2, ratio)}%` }}
                        />
                      </div>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-xs text-slate-600 whitespace-nowrap">
                      {item.complexity}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-right text-slate-900 whitespace-nowrap">
                      {item.durationMs.toFixed(3)}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                      {item.durationNanos.toLocaleString()}
                    </td>
                    <td className="py-3.5 px-4 font-mono tabular-nums text-right text-slate-600 whitespace-nowrap">
                      {item.budgetMs}
                    </td>
                    <td className={`py-3.5 px-4 text-xs font-medium whitespace-nowrap ${item.withinBudget ? 'text-emerald-700' : 'text-red-700'}`}>
                      {item.withinBudget ? 'Within budget' : 'Exceeded'}
                    </td>
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {suite && (
        <p className="text-xs text-slate-500 font-mono tabular-nums">
          Measured at {suite.measuredAt} · {suite.recordCount.toLocaleString()} records · Correlation ID {suite.correlationId}
        </p>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <h2 className="text-base font-semibold text-slate-900">JVM Target Budgets</h2>
          <p className="text-xs text-slate-600 leading-relaxed">
            In <span className="font-mono">DeliveryPerformanceBenchmarkTest.java</span>, JUnit 5 asserts all 35,000-record operations complete inside these configured bounds on every push via GitHub Actions:
          </p>
          <dl className="pt-2 space-y-1.5 text-xs font-mono tabular-nums text-slate-700">
            <div className="flex justify-between border-b border-slate-100 pb-1">
              <dt>tracker.performance.seed-budget-ms</dt>
              <dd>{config?.budgetsMs.seed ?? 1500} ms</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-1">
              <dt>tracker.performance.lookup-budget-ms</dt>
              <dd>{config?.budgetsMs.lookup ?? 5} ms</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-1">
              <dt>tracker.performance.query-budget-ms</dt>
              <dd>{config?.budgetsMs.query ?? 80} ms</dd>
            </div>
            <div className="flex justify-between border-b border-slate-100 pb-1">
              <dt>tracker.performance.summary-budget-ms</dt>
              <dd>{config?.budgetsMs.summary ?? 60} ms</dd>
            </div>
            <div className="flex justify-between">
              <dt>tracker.performance.mutation-budget-ms</dt>
              <dd>{config?.budgetsMs.mutation ?? 20} ms</dd>
            </div>
          </dl>
        </div>

        <div className="bg-white border border-slate-200 rounded-xl p-6 space-y-2">
          <h2 className="text-base font-semibold text-slate-900">How the Index Keeps Scans Fast</h2>
          <p className="text-sm text-slate-600 leading-relaxed">
            Before filtering, the repository compares the sizes of the primary list, the <span className="font-mono text-xs">status</span> bucket, and the <span className="font-mono text-xs">city</span> bucket, always scanning the smallest bucket. Combined with deterministic tie-breaking on delivery ID, pagination stays stable even under duplicate amounts or timestamps.
          </p>
        </div>
      </div>
    </div>
  );
}
