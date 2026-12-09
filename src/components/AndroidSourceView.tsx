import React, { useState } from 'react';
import { ArrowLeft, Check, Copy, FileCode2, GitBranch } from 'lucide-react';
import { ANDROID_PROJECT_FILES } from '../data/androidFiles';

interface AndroidSourceViewProps {
  onBack: () => void;
}

export const AndroidSourceView: React.FC<AndroidSourceViewProps> = ({ onBack }) => {
  const [selectedPath, setSelectedPath] = useState(ANDROID_PROJECT_FILES[0].path);
  const [copied, setCopied] = useState(false);

  const selectedFile =
    ANDROID_PROJECT_FILES.find((f) => f.path === selectedPath) ?? ANDROID_PROJECT_FILES[0];

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(selectedFile.content);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {
      // Clipboard fallback ignored
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cyan-500/25 pb-4">
        <div className="flex items-center gap-3">
          <button
            type="button"
            onClick={onBack}
            className="inline-flex items-center gap-1.5 rounded border border-cyan-400/40 bg-cyan-950/50 px-3 py-1.5 text-xs font-medium text-cyan-200 hover:bg-cyan-900/50 whitespace-nowrap"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            HUD
          </button>
          <div>
            <h2 className="text-base font-bold tracking-wide text-cyan-300 font-display">
              NATIVE KOTLIN SOURCE &amp; GITHUB ACTIONS APK
            </h2>
            <p className="text-xs text-cyan-200/70">
              minSdk 26 · targetSdk 34 · Adaptive Portrait/Landscape HUD · Zero Android Studio required
            </p>
          </div>
        </div>
      </div>

      <div className="cyber-card cyber-chamfer-sm p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3">
          <GitBranch className="h-5 w-5 text-cyan-300 shrink-0" />
          <div className="text-xs text-cyan-100/85">
            <span className="font-semibold text-cyan-300">APK Build Pipeline:</span> Push this repository to GitHub (<span className="font-mono text-cyan-200">main</span>), open the <span className="font-semibold text-cyan-200">Actions</span> tab, and download <span className="font-mono text-cyan-200">JANI-AI-debug-apk</span> directly on your phone.
          </div>
        </div>
        <span className="font-mono text-xs text-cyan-300">
          {ANDROID_PROJECT_FILES.length} source files bundled
        </span>
      </div>

      <div className="grid grid-cols-1 gap-4 lg:grid-cols-12">
        <div className="lg:col-span-4 cyber-card overflow-hidden">
          <div className="border-b border-cyan-500/25 px-3 py-2.5 font-mono text-xs font-semibold text-cyan-300">
            PROJECT FILES
          </div>
          <div className="max-h-[460px] overflow-y-auto divide-y divide-cyan-500/15">
            {ANDROID_PROJECT_FILES.map((file) => {
              const active = file.path === selectedFile.path;
              return (
                <button
                  key={file.path}
                  type="button"
                  onClick={() => setSelectedPath(file.path)}
                  className={`w-full text-left px-3 py-2.5 transition-colors flex items-start gap-2 ${
                    active
                      ? 'bg-cyan-400/20 text-cyan-100'
                      : 'hover:bg-cyan-500/10 text-cyan-200/80'
                  }`}
                >
                  <FileCode2 className="h-3.5 w-3.5 mt-0.5 shrink-0 text-cyan-400" />
                  <div className="min-w-0">
                    <div className="truncate font-mono text-xs">{file.path}</div>
                    <div className="text-[11px] text-cyan-300/60">{file.category}</div>
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        <div className="lg:col-span-8 cyber-card overflow-hidden flex flex-col">
          <div className="flex items-center justify-between border-b border-cyan-500/25 px-4 py-2.5 bg-[#020813]/80">
            <span className="font-mono text-xs text-cyan-200 truncate">{selectedFile.path}</span>
            <button
              type="button"
              onClick={handleCopy}
              className="inline-flex items-center gap-1.5 rounded border border-cyan-400/40 bg-cyan-950/60 px-2.5 py-1 text-xs font-medium text-cyan-200 hover:bg-cyan-900/60 whitespace-nowrap shrink-0"
            >
              {copied ? <Check className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
              {copied ? 'Copied' : 'Copy'}
            </button>
          </div>
          <pre className="max-h-[460px] overflow-auto p-4 font-mono text-xs leading-relaxed text-cyan-100/90 bg-[#020813]/90">
            <code>{selectedFile.content}</code>
          </pre>
        </div>
      </div>
    </div>
  );
};
