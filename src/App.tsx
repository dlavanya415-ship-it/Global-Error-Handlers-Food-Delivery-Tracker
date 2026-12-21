import { useEffect, useState } from 'react';
import { Download } from 'lucide-react';
import { DeliveriesView } from './components/DeliveriesView';
import { ErrorLabView } from './components/ErrorLabView';
import { BenchmarksView } from './components/BenchmarksView';
import { SourceExplorerView } from './components/SourceExplorerView';
import { ConfigDocsView } from './components/ConfigDocsView';
import type { TrackerConfigResponse } from './types/tracker';

type TabKey = 'deliveries' | 'error-lab' | 'benchmarks' | 'source' | 'config';

const NAV_ITEMS: Array<{ key: TabKey; label: string }> = [
  { key: 'deliveries', label: 'Deliveries' },
  { key: 'error-lab', label: 'Error Lab' },
  { key: 'benchmarks', label: 'Benchmarks' },
  { key: 'source', label: 'Source Files' },
  { key: 'config', label: 'Config' },
];

export default function App() {
  const [activeTab, setActiveTab] = useState<TabKey>('deliveries');
  const [config, setConfig] = useState<TrackerConfigResponse | null>(null);

  async function loadConfig() {
    try {
      const res = await fetch('/api/v1/diagnostics/config');
      if (res.ok) {
        setConfig(await res.json());
      }
    } catch {
      // handled gracefully by views
    }
  }

  useEffect(() => {
    void loadConfig();
  }, []);

  function handleDownloadZip() {
    window.location.href = '/api/v1/project/download';
  }

  return (
    <div className="min-h-screen flex flex-col bg-[#F7F8FA] text-slate-900">
      <header className="bg-white border-b border-slate-200 sticky top-0 z-20">
        <div className="max-w-[1240px] mx-auto px-6 h-16 flex items-center justify-between gap-8">
          <a
            href="#deliveries"
            onClick={(e) => {
              e.preventDefault();
              setActiveTab('deliveries');
            }}
            className="font-display text-lg font-semibold tracking-tight text-slate-900 whitespace-nowrap shrink-0"
          >
            Delivery Tracker
          </a>

          <nav className="hidden md:flex items-center gap-6 text-sm font-medium">
            {NAV_ITEMS.map((item) => {
              const isActive = activeTab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  onClick={() => setActiveTab(item.key)}
                  className={`py-1 whitespace-nowrap shrink-0 border-b-2 transition-colors cursor-pointer ${
                    isActive
                      ? 'text-[#0F4C81] border-[#0F4C81]'
                      : 'text-slate-600 border-transparent hover:text-slate-900'
                  }`}
                >
                  {item.label}
                </button>
              );
            })}
          </nav>

          <button
            type="button"
            onClick={handleDownloadZip}
            className="inline-flex items-center gap-2 px-4 py-2 text-xs font-medium text-white bg-[#0F4C81] rounded-lg hover:bg-[#0c3d68] transition-colors whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="w-3.5 h-3.5" />
            Download ZIP
          </button>
        </div>

        {/* Compact mobile tab switcher */}
        <div className="md:hidden border-t border-slate-100 px-4 py-2 flex items-center gap-4 overflow-x-auto text-xs font-medium">
          {NAV_ITEMS.map((item) => (
            <button
              key={item.key}
              type="button"
              onClick={() => setActiveTab(item.key)}
              className={`whitespace-nowrap shrink-0 py-1 border-b-2 ${
                activeTab === item.key
                  ? 'text-[#0F4C81] border-[#0F4C81]'
                  : 'text-slate-600 border-transparent'
              }`}
            >
              {item.label}
            </button>
          ))}
        </div>
      </header>

      <main className="flex-1 w-full max-w-[1240px] mx-auto px-6 py-8">
        {activeTab === 'deliveries' && (
          <DeliveriesView config={config} onDatasetChanged={() => void loadConfig()} />
        )}
        {activeTab === 'error-lab' && <ErrorLabView />}
        {activeTab === 'benchmarks' && <BenchmarksView config={config} />}
        {activeTab === 'source' && <SourceExplorerView />}
        {activeTab === 'config' && <ConfigDocsView config={config} />}
      </main>

      <footer className="border-t border-slate-200 bg-white">
        <div className="max-w-[1240px] mx-auto px-6 py-4 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 text-xs text-slate-500">
          <span>Food Delivery Tracker · Java 21, Maven &amp; Spring Boot 3.4.5</span>
          <span className="font-mono tabular-nums">
            RFC 7807 Problem Details · {config ? config.datasetSize.toLocaleString() : '35,000'} seeded records
          </span>
        </div>
      </footer>
    </div>
  );
}
