import { useEffect, useState } from 'react';
import { Check, Copy } from 'lucide-react';
import type { ProjectFileEntry } from '../types/tracker';

const CATEGORY_ORDER: ProjectFileEntry['category'][] = [
  'Build & CI',
  'Config',
  'Main Source',
  'Test Suite',
  'Docs',
];

export function SourceExplorerView() {
  const [files, setFiles] = useState<ProjectFileEntry[]>([]);
  const [activePath, setActivePath] = useState<string>('');
  const [content, setContent] = useState<string>('');
  const [loading, setLoading] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    void (async () => {
      const res = await fetch('/api/v1/project/files');
      if (res.ok) {
        const json = await res.json();
        const list = json.files as ProjectFileEntry[];
        setFiles(list);
        const preferred = list.find((f) => f.path.endsWith('GlobalExceptionHandler.java')) ?? list[0];
        if (preferred) void openFile(preferred.path);
      }
    })();
  }, []);

  async function openFile(filePath: string) {
    setActivePath(filePath);
    setLoading(true);
    setCopied(false);
    try {
      const res = await fetch(`/api/v1/project/file?path=${encodeURIComponent(filePath)}`);
      if (res.ok) {
        const json = await res.json();
        setContent(json.content as string);
      }
    } finally {
      setLoading(false);
    }
  }

  async function copyContent() {
    await navigator.clipboard.writeText(content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-col gap-2 md:flex-row md:items-end md:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight text-slate-900">
            Java 21 &amp; Spring Boot Source Files
          </h1>
          <p className="mt-1 text-sm text-slate-600">
            Inspect the complete Maven project ({files.length} files), including JUnit 5 tests, Logback JSON config, GitHub Actions CI, and <span className="font-mono text-xs">run.sh</span>.
          </p>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-4 bg-white border border-slate-200 rounded-xl p-4 max-h-[680px] overflow-y-auto space-y-5">
          {CATEGORY_ORDER.map((cat) => {
            const group = files.filter((f) => f.category === cat);
            if (group.length === 0) return null;
            return (
              <div key={cat} className="space-y-1.5">
                <h2 className="text-xs font-semibold text-slate-500 px-2">{cat}</h2>
                <div className="space-y-0.5">
                  {group.map((file) => {
                    const name = file.path.split('/').pop() ?? file.path;
                    const active = activePath === file.path;
                    return (
                      <button
                        key={file.path}
                        type="button"
                        onClick={() => openFile(file.path)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-md text-xs font-mono flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                          active
                            ? 'bg-[#0F4C81]/10 text-[#0F4C81] font-medium'
                            : 'text-slate-700 hover:bg-slate-50'
                        }`}
                        title={file.path}
                      >
                        <span className="truncate">{name}</span>
                        <span className="text-[11px] text-slate-400 tabular-nums shrink-0">
                          {(file.sizeBytes / 1024).toFixed(1)}k
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            );
          })}
        </div>

        <div className="lg:col-span-8 bg-white border border-slate-200 rounded-xl overflow-hidden">
          <div className="flex items-center justify-between gap-3 px-4 py-3 border-b border-slate-200 bg-slate-50/70">
            <span className="text-xs font-mono text-slate-700 truncate">{activePath || 'Select a file'}</span>
            <button
              type="button"
              onClick={copyContent}
              disabled={!content}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-200 rounded-md hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer disabled:opacity-40"
            >
              {copied ? <Check className="w-3.5 h-3.5 text-emerald-700" /> : <Copy className="w-3.5 h-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="p-4 text-xs font-mono leading-relaxed text-slate-100 bg-slate-900 overflow-auto max-h-[620px]">
            {loading ? 'Loading file...' : content}
          </pre>
        </div>
      </div>
    </div>
  );
}
