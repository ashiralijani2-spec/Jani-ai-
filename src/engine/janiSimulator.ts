export type ToggleKey =
  | 'microphone'
  | 'accessibility'
  | 'overlay'
  | 'notifications'
  | 'storage'
  | 'alarms';

export type ReplyLanguage = 'ur' | 'en' | 'hi' | 'zh';

export const LANGUAGE_LABELS: Record<ReplyLanguage, string> = {
  ur: 'Urdu',
  en: 'English',
  hi: 'Hindi',
  zh: 'Chinese'
};

export interface FeatureToggleConfig {
  key: ToggleKey;
  title: string;
  description: string;
  androidIntent: string;
  browserSupported: boolean;
}

export const FEATURE_TOGGLES: FeatureToggleConfig[] = [
  {
    key: 'microphone',
    title: 'Microphone (Wake & Voice)',
    description: 'Enables manual locked SpeechRecognizer with strict "Jani baat suno" wake gate.',
    androidIntent: 'Manifest.permission.RECORD_AUDIO -> ACTION_APPLICATION_DETAILS_SETTINGS',
    browserSupported: true
  },
  {
    key: 'accessibility',
    title: 'Accessibility Auto-Clicker',
    description: 'Enables user-triggered step-by-step screen taps, scrolling, and text input.',
    androidIntent: 'Settings.ACTION_ACCESSIBILITY_SETTINGS',
    browserSupported: false
  },
  {
    key: 'overlay',
    title: 'Overlay / Draw Over Apps',
    description: 'Allows compact cyber HUD status overlay over other apps when triggered.',
    androidIntent: 'Settings.ACTION_MANAGE_OVERLAY_PERMISSION',
    browserSupported: false
  },
  {
    key: 'notifications',
    title: 'Notifications',
    description: 'Allows timer, alarm, and live HUD alerts.',
    androidIntent: 'Settings.ACTION_APP_NOTIFICATION_SETTINGS',
    browserSupported: true
  },
  {
    key: 'storage',
    title: 'Storage & Media',
    description: 'Allows file inspection and selecting a profile photo from device storage.',
    androidIntent: 'Manifest.permission.READ_MEDIA_IMAGES / READ_EXTERNAL_STORAGE',
    browserSupported: false
  },
  {
    key: 'alarms',
    title: 'Alarms & Reminders',
    description: 'Allows scheduling exact local timers and alarms.',
    androidIntent: 'Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM',
    browserSupported: false
  }
];

export interface JaniProfile {
  name: string;
  mobileNumber: string;
  photoDataUrl: string;
}

export interface LocalFault {
  id: string;
  time: string;
  component: string;
  detail: string;
}

export interface CommandLogEntry {
  id: string;
  time: string;
  input: string;
  route:
    | 'LOCAL RULE (0 API)'
    | 'LIVE INTERNET (0 API)'
    | 'GEMINI FALLBACK (gemini-4-hydrogen)'
    | 'BLOCKED: SETTING OFF'
    | 'LOCKED (0 API)';
  response: string;
  blockedFeature?: ToggleKey;
}

export interface DummySandboxState {
  likes: number;
  lastReply: string;
  inputDraft: string;
  scrollPosition: number;
  statusMessage: string;
}

export interface WeatherData {
  city: string;
  tempC: number;
  windKmh: number;
  condition: string;
}

export interface JaniAppState {
  toggles: Record<ToggleKey, boolean>;
  soundEnabled: boolean;
  wakeGateEnabled: boolean;
  replyLanguage: ReplyLanguage;
  weatherCity: string;
  profile: JaniProfile;
  isLocked: boolean;
  flashlightOn: boolean;
  notes: string[];
  alarms: string[];
  faults: LocalFault[];
  logs: CommandLogEntry[];
  dummySandbox: DummySandboxState;
  geminiCallsCount: number;
  localCallsCount: number;
}

export const INITIAL_TOGGLES: Record<ToggleKey, boolean> = {
  microphone: false,
  accessibility: false,
  overlay: false,
  notifications: false,
  storage: false,
  alarms: false
};

export async function queryRealBrowserPermissions(): Promise<Record<ToggleKey, boolean>> {
  const next: Record<ToggleKey, boolean> = { ...INITIAL_TOGGLES };
  if (typeof Notification !== 'undefined') {
    next.notifications = Notification.permission === 'granted';
  }
  if (typeof navigator !== 'undefined' && navigator.permissions?.query) {
    try {
      const micStatus = await navigator.permissions.query({
        name: 'microphone' as PermissionName
      });
      next.microphone = micStatus.state === 'granted';
    } catch {
      next.microphone = false;
    }
  }
  return next;
}

export function createInitialState(): JaniAppState {
  return {
    toggles: { ...INITIAL_TOGGLES },
    soundEnabled: true,
    wakeGateEnabled: true,
    replyLanguage: 'ur',
    weatherCity: 'Karachi',
    profile: { name: '', mobileNumber: '', photoDataUrl: '' },
    isLocked: false,
    flashlightOn: false,
    notes: [],
    alarms: [],
    faults: [],
    logs: [
      {
        id: 'init-1',
        time: formatTime(),
        input: 'HUD Boot',
        route: 'LOCAL RULE (0 API)',
        response:
          'جانی اے آئی سائبر ہڈ آن ہے۔ اردو آواز ڈیفالٹ پر سیٹ ہے، مائیک دستی کنٹرول پر ہے، اور کوئی خودکار API کال نہیں چلائی گئی۔'
      }
    ],
    dummySandbox: {
      likes: 0,
      lastReply: '',
      inputDraft: '',
      scrollPosition: 0,
      statusMessage: 'Safe cyber test sandbox ready for step-by-step Accessibility actions.'
    },
    geminiCallsCount: 0,
    localCallsCount: 0
  };
}

export function formatTime(): string {
  return new Date().toTimeString().slice(0, 8);
}

export function parseWakePhrase(rawSpoken: string): {
  wakeMatched: boolean;
  strippedCommand: string;
  onlyWakePhrase: boolean;
} {
  const lower = rawSpoken
    .trim()
    .toLowerCase()
    .replace(/[.,!?،؟]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();

  const phrases = [
    'jani baat suno',
    'jani suno meri baat',
    'جانی بات سنو',
    'جانی سنو میری بات',
    'jani',
    'جانی'
  ];
  for (const phrase of phrases) {
    if (lower === phrase) {
      return { wakeMatched: true, strippedCommand: '', onlyWakePhrase: true };
    }
    if (lower.startsWith(`${phrase} `)) {
      const cmd = lower.slice(phrase.length).trim();
      return { wakeMatched: true, strippedCommand: cmd, onlyWakePhrase: cmd.length === 0 };
    }
    const midIdx = lower.indexOf(` ${phrase} `);
    if (midIdx >= 0) {
      const after = lower.slice(midIdx + phrase.length + 2).trim();
      return { wakeMatched: true, strippedCommand: after, onlyWakePhrase: after.length === 0 };
    }
    if (lower.endsWith(` ${phrase}`)) {
      return { wakeMatched: true, strippedCommand: '', onlyWakePhrase: true };
    }
  }
  return { wakeMatched: false, strippedCommand: '', onlyWakePhrase: false };
}

export function detectRequestedLanguage(
  input: string,
  currentDefault: ReplyLanguage
): { language: ReplyLanguage; explicitSwitch: boolean } {
  const lower = input.toLowerCase();
  if (
    lower.includes('انگلش میں') ||
    lower.includes('english mein') ||
    lower.includes('in english') ||
    lower.includes('answer in english') ||
    lower.includes('speak english')
  ) {
    return { language: 'en', explicitSwitch: true };
  }
  if (
    lower.includes('اردو میں') ||
    lower.includes('urdu mein') ||
    lower.includes('in urdu') ||
    lower.includes('answer in urdu') ||
    lower.includes('speak urdu')
  ) {
    return { language: 'ur', explicitSwitch: true };
  }
  if (
    lower.includes('ہندی میں') ||
    lower.includes('hindi mein') ||
    lower.includes('in hindi') ||
    lower.includes('answer in hindi') ||
    lower.includes('speak hindi')
  ) {
    return { language: 'hi', explicitSwitch: true };
  }
  if (
    lower.includes('چائنیز میں') ||
    lower.includes('chinese mein') ||
    lower.includes('in chinese') ||
    lower.includes('answer in chinese') ||
    lower.includes('speak chinese')
  ) {
    return { language: 'zh', explicitSwitch: true };
  }

  if (/[\u0900-\u097F]/.test(input)) {
    return { language: 'hi', explicitSwitch: false };
  }
  if (/[\u4E00-\u9FFF]/.test(input)) {
    return { language: 'zh', explicitSwitch: false };
  }

  const englishStarters = [
    'what is ',
    'who is ',
    'how to ',
    'how do ',
    'why is ',
    'why do ',
    'explain ',
    'tell me ',
    'can you ',
    'please answer ',
    'write a ',
    'define '
  ];
  if (englishStarters.some((s) => lower.startsWith(s))) {
    return { language: 'en', explicitSwitch: false };
  }

  return { language: currentDefault, explicitSwitch: false };
}

export function verifyVoicePassword(profileName: string, input: string): boolean {
  const cleanTarget = profileName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  const cleanInput = input
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9 ]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!cleanTarget) return true;
  if (!cleanInput) return false;
  return (
    cleanInput === cleanTarget ||
    cleanInput.includes(cleanTarget) ||
    cleanInput === `unlock ${cleanTarget}`
  );
}

export function buildDiagnosticsReport(state: JaniAppState): string {
  const activeCount = Object.values(state.toggles).filter(Boolean).length;
  const missingList = FEATURE_TOGGLES.filter((t) => !state.toggles[t.key]).map((t) => t.title);

  const lines = [
    'JANI AI v1.0 CYBER HUD DIAGNOSTICS (0 API CALLS)',
    `Active Real Permissions: ${activeCount}/6`,
    `Missing / OFF: ${missingList.length ? missingList.join(', ') : 'None'}`,
    `Reply Voice Language: ${LANGUAGE_LABELS[state.replyLanguage]} (Default: Urdu)`,
    `Sound Engine: ${state.soundEnabled ? 'ON (Synthesized)' : 'MUTED'} · Wake Gate: ${state.wakeGateEnabled ? 'Jani baat suno' : 'Open'}`,
    'Server Gemini Relay: gemini-4-hydrogen (/api/gemini/fallback)',
    `Profile: ${state.profile.name ? state.profile.name : 'Not configured'} (${state.isLocked ? 'LOCKED' : 'UNLOCKED'})`,
    `Quota Telemetry: Local=${state.localCallsCount} · Gemini Fallback=${state.geminiCallsCount}`,
    '',
    'MODULE INVENTORY:',
    '[ON] server.ts — Express Server-Side @google/genai Proxy',
    '[ON] MainActivity.kt — Zero-Scroll Portrait/Landscape Cyber HUD',
    `[ON] SettingsActivity.kt — Real OS Permission Toggles (${activeCount}/6 ON)`,
    `[${state.profile.name ? 'ON' : 'OFF'}] ProfileManager.kt — Local Voice Password Lock`,
    '[ON] LocalCommandRouter.kt — Urdu-Default Local Rules (0 API)',
    `[${state.toggles.microphone ? 'ON' : 'OFF'}] VoiceEngine.kt — Manual Lock Mic & Urdu TTS`,
    `[${state.soundEnabled ? 'ON' : 'OFF'}] SoundEngine.kt — Synthesized Hacker AudioTrack`,
    '[ON] LiveSystemTelemetry.kt — Metrics, Open-Meteo Weather & Net Search',
    `[${state.toggles.accessibility ? 'ON' : 'OFF'}] JaniAccessibilityService.kt — Step-by-Step Clicker`,
    '[ON] DummyWebActivity.kt — Safe Cyber Test Sandbox',
    `[${state.toggles.alarms ? 'ON' : 'OFF'}] AlarmReceiver.kt — Exact Alarms`,
    '',
    'RECENT LOCAL FAULTS:',
    ...(state.faults.length
      ? state.faults.map((f) => `[${f.time}] ${f.component}: ${f.detail}`)
      : ['None recorded.'])
  ];
  return lines.join('\n');
}

export async function fetchOpenMeteoWeather(city: string): Promise<WeatherData> {
  const cleanCity = city.trim() || 'Karachi';
  const geoRes = await fetch(
    `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(cleanCity)}&count=1&language=en&format=json`
  );
  const geoJson = await geoRes.json();
  const first = geoJson?.results?.[0];
  const lat = first?.latitude ?? 24.8607;
  const lon = first?.longitude ?? 67.0011;
  const resolvedCity = first?.name ?? cleanCity;

  const wRes = await fetch(
    `https://api.open-meteo.com/v1/forecast?latitude=${lat}&longitude=${lon}&current_weather=true`
  );
  const wJson = await wRes.json();
  const cur = wJson?.current_weather;
  const code: number = cur?.weathercode ?? 0;
  const condition =
    code === 0
      ? 'Clear'
      : code <= 3
        ? 'Partly Cloudy'
        : code <= 48
          ? 'Fog'
          : code <= 67
            ? 'Rain'
            : code <= 77
              ? 'Snow'
              : 'Storm';

  return {
    city: resolvedCity,
    tempC: Math.round(cur?.temperature ?? 26),
    windKmh: Math.round(cur?.windspeed ?? 12),
    condition
  };
}

export async function runLiveDuckDuckGoSearch(query: string): Promise<string> {
  const res = await fetch(
    `https://api.duckduckgo.com/?q=${encodeURIComponent(query)}&format=json&no_html=1&skip_disambig=1`
  );
  const json = await res.json();
  const answer = (json?.Answer || '').trim();
  const abs = (json?.AbstractText || '').trim();
  const related = (json?.RelatedTopics?.[0]?.Text || '').trim();
  return answer || abs || related || `Live web query ready for "${query}".`;
}

export async function fetchServerGeminiStatus(): Promise<{
  configured: boolean;
  model: string;
}> {
  const res = await fetch('/api/gemini/status');
  if (!res.ok) {
    throw new Error(`HTTP ${res.status}`);
  }
  return (await res.json()) as { configured: boolean; model: string };
}

export async function callGeminiFallbackServer(
  userCommand: string,
  userName: string,
  targetLanguage: ReplyLanguage = 'ur'
): Promise<{
  ok: boolean;
  action: string;
  target: string;
  reply: string;
  language: ReplyLanguage;
  model: string;
}> {
  const res = await fetch('/api/gemini/fallback', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({
      command: userCommand,
      userName,
      targetLanguage
    })
  });

  const payload = (await res.json().catch(() => ({}))) as {
    ok?: boolean;
    action?: string;
    target?: string;
    reply?: string;
    language?: ReplyLanguage;
    model?: string;
    error?: string;
    code?: string;
  };

  if (!res.ok) {
    throw new Error(payload.error || `HTTP ${res.status}`);
  }

  return {
    ok: true,
    action: payload.action ?? 'ANSWER',
    target: payload.target ?? '',
    reply: payload.reply ?? (targetLanguage === 'en' ? 'Done.' : 'جی، مکمل ہو گیا۔'),
    language: payload.language ?? targetLanguage,
    model: payload.model ?? 'gemini-4-hydrogen'
  };
}
