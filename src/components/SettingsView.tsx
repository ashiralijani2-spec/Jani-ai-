import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Cpu,
  ExternalLink,
  Languages,
  RefreshCw,
  ShieldCheck,
  Volume2
} from 'lucide-react';
import {
  FEATURE_TOGGLES,
  FeatureToggleConfig,
  fetchServerGeminiStatus,
  LANGUAGE_LABELS,
  ReplyLanguage,
  ToggleKey
} from '../engine/janiSimulator';

interface SettingsViewProps {
  toggles: Record<ToggleKey, boolean>;
  soundEnabled: boolean;
  wakeGateEnabled: boolean;
  replyLanguage: ReplyLanguage;
  urduVoiceAvailable: boolean;
  highlightedToggle: ToggleKey | null;
  onBack: () => void;
  onRefreshRealPermissions: () => Promise<void>;
  onToggleSound: (next: boolean) => void;
  onToggleWakeGate: (next: boolean) => void;
  onChangeReplyLanguage: (lang: ReplyLanguage) => void;
  onRecheckVoices: () => void;
}

export const SettingsView: React.FC<SettingsViewProps> = ({
  toggles,
  soundEnabled,
  wakeGateEnabled,
  replyLanguage,
  urduVoiceAvailable,
  highlightedToggle,
  onBack,
  onRefreshRealPermissions,
  onToggleSound,
  onToggleWakeGate,
  onChangeReplyLanguage,
  onRecheckVoices
}) => {
  const [serverStatus, setServerStatus] = useState<{
    configured: boolean;
    model: string;
    checked: boolean;
    error?: string;
  }>({
    configured: false,
    model: 'gemini-4-hydrogen',
    checked: false
  });
  const [permissionNotice, setPermissionNotice] = useState<{
    title: string;
    intent: string;
    detail: string;
  } | null>(null);

  const checkServerGemini = async () => {
    try {
      const res = await fetchServerGeminiStatus();
      setServerStatus({
        configured: res.configured,
        model: res.model,
        checked: true
      });
    } catch {
      setServerStatus((prev) => ({
        ...prev,
        checked: true,
        error: 'Unable to reach /api/gemini/status.'
      }));
    }
  };

  useEffect(() => {
    void checkServerGemini();
  }, []);

  const handleToggleClick = async (cfg: FeatureToggleConfig) => {
    setPermissionNotice(null);

    if (cfg.key === 'microphone') {
      if (toggles.microphone) {
        setPermissionNotice({
          title: cfg.title,
          intent: cfg.androidIntent,
          detail:
            'Browser microphone permission is currently granted at the OS/browser site level. Revoke it in browser site permissions (or Android App Info in the APK) and click Re-query OS State.'
        });
        await onRefreshRealPermissions();
        return;
      }
      if (typeof navigator !== 'undefined' && navigator.mediaDevices?.getUserMedia) {
        try {
          const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
          stream.getTracks().forEach((t) => t.stop());
          await onRefreshRealPermissions();
          setPermissionNotice({
            title: cfg.title,
            intent: cfg.androidIntent,
            detail: 'Real browser Microphone permission granted. Verified from system permission API.'
          });
        } catch {
          await onRefreshRealPermissions();
          setPermissionNotice({
            title: cfg.title,
            intent: cfg.androidIntent,
            detail:
              'Microphone permission was denied or unavailable. Toggle remains OFF (never faked ON).'
          });
        }
      } else {
        setPermissionNotice({
          title: cfg.title,
          intent: cfg.androidIntent,
          detail: 'MediaDevices API unavailable here; toggle stays OFF until real permission is granted.'
        });
      }
      return;
    }

    if (cfg.key === 'notifications') {
      if (typeof Notification === 'undefined') {
        setPermissionNotice({
          title: cfg.title,
          intent: cfg.androidIntent,
          detail: 'Notification API unavailable in this environment; toggle stays OFF.'
        });
        return;
      }
      if (Notification.permission === 'granted') {
        await onRefreshRealPermissions();
        setPermissionNotice({
          title: cfg.title,
          intent: cfg.androidIntent,
          detail:
            'Browser Notification permission is granted at site level. Revoke in browser settings or Android App Notification Settings to turn OFF.'
        });
        return;
      }
      try {
        const res = await Notification.requestPermission();
        await onRefreshRealPermissions();
        if (res !== 'granted') {
          setPermissionNotice({
            title: cfg.title,
            intent: cfg.androidIntent,
            detail: 'Notification permission denied/dismissed. Toggle remains OFF.'
          });
        }
      } catch {
        await onRefreshRealPermissions();
        setPermissionNotice({
          title: cfg.title,
          intent: cfg.androidIntent,
          detail: 'Notification request failed. Toggle stays OFF.'
        });
      }
      return;
    }

    await onRefreshRealPermissions();
    setPermissionNotice({
      title: cfg.title,
      intent: cfg.androidIntent,
      detail:
        'This is a native Android OS system permission. In the compiled APK, tapping it launches the real Android settings screen above and re-queries Android OS state on return — it never turns ON in the web preview.'
    });
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-4 border-b border-cyan-500/25 pb-3">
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
              REAL SYSTEM PERMISSIONS, URDU TTS &amp; AI ENGINE
            </h2>
            <p className="text-xs text-cyan-200/70">
              All toggles read genuine system permission state · Zero fake ON states · Urdu voice default
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void onRefreshRealPermissions();
              onRecheckVoices();
            }}
            className="inline-flex items-center gap-1 rounded border border-cyan-400/40 bg-cyan-950/50 px-2.5 py-1 text-[11px] font-medium text-cyan-200 hover:bg-cyan-900/50 whitespace-nowrap"
          >
            <RefreshCw className="h-3 w-3" />
            Re-query OS State
          </button>
          <span className="font-mono text-xs tabular-nums text-cyan-300">
            {Object.values(toggles).filter(Boolean).length} / 6 Real ON
          </span>
        </div>
      </div>

      {permissionNotice && (
        <div className="cyber-card cyber-chamfer-sm border-amber-400/50 p-3.5">
          <div className="flex items-start justify-between gap-3">
            <div className="space-y-1">
              <p className="flex items-center gap-1.5 text-xs font-bold text-amber-300">
                <ShieldCheck className="h-4 w-4 shrink-0" />
                {permissionNotice.title}
              </p>
              <p className="font-mono text-[11px] text-cyan-300">{permissionNotice.intent}</p>
              <p className="text-xs text-cyan-100/80">{permissionNotice.detail}</p>
            </div>
            <button
              type="button"
              onClick={() => setPermissionNotice(null)}
              className="rounded border border-cyan-500/30 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-slate-800 shrink-0"
            >
              Dismiss
            </button>
          </div>
        </div>
      )}

      {/* Urdu TTS & Language Switch Controls */}
      <div className="cyber-card cyber-chamfer-sm p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-cyan-300 font-display">
            <Languages className="h-4 w-4" />
            URDU DEFAULT VOICE (TTS) &amp; LANGUAGE CONTROL
          </div>
          <span
            className={`font-mono text-[11px] font-bold ${
              urduVoiceAvailable ? 'text-emerald-400' : 'text-amber-300'
            }`}
          >
            {urduVoiceAvailable
              ? 'Urdu TTS Voice Available (ur-PK / ur)'
              : 'Urdu TTS Voice Missing in Browser (APK opens Android TTS_SETTINGS)'}
          </span>
        </div>

        {!urduVoiceAvailable && (
          <div className="flex flex-wrap items-center justify-between gap-3 rounded border border-amber-400/40 bg-amber-500/10 px-3 py-2 text-xs text-amber-200">
            <span className="flex items-center gap-2">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
              اردو آواز اس براؤزر میں انسٹال نہیں ہے۔ اینڈرائیڈ ایپ میں &quot;Open Urdu TTS Settings&quot; بٹن سیدھا com.android.settings.TTS_SETTINGS کھولتا ہے۔
            </span>
            <button
              type="button"
              onClick={onRecheckVoices}
              className="rounded bg-amber-400 px-2.5 py-1 text-[11px] font-bold text-[#020813] hover:bg-amber-300 whitespace-nowrap"
            >
              Re-check TTS Voices
            </button>
          </div>
        )}

        <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
          <button
            type="button"
            onClick={() => onToggleSound(!soundEnabled)}
            className={`flex items-center justify-between rounded border px-3 py-2 text-left text-xs transition-colors ${
              soundEnabled
                ? 'border-cyan-400/60 bg-cyan-500/10 text-cyan-100'
                : 'border-cyan-500/20 bg-slate-950/60 text-cyan-200/60'
            }`}
          >
            <span className="inline-flex items-center gap-1.5">
              <Volume2 className="h-3.5 w-3.5" />
              Cyber Sound FX
            </span>
            <span className="font-mono font-bold text-cyan-300">
              {soundEnabled ? 'ON' : 'OFF'}
            </span>
          </button>

          <button
            type="button"
            onClick={() => onToggleWakeGate(!wakeGateEnabled)}
            className={`flex items-center justify-between rounded border px-3 py-2 text-left text-xs transition-colors ${
              wakeGateEnabled
                ? 'border-cyan-400/60 bg-cyan-500/10 text-cyan-100'
                : 'border-cyan-500/20 bg-slate-950/60 text-cyan-200/60'
            }`}
          >
            <span>Wake Gate (&quot;Jani baat suno&quot;)</span>
            <span className="font-mono font-bold text-cyan-300">
              {wakeGateEnabled ? 'STRICT' : 'OPEN'}
            </span>
          </button>

          <div className="flex items-center justify-between gap-2 rounded border border-cyan-500/30 bg-[#020813] px-3 py-1.5 text-xs">
            <span className="text-cyan-200/80 whitespace-nowrap">Reply Voice:</span>
            <select
              value={replyLanguage}
              onChange={(e) => onChangeReplyLanguage(e.target.value as ReplyLanguage)}
              className="rounded border border-cyan-500/30 bg-[#041226] px-2 py-1 font-mono text-xs text-cyan-200 focus:border-cyan-300 focus:outline-none"
            >
              {(Object.keys(LANGUAGE_LABELS) as ReplyLanguage[]).map((code) => (
                <option key={code} value={code}>
                  {LANGUAGE_LABELS[code]} {code === 'ur' ? '(Default)' : ''}
                </option>
              ))}
            </select>
          </div>
        </div>
      </div>

      {/* Real System Permission Toggles */}
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        {FEATURE_TOGGLES.map((cfg) => {
          const isOn = toggles[cfg.key];
          const isHighlighted = highlightedToggle === cfg.key;
          return (
            <div
              key={cfg.key}
              className={`cyber-card cyber-chamfer-sm flex items-center justify-between gap-4 p-3.5 ${
                isHighlighted ? 'ring-2 ring-amber-400' : ''
              }`}
            >
              <div className="min-w-0 space-y-1">
                <h3 className="text-sm font-semibold text-cyan-100">{cfg.title}</h3>
                <p className="text-xs text-cyan-200/70">{cfg.description}</p>
                <p className="flex items-center gap-1.5 font-mono text-[11px] text-cyan-400/80">
                  <ExternalLink className="h-3 w-3 shrink-0" />
                  <span className="truncate">{cfg.androidIntent}</span>
                </p>
                <p
                  className={`font-mono text-[11px] font-semibold ${
                    isOn
                      ? 'text-emerald-400'
                      : cfg.browserSupported
                        ? 'text-rose-400'
                        : 'text-amber-300'
                  }`}
                >
                  {isOn
                    ? 'ON · Real System Permission Granted'
                    : cfg.browserSupported
                      ? 'OFF · Tap switch to request real permission'
                      : 'OFF · Android Native System Setting (APK Only)'}
                </p>
              </div>

              <button
                type="button"
                role="switch"
                aria-checked={isOn}
                onClick={() => void handleToggleClick(cfg)}
                className={`relative inline-flex h-7 w-12 shrink-0 cursor-pointer items-center rounded-full border transition-colors ${
                  isOn
                    ? 'border-cyan-300 bg-cyan-400/30'
                    : 'border-cyan-500/30 bg-slate-900'
                }`}
              >
                <span
                  className={`inline-block h-5 w-5 transform rounded-full transition-transform ${
                    isOn
                      ? 'translate-x-6 bg-cyan-300 shadow-[0_0_8px_#00f3ff]'
                      : 'translate-x-1 bg-slate-500'
                  }`}
                />
              </button>
            </div>
          );
        })}
      </div>

      {/* Server-Side Gemini AI Relay Status */}
      <div className="cyber-card cyber-chamfer-sm p-4 space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="flex items-center gap-2 text-xs font-bold tracking-wider text-cyan-300 font-display">
              <Cpu className="h-4 w-4" />
              SERVER GEMINI AI ENGINE ({serverStatus.model})
            </div>
            <p className="mt-0.5 text-xs text-cyan-200/70">
              All Gemini API calls run on the server via /api/gemini/fallback · Zero automatic background calls
            </p>
          </div>
          <button
            type="button"
            onClick={() => void checkServerGemini()}
            className="inline-flex items-center gap-1 rounded border border-cyan-500/30 bg-slate-900 px-2.5 py-1 text-[11px] text-cyan-200 hover:bg-slate-800 whitespace-nowrap"
          >
            <RefreshCw className="h-3 w-3" />
            Refresh Status
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 rounded border border-cyan-500/20 bg-[#020813]/75 px-3 py-2 font-mono text-xs">
          <span className="text-cyan-200/80">Server Fallback Relay:</span>
          <span
            className={
              serverStatus.error
                ? 'text-rose-400'
                : serverStatus.configured
                  ? 'text-emerald-400 font-bold'
                  : 'text-amber-300 font-bold'
            }
          >
            {serverStatus.error
              ? serverStatus.error
              : !serverStatus.checked
                ? 'Checking server...'
                : serverStatus.configured
                  ? 'READY · Server API Active'
                  : 'Server key not set in Settings > Secrets'}
          </span>
        </div>
      </div>
    </div>
  );
};
