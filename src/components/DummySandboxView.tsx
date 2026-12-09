import React from 'react';
import { ArrowLeft, MousePointerClick, ThumbsUp } from 'lucide-react';
import { DummySandboxState } from '../engine/janiSimulator';

interface DummySandboxViewProps {
  sandbox: DummySandboxState;
  accessibilityEnabled: boolean;
  onBack: () => void;
  onManualLike: () => void;
  onManualDraftChange: (val: string) => void;
  onManualSubmit: () => void;
  onRunCommand: (cmd: string) => void;
}

export const DummySandboxView: React.FC<DummySandboxViewProps> = ({
  sandbox,
  accessibilityEnabled,
  onBack,
  onManualLike,
  onManualDraftChange,
  onManualSubmit,
  onRunCommand
}) => {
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
              SAFE DUMMY TEST SANDBOX
            </h2>
            <p className="text-xs text-cyan-200/70">
              Test Accessibility Auto-Clicker step-by-step safely · Zero Gemini API calls
            </p>
          </div>
        </div>

        <span
          className={`font-mono text-xs font-bold ${
            accessibilityEnabled ? 'text-emerald-400' : 'text-amber-400'
          }`}
        >
          Accessibility Clicker: {accessibilityEnabled ? 'ON' : 'OFF'}
        </span>
      </div>

      <div className="rounded border border-cyan-400/30 bg-cyan-950/30 px-4 py-3 font-mono text-xs text-cyan-200">
        {sandbox.statusMessage}
      </div>

      <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
        <div className="cyber-card cyber-chamfer-sm p-5 space-y-4">
          <h3 className="text-sm font-semibold text-cyan-200">Dummy Target Interface</h3>
          <div className="space-y-2">
            <label className="block text-xs font-medium text-cyan-300/80">Dummy Message Input</label>
            <input
              type="text"
              value={sandbox.inputDraft}
              onChange={(e) => onManualDraftChange(e.target.value)}
              placeholder="Target EditText box..."
              className="w-full rounded border border-cyan-500/30 bg-[#020813] px-3 py-2 text-sm text-cyan-100 placeholder:text-cyan-400/40 focus:border-cyan-300 focus:outline-none"
            />
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={onManualLike}
              className="inline-flex items-center gap-1.5 rounded border border-cyan-400/40 bg-cyan-950/40 px-4 py-2 text-xs font-medium text-cyan-200 hover:bg-cyan-900/40"
            >
              <ThumbsUp className="h-3.5 w-3.5" />
              Like Post ({sandbox.likes})
            </button>
            <button
              type="button"
              onClick={onManualSubmit}
              className="rounded bg-cyan-400 px-4 py-2 text-xs font-bold text-[#020813] hover:bg-cyan-300"
            >
              Submit Reply
            </button>
          </div>

          <div className="border-t border-cyan-500/20 pt-3 text-xs text-cyan-200/75">
            <p className="font-mono tabular-nums">
              Scroll Offset: {sandbox.scrollPosition}px · Last Submitted: {sandbox.lastReply || '—'}
            </p>
          </div>
        </div>

        <div className="cyber-card cyber-chamfer-sm p-5 space-y-3">
          <div className="flex items-center gap-2">
            <MousePointerClick className="h-4 w-4 text-cyan-300" />
            <h3 className="text-sm font-semibold text-cyan-200">
              User-Triggered Accessibility Commands
            </h3>
          </div>
          <p className="text-xs text-cyan-200/70">
            If Accessibility is OFF, JANI AI blocks execution, speaks the missing setting, and offers a one-tap deep-link jump.
          </p>
          <div className="flex flex-wrap gap-2 pt-1">
            {[
              'inspect screen',
              'click like',
              'type Hello from JANI AI',
              'click submit',
              'scroll down',
              'scroll up'
            ].map((cmd) => (
              <button
                key={cmd}
                type="button"
                onClick={() => onRunCommand(cmd)}
                className="rounded border border-cyan-400/35 bg-[#020813] px-3 py-1.5 font-mono text-xs text-cyan-200 hover:bg-cyan-950/60"
              >
                {cmd}
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
