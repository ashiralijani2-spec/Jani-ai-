package com.janiai.assistant.ui

import android.content.Intent
import android.content.pm.ActivityInfo
import android.content.res.Configuration
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.View
import android.view.inputmethod.EditorInfo
import android.widget.EditText
import androidx.appcompat.app.AlertDialog
import androidx.appcompat.app.AppCompatActivity
import com.janiai.assistant.audio.SoundEngine
import com.janiai.assistant.data.AppSettingsStore
import com.janiai.assistant.data.FeatureToggle
import com.janiai.assistant.data.ProfileManager
import com.janiai.assistant.databinding.ActivityMainBinding
import com.janiai.assistant.diagnostics.DiagnosticsManager
import com.janiai.assistant.engine.CommandOutcome
import com.janiai.assistant.engine.GeminiFallbackClient
import com.janiai.assistant.engine.LiveSystemTelemetry
import com.janiai.assistant.engine.LocalCommandRouter
import com.janiai.assistant.voice.ReplyLanguage
import com.janiai.assistant.voice.VoiceEngine
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

class MainActivity : AppCompatActivity() {

    private lateinit var binding: ActivityMainBinding
    private lateinit var settingsStore: AppSettingsStore
    private lateinit var profileManager: ProfileManager
    private lateinit var diagnosticsManager: DiagnosticsManager
    private lateinit var soundEngine: SoundEngine
    private lateinit var telemetry: LiveSystemTelemetry
    private lateinit var voiceEngine: VoiceEngine
    private lateinit var localRouter: LocalCommandRouter
    private val geminiClient = GeminiFallbackClient()

    private val hudHandler = Handler(Looper.getMainLooper())
    private val clockFmt = SimpleDateFormat("HH:mm:ss", Locale.US)
    private val dateFmt = SimpleDateFormat("EEE, dd MMM yyyy", Locale.US)
    private val activityLines = mutableListOf<String>()
    private var blockedFeaturePending: FeatureToggle? = null
    private var awaitingDirectCommandAfterWake = false

    private val hudTicker = object : Runnable {
        override fun run() {
            updateClockAndMetrics()
            hudHandler.postDelayed(this, 1000L)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityMainBinding.inflate(layoutInflater)
        setContentView(binding.root)

        // Zero popups at launch, zero auto-mic start, zero auto API calls.
        settingsStore = AppSettingsStore(this)
        profileManager = ProfileManager(this)
        diagnosticsManager = DiagnosticsManager(this, settingsStore, profileManager)
        soundEngine = SoundEngine(this, settingsStore)
        telemetry = LiveSystemTelemetry(this)
        voiceEngine = VoiceEngine(this) { err ->
            diagnosticsManager.logFault("VoiceEngine", err)
        }
        voiceEngine.onTtsStatusChanged = { urduOk ->
            if (!isFinishing && !isDestroyed) {
                binding.btnOpenTtsBanner.visibility = if (urduOk) View.GONE else View.VISIBLE
                refreshHudState()
            }
        }
        localRouter = LocalCommandRouter(this, settingsStore, profileManager, diagnosticsManager, telemetry)

        if (profileManager.isProfileConfigured()) {
            profileManager.setLocked(true)
        }

        setupListeners()
        refreshHudState()
        logActivity("Cyber HUD online (Urdu voice default)")
    }

    override fun onResume() {
        super.onResume()
        voiceEngine.onHostForegroundChanged(true)
        voiceEngine.refreshUrduTtsAvailability()
        refreshHudState()
        hudHandler.removeCallbacks(hudTicker)
        hudHandler.post(hudTicker)
        // Strictly NO auto-toggling of microphone on resume!
        // Mic stays OFF until user taps ON, and stays ON until user taps OFF.
    }

    override fun onPause() {
        super.onPause()
        hudHandler.removeCallbacks(hudTicker)
        voiceEngine.onHostForegroundChanged(false)
    }

    override fun onDestroy() {
        super.onDestroy()
        hudHandler.removeCallbacksAndMessages(null)
        voiceEngine.release()
        soundEngine.release()
    }

    private fun setupListeners() {
        binding.btnToggleLandscape.setOnClickListener {
            soundEngine.playClickTick()
            val isLandscape = resources.configuration.orientation == Configuration.ORIENTATION_LANDSCAPE
            requestedOrientation = if (isLandscape) {
                ActivityInfo.SCREEN_ORIENTATION_PORTRAIT
            } else {
                ActivityInfo.SCREEN_ORIENTATION_LANDSCAPE
            }
        }

        binding.btnOpenTtsBanner.setOnClickListener {
            soundEngine.playClickTick()
            try {
                startActivity(voiceEngine.buildTtsSettingsIntent())
            } catch (_: Exception) {
                startActivity(Intent(android.provider.Settings.ACTION_SETTINGS))
            }
        }

        // Left Navigation Menu
        binding.navHome.setOnClickListener {
            soundEngine.playClickTick()
            showOutput("HOME · CYBER HUD", "Home", "جانی اے آئی سائبر ہڈ فعال ہے۔")
        }

        binding.navVoice.setOnClickListener {
            soundEngine.playClickTick()
            toggleUserMicLock()
        }

        binding.navSystem.setOnClickListener {
            soundEngine.playClickTick()
            openSystemControlModal()
        }

        binding.navFiles.setOnClickListener {
            soundEngine.playClickTick()
            openFileManagerModal()
        }

        binding.navTools.setOnClickListener {
            soundEngine.playClickTick()
            openAiToolsModal()
        }

        binding.navSettings.setOnClickListener {
            soundEngine.playClickTick()
            startActivity(Intent(this, SettingsActivity::class.java))
        }

        binding.navAbout.setOnClickListener {
            soundEngine.playClickTick()
            openAboutModal()
        }

        // Center MIC Button: strictly manual toggle (stays ON until user turns OFF)
        binding.btnCenterMic.setOnClickListener {
            toggleUserMicLock()
        }

        // Quick Actions
        binding.btnQuickWake.setOnClickListener {
            if (!settingsStore.isEffectivelyEnabled(FeatureToggle.MICROPHONE)) {
                soundEngine.playAlertTone()
                val msg = "مائیکروفون کی اجازت اینڈرائیڈ سیٹنگز میں بند ہے۔ براہ کرم اسے آن کریں۔"
                showBlocked(FeatureToggle.MICROPHONE, "Wake", msg)
                voiceEngine.speak(msg, ReplyLanguage.URDU)
                return@setOnClickListener
            }
            soundEngine.playWakeChime()
            awaitingDirectCommandAfterWake = true
            if (!voiceEngine.userMicLockedOn) {
                startUserLockedMic(playChime = false)
            }
            showOutput("WAKE ARMED", "Wake & Listen", "جی، سن رہا ہوں۔ کمانڈ بولیں۔")
        }

        binding.btnQuickConsole.setOnClickListener {
            soundEngine.playClickTick()
            openLiveConsoleModal()
        }

        binding.btnQuickSearch.setOnClickListener {
            soundEngine.playScanSweep()
            promptNetSearch()
        }

        binding.btnQuickDiagnostics.setOnClickListener {
            soundEngine.playScanSweep()
            handleCommand("diagnostics")
        }

        // Clickable Weather Card (User-triggered only, zero background API calls)
        binding.cardWeatherClock.setOnClickListener {
            soundEngine.playScanSweep()
            refreshWeather()
        }

        binding.cardWeatherClock.setOnLongClickListener {
            promptWeatherCity()
            true
        }

        binding.btnLockToggle.setOnClickListener {
            soundEngine.playClickTick()
            if (!profileManager.isProfileConfigured()) {
                startActivity(Intent(this, ProfileActivity::class.java))
                return@setOnClickListener
            }
            if (profileManager.isLocked()) {
                val msg = "ان لاک کرنے کے لیے اپنا محفوظ کردہ نام بولیں یا لکھیں۔"
                showOutput("LOCKED", "Unlock", msg)
                voiceEngine.speak(msg, ReplyLanguage.URDU)
            } else {
                profileManager.setLocked(true)
                refreshHudState()
                val msg = "جانی اے آئی لاک ہو گیا ہے۔ ان لاک کرنے کے لیے اپنا نام بولیں۔"
                showOutput("HUD LOCKED", "Lock", msg)
                voiceEngine.speak(msg, ReplyLanguage.URDU)
            }
        }

        binding.btnJumpBlockedSetting.setOnClickListener {
            soundEngine.playClickTick()
            val feature = blockedFeaturePending ?: return@setOnClickListener
            startActivity(settingsStore.buildDeepLinkIntent(feature))
        }

        binding.btnSendCommand.setOnClickListener {
            val text = binding.etTextCommand.text?.toString()?.trim().orEmpty()
            if (text.isNotEmpty()) {
                soundEngine.playClickTick()
                binding.etTextCommand.setText("")
                handleCommand(text)
            }
        }

        binding.etTextCommand.setOnEditorActionListener { _, actionId, _ ->
            if (actionId == EditorInfo.IME_ACTION_SEND) {
                binding.btnSendCommand.performClick()
                true
            } else {
                false
            }
        }
    }

    private fun toggleUserMicLock() {
        if (voiceEngine.userMicLockedOn) {
            soundEngine.playClickTick()
            voiceEngine.turnMicOff()
            binding.waveformView.activeLevel = 0.22f
            binding.tvMicStandbyPill.text = "Standby (MIC OFF · Wake: Jani baat suno)"
            logActivity("Mic manually turned OFF")
        } else {
            startUserLockedMic(playChime = true)
        }
    }

    private fun startUserLockedMic(playChime: Boolean) {
        if (!settingsStore.isEffectivelyEnabled(FeatureToggle.MICROPHONE)) {
            soundEngine.playAlertTone()
            val blocked = "مائیکروفون کی اجازت بند ہے۔ نیچے دیے گئے بٹن سے اینڈرائیڈ پرمیشن آن کریں۔"
            showBlocked(FeatureToggle.MICROPHONE, "MIC", blocked)
            voiceEngine.speak(blocked, ReplyLanguage.URDU)
            return
        }

        if (playChime) soundEngine.playWakeChime()
        voiceEngine.turnMicOn(
            onResult = { spoken ->
                runOnUiThread {
                    handleVoiceTranscript(spoken)
                }
            },
            onStatus = { status ->
                runOnUiThread {
                    binding.tvMicStandbyPill.text = status
                }
            },
            onRms = { rms ->
                runOnUiThread {
                    val norm = ((rms + 2f) / 12f).coerceIn(0.18f, 1.0f)
                    binding.waveformView.activeLevel = norm
                }
            }
        )
        logActivity("Mic locked ON by user")
    }

    private fun handleVoiceTranscript(spoken: String) {
        if (profileManager.isLocked()) {
            handleCommand(spoken)
            return
        }

        val wakeGateOn = settingsStore.isWakeGateEnabled()
        if (!wakeGateOn || awaitingDirectCommandAfterWake) {
            awaitingDirectCommandAfterWake = false
            handleCommand(spoken)
            return
        }

        val parsed = VoiceEngine.parseWakePhrase(spoken)
        if (!parsed.wakeMatched) {
            // Strictly ignore casual/ambient speech silently without speaking or executing
            logActivity("Ambient speech ignored")
            return
        }

        soundEngine.playWakeChime()
        if (parsed.onlyWakePhrase) {
            awaitingDirectCommandAfterWake = true
            val reply = "جی، سن رہا ہوں۔ بولیے۔"
            showOutput("WAKE PHRASE DETECTED", spoken, reply)
            voiceEngine.speak(reply, localRouter.activeReplyLanguage)
            logActivity("Wake phrase acknowledged")
            return
        }

        handleCommand(parsed.strippedCommand)
    }

    private fun handleCommand(input: String) {
        clearBlockedBanner()
        logActivity("Cmd: $input")

        if (profileManager.isLocked()) {
            val unlocked = profileManager.verifyUnlockPhrase(input)
            if (unlocked) {
                soundEngine.playCommandConfirm()
                val name = profileManager.getProfile().name
                refreshHudState()
                val welcome = "آواز کا پاس ورڈ درست ہے۔ خوش آمدید $name۔"
                showOutput("LOCAL PROFILE UNLOCK (0 API)", input, welcome)
                voiceEngine.speak(welcome, ReplyLanguage.URDU)
            } else {
                soundEngine.playAlertTone()
                val denied = "نام یا وائس پاس ورڈ غلط ہے۔ کمانڈز بلاک ہیں۔"
                showOutput("LOCKED · ACCESS DENIED (0 API)", input, denied)
                voiceEngine.speak(denied, ReplyLanguage.URDU)
            }
            return
        }

        when (val outcome = localRouter.route(input) { spoken, display, route, lang ->
            runOnUiThread {
                soundEngine.playCommandConfirm()
                showOutput(route, input, display)
                voiceEngine.speak(spoken, lang)
            }
        }) {
            is CommandOutcome.Handled -> {
                soundEngine.playCommandConfirm()
                showOutput(outcome.routeLabel, input, outcome.displayText)
                voiceEngine.speak(outcome.spokenText, outcome.language)
                refreshHudState()
            }
            is CommandOutcome.AsyncPending -> {
                soundEngine.playScanSweep()
                showOutput(outcome.routeLabel, input, outcome.statusText)
            }
            is CommandOutcome.Blocked -> {
                soundEngine.playAlertTone()
                showBlocked(outcome.missingFeature, input, outcome.displayText)
                voiceEngine.speak(outcome.spokenText, outcome.language)
            }
            is CommandOutcome.NeedsGeminiFallback -> {
                if (!settingsStore.hasGeminiApiKey()) {
                    soundEngine.playAlertTone()
                    val msg = if (outcome.targetLanguage == ReplyLanguage.ENGLISH) {
                        "Unrecognized command, and no Gemini API keys are saved in Settings."
                    } else {
                        "یہ کمانڈ لوکل رولز میں نہیں ملی، اور سیٹنگز میں کوئی جیمنائی کی محفوظ نہیں ہے۔"
                    }
                    diagnosticsManager.logFault("GeminiFallback", "No API keys configured for: $input")
                    showOutput("LOCAL ENGINE · NO KEYS", input, msg)
                    voiceEngine.speak(msg, outcome.targetLanguage)
                    return
                }

                soundEngine.playScanSweep()
                binding.tvRouteBadge.text = "CALLING GEMINI (${GeminiFallbackClient.MODEL_ID})..."
                binding.tvLastInput.text = "Input: $input"

                geminiClient.resolveAmbiguousCommand(
                    settingsStore = settingsStore,
                    userCommand = input,
                    userName = profileManager.getProfile().name,
                    targetLanguage = outcome.targetLanguage
                ) { result ->
                    runOnUiThread {
                        if (!result.failoverNotice.isNullOrBlank()) {
                            soundEngine.playAlertTone()
                            logActivity("Failover: ${result.failoverNotice}")
                            voiceEngine.speak("API key failover: ${result.failoverNotice}", result.language)
                        }

                        if (!result.success) {
                            diagnosticsManager.logFault("GeminiFallback", result.errorDetail ?: result.reply)
                            val fullMsg = listOfNotNull(result.failoverNotice, result.reply).joinToString("\n")
                            showOutput("GEMINI KEY POOL EXHAUSTED", input, fullMsg)
                            voiceEngine.speak(result.reply, result.language)
                            return@runOnUiThread
                        }

                        val prefix = if (!result.failoverNotice.isNullOrBlank()) {
                            "[Auto-Failover: ${result.failoverNotice}]\n"
                        } else {
                            ""
                        }

                        when (val resolved = localRouter.executeFallbackAction(result) { sp, disp, rt, lang ->
                            runOnUiThread {
                                soundEngine.playCommandConfirm()
                                showOutput(rt, input, "$prefix$disp")
                                voiceEngine.speak(sp, lang)
                            }
                        }) {
                            is CommandOutcome.Handled -> {
                                soundEngine.playCommandConfirm()
                                showOutput(resolved.routeLabel, input, "$prefix${resolved.displayText}")
                                voiceEngine.speak(resolved.spokenText, resolved.language)
                            }
                            is CommandOutcome.AsyncPending -> {
                                showOutput(resolved.routeLabel, input, "$prefix${resolved.statusText}")
                            }
                            is CommandOutcome.Blocked -> {
                                soundEngine.playAlertTone()
                                showBlocked(resolved.missingFeature, input, "$prefix${resolved.displayText}")
                                voiceEngine.speak(resolved.spokenText, resolved.language)
                            }
                            is CommandOutcome.NeedsGeminiFallback -> {
                                showOutput("GEMINI FALLBACK", input, "$prefix${result.reply}")
                                voiceEngine.speak(result.reply, result.language)
                            }
                        }
                        refreshHudState()
                    }
                }
            }
        }
    }

    private fun updateClockAndMetrics() {
        try {
            val now = Date()
            binding.tvDigitalClock.text = clockFmt.format(now)
            binding.tvCurrentDate.text = dateFmt.format(now)

            val snap = telemetry.readSystemMetrics()
            binding.progCpu.progress = snap.cpuPercent
            binding.progMem.progress = snap.memoryPercent
            binding.progStorage.progress = snap.storagePercent
            binding.tvCpuLabel.text = "CPU ${snap.cpuPercent}%"
            binding.tvMemLabel.text = "MEM ${snap.memoryPercent}%"
            binding.tvStorageLabel.text = "STO ${snap.storagePercent}%"
            binding.tvSystemOnline.text = if (snap.isOnline) "SYSTEM · ONLINE" else "SYSTEM · OFFLINE"
        } catch (t: Throwable) {
            diagnosticsManager.logFault("HUDTicker", t.localizedMessage ?: "Metrics error")
        }
    }

    private fun refreshWeather() {
        val city = settingsStore.getWeatherCity()
        binding.tvWeatherDetail.text = "Syncing $city..."
        telemetry.fetchLiveWeather(city) { snap ->
            runOnUiThread {
                if (snap != null) {
                    binding.tvWeatherTemp.text = "${snap.tempC}°C"
                    binding.tvWeatherDetail.text = "${snap.condition} · ${snap.windKmh}km/h · ${snap.city}"
                    logActivity("Weather: ${snap.city} ${snap.tempC}°C")
                } else {
                    binding.tvWeatherDetail.text = "Offline · Tap to retry"
                }
            }
        }
    }

    private fun promptWeatherCity() {
        val input = EditText(this).apply {
            hint = "Enter city name (e.g. Karachi, Lahore)"
            setText(settingsStore.getWeatherCity())
        }
        AlertDialog.Builder(this)
            .setTitle("Live Weather City")
            .setView(input)
            .setPositiveButton("Save & Sync") { _, _ ->
                settingsStore.setWeatherCity(input.text.toString())
                refreshWeather()
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun promptNetSearch() {
        val input = EditText(this).apply {
            hint = "Search live internet (0 Gemini API calls)..."
        }
        AlertDialog.Builder(this)
            .setTitle("Live Net Search")
            .setView(input)
            .setPositiveButton("Search") { _, _ ->
                val q = input.text.toString().trim()
                if (q.isNotEmpty()) handleCommand("net search $q")
            }
            .setNeutralButton("Open Browser") { _, _ ->
                val q = input.text.toString().trim().ifEmpty { "latest technology news" }
                localRouter.openExternalSearchInBrowser(q)
            }
            .setNegativeButton("Cancel", null)
            .show()
    }

    private fun openSystemControlModal() {
        val actions = arrayOf(
            "Flashlight ON",
            "Flashlight OFF",
            "Wi-Fi Panel",
            "Internet Connectivity",
            "Bluetooth Settings",
            "Android System Settings",
            "Open Safe Dummy Test Web"
        )
        AlertDialog.Builder(this)
            .setTitle("System Control (0 API Calls)")
            .setItems(actions) { _, idx ->
                when (idx) {
                    0 -> handleCommand("flashlight on")
                    1 -> handleCommand("flashlight off")
                    2 -> handleCommand("wifi settings")
                    3 -> handleCommand("internet settings")
                    4 -> handleCommand("bluetooth settings")
                    5 -> handleCommand("device settings")
                    6 -> startActivity(Intent(this, DummyWebActivity::class.java))
                }
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun openFileManagerModal() {
        val notes = settingsStore.getNotes()
        val alarms = settingsStore.getAlarmSummaries()
        val filesInfo = buildString {
            appendLine("LOCAL NOTES (${notes.size}):")
            if (notes.isEmpty()) appendLine("- None") else notes.take(8).forEach { appendLine("- ${it.text}") }
            appendLine()
            appendLine("LOCAL ALARMS (${alarms.size}):")
            if (alarms.isEmpty()) appendLine("- None") else alarms.take(5).forEach { appendLine("- $it") }
            appendLine()
            appendLine("STORAGE PERMISSION: ${if (settingsStore.isEffectivelyEnabled(FeatureToggle.STORAGE)) "GRANTED" else "OFF (Enable in Settings)"}")
        }
        AlertDialog.Builder(this)
            .setTitle("Local File & Storage Manager")
            .setMessage(filesInfo)
            .setPositiveButton("Open Profile Photo Picker") { _, _ ->
                startActivity(Intent(this, ProfileActivity::class.java))
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun openAiToolsModal() {
        val tools = arrayOf(
            "Run Local Diagnostics",
            "Inspect Screen (Accessibility)",
            "Switch Active Gemini API Key",
            "Open Android TTS (Urdu Voice) Settings",
            "Open Safe Dummy Test Sandbox",
            "Open Commander Profile"
        )
        AlertDialog.Builder(this)
            .setTitle("AI & HUD Tools")
            .setItems(tools) { _, idx ->
                when (idx) {
                    0 -> handleCommand("diagnostics")
                    1 -> handleCommand("inspect screen")
                    2 -> handleCommand("switch key")
                    3 -> startActivity(voiceEngine.buildTtsSettingsIntent())
                    4 -> startActivity(Intent(this, DummyWebActivity::class.java))
                    5 -> startActivity(Intent(this, ProfileActivity::class.java))
                }
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun openLiveConsoleModal() {
        AlertDialog.Builder(this)
            .setTitle("Live HUD Activity Console")
            .setMessage(activityLines.joinToString("\n").ifEmpty { "No activity yet." })
            .setPositiveButton("Clear") { _, _ ->
                activityLines.clear()
                binding.tvLiveActivityFeed.text = "[Cleared]"
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun openAboutModal() {
        AlertDialog.Builder(this)
            .setTitle("About JANI AI v1.0")
            .setMessage(diagnosticsManager.buildFullReport())
            .setPositiveButton("Settings") { _, _ ->
                startActivity(Intent(this, SettingsActivity::class.java))
            }
            .setNegativeButton("Close", null)
            .show()
    }

    private fun showOutput(route: String, input: String, message: String) {
        binding.tvRouteBadge.text = route
        binding.tvLastInput.text = "Input: $input"
        binding.tvResponseOutput.text = message
    }

    private fun showBlocked(feature: FeatureToggle, input: String, message: String) {
        blockedFeaturePending = feature
        binding.tvRouteBadge.text = "BLOCKED · ${feature.displayName.uppercase()} IS OFF"
        binding.tvLastInput.text = "Input: $input"
        binding.tvResponseOutput.text = message
        binding.btnJumpBlockedSetting.text = "Open ${feature.displayName} Setting"
        binding.btnJumpBlockedSetting.visibility = View.VISIBLE
    }

    private fun clearBlockedBanner() {
        blockedFeaturePending = null
        binding.btnJumpBlockedSetting.visibility = View.GONE
    }

    private fun logActivity(msg: String) {
        val stamp = clockFmt.format(Date())
        activityLines.add(0, "[$stamp] $msg")
        if (activityLines.size > 20) activityLines.removeAt(activityLines.lastIndex)
        binding.tvLiveActivityFeed.text = activityLines.take(2).joinToString("\n")
    }

    private fun refreshHudState() {
        val profile = profileManager.getProfile()
        val activeToggles = settingsStore.activeToggleCount()
        val keysCount = settingsStore.getApiKeys().size
        val activeKey = settingsStore.getActiveApiKeyEntry()
        val soundOn = settingsStore.isSoundEffectsEnabled()
        val locked = profileManager.isLocked()
        val urduStatus = if (voiceEngine.isUrduTtsAvailable) "Urdu TTS OK" else "Urdu TTS Missing"

        binding.tvHeaderTitle.text = if (profile.name.isNotBlank()) {
            "JANI AI v1.0 · ${profile.name}"
        } else {
            "JANI AI v1.0"
        }
        binding.tvHeaderStatusPill.text = "Live • Toggles $activeToggles/6 • $urduStatus"
        binding.tvAiCoreInfo.text = buildString {
            appendLine("AI CORE · ${localRouter.activeReplyLanguage.displayName.uppercase()}")
            appendLine("Wake: Jani baat suno")
            appendLine("Sound: ${if (soundOn) "ON" else "MUTED"} · Keys: $keysCount")
            append("Active: ${activeKey?.label ?: "None"}")
        }

        if (!profileManager.isProfileConfigured()) {
            binding.btnLockToggle.text = "PROFILE"
        } else if (locked) {
            binding.btnLockToggle.text = "LOCKED"
        } else {
            binding.btnLockToggle.text = "UNLOCKED"
        }
    }
}
