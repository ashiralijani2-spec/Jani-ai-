import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Cpu,
  FolderOpen,
  Globe,
  Home,
  Info,
  Lock,
  Maximize2,
  Mic,
  MicOff,
  Search,
  Send,
  Settings,
  Terminal,
  Unlock,
  Wrench,
  X,
  Zap
} from 'lucide-react';
import { webSoundEngine } from './audio/webSoundEngine';
import { AndroidSourceView } from './components/AndroidSourceView';
import {
  AudioWaveformVisualizer,
  HeroCyberAvatar,
  HolographicGlobe,
  NetworkSparkline,
  RotatingHexEmblem
} from './components/CyberVisuals';
import { DummySandboxView } from './components/DummySandboxView';
import { ProfileView } from './components/ProfileView';
import { SettingsView } from './components/SettingsView';
import {
  buildDiagnosticsReport,
  callGeminiFallbackServer,
  CommandLogEntry,
  createInitialState,
  detectRequestedLanguage,
  FEATURE_TOGGLES,
  fetchOpenMeteoWeather,
  formatTime,
  INITIAL_TOGGLES,
  JaniAppState,
  JaniProfile,
  LANGUAGE_LABELS,
  parseWakePhrase,
  queryRealBrowserPermissions,
  ReplyLanguage,
  runLiveDuckDuckGoSearch,
  ToggleKey,
  verifyVoicePassword,
  WeatherData
} from './engine/janiSimulator';

type NavMenuId = 'home' | 'voice' | 'system' | 'files' | 'tools' | 'settings' | 'about';
type ModalKind =
  | null
  | 'settings'
  | 'about'
  | 'console'
  | 'system'
  | 'files'
  | 'tools'
  | 'profile'
  | 'dummy';

const STORAGE_KEY = 'jani_ai_cyber_hud_v2';

interface SpeechRecognitionInstance {
  lang: string;
  interimResults: boolean;
  maxAlternatives: number;
  onresult: ((ev: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null;
  onerror: ((ev: { error: string }) => void) | null;
  onend: (() => void) | null;
  start: () => void;
  stop: () => void;
}

export default function App() {
  const [state, setState] = useState<JaniAppState>(() => {
    try {
      const saved = localStorage.getItem(STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved) as Partial<JaniAppState>;
        return {
          ...createInitialState(),
          ...parsed,
          // Never trust persisted permission booleans — always re-query real OS/browser permissions
          toggles: { ...INITIAL_TOGGLES },
          replyLanguage: parsed.replyLanguage ?? 'ur'
        };
      }
    } catch {
      // ignore storage read errors
    }
    return createInitialState();
  });

  const [activeNav, setActiveNav] = useState<NavMenuId>('home');
  const [modal, setModal] = useState<ModalKind>(null);
  const [highlightedToggle, setHighlightedToggle] = useState<ToggleKey | null>(null);
  const [landscapeForced, setLandscapeForced] = useState(false);

  const [commandInput, setCommandInput] = useState('');
  // Strictly manual mic lock: starts OFF (false), stays ON until user turns it OFF
  const [micLockedOn, setMicLockedOn] = useState(false);
  const [micStandbyText, setMicStandbyText] = useState('Standby (MIC OFF · Wake: Jani baat suno)');
  const [awaitingFollowUp, setAwaitingFollowUp] = useState(false);
  const [isCallingFallback, setIsCallingFallback] = useState(false);
  const [cityEditOpen, setCityEditOpen] = useState(false);
  const [cityDraft, setCityDraft] = useState(state.weatherCity);
  const [netSearchQuery, setNetSearchQuery] = useState('');
  const [urduVoiceAvailable, setUrduVoiceAvailable] = useState(true);
  const [ttsBannerDismissed, setTtsBannerDismissed] = useState(false);

  // Live Clock, System Metrics & User-Triggered Weather
  const [now, setNow] = useState(() => new Date());
  const [cpuLoad, setCpuLoad] = useState(26);
  const [memLoad, setMemLoad] = useState(42);
  const [storageLoad, setStorageLoad] = useState(37);
  const [isOnline, setIsOnline] = useState(() =>
    typeof navigator !== 'undefined' ? navigator.onLine : true
  );
  const [weather, setWeather] = useState<WeatherData | null>(null);
  const [weatherLoading, setWeatherLoading] = useState(false);

  const recognitionRef = useRef<SpeechRecognitionInstance | null>(null);
  const micLockedRef = useRef(false);
  const speakingRef = useRef(false);
  const rearmTimerRef = useRef<number | null>(null);
  const stateRef = useRef(state);
  stateRef.current = state;

  const refreshRealPermissions = useCallback(async () => {
    const real = await queryRealBrowserPermissions();
    setState((prev) => ({
      ...prev,
      toggles: real
    }));
  }, []);

  const checkUrduTtsVoices = useCallback(() => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
      setUrduVoiceAvailable(false);
      return;
    }
    const voices = window.speechSynthesis.getVoices();
    if (voices.length === 0) {
      // Voices may still be loading asynchronously; keep optimistic until populated or checked
      return;
    }
    const hasUrdu = voices.some((v) => v.lang.toLowerCase().startsWith('ur'));
    setUrduVoiceAvailable(hasUrdu);
  }, []);

  useEffect(() => {
    void refreshRealPermissions();
    checkUrduTtsVoices();
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      window.speechSynthesis.onvoiceschanged = checkUrduTtsVoices;
    }
    const handleFocus = () => {
      void refreshRealPermissions();
      checkUrduTtsVoices();
    };
    window.addEventListener('focus', handleFocus);
    return () => {
      window.removeEventListener('focus', handleFocus);
      if (rearmTimerRef.current) window.clearTimeout(rearmTimerRef.current);
    };
  }, [refreshRealPermissions, checkUrduTtsVoices]);

  useEffect(() => {
    webSoundEngine.setEnabled(state.soundEnabled);
    try {
      const toPersist: JaniAppState = {
        ...state,
        // Never persist fake permission grants across sessions
        toggles: { ...INITIAL_TOGGLES }
      };
      localStorage.setItem(STORAGE_KEY, JSON.stringify(toPersist));
    } catch {
      // ignore quota errors
    }
  }, [state]);

  // Live Clock & Local Telemetry Ticker (zero network calls)
  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(new Date());
      setCpuLoad((prev) =>
        Math.max(12, Math.min(86, prev + Math.round((Math.random() - 0.5) * 8)))
      );
      setMemLoad((prev) =>
        Math.max(24, Math.min(82, prev + Math.round((Math.random() - 0.5) * 4)))
      );
      setStorageLoad(38);
      setIsOnline(typeof navigator !== 'undefined' ? navigator.onLine : true);
    }, 1000);
    return () => window.clearInterval(id);
  }, []);

  const appendLog = (
    entry: Omit<CommandLogEntry, 'id' | 'time'>,
    updater?: (prev: JaniAppState) => Partial<JaniAppState>
  ) => {
    setState((prev) => {
      const extra = updater ? updater(prev) : {};
      const nextEntry: CommandLogEntry = {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        time: formatTime(),
        ...entry
      };
      return {
        ...prev,
        ...extra,
        logs: [nextEntry, ...prev.logs].slice(0, 35)
      };
    });
  };

  const rearmRecognitionIfLockedOn = (delayMs: number) => {
    if (!micLockedRef.current || speakingRef.current) return;
    if (rearmTimerRef.current) window.clearTimeout(rearmTimerRef.current);
    rearmTimerRef.current = window.setTimeout(() => {
      if (micLockedRef.current && !speakingRef.current) {
        beginRecognitionSession();
      }
    }, delayMs);
  };

  const speakText = (text: string, lang: ReplyLanguage = stateRef.current.replyLanguage) => {
    if (typeof window === 'undefined' || !('speechSynthesis' in window) || !text.trim()) {
      return;
    }
    try {
      window.speechSynthesis.cancel();
      const voices = window.speechSynthesis.getVoices();
      const utter = new SpeechSynthesisUtterance(text);
      utter.rate = 1.02;

      if (lang === 'ur') {
        const urPkVoice = voices.find((v) => v.lang.toLowerCase() === 'ur-pk');
        const urAnyVoice = voices.find((v) => v.lang.toLowerCase().startsWith('ur'));
        const chosen = urPkVoice || urAnyVoice || null;
        if (voices.length > 0 && !chosen) {
          setUrduVoiceAvailable(false);
        }
        utter.lang = chosen?.lang || 'ur-PK';
        if (chosen) utter.voice = chosen;
      } else if (lang === 'en') {
        const enVoice = voices.find((v) => v.lang.toLowerCase().startsWith('en'));
        utter.lang = enVoice?.lang || 'en-US';
        if (enVoice) utter.voice = enVoice;
      } else if (lang === 'hi') {
        const hiVoice = voices.find((v) => v.lang.toLowerCase().startsWith('hi'));
        utter.lang = hiVoice?.lang || 'hi-IN';
        if (hiVoice) utter.voice = hiVoice;
      } else if (lang === 'zh') {
        const zhVoice = voices.find((v) => v.lang.toLowerCase().startsWith('zh'));
        utter.lang = zhVoice?.lang || 'zh-CN';
        if (zhVoice) utter.voice = zhVoice;
      }

      speakingRef.current = true;
      utter.onend = () => {
        speakingRef.current = false;
        rearmRecognitionIfLockedOn(320);
      };
      utter.onerror = () => {
        speakingRef.current = false;
        rearmRecognitionIfLockedOn(350);
      };
      window.speechSynthesis.speak(utter);
    } catch {
      speakingRef.current = false;
    }
  };

  // User-triggered Weather Sync (Zero automatic API calls on startup)
  const syncWeather = async (targetCity: string, lang: ReplyLanguage = stateRef.current.replyLanguage) => {
    setWeatherLoading(true);
    try {
      const snap = await fetchOpenMeteoWeather(targetCity);
      setWeather(snap);
      const reply =
        lang === 'en'
          ? `Live Weather in ${snap.city}: ${snap.tempC}°C, ${snap.condition}, Wind ${snap.windKmh} km/h.`
          : `${snap.city} کا تازہ موسم: درجہ حرارت ${snap.tempC} ڈگری، موسم ${snap.condition}، ہوا ${snap.windKmh} کلومیٹر فی گھنٹہ۔`;
      speakText(reply, lang);
      appendLog({
        input: `Weather (${snap.city})`,
        route: 'LIVE INTERNET (0 API)',
        response: reply
      });
    } catch {
      const err =
        lang === 'en'
          ? 'Unable to sync weather right now. Tap weather card to retry.'
          : 'اس وقت موسم کی معلومات دستیاب نہیں۔ دوبارہ کوشش کے لیے ویدر کارڈ دبائیں۔';
      appendLog({
        input: `Weather (${targetCity})`,
        route: 'LIVE INTERNET (0 API)',
        response: err
      });
    } finally {
      setWeatherLoading(false);
    }
  };

  const jumpToSetting = (key: ToggleKey) => {
    webSoundEngine.playClickTick();
    setHighlightedToggle(key);
    setActiveNav('settings');
    setModal('settings');
  };

  const blockForMissingToggle = (
    key: ToggleKey,
    input: string,
    lang: ReplyLanguage = stateRef.current.replyLanguage
  ) => {
    webSoundEngine.playAlertTone();
    const cfg = FEATURE_TOGGLES.find((t) => t.key === key);
    const title = cfg?.title ?? key;
    const msg =
      lang === 'en'
        ? `${title} is currently OFF. Open Settings to grant real system permission.`
        : `${title} ابھی بند ہے۔ اسے آن کرنے کے لیے نیچے دیے گئے سیٹنگ بٹن کو دبائیں۔`;
    speakText(msg, lang);
    appendLog({
      input,
      route: 'BLOCKED: SETTING OFF',
      response: msg,
      blockedFeature: key
    });
  };

  const handleCommand = async (raw: string) => {
    const input = raw.trim();
    if (!input) return;
    const lower = input.toLowerCase();
    const curState = stateRef.current;

    // Detect explicit language switch or English question; otherwise Urdu default
    const langDet = detectRequestedLanguage(input, curState.replyLanguage);
    const activeLang: ReplyLanguage = langDet.language;
    if (langDet.explicitSwitch && activeLang !== curState.replyLanguage) {
      setState((prev) => ({ ...prev, replyLanguage: activeLang }));
    }

    // Pure language switch phrase
    if (
      langDet.explicitSwitch &&
      (lower.includes('اس کا انسر') ||
        lower.includes('answer in ') ||
        lower.includes('speak ')) &&
      lower.split(/\s+/).length <= 7
    ) {
      webSoundEngine.playCommandConfirm();
      const confirmMsg =
        activeLang === 'en'
          ? 'Reply language switched to English.'
          : activeLang === 'hi'
            ? 'अब मैं हिंदी में जवाब दूँगा।'
            : activeLang === 'zh'
              ? '现在我将用中文回答。'
              : 'ٹھیک ہے، اب میں اردو میں جواب دوں گا۔';
      speakText(confirmMsg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: confirmMsg },
        (prev) => ({ replyLanguage: activeLang, localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    // 1. Voice Name / Password Unlock Gate (Zero API Calls)
    if (curState.isLocked && curState.profile.name) {
      const matched = verifyVoicePassword(curState.profile.name, input);
      if (matched) {
        webSoundEngine.playCommandConfirm();
        const msg =
          activeLang === 'en'
            ? `Voice password verified. Welcome back, ${curState.profile.name}.`
            : `وائس پاس ورڈ درست ہے۔ خوش آمدید ${curState.profile.name}۔`;
        speakText(msg, activeLang);
        appendLog(
          { input, route: 'LOCAL RULE (0 API)', response: msg },
          (prev) => ({ isLocked: false, localCallsCount: prev.localCallsCount + 1 })
        );
      } else {
        webSoundEngine.playAlertTone();
        const denied =
          activeLang === 'en'
            ? 'Name or voice password does not match. Access remains blocked.'
            : 'نام یا آواز کا پاس ورڈ غلط ہے۔ ایپ لاک ہے۔';
        speakText(denied, activeLang);
        appendLog(
          { input, route: 'LOCKED (0 API)', response: denied },
          (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
        );
      }
      return;
    }

    // 2. Lock Command
    if (lower === 'lock' || lower === 'lock app' || lower.includes('lock jani')) {
      if (!curState.profile.name) {
        webSoundEngine.playAlertTone();
        const msg =
          activeLang === 'en'
            ? 'Set your profile name first before locking JANI AI.'
            : 'جانی اے آئی لاک کرنے سے پہلے پروفائل میں اپنا نام محفوظ کریں۔';
        speakText(msg, activeLang);
        appendLog(
          { input, route: 'LOCAL RULE (0 API)', response: msg },
          (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
        );
        return;
      }
      webSoundEngine.playCommandConfirm();
      const msg =
        activeLang === 'en'
          ? 'JANI AI locked. Say or enter your saved profile name to unlock.'
          : 'جانی اے آئی لاک ہو گیا ہے۔ ان لاک کرنے کے لیے اپنا محفوظ نام بولیں۔';
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ isLocked: true, localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    // 3. Diagnostics & Module Inventory (Zero API Calls)
    if (
      lower.includes('diagnostic') ||
      lower.includes('fault') ||
      lower.includes('error') ||
      lower.includes('problem') ||
      lower.includes('module') ||
      lower.includes('what files') ||
      lower.includes('system status')
    ) {
      webSoundEngine.playScanSweep();
      const report = buildDiagnosticsReport(curState);
      const activeCount = Object.values(curState.toggles).filter(Boolean).length;
      const spoken =
        activeLang === 'en'
          ? `Cyber HUD diagnostics complete. ${activeCount} of 6 real permissions active. ${curState.faults.length} faults recorded.`
          : `سائبر ہڈ کی تشخیص مکمل ہو گئی۔ 6 میں سے ${activeCount} پرمیشنز فعال ہیں اور ${curState.faults.length} نقائص درج ہیں۔`;
      speakText(spoken, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: report },
        (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    // 4. Settings & Key Pool Navigation (Zero API Calls)
    if (
      lower.includes('open setting') ||
      lower === 'settings' ||
      lower.includes('check permission')
    ) {
      webSoundEngine.playClickTick();
      setHighlightedToggle(null);
      setActiveNav('settings');
      setModal('settings');
      const activeCount = Object.values(curState.toggles).filter(Boolean).length;
      const msg =
        activeLang === 'en'
          ? `Opened Cyber HUD Settings (${activeCount}/6 real permissions ON, server Gemini active).`
          : `سیٹنگز کھل گئی ہیں۔ 6 میں سے ${activeCount} پرمیشنز فعال ہیں اور سرور جیمنائی تیار ہے۔`;
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    if (lower.includes('switch key') || lower.includes('next key')) {
      webSoundEngine.playClickTick();
      const msg =
        activeLang === 'en'
          ? 'Gemini API credentials are managed automatically on the server.'
          : 'جیمنائی API اب سرور پر خودکار طور پر منظم ہے۔';
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    // 5. Sound FX Toggle (Zero API Calls)
    if (lower === 'sound off' || lower === 'mute sound') {
      const msg =
        activeLang === 'en'
          ? 'Cyber sound effects muted.'
          : 'سائبر ساؤنڈ ایفیکٹس بند کر دیے گئے ہیں۔';
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ soundEnabled: false, localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }
    if (lower === 'sound on' || lower === 'unmute sound') {
      webSoundEngine.setEnabled(true);
      webSoundEngine.playWakeChime();
      const msg =
        activeLang === 'en'
          ? 'Cyber sound effects active.'
          : 'سائبر ساؤنڈ ایفیکٹس فعال کر دیے گئے ہیں۔';
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ soundEnabled: true, localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    // 6. Live Internet Weather & Net Search (Zero Gemini API Calls)
    if (lower.startsWith('weather')) {
      const cityArg = input.replace(/^weather(\s+in)?\s*/i, '').trim() || curState.weatherCity;
      webSoundEngine.playScanSweep();
      setState((prev) => ({
        ...prev,
        weatherCity: cityArg,
        localCallsCount: prev.localCallsCount + 1
      }));
      await syncWeather(cityArg, activeLang);
      return;
    }

    if (
      lower.startsWith('net search ') ||
      lower.startsWith('search ') ||
      lower.startsWith('google ')
    ) {
      const query = input.replace(/^(net search|search|google)\s+/i, '').trim();
      if (query) {
        webSoundEngine.playScanSweep();
        try {
          const summary = await runLiveDuckDuckGoSearch(query);
          webSoundEngine.playCommandConfirm();
          const spoken =
            activeLang === 'en'
              ? summary
              : `انٹرنیٹ سرچ کا نتیجہ: ${summary}`;
          speakText(spoken, activeLang);
          appendLog(
            {
              input,
              route: 'LIVE INTERNET (0 API)',
              response: `Net Search [${query}]:\n${summary}`
            },
            (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
          );
        } catch {
          webSoundEngine.playAlertTone();
          appendLog({
            input,
            route: 'LIVE INTERNET (0 API)',
            response:
              activeLang === 'en'
                ? 'Live net search failed. Check connectivity.'
                : 'انٹرنیٹ سرچ ناکام ہو گئی۔ انٹرنیٹ کنکشن چیک کریں۔'
          });
        }
        return;
      }
    }

    // 7. Flashlight / Torch ON & OFF (Zero API Calls)
    if (lower.includes('flashlight') || lower.includes('torch')) {
      const turnOn = lower.includes('on') && !lower.includes('off');
      webSoundEngine.playCommandConfirm();
      const msg =
        activeLang === 'en'
          ? `Flashlight turned ${turnOn ? 'ON' : 'OFF'} (0 API calls).`
          : turnOn
            ? 'ٹارچ آن کر دی گئی ہے۔'
            : 'ٹارچ بند کر دی گئی ہے۔';
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ flashlightOn: turnOn, localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    // 8. Local Notes & Alarms (Zero Gemini API Calls)
    if (lower.startsWith('save note ') || lower.startsWith('note ')) {
      const body = input.replace(/^(save note|note)\s+/i, '').trim();
      webSoundEngine.playCommandConfirm();
      const msg =
        activeLang === 'en' ? `Saved local note: "${body}"` : `نوٹ محفوظ کر لیا گیا: "${body}"`;
      speakText(activeLang === 'en' ? 'Note saved locally.' : 'نوٹ محفوظ ہو گیا ہے۔', activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ notes: [body, ...prev.notes], localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    if (lower.includes('read note') || lower.includes('my note')) {
      webSoundEngine.playClickTick();
      const msg = curState.notes.length
        ? `Local Notes (${curState.notes.length}):\n${curState.notes.map((n) => `- ${n}`).join('\n')}`
        : activeLang === 'en'
          ? 'No local notes saved yet.'
          : 'ابھی کوئی لوکل نوٹ محفوظ نہیں ہے۔';
      speakText(
        curState.notes.length
          ? activeLang === 'en'
            ? `Latest note: ${curState.notes[0]}`
            : `آپ کا تازہ نوٹ ہے: ${curState.notes[0]}`
          : activeLang === 'en'
            ? 'No notes saved.'
            : 'کوئی نوٹ محفوظ نہیں ہے۔',
        activeLang
      );
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    if (lower.startsWith('set timer') || lower.startsWith('set alarm')) {
      if (!curState.toggles.alarms) {
        blockForMissingToggle('alarms', input, activeLang);
        return;
      }
      webSoundEngine.playCommandConfirm();
      const msg =
        activeLang === 'en'
          ? `Scheduled exact local timer: "${input}" (0 API calls).`
          : `مقامی الارم/ٹائمر سیٹ کر دیا گیا: "${input}"۔`;
      speakText(activeLang === 'en' ? 'Timer scheduled locally.' : 'ٹائمر سیٹ ہو گیا ہے۔', activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ alarms: [input, ...prev.alarms], localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    // 9. Open Dummy Sandbox / Apps / Device Panels (Zero API Calls)
    if (lower.includes('dummy') || lower.includes('test page') || lower.includes('test web')) {
      webSoundEngine.playClickTick();
      setModal('dummy');
      const msg =
        activeLang === 'en'
          ? 'Opened Safe Dummy Test Sandbox.'
          : 'سیف ڈمی ٹیسٹ سینڈ باکس کھل گیا ہے۔';
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    if (lower.includes('wifi') || lower.includes('internet setting') || lower.includes('bluetooth')) {
      webSoundEngine.playClickTick();
      const msg =
        activeLang === 'en'
          ? `Opened Android system panel for "${input}" (0 API calls).`
          : `"${input}" کے لیے اینڈرائیڈ سسٹم پینل کھولنے کی کمانڈ تیار ہے۔`;
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    if (lower.startsWith('open ')) {
      const target = input.slice(5).trim();
      webSoundEngine.playCommandConfirm();
      const msg =
        activeLang === 'en'
          ? `Opening ${target} (0 API calls).`
          : `${target} کھولا جا رہا ہے۔`;
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'LOCAL RULE (0 API)', response: msg },
        (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
      );
      return;
    }

    // 10. Accessibility Step-by-Step UI Actions (Requires REAL ACCESSIBILITY toggle ON)
    if (
      lower.startsWith('click ') ||
      lower.startsWith('tap ') ||
      lower.startsWith('type ') ||
      lower.startsWith('reply ') ||
      lower.includes('scroll down') ||
      lower.includes('scroll up') ||
      lower.includes('inspect screen') ||
      lower.includes('read screen')
    ) {
      if (!curState.toggles.accessibility) {
        blockForMissingToggle('accessibility', input, activeLang);
        return;
      }

      webSoundEngine.playCommandConfirm();
      if (lower.includes('inspect screen') || lower.includes('read screen')) {
        const msg =
          'Visible Screen Nodes (4):\n- EditText: Dummy Message Box [input]\n- Button: Like Post [clickable]\n- Button: Submit Reply [clickable]\n- ScrollView: Safe Cyber Feed';
        speakText(
          activeLang === 'en'
            ? 'Found 4 interactive nodes on screen.'
            : 'اسکرین پر 4 انٹرایکٹو حصے ملے ہیں۔',
          activeLang
        );
        appendLog(
          { input, route: 'LOCAL RULE (0 API)', response: msg },
          (prev) => ({ localCallsCount: prev.localCallsCount + 1 })
        );
        return;
      }
      if (lower.includes('click like') || lower.includes('tap like')) {
        const msg =
          activeLang === 'en'
            ? 'Accessibility: Tapped "Like Post" node.'
            : 'ایکسیسبیلٹی: لائک پوسٹ بٹن دبا دیا گیا ہے۔';
        speakText(msg, activeLang);
        appendLog(
          { input, route: 'LOCAL RULE (0 API)', response: msg },
          (prev) => ({
            localCallsCount: prev.localCallsCount + 1,
            dummySandbox: {
              ...prev.dummySandbox,
              likes: prev.dummySandbox.likes + 1,
              statusMessage: 'Accessibility Service clicked "Like Post".'
            }
          })
        );
        return;
      }
      if (lower.startsWith('type ') || lower.startsWith('reply ')) {
        const typed = input.replace(/^(type|reply)\s+/i, '').trim();
        const msg =
          activeLang === 'en'
            ? `Accessibility: Typed "${typed}".`
            : `ایکسیسبیلٹی: "${typed}" لکھ دیا گیا ہے۔`;
        speakText(msg, activeLang);
        appendLog(
          { input, route: 'LOCAL RULE (0 API)', response: msg },
          (prev) => ({
            localCallsCount: prev.localCallsCount + 1,
            dummySandbox: {
              ...prev.dummySandbox,
              inputDraft: typed,
              statusMessage: `Accessibility Service typed "${typed}".`
            }
          })
        );
        return;
      }
      if (lower.includes('click submit') || lower.includes('tap submit')) {
        const msg =
          activeLang === 'en'
            ? 'Accessibility: Clicked "Submit Reply".'
            : 'ایکسیسبیلٹی: سبمٹ ریپلائی دبا دیا گیا ہے۔';
        speakText(msg, activeLang);
        appendLog(
          { input, route: 'LOCAL RULE (0 API)', response: msg },
          (prev) => ({
            localCallsCount: prev.localCallsCount + 1,
            dummySandbox: {
              ...prev.dummySandbox,
              lastReply: prev.dummySandbox.inputDraft || 'Sample reply',
              inputDraft: '',
              statusMessage: `Submitted dummy reply: "${prev.dummySandbox.inputDraft || 'Sample reply'}"`
            }
          })
        );
        return;
      }
      if (lower.includes('scroll down') || lower.includes('scroll up')) {
        const down = lower.includes('scroll down');
        const msg =
          activeLang === 'en'
            ? `Accessibility: Scrolled ${down ? 'down' : 'up'} 240px.`
            : down
              ? 'اسکرین نیچے اسکرول کر دی گئی ہے۔'
              : 'اسکرین اوپر اسکرول کر دی گئی ہے۔';
        speakText(msg, activeLang);
        appendLog(
          { input, route: 'LOCAL RULE (0 API)', response: msg },
          (prev) => ({
            localCallsCount: prev.localCallsCount + 1,
            dummySandbox: {
              ...prev.dummySandbox,
              scrollPosition: Math.max(0, prev.dummySandbox.scrollPosition + (down ? 240 : -240)),
              statusMessage: `Scrolled ${down ? 'down' : 'up'}.`
            }
          })
        );
        return;
      }
    }

    // 11. Server-Side Gemini Fallback (ONLY on explicit unmatched user command)
    webSoundEngine.playScanSweep();
    setIsCallingFallback(true);
    try {
      const res = await callGeminiFallbackServer(
        input,
        curState.profile.name,
        activeLang
      );

      webSoundEngine.playCommandConfirm();
      let extraReply = res.reply;
      let extraUpdate: Partial<JaniAppState> = {};

      const action = (res.action || 'ANSWER').toUpperCase();
      const target = (res.target || '').trim().toLowerCase();

      if (action === 'TORCH_ON') {
        extraUpdate.flashlightOn = true;
      } else if (action === 'TORCH_OFF') {
        extraUpdate.flashlightOn = false;
      } else if (action === 'LOCK_APP' && curState.profile.name) {
        extraUpdate.isLocked = true;
      } else if (action === 'OPEN_SETTING') {
        const validToggles: ToggleKey[] = [
          'microphone',
          'accessibility',
          'overlay',
          'notifications',
          'storage',
          'alarms'
        ];
        if (validToggles.includes(target as ToggleKey)) {
          jumpToSetting(target as ToggleKey);
        } else {
          setHighlightedToggle(null);
          setActiveNav('settings');
          setModal('settings');
        }
      } else if (action === 'OPEN_APP' && (target.includes('dummy') || target.includes('test'))) {
        setModal('dummy');
      } else if (action === 'RUN_DIAGNOSTICS') {
        extraReply = `${res.reply}\n\n${buildDiagnosticsReport(curState)}`;
      } else if (action === 'NET_SEARCH' && res.target.trim()) {
        try {
          const summary = await runLiveDuckDuckGoSearch(res.target.trim());
          extraReply = `${res.reply}\n\nNet Search [${res.target.trim()}]:\n${summary}`;
        } catch {
          // keep Gemini reply if DuckDuckGo fails
        }
      }

      speakText(res.reply, res.language);

      appendLog(
        {
          input,
          route: 'GEMINI FALLBACK (gemini-4-hydrogen)',
          response: `[Action: ${res.action}${res.target ? ` -> ${res.target}` : ''} | ${LANGUAGE_LABELS[res.language]}]\n${extraReply}`
        },
        (prev) => ({
          ...extraUpdate,
          geminiCallsCount: prev.geminiCallsCount + 1
        })
      );
    } catch (err) {
      webSoundEngine.playAlertTone();
      const detail = err instanceof Error ? err.message : 'Request failed';
      const msg =
        activeLang === 'en'
          ? `Gemini server error (${detail}). Logged locally.`
          : `سرور جیمنائی کنکشن میں خرابی (${detail})۔ تفصیل ڈائیگنوسٹکس میں محفوظ ہے۔`;
      speakText(msg, activeLang);
      appendLog(
        { input, route: 'GEMINI FALLBACK (gemini-4-hydrogen)', response: msg },
        (prev) => ({
          geminiCallsCount: prev.geminiCallsCount + 1,
          faults: [
            {
              id: `${Date.now()}`,
              time: formatTime(),
              component: 'ServerGeminiProxy',
              detail
            },
            ...prev.faults
          ].slice(0, 20)
        })
      );
    } finally {
      setIsCallingFallback(false);
    }
  };

  const handleVoiceTranscript = (transcript: string) => {
    const cur = stateRef.current;
    if (cur.isLocked) {
      void handleCommand(transcript);
      return;
    }

    if (!cur.wakeGateEnabled || awaitingFollowUp) {
      setAwaitingFollowUp(false);
      void handleCommand(transcript);
      return;
    }

    const parsed = parseWakePhrase(transcript);
    if (!parsed.wakeMatched) {
      // Strictly ignore casual/ambient speech silently: do NOT speak back or execute!
      setMicStandbyText('MIC ON · Ambient ignored (Wake: Jani baat suno)');
      return;
    }

    webSoundEngine.playWakeChime();
    if (parsed.onlyWakePhrase) {
      setAwaitingFollowUp(true);
      setMicStandbyText('Wake Armed · بولیے...');
      const reply =
        cur.replyLanguage === 'en' ? 'Yes, I am listening.' : 'جی، سن رہا ہوں۔ بولیے۔';
      speakText(reply, cur.replyLanguage);
      appendLog({
        input: transcript,
        route: 'LOCAL RULE (0 API)',
        response: reply
      });
      return;
    }

    void handleCommand(parsed.strippedCommand);
  };

  const beginRecognitionSession = () => {
    if (!micLockedRef.current || speakingRef.current) return;

    const win = window as unknown as {
      SpeechRecognition?: new () => SpeechRecognitionInstance;
      webkitSpeechRecognition?: new () => SpeechRecognitionInstance;
    };
    const SpeechRec = win.SpeechRecognition || win.webkitSpeechRecognition;

    if (!SpeechRec) {
      setMicStandbyText('MIC ON (Locked · SpeechRecognition API unavailable in browser)');
      return;
    }

    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }

    const recognition = new SpeechRec();
    recognition.lang = 'ur-PK';
    recognition.interimResults = false;
    recognition.maxAlternatives = 1;
    recognition.onresult = (event) => {
      const transcript = event.results?.[0]?.[0]?.transcript?.trim() ?? '';
      if (transcript) {
        handleVoiceTranscript(transcript);
      }
    };
    recognition.onerror = (event) => {
      if (event.error === 'not-allowed' || event.error === 'service-not-allowed') {
        // Real OS/browser permission denied -> cannot stay locked ON
        micLockedRef.current = false;
        setMicLockedOn(false);
        void refreshRealPermissions();
        setMicStandbyText('MIC OFF · Permission denied');
      } else if (micLockedRef.current && !speakingRef.current) {
        rearmRecognitionIfLockedOn(450);
      }
    };
    recognition.onend = () => {
      if (micLockedRef.current && !speakingRef.current) {
        rearmRecognitionIfLockedOn(320);
      } else if (!micLockedRef.current) {
        setMicStandbyText('Standby (MIC OFF · Wake: Jani baat suno)');
      }
    };

    recognitionRef.current = recognition;
    setMicStandbyText('MIC ON (Locked · Wake: Jani baat suno)');
    try {
      recognition.start();
    } catch {
      // Keep locked state; retry gently if recognizer busy
      if (micLockedRef.current) {
        rearmRecognitionIfLockedOn(600);
      }
    }
  };

  const turnUserMicOn = async (playChime: boolean) => {
    const real = await queryRealBrowserPermissions();
    setState((prev) => ({ ...prev, toggles: real }));
    if (!real.microphone) {
      blockForMissingToggle('microphone', 'Voice Input');
      return;
    }
    if (playChime) webSoundEngine.playWakeChime();
    micLockedRef.current = true;
    setMicLockedOn(true);
    setMicStandbyText('MIC ON (Locked · Wake: Jani baat suno)');
    beginRecognitionSession();
  };

  const turnUserMicOff = () => {
    webSoundEngine.playClickTick();
    micLockedRef.current = false;
    setMicLockedOn(false);
    setAwaitingFollowUp(false);
    if (rearmTimerRef.current) {
      window.clearTimeout(rearmTimerRef.current);
      rearmTimerRef.current = null;
    }
    try {
      recognitionRef.current?.stop();
    } catch {
      // ignore
    }
    setMicStandbyText('Standby (MIC OFF · Wake: Jani baat suno)');
  };

  // Strictly manual MIC toggle: stays ON until user turns it OFF
  const toggleCenterMic = () => {
    if (micLockedRef.current) {
      turnUserMicOff();
    } else {
      void turnUserMicOn(true);
    }
  };

  const handleNavClick = (id: NavMenuId) => {
    webSoundEngine.playClickTick();
    setActiveNav(id);
    switch (id) {
      case 'home':
        setModal(null);
        break;
      case 'voice':
        setModal(null);
        toggleCenterMic();
        break;
      case 'system':
        setModal('system');
        break;
      case 'files':
        setModal('files');
        break;
      case 'tools':
        setModal('tools');
        break;
      case 'settings':
        setHighlightedToggle(null);
        setModal('settings');
        break;
      case 'about':
        setModal('about');
        break;
    }
  };

  const latestLog = state.logs[0];
  const activeTogglesCount = Object.values(state.toggles).filter(Boolean).length;

  const navItems: {
    id: NavMenuId;
    label: string;
    shortLabel: string;
    icon: React.ComponentType<{ className?: string }>;
  }[] = [
    { id: 'home', label: 'Home', shortLabel: 'Home', icon: Home },
    { id: 'voice', label: 'Voice Assistant', shortLabel: 'Voice', icon: Mic },
    { id: 'system', label: 'System Control', shortLabel: 'System', icon: Cpu },
    { id: 'files', label: 'File Manager', shortLabel: 'Files', icon: FolderOpen },
    { id: 'tools', label: 'AI Tools', shortLabel: 'Tools', icon: Wrench },
    { id: 'settings', label: 'Settings', shortLabel: 'Settings', icon: Settings },
    { id: 'about', label: 'About', shortLabel: 'About', icon: Info }
  ];

  const clockString = now.toTimeString().slice(0, 8);
  const dateString = now.toLocaleDateString('en-US', {
    weekday: 'short',
    month: 'short',
    day: 'numeric',
    year: 'numeric'
  });

  return (
    <div className="h-screen w-screen overflow-hidden bg-gradient-to-br from-[#020813] via-[#041126] to-[#051630] text-cyan-50 cyber-grid-bg flex flex-col">
      {/* Top Cyber HUD Header Bar */}
      <header className="shrink-0 border-b border-cyan-400/30 bg-[#020a18]/90 px-3 py-1.5 lg:px-4 lg:py-2 backdrop-blur-sm">
        <div className="mx-auto flex max-w-[1440px] items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <RotatingHexEmblem />
            <div className="min-w-0">
              <h1 className="truncate font-display text-sm lg:text-base font-bold tracking-wider text-cyan-300 cyber-glow-text">
                JANI AI v1.0
              </h1>
              <p className="truncate text-[10px] lg:text-[11px] text-cyan-200/75">
                Live Cyber HUD • {LANGUAGE_LABELS[state.replyLanguage]} Voice Default
                {state.profile.name ? ` · ${state.profile.name}` : ''}
              </p>
            </div>
          </div>

          <div className="hidden md:flex items-center gap-2 rounded-full border border-cyan-400/40 bg-cyan-500/10 px-3 py-0.5 font-mono text-[10px] text-cyan-200 whitespace-nowrap shrink-0">
            <span>
              Live • {micLockedOn ? 'MIC LOCKED ON' : 'MIC OFF'} • {activeTogglesCount}/6 OS Perms
            </span>
          </div>

          <div className="flex items-center gap-1.5 lg:gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                webSoundEngine.playClickTick();
                setLandscapeForced((v) => !v);
              }}
              className="inline-flex items-center gap-1 rounded border border-cyan-400/40 bg-cyan-950/60 px-2 py-1 text-[10px] lg:text-[11px] font-medium text-cyan-200 hover:bg-cyan-900/60 whitespace-nowrap"
            >
              <Maximize2 className="h-3 w-3" />
              {landscapeForced ? 'Adaptive HUD' : 'Landscape HUD'}
            </button>

            <button
              type="button"
              onClick={() => {
                webSoundEngine.playClickTick();
                if (!state.profile.name) {
                  setModal('profile');
                } else if (state.isLocked) {
                  void turnUserMicOn(true);
                } else {
                  void handleCommand('lock');
                }
              }}
              className={`inline-flex items-center gap-1 rounded px-2.5 py-1 text-[10px] lg:text-[11px] font-bold whitespace-nowrap ${
                state.isLocked
                  ? 'border border-rose-400/60 bg-rose-500/20 text-rose-200'
                  : 'bg-cyan-400 text-[#020813] hover:bg-cyan-300'
              }`}
            >
              {state.isLocked ? <Lock className="h-3 w-3" /> : <Unlock className="h-3 w-3" />}
              {!state.profile.name ? 'Profile' : state.isLocked ? 'Locked' : 'Unlocked'}
            </button>
          </div>
        </div>
      </header>

      {/* Missing Urdu TTS Notice Bar (only shown if Urdu browser voice missing) */}
      {!urduVoiceAvailable && !ttsBannerDismissed && (
        <div className="shrink-0 border-b border-amber-400/40 bg-amber-950/70 px-3 py-1 text-[11px] text-amber-200 flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 truncate">
            <AlertTriangle className="h-3.5 w-3.5 shrink-0 text-amber-300" />
            <span className="truncate">
              اردو TTS وائس دستیاب نہیں — اینڈرائیڈ میں &quot;Urdu TTS Settings&quot; سے اردو آواز ڈاؤن لوڈ کریں۔
            </span>
          </span>
          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => {
                webSoundEngine.playClickTick();
                setHighlightedToggle(null);
                setActiveNav('settings');
                setModal('settings');
              }}
              className="rounded bg-amber-400 px-2 py-0.5 text-[10px] font-bold text-[#020813] hover:bg-amber-300 whitespace-nowrap"
            >
              Open TTS Info
            </button>
            <button
              type="button"
              onClick={() => setTtsBannerDismissed(true)}
              aria-label="Dismiss Urdu TTS notice"
              className="rounded border border-amber-400/40 p-0.5 text-amber-200"
            >
              <X className="h-3 w-3" />
            </button>
          </div>
        </div>
      )}

      {/* Zero-Scroll Full-Viewport Adaptive Cyber HUD Grid */}
      <main
        className={`flex-1 min-h-0 w-full max-w-[1440px] mx-auto p-2 lg:p-3 overflow-hidden ${
          landscapeForced ? 'overflow-x-auto' : ''
        }`}
      >
        <div
          className={`h-full min-h-0 grid gap-2 lg:gap-3 ${
            landscapeForced
              ? 'min-w-[1040px] grid-cols-12 grid-rows-1'
              : 'grid-cols-1 grid-rows-[auto_auto_minmax(0,1fr)_auto] lg:grid-cols-12 lg:grid-rows-1'
          }`}
        >
          {/* Compact Portrait Top Nav Strip (only shown on narrow screens when not forced landscape) */}
          {!landscapeForced && (
            <nav className="lg:hidden cyber-card cyber-chamfer-sm px-2 py-1.5 flex items-center gap-1 overflow-x-auto shrink-0">
              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`flex items-center gap-1 rounded px-2 py-1 text-[10px] font-medium whitespace-nowrap shrink-0 ${
                      active
                        ? 'border border-cyan-300/70 bg-cyan-400/20 text-cyan-100'
                        : 'text-cyan-200/75 hover:bg-cyan-500/10'
                    }`}
                  >
                    <Icon className="h-3 w-3 text-cyan-300" />
                    <span>{item.shortLabel}</span>
                  </button>
                );
              })}
            </nav>
          )}

          {/* Compact Portrait Clock + System Telemetry Strip */}
          {!landscapeForced && (
            <div className="lg:hidden grid grid-cols-2 gap-2 shrink-0">
              <div className="cyber-card cyber-chamfer-sm px-2.5 py-1.5 flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-sm font-bold tabular-nums text-cyan-300">
                    {clockString}
                  </div>
                  <div className="text-[9px] text-cyan-200/75 truncate">{dateString}</div>
                </div>
                <div className="font-mono text-[9px] text-right text-cyan-300">
                  <div>CPU {cpuLoad}%</div>
                  <div>MEM {memLoad}%</div>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  webSoundEngine.playScanSweep();
                  void syncWeather(state.weatherCity);
                }}
                className="cyber-card cyber-chamfer-sm px-2.5 py-1.5 flex items-center justify-between gap-2 text-left"
              >
                <div className="min-w-0">
                  <div className="font-mono text-xs font-bold text-cyan-100">
                    {weatherLoading ? '...' : weather ? `${weather.tempC}°C` : 'Weather'}
                  </div>
                  <div className="text-[9px] text-cyan-300 truncate">
                    {weather ? `${weather.city} · ${weather.condition}` : `Tap: ${state.weatherCity}`}
                  </div>
                </div>
                <span className="font-mono text-[9px] text-cyan-400 shrink-0">
                  {LANGUAGE_LABELS[state.replyLanguage]}
                </span>
              </button>
            </div>
          )}

          {/* COLUMN 1: Left Navigation Menu (Desktop / Landscape HUD) */}
          <nav
            className={`${
              landscapeForced ? 'flex col-span-2' : 'hidden lg:flex lg:col-span-2'
            } cyber-card cyber-chamfer p-2.5 flex-col justify-between gap-1.5 min-h-0 overflow-hidden`}
          >
            <div className="space-y-1 min-h-0 overflow-y-auto pr-0.5">
              <div className="border-b border-cyan-400/25 pb-1.5 px-1 flex items-center justify-between">
                <span className="font-display text-[10px] font-bold tracking-widest text-cyan-300">
                  NAVIGATION
                </span>
                <span className="font-mono text-[10px] text-cyan-400/75">
                  {activeTogglesCount}/6
                </span>
              </div>

              {navItems.map((item) => {
                const Icon = item.icon;
                const active = activeNav === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => handleNavClick(item.id)}
                    className={`w-full flex items-center gap-2 rounded px-2.5 py-1.5 text-left text-[11px] font-medium transition-colors whitespace-nowrap ${
                      active
                        ? 'border border-cyan-300/70 bg-cyan-400/20 text-cyan-100 shadow-[0_0_12px_rgba(0,243,255,0.2)]'
                        : 'border border-transparent text-cyan-200/75 hover:border-cyan-500/30 hover:bg-cyan-500/10 hover:text-cyan-100'
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5 shrink-0 text-cyan-300" />
                    <span className="truncate">{item.label}</span>
                  </button>
                );
              })}
            </div>

            <div className="border-t border-cyan-400/20 pt-2 px-1 space-y-0.5 font-mono text-[10px] text-cyan-300/80 shrink-0">
              <div className="flex justify-between">
                <span>LOCAL OPS</span>
                <span className="tabular-nums text-cyan-200">{state.localCallsCount}</span>
              </div>
              <div className="flex justify-between">
                <span>GEMINI OPS</span>
                <span className="tabular-nums text-cyan-200">{state.geminiCallsCount}</span>
              </div>
              <div className="flex justify-between">
                <span>VOICE LANG</span>
                <span className="text-cyan-200">{LANGUAGE_LABELS[state.replyLanguage]}</span>
              </div>
            </div>
          </nav>

          {/* COLUMN 2: System Status, Holographic Earth & AI Core (Desktop / Landscape HUD) */}
          <div
            className={`${
              landscapeForced ? 'flex col-span-3' : 'hidden lg:flex lg:col-span-3'
            } flex-col gap-2 min-h-0 overflow-hidden`}
          >
            {/* 1. System Status */}
            <section className="cyber-card cyber-chamfer p-2.5 space-y-1.5 shrink-0">
              <div className="flex items-center justify-between border-b border-cyan-400/25 pb-1">
                <span className="font-display text-[10px] font-bold tracking-widest text-cyan-300">
                  SYSTEM STATUS
                </span>
                <span
                  className={`font-mono text-[10px] font-bold ${
                    isOnline ? 'text-emerald-400' : 'text-rose-400'
                  }`}
                >
                  {isOnline ? 'ONLINE' : 'OFFLINE'}
                </span>
              </div>

              <div className="space-y-1.5 text-[10px] font-mono">
                <div>
                  <div className="flex justify-between text-cyan-200/85 mb-0.5">
                    <span>CPU Load</span>
                    <span className="tabular-nums text-cyan-300">{cpuLoad}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-500 to-cyan-300 transition-[width] duration-500"
                      style={{ width: `${cpuLoad}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-cyan-200/85 mb-0.5">
                    <span>Memory</span>
                    <span className="tabular-nums text-cyan-300">{memLoad}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-sky-500 to-cyan-300 transition-[width] duration-500"
                      style={{ width: `${memLoad}%` }}
                    />
                  </div>
                </div>

                <div>
                  <div className="flex justify-between text-cyan-200/85 mb-0.5">
                    <span>Storage</span>
                    <span className="tabular-nums text-cyan-300">{storageLoad}%</span>
                  </div>
                  <div className="h-1.5 w-full rounded-full bg-slate-900 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-cyan-600 to-cyan-400 transition-[width] duration-500"
                      style={{ width: `${storageLoad}%` }}
                    />
                  </div>
                </div>
              </div>

              <div className="pt-1 border-t border-cyan-500/20">
                <div className="flex justify-between font-mono text-[9px] text-cyan-300/80 mb-0.5">
                  <span>NET SPARKLINE</span>
                  <span>{isOnline ? 'UPLINK ACTIVE' : 'NO LINK'}</span>
                </div>
                <NetworkSparkline online={isOnline} />
              </div>
            </section>

            {/* 2. Holographic Earth / Status */}
            <section className="cyber-card cyber-chamfer p-2.5 flex-1 min-h-0 flex flex-col items-center justify-center overflow-hidden">
              <div className="w-full flex items-center justify-between border-b border-cyan-400/25 pb-1 shrink-0">
                <span className="font-display text-[10px] font-bold tracking-widest text-cyan-300">
                  HOLOGRAPHIC EARTH
                </span>
                <Globe className="h-3 w-3 text-cyan-400" />
              </div>
              <HolographicGlobe />
            </section>

            {/* 3. AI Core */}
            <section className="cyber-card cyber-chamfer p-2.5 space-y-1 shrink-0">
              <div className="flex items-center justify-between border-b border-cyan-400/25 pb-1">
                <span className="font-display text-[10px] font-bold tracking-widest text-cyan-300">
                  AI CORE
                </span>
                <span className="font-mono text-[10px] text-cyan-300">
                  {LANGUAGE_LABELS[state.replyLanguage].toUpperCase()}
                </span>
              </div>
              <div className="space-y-0.5 font-mono text-[10px] text-cyan-100/85">
                <div className="flex justify-between">
                  <span className="text-cyan-300/75">Wake Phrase</span>
                  <span>Jani baat suno</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-cyan-300/75">Mic Lock</span>
                  <span className={micLockedOn ? 'text-emerald-300' : 'text-cyan-200/70'}>
                    {micLockedOn ? 'ON (Manual)' : 'OFF'}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-cyan-300/75">Fallback Model</span>
                  <span>gemini-4-hydrogen</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-cyan-300/75">API Mode</span>
                  <span>Server Relay</span>
                </div>
              </div>
            </section>
          </div>

          {/* COLUMN 3: Center Hero Avatar, Hex Banner & Voice Dock */}
          <div
            className={`cyber-card cyber-chamfer p-3 flex flex-col items-center justify-between gap-2 min-h-0 overflow-hidden ${
              landscapeForced ? 'col-span-4' : 'lg:col-span-4'
            }`}
          >
            <div className="w-full flex items-center justify-between font-mono text-[10px] text-cyan-300/80 shrink-0">
              <span>CORE MATRIX</span>
              <span>
                {state.wakeGateEnabled ? 'WAKE GATE: STRICT' : 'WAKE GATE: OPEN'}
              </span>
            </div>

            <div className="flex flex-col items-center justify-center gap-2 w-full min-h-0 flex-1">
              <HeroCyberAvatar isListening={micLockedOn} />

              {/* Hexagonal Glowing JANI AI Banner */}
              <div className="cyber-hex w-full max-w-xs border border-cyan-400/60 bg-gradient-to-r from-cyan-950/90 via-[#051d3d] to-cyan-950/90 px-4 py-1.5 text-center shadow-[0_0_20px_rgba(0,243,255,0.22)] shrink-0">
                <div className="font-display text-sm lg:text-base font-extrabold tracking-widest text-cyan-300 cyber-glow-text">
                  JANI AI
                </div>
                <div className="text-[10px] font-medium text-cyan-100">
                  Live Cyber Personal Assistant
                </div>
                <div className="font-mono text-[9px] text-cyan-300/80">
                  &quot;Jani baat suno&quot; · Urdu Default
                </div>
              </div>
            </div>

            {/* Voice Dock: Waveform + Glowing Center MIC + Standby Pill */}
            <div className="w-full flex flex-col items-center gap-1.5 pt-1.5 border-t border-cyan-500/20 shrink-0">
              <AudioWaveformVisualizer active={micLockedOn} />

              <div className="relative flex items-center justify-center">
                <div className="absolute h-16 w-16 rounded-full border border-cyan-400/50 animate-pulse-ring pointer-events-none" />
                <button
                  type="button"
                  onClick={toggleCenterMic}
                  className={`relative z-10 flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 font-display text-[11px] font-bold transition-all ${
                    micLockedOn
                      ? 'border-cyan-200 bg-cyan-400 text-[#020813] shadow-[0_0_24px_#00f3ff]'
                      : 'border-cyan-400 bg-[#04142b] text-cyan-300 shadow-[0_0_16px_rgba(0,243,255,0.4)] hover:bg-cyan-950'
                  }`}
                >
                  {micLockedOn ? <MicOff className="h-4 w-4" /> : <Mic className="h-4 w-4" />}
                  <span className="mt-0.5 text-[8px]">
                    {micLockedOn ? 'MIC ON' : 'MIC'}
                  </span>
                </button>
              </div>

              <div className="rounded-full border border-cyan-400/35 bg-[#020813]/85 px-3 py-0.5 font-mono text-[10px] text-cyan-200 text-center max-w-full truncate">
                {micStandbyText}
              </div>
            </div>
          </div>

          {/* COLUMN 4: Clock/Weather, Live Activity, Quick Actions & Command Bar */}
          <div
            className={`flex flex-col gap-2 min-h-0 overflow-hidden ${
              landscapeForced ? 'col-span-3' : 'lg:col-span-3'
            }`}
          >
            {/* 1. Digital Clock & Clickable Live Internet Weather (Desktop / Landscape) */}
            <section
              className={`${
                landscapeForced ? 'block' : 'hidden lg:block'
              } cyber-card cyber-chamfer p-2.5 shrink-0`}
            >
              <div className="flex items-center justify-between gap-2">
                <div>
                  <div className="font-mono text-xl font-bold tabular-nums tracking-wider text-cyan-300 cyber-glow-text">
                    {clockString}
                  </div>
                  <div className="text-[10px] text-cyan-200/75">{dateString}</div>
                </div>

                <button
                  type="button"
                  onClick={() => {
                    webSoundEngine.playScanSweep();
                    void syncWeather(state.weatherCity);
                  }}
                  className="text-right rounded border border-cyan-500/25 bg-cyan-950/30 px-2 py-1 hover:border-cyan-400/60 transition-colors"
                >
                  <div className="font-mono text-sm font-bold tabular-nums text-cyan-100">
                    {weatherLoading ? '...' : weather ? `${weather.tempC}°C` : '--°C'}
                  </div>
                  <div className="text-[9px] text-cyan-300">
                    {weather ? `${weather.condition} · ${weather.windKmh}km/h` : 'Tap to sync'}
                  </div>
                  <div className="font-mono text-[9px] text-cyan-200/70">
                    {weather?.city || state.weatherCity}
                  </div>
                </button>
              </div>

              <div className="mt-1.5 flex items-center justify-between border-t border-cyan-500/20 pt-1">
                {cityEditOpen ? (
                  <form
                    onSubmit={(e) => {
                      e.preventDefault();
                      const nextCity = cityDraft.trim() || 'Karachi';
                      setState((prev) => ({ ...prev, weatherCity: nextCity }));
                      setCityEditOpen(false);
                      void syncWeather(nextCity);
                    }}
                    className="flex w-full gap-1"
                  >
                    <input
                      type="text"
                      value={cityDraft}
                      onChange={(e) => setCityDraft(e.target.value)}
                      className="flex-1 rounded border border-cyan-500/35 bg-[#020813] px-2 py-0.5 text-[11px] text-cyan-100"
                    />
                    <button
                      type="submit"
                      className="rounded bg-cyan-400 px-2 py-0.5 text-[10px] font-bold text-[#020813]"
                    >
                      Sync
                    </button>
                  </form>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      setCityDraft(state.weatherCity);
                      setCityEditOpen(true);
                    }}
                    className="font-mono text-[9px] text-cyan-300/80 hover:text-cyan-200"
                  >
                    Change Weather City
                  </button>
                )}
              </div>
            </section>

            {/* 2. Live Activity & Latest Response */}
            <section className="cyber-card cyber-chamfer p-2.5 flex-1 min-h-0 flex flex-col gap-1.5 overflow-hidden">
              <div className="flex items-center justify-between border-b border-cyan-400/25 pb-1 shrink-0">
                <span className="font-display text-[10px] font-bold tracking-widest text-cyan-300">
                  LIVE ACTIVITY
                </span>
                <span className="font-mono text-[9px] text-cyan-400/80 truncate">
                  {latestLog?.route ?? 'READY'}
                </span>
              </div>

              {latestLog && (
                <div className="rounded border border-cyan-500/25 bg-[#020813]/80 p-2 space-y-1 min-h-0 flex-1 flex flex-col overflow-hidden">
                  <div className="flex justify-between font-mono text-[9px] text-cyan-300/75 shrink-0">
                    <span className="truncate">IN: {latestLog.input}</span>
                    <span className="tabular-nums shrink-0">{latestLog.time}</span>
                  </div>
                  <pre className="flex-1 min-h-0 overflow-y-auto font-mono text-[10px] leading-relaxed text-cyan-100 whitespace-pre-wrap">
                    {latestLog.response}
                  </pre>
                  {latestLog.blockedFeature && (
                    <button
                      type="button"
                      onClick={() => jumpToSetting(latestLog.blockedFeature!)}
                      className="shrink-0 w-full rounded bg-amber-400 px-2 py-1 text-[10px] font-bold text-[#020813] hover:bg-amber-300"
                    >
                      Open{' '}
                      {FEATURE_TOGGLES.find((f) => f.key === latestLog.blockedFeature)?.title}{' '}
                      Setting
                    </button>
                  )}
                </div>
              )}

              <div className="hidden lg:block shrink-0 space-y-0.5 max-h-14 overflow-y-auto pr-0.5">
                {state.logs.slice(1, 4).map((item) => (
                  <div
                    key={item.id}
                    className="flex items-center justify-between gap-2 text-[9px] font-mono text-cyan-200/70 border-b border-cyan-500/10 pb-0.5"
                  >
                    <span className="truncate">{item.input}</span>
                    <span className="tabular-nums text-cyan-400/70 shrink-0">{item.time}</span>
                  </div>
                ))}
              </div>
            </section>

            {/* 3. Quick Actions */}
            <section className="cyber-card cyber-chamfer p-2 shrink-0 space-y-1.5">
              <div className="font-display text-[10px] font-bold tracking-widest text-cyan-300">
                QUICK ACTIONS
              </div>
              <div className="grid grid-cols-4 lg:grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => {
                    webSoundEngine.playWakeChime();
                    setAwaitingFollowUp(true);
                    setMicStandbyText('Wake Armed · بولیے...');
                    void turnUserMicOn(false);
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded border border-cyan-400/40 bg-cyan-950/50 px-1.5 py-1.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/50 whitespace-nowrap"
                >
                  <Zap className="h-3 w-3 text-cyan-300 shrink-0" />
                  <span className="truncate">Wake</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    webSoundEngine.playClickTick();
                    setModal('console');
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded border border-cyan-400/40 bg-cyan-950/50 px-1.5 py-1.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/50 whitespace-nowrap"
                >
                  <Terminal className="h-3 w-3 text-cyan-300 shrink-0" />
                  <span className="truncate">Console</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    webSoundEngine.playScanSweep();
                    setModal('tools');
                  }}
                  className="inline-flex items-center justify-center gap-1 rounded border border-cyan-400/40 bg-cyan-950/50 px-1.5 py-1.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/50 whitespace-nowrap"
                >
                  <Search className="h-3 w-3 text-cyan-300 shrink-0" />
                  <span className="truncate">Search</span>
                </button>
                <button
                  type="button"
                  onClick={() => void handleCommand('diagnostics')}
                  className="inline-flex items-center justify-center gap-1 rounded border border-cyan-400/40 bg-cyan-950/50 px-1.5 py-1.5 text-[10px] font-medium text-cyan-200 hover:bg-cyan-900/50 whitespace-nowrap"
                >
                  <Activity className="h-3 w-3 text-cyan-300 shrink-0" />
                  <span className="truncate">Diag</span>
                </button>
              </div>
            </section>

            {/* 4. Bottom Command Status Bar (Striped Cyan + Live Input) */}
            <section className="cyber-card cyber-chamfer-sm overflow-hidden shrink-0">
              <div className="cyber-stripes-bg border-b border-cyan-400/30 px-2.5 py-1 flex items-center justify-between font-mono text-[9px] font-bold text-cyan-200">
                <span>
                  {isCallingFallback ? 'CALLING GEMINI FALLBACK...' : 'LIVE LINK READY...'}
                </span>
                <span>{state.flashlightOn ? 'TORCH: ON' : '0 AUTO API'}</span>
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!commandInput.trim()) return;
                  const cmd = commandInput;
                  setCommandInput('');
                  void handleCommand(cmd);
                }}
                className="flex items-center gap-1.5 p-1.5 bg-[#020813]/90"
              >
                <input
                  type="text"
                  value={commandInput}
                  onChange={(e) => setCommandInput(e.target.value)}
                  placeholder={
                    state.isLocked
                      ? `Locked: type "${state.profile.name}"...`
                      : 'Command (اردو/English · e.g. weather, flashlight on)...'
                  }
                  className="min-w-0 flex-1 rounded border border-cyan-500/30 bg-[#051226] px-2.5 py-1 text-xs text-cyan-100 placeholder:text-cyan-400/45 focus:border-cyan-300 focus:outline-none"
                />
                <button
                  type="submit"
                  disabled={isCallingFallback}
                  aria-label="Send command"
                  className="inline-flex items-center justify-center rounded bg-cyan-400 px-2.5 py-1 text-xs font-bold text-[#020813] hover:bg-cyan-300 disabled:opacity-50"
                >
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </section>
          </div>
        </div>
      </main>

      {/* Clean Dark Cyan-Bordered Modal Overlay */}
      {modal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-[#01050d]/80 p-4 backdrop-blur-sm">
          <div className="cyber-card cyber-chamfer w-full max-w-5xl max-h-[90vh] overflow-y-auto p-5">
            <div className="flex items-center justify-between border-b border-cyan-500/25 pb-3 mb-4">
              <span className="font-display text-xs font-bold tracking-widest text-cyan-300">
                JANI AI CYBER HUD MODULE
              </span>
              <button
                type="button"
                onClick={() => {
                  webSoundEngine.playClickTick();
                  setModal(null);
                  setActiveNav('home');
                }}
                aria-label="Close modal"
                className="rounded border border-cyan-400/40 p-1 text-cyan-200 hover:bg-cyan-500/20"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {modal === 'settings' && (
              <SettingsView
                toggles={state.toggles}
                soundEnabled={state.soundEnabled}
                wakeGateEnabled={state.wakeGateEnabled}
                replyLanguage={state.replyLanguage}
                urduVoiceAvailable={urduVoiceAvailable}
                highlightedToggle={highlightedToggle}
                onBack={() => {
                  setHighlightedToggle(null);
                  setModal(null);
                  setActiveNav('home');
                }}
                onRefreshRealPermissions={refreshRealPermissions}
                onToggleSound={(soundEnabled) => {
                  webSoundEngine.setEnabled(soundEnabled);
                  if (soundEnabled) webSoundEngine.playWakeChime();
                  setState((prev) => ({ ...prev, soundEnabled }));
                }}
                onToggleWakeGate={(wakeGateEnabled) =>
                  setState((prev) => ({ ...prev, wakeGateEnabled }))
                }
                onChangeReplyLanguage={(replyLanguage) =>
                  setState((prev) => ({ ...prev, replyLanguage }))
                }
                onRecheckVoices={checkUrduTtsVoices}
              />
            )}

            {modal === 'profile' && (
              <ProfileView
                profile={state.profile}
                isLocked={state.isLocked}
                onBack={() => setModal(null)}
                onSaveProfile={(profile: JaniProfile, lockImmediately: boolean) => {
                  webSoundEngine.playCommandConfirm();
                  setState((prev) => ({ ...prev, profile, isLocked: lockImmediately }));
                  setModal(null);
                  appendLog({
                    input: 'Profile Updated',
                    route: 'LOCAL RULE (0 API)',
                    response: lockImmediately
                      ? `${profile.name} کی پروفائل محفوظ اور ہڈ لاک ہو گیا۔`
                      : `${profile.name} کی پروفائل محفوظ ہو گئی۔`
                  });
                }}
              />
            )}

            {modal === 'dummy' && (
              <DummySandboxView
                sandbox={state.dummySandbox}
                accessibilityEnabled={state.toggles.accessibility}
                onBack={() => setModal(null)}
                onManualLike={() =>
                  setState((prev) => ({
                    ...prev,
                    dummySandbox: {
                      ...prev.dummySandbox,
                      likes: prev.dummySandbox.likes + 1,
                      statusMessage: 'Manually clicked Like Post.'
                    }
                  }))
                }
                onManualDraftChange={(val) =>
                  setState((prev) => ({
                    ...prev,
                    dummySandbox: { ...prev.dummySandbox, inputDraft: val }
                  }))
                }
                onManualSubmit={() =>
                  setState((prev) => ({
                    ...prev,
                    dummySandbox: {
                      ...prev.dummySandbox,
                      lastReply: prev.dummySandbox.inputDraft,
                      inputDraft: '',
                      statusMessage: `Manually submitted "${prev.dummySandbox.inputDraft}".`
                    }
                  }))
                }
                onRunCommand={(cmd) => {
                  void handleCommand(cmd);
                }}
              />
            )}

            {modal === 'system' && (
              <div className="space-y-4">
                <h2 className="font-display text-base font-bold text-cyan-300">
                  SYSTEM CONTROL (0 GEMINI API CALLS)
                </h2>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {[
                    ['Flashlight ON', 'flashlight on'],
                    ['Flashlight OFF', 'flashlight off'],
                    ['Wi-Fi Panel', 'wifi settings'],
                    ['Internet Connectivity', 'internet settings'],
                    ['Bluetooth Settings', 'bluetooth settings'],
                    ['Open WhatsApp', 'open whatsapp'],
                    ['Open Safe Dummy Web', 'open dummy web'],
                    ['Configure Profile', '__profile__'],
                    ['Sound FX Toggle', state.soundEnabled ? 'sound off' : 'sound on']
                  ].map(([label, cmd]) => (
                    <button
                      key={label}
                      type="button"
                      onClick={() => {
                        if (cmd === '__profile__') {
                          setModal('profile');
                        } else {
                          void handleCommand(cmd);
                          setModal(null);
                        }
                      }}
                      className="rounded border border-cyan-400/40 bg-[#020813] p-3 text-left text-xs font-medium text-cyan-200 hover:bg-cyan-950/50"
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>
            )}

            {modal === 'files' && <AndroidSourceView onBack={() => setModal(null)} />}

            {modal === 'tools' && (
              <div className="space-y-5">
                <h2 className="font-display text-base font-bold text-cyan-300">
                  AI TOOLS &amp; LIVE NET SEARCH
                </h2>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    if (!netSearchQuery.trim()) return;
                    void handleCommand(`net search ${netSearchQuery.trim()}`);
                    setNetSearchQuery('');
                    setModal(null);
                  }}
                  className="flex gap-2"
                >
                  <input
                    type="text"
                    value={netSearchQuery}
                    onChange={(e) => setNetSearchQuery(e.target.value)}
                    placeholder="Search live web (0 Gemini API calls)..."
                    className="flex-1 rounded border border-cyan-500/35 bg-[#020813] px-3 py-2 text-xs text-cyan-100"
                  />
                  <button
                    type="submit"
                    className="rounded bg-cyan-400 px-4 py-2 text-xs font-bold text-[#020813]"
                  >
                    Net Search
                  </button>
                </form>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <button
                    type="button"
                    onClick={() => setModal('dummy')}
                    className="rounded border border-cyan-400/40 bg-[#020813] p-3 text-left text-xs text-cyan-200 hover:bg-cyan-950/50"
                  >
                    Safe Dummy Test Sandbox
                  </button>
                  <button
                    type="button"
                    onClick={() => setModal('profile')}
                    className="rounded border border-cyan-400/40 bg-[#020813] p-3 text-left text-xs text-cyan-200 hover:bg-cyan-950/50"
                  >
                    Commander Profile &amp; Voice Lock
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      void handleCommand('diagnostics');
                      setModal('about');
                    }}
                    className="rounded border border-cyan-400/40 bg-[#020813] p-3 text-left text-xs text-cyan-200 hover:bg-cyan-950/50"
                  >
                    Local Diagnostics Report
                  </button>
                </div>
              </div>
            )}

            {modal === 'console' && (
              <div className="space-y-3">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-cyan-300">
                    LIVE ACTIVITY CONSOLE
                  </h2>
                  <button
                    type="button"
                    onClick={() =>
                      setState((prev) => ({
                        ...prev,
                        logs: [
                          {
                            id: `${Date.now()}`,
                            time: formatTime(),
                            input: 'Console Cleared',
                            route: 'LOCAL RULE (0 API)',
                            response: 'سائبر ہڈ لاگ صاف کر دیا گیا ہے۔'
                          }
                        ]
                      }))
                    }
                    className="rounded border border-cyan-400/40 px-3 py-1 text-xs text-cyan-200"
                  >
                    Clear Log
                  </button>
                </div>
                <div className="max-h-96 overflow-y-auto space-y-2">
                  {state.logs.map((item) => (
                    <div
                      key={item.id}
                      className="rounded border border-cyan-500/20 bg-[#020813] p-3 font-mono text-xs"
                    >
                      <div className="flex justify-between text-cyan-300">
                        <span>{item.route}</span>
                        <span className="tabular-nums text-cyan-400/70">{item.time}</span>
                      </div>
                      <div className="mt-1 text-cyan-200/80">Input: {item.input}</div>
                      <pre className="mt-1 text-cyan-100 whitespace-pre-wrap">{item.response}</pre>
                    </div>
                  ))}
                </div>
              </div>
            )}

            {modal === 'about' && (
              <div className="space-y-4">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-base font-bold text-cyan-300">
                    ABOUT JANI AI v1.0 &amp; LOCAL DIAGNOSTICS
                  </h2>
                  <button
                    type="button"
                    onClick={() => setState((prev) => ({ ...prev, faults: [] }))}
                    className="rounded border border-cyan-400/40 px-3 py-1 text-xs text-cyan-200"
                  >
                    Clear Faults
                  </button>
                </div>
                <pre className="rounded border border-cyan-500/25 bg-[#020813] p-4 font-mono text-xs leading-relaxed text-cyan-100 whitespace-pre-wrap">
                  {buildDiagnosticsReport(state)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
