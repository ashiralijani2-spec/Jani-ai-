package com.janiai.assistant.engine

import android.app.AlarmManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import android.hardware.camera2.CameraCharacteristics
import android.hardware.camera2.CameraManager
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.net.Uri
import android.os.Build
import android.provider.Settings
import com.janiai.assistant.data.AppSettingsStore
import com.janiai.assistant.data.FeatureToggle
import com.janiai.assistant.data.ProfileManager
import com.janiai.assistant.diagnostics.DiagnosticsManager
import com.janiai.assistant.service.AlarmReceiver
import com.janiai.assistant.service.JaniAccessibilityService
import com.janiai.assistant.ui.DummyWebActivity
import com.janiai.assistant.ui.ProfileActivity
import com.janiai.assistant.ui.SettingsActivity
import com.janiai.assistant.voice.ReplyLanguage
import java.net.URLEncoder
import java.util.Locale

sealed class CommandOutcome {
    data class Handled(
        val spokenText: String,
        val displayText: String,
        val language: ReplyLanguage = ReplyLanguage.URDU,
        val routeLabel: String = "LOCAL RULE (0 API)"
    ) : CommandOutcome()

    data class AsyncPending(
        val routeLabel: String,
        val statusText: String
    ) : CommandOutcome()

    data class Blocked(
        val missingFeature: FeatureToggle,
        val spokenText: String,
        val displayText: String,
        val language: ReplyLanguage = ReplyLanguage.URDU
    ) : CommandOutcome()

    data class NeedsGeminiFallback(
        val targetLanguage: ReplyLanguage
    ) : CommandOutcome()
}

class LocalCommandRouter(
    private val context: Context,
    private val settingsStore: AppSettingsStore,
    private val profileManager: ProfileManager,
    private val diagnosticsManager: DiagnosticsManager,
    private val telemetry: LiveSystemTelemetry
) {

    var activeReplyLanguage: ReplyLanguage = ReplyLanguage.URDU

    private fun msg(lang: ReplyLanguage, ur: String, en: String): String {
        return if (lang == ReplyLanguage.ENGLISH) en else ur
    }

    fun route(
        rawInput: String,
        onAsyncResult: (spoken: String, display: String, route: String, lang: ReplyLanguage) -> Unit
    ): CommandOutcome {
        val input = rawInput.trim()
        val lower = input.lowercase(Locale.ROOT)
        val userName = profileManager.getProfile().name.ifBlank { "صارف" }

        // Detect explicit language switch commands
        val (detectedLang, explicitSwitch) = com.janiai.assistant.voice.VoiceEngine.detectRequestedLanguage(
            input,
            activeReplyLanguage
        )
        if (explicitSwitch) {
            activeReplyLanguage = detectedLang
            val isPureLanguageCommand = lower.length < 48 && (
                lower.contains("اس کا انسر") ||
                    lower.startsWith("answer in ") ||
                    lower.startsWith("reply in ") ||
                    lower.startsWith("speak ")
                )
            if (isPureLanguageCommand && !lower.contains("?")) {
                val confirm = when (detectedLang) {
                    ReplyLanguage.URDU -> "اب تمام جوابات اردو میں دیے جائیں گے۔"
                    ReplyLanguage.ENGLISH -> "Replies switched to English."
                    ReplyLanguage.HINDI -> "अब सभी उत्तर हिन्दी में दिए जाएंगे।"
                    ReplyLanguage.CHINESE -> "现在将使用中文回复。"
                }
                return CommandOutcome.Handled(confirm, confirm, detectedLang)
            }
        }
        val lang = detectedLang

        // 1. Lock / Profile
        if (lower == "lock" || lower == "lock app" || lower.contains("lock jani") || lower.contains("لاک")) {
            if (!profileManager.isProfileConfigured()) {
                val txt = msg(
                    lang,
                    "لاک کرنے سے پہلے براہ کرم پروفائل میں اپنا نام محفوظ کریں۔",
                    "Please set up your profile name first before locking."
                )
                return CommandOutcome.Handled(txt, txt, lang)
            }
            profileManager.setLocked(true)
            val txt = msg(
                lang,
                "جانی اے آئی لاک ہو گیا ہے۔ ان لاک کرنے کے لیے اپنا نام بولیں۔",
                "JANI AI locked. Say your name to unlock."
            )
            return CommandOutcome.Handled(txt, txt, lang)
        }

        if (lower.contains("who am i") || lower.contains("my profile") || lower == "open profile") {
            if (lower == "open profile" || lower == "edit profile") {
                context.startActivity(Intent(context, ProfileActivity::class.java))
            }
            val p = profileManager.getProfile()
            val summary = if (p.name.isBlank()) {
                msg(lang, "ابھی کوئی پروفائل محفوظ نہیں ہے۔", "No profile is saved yet.")
            } else {
                msg(lang, "آپ کا نام ${p.name} ہے۔", "You are ${p.name}.")
            }
            return CommandOutcome.Handled(summary, summary, lang)
        }

        // 2. Sound Engine Controls
        if (lower == "sound off" || lower == "mute sound" || lower == "mute effects") {
            settingsStore.setSoundEffectsEnabled(false)
            val txt = msg(lang, "سائبر ساؤنڈ ایفیکٹس بند کر دیے گئے ہیں۔", "Cyber sound effects muted.")
            return CommandOutcome.Handled(txt, txt, lang)
        }
        if (lower == "sound on" || lower == "unmute sound" || lower == "enable sound") {
            settingsStore.setSoundEffectsEnabled(true)
            val txt = msg(lang, "سائبر ساؤنڈ ایفیکٹس آن کر دیے گئے ہیں۔", "Cyber sound effects active.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        // 3. Multi-Key Pool Local Controls
        if (lower.contains("switch key") || lower.contains("next key")) {
            val keys = settingsStore.getApiKeys()
            if (keys.size <= 1) {
                val txt = msg(
                    lang,
                    "صرف ${keys.size} کی محفوظ ہے۔ سیٹنگز میں مزید کیز شامل کریں۔",
                    "Only ${keys.size} Gemini key configured. Add more keys in Settings."
                )
                return CommandOutcome.Handled(txt, txt, lang)
            }
            val nextIdx = (settingsStore.getActiveKeyIndex() + 1) % keys.size
            settingsStore.setActiveKeyIndex(nextIdx)
            val active = keys[nextIdx]
            val txt = msg(
                lang,
                "فعال جیمنائی کی ${active.label} پر تبدیل کر دی گئی ہے۔",
                "Switched active Gemini key to ${active.label}."
            )
            return CommandOutcome.Handled(txt, txt, lang)
        }

        if (lower.contains("reset keys") || lower.contains("reset api keys")) {
            settingsStore.resetAllKeyStatuses()
            val txt = msg(lang, "تمام جیمنائی کیز ری سیٹ کر دی گئی ہیں۔", "All Gemini API keys reset to READY.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        // 4. Diagnostics & Module Inventory (0 API calls)
        if (lower.contains("diagnostic") ||
            lower.contains("fault") ||
            lower.contains("error") ||
            lower.contains("problem") ||
            lower.contains("module") ||
            lower.contains("what files") ||
            lower.contains("system status") ||
            lower.contains("تشخیص")
        ) {
            val spoken = msg(
                lang,
                "سسٹم تشخیص مکمل ہو گئی ہے۔ ${settingsStore.activeToggleCount()} اجازتیں فعال ہیں۔",
                diagnosticsManager.buildSpokenSummary()
            )
            return CommandOutcome.Handled(spoken, diagnosticsManager.buildFullReport(), lang)
        }

        // 5. Internal Settings & Permission Toggles
        if (lower.contains("open setting") ||
            lower == "settings" ||
            lower.contains("check permission") ||
            lower.contains("سیٹنگز")
        ) {
            context.startActivity(Intent(context, SettingsActivity::class.java))
            val active = settingsStore.activeToggleCount()
            val txt = msg(
                lang,
                "سیٹنگز کھولی جا رہی ہیں۔ اس وقت $active اجازتیں آن ہیں۔",
                "Opening Settings. $active of 6 permissions are active."
            )
            return CommandOutcome.Handled(txt, txt, lang)
        }

        findRequestedSettingToggle(lower)?.let { toggle ->
            val enabled = settingsStore.isEffectivelyEnabled(toggle)
            return if (lower.startsWith("check ") || lower.contains("status")) {
                val txt = msg(
                    lang,
                    "${toggle.displayName} اس وقت ${if (enabled) "آن" else "آف"} ہے۔",
                    "${toggle.displayName} is ${if (enabled) "ON" else "OFF"}."
                )
                CommandOutcome.Handled(txt, txt, lang)
            } else {
                context.startActivity(settingsStore.buildDeepLinkIntent(toggle))
                val txt = msg(
                    lang,
                    "${toggle.displayName} کی اینڈرائیڈ سیٹنگ کھولی جا رہی ہے۔",
                    "Opening Android settings for ${toggle.displayName}."
                )
                CommandOutcome.Handled(txt, txt, lang)
            }
        }

        // 6. Flashlight / Torch ON & OFF (0 API calls)
        if (lower.contains("flashlight") || lower.contains("torch") || lower.contains("فلیش") || lower.contains("ٹارچ")) {
            val turnOn = (lower.contains("on") || lower.contains("آن")) && !lower.contains("off") && !lower.contains("بند")
            return toggleFlashlight(turnOn, lang)
        }

        // 7. Live Weather & Net Search (0 Gemini API calls)
        if (lower.startsWith("weather") || lower.contains("موسم")) {
            val city = input.replaceFirst(Regex("(?i)^(weather(\\s+in)?|موسم)\\s*"), "").trim()
                .ifEmpty { settingsStore.getWeatherCity() }
            settingsStore.setWeatherCity(city)
            telemetry.fetchLiveWeather(city) { snap ->
                if (snap != null) {
                    val text = msg(
                        lang,
                        "${snap.city} کا لائیو موسم: ${snap.tempC} ڈگری، ہوا ${snap.windKmh} کلومیٹر فی گھنٹہ۔",
                        "Live Weather in ${snap.city}: ${snap.tempC}°C, ${snap.condition}, Wind ${snap.windKmh} km/h."
                    )
                    onAsyncResult(text, text, "LIVE INTERNET (0 API)", lang)
                } else {
                    val err = msg(lang, "موسم کی معلومات حاصل نہیں ہو سکیں۔", "Could not fetch live weather.")
                    onAsyncResult(err, err, "LIVE INTERNET (0 API)", lang)
                }
            }
            return CommandOutcome.AsyncPending(
                "LIVE INTERNET (0 API)",
                msg(lang, "$city کا موسم چیک کیا جا رہا ہے...", "Fetching live weather for $city...")
            )
        }

        if (lower.startsWith("search ") || lower.startsWith("net search ") || lower.startsWith("google ")) {
            val query = input.replaceFirst(Regex("(?i)^(net search|search|google)\\s+"), "").trim()
            if (query.isNotEmpty()) {
                telemetry.runWebSearchSummary(query) { summary ->
                    onAsyncResult(summary, "Net Search [$query]:\n$summary", "LIVE NET SEARCH (0 API)", lang)
                }
                return CommandOutcome.AsyncPending(
                    "LIVE NET SEARCH (0 API)",
                    msg(lang, "انٹرنیٹ پر تلاش کیا جا رہا ہے...", "Searching web for \"$query\"...")
                )
            }
        }

        // 8. Network / Device Settings (0 API calls)
        if (lower.contains("check internet") || lower.contains("internet status") || lower.contains("wifi status")) {
            val online = isInternetConnected()
            val txt = msg(
                lang,
                if (online) "انٹرنیٹ کنکشن آن لائن ہے۔" else "انٹرنیٹ کنکشن آف لائن ہے۔",
                if (online) "Live internet uplink is ONLINE." else "Internet connection is OFFLINE."
            )
            return CommandOutcome.Handled(txt, txt, lang)
        }

        if (lower.contains("wifi") || lower.contains("wi-fi")) {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Intent(Settings.Panel.ACTION_WIFI)
            } else {
                Intent(Settings.ACTION_WIFI_SETTINGS)
            }
            context.startActivity(intent)
            val txt = msg(lang, "وائی فائی سیٹنگز کھولی جا رہی ہیں۔", "Opening Wi-Fi controls.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        if (lower.contains("internet setting") || lower.contains("mobile data") || lower.contains("network setting")) {
            val intent = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
            } else {
                Intent(Settings.ACTION_WIRELESS_SETTINGS)
            }
            context.startActivity(intent)
            val txt = msg(lang, "انٹرنیٹ سیٹنگز کھولی جا رہی ہیں۔", "Opening internet connectivity controls.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        if (lower.contains("bluetooth")) {
            context.startActivity(Intent(Settings.ACTION_BLUETOOTH_SETTINGS))
            val txt = msg(lang, "بلوٹوتھ سیٹنگز کھولی جا رہی ہیں۔", "Opening Bluetooth settings.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        if (lower.contains("device setting") || lower.contains("phone setting")) {
            context.startActivity(Intent(Settings.ACTION_SETTINGS))
            val txt = msg(lang, "فون کی سیٹنگز کھولی جا رہی ہیں۔", "Opening Android device settings.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        // 9. Local Notes (0 API calls)
        if (lower.startsWith("save note ") || lower.startsWith("take note ") || lower.startsWith("note ")) {
            val body = input.replaceFirst(Regex("(?i)^(save note|take note|note)\\s+"), "").trim()
            if (body.isNotEmpty()) {
                settingsStore.saveNote(body)
                val txt = msg(
                    lang,
                    "$userName، آپ کا نوٹ محفوظ کر لیا گیا ہے۔",
                    "Note saved locally, $userName."
                )
                return CommandOutcome.Handled(txt, "$txt\n\"$body\"", lang)
            }
        }

        if (lower.contains("read note") || lower.contains("my note") || lower.contains("list note")) {
            val notes = settingsStore.getNotes()
            return if (notes.isEmpty()) {
                val txt = msg(lang, "کوئی نوٹ محفوظ نہیں ہے۔", "No local notes saved.")
                CommandOutcome.Handled(txt, txt, lang)
            } else {
                val preview = notes.take(5).joinToString("\n") { "- ${it.text}" }
                val spoken = msg(
                    lang,
                    "آپ کے ${notes.size} نوٹس محفوظ ہیں۔ تازہ ترین نوٹ: ${notes.first().text}",
                    "You have ${notes.size} notes. Latest: ${notes.first().text}"
                )
                CommandOutcome.Handled(spoken, preview, lang)
            }
        }

        // 10. Local Timers / Alarms (Requires real ALARMS permission)
        if (lower.startsWith("set timer") || lower.startsWith("set alarm") || lower.contains("remind me in")) {
            if (!settingsStore.isEffectivelyEnabled(FeatureToggle.ALARMS)) {
                return blockedOutcome(FeatureToggle.ALARMS, lang)
            }
            return scheduleLocalTimer(lower, lang)
        }

        if (lower.contains("list alarm") || lower.contains("my alarm") || lower.contains("check timer")) {
            val alarms = settingsStore.getAlarmSummaries()
            val text = if (alarms.isEmpty()) {
                msg(lang, "کوئی الارم سیٹ نہیں ہے۔", "No local alarms recorded.")
            } else {
                alarms.joinToString("\n") { "- $it" }
            }
            return CommandOutcome.Handled(text, text, lang)
        }

        // 11. Open Dummy Test Page or Apps/Websites (0 API calls)
        if (lower.contains("dummy") || lower.contains("test page") || lower.contains("test web")) {
            context.startActivity(Intent(context, DummyWebActivity::class.java))
            val txt = msg(lang, "سیف ٹیسٹ سینڈ باکس کھولا جا رہا ہے۔", "Opening safe dummy test page.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        if (lower.startsWith("open ")) {
            val target = lower.removePrefix("open ").trim()
            return openExternalAppOrWebsite(target, lang)
        }

        // 12. Accessibility Step-by-Step UI Actions (Requires real Accessibility Service enabled)
        if (lower.startsWith("click ") ||
            lower.startsWith("tap ") ||
            lower.contains("scroll down") ||
            lower.contains("scroll up") ||
            lower.startsWith("type ") ||
            lower.startsWith("reply ") ||
            lower.startsWith("send message ") ||
            lower.contains("read screen") ||
            lower.contains("inspect screen")
        ) {
            if (!settingsStore.isEffectivelyEnabled(FeatureToggle.ACCESSIBILITY) ||
                JaniAccessibilityService.instance == null
            ) {
                return blockedOutcome(FeatureToggle.ACCESSIBILITY, lang)
            }
            return handleAccessibilityAction(JaniAccessibilityService.instance!!, input, lower, lang)
        }

        return CommandOutcome.NeedsGeminiFallback(lang)
    }

    fun executeFallbackAction(
        result: GeminiFallbackResult,
        onAsyncResult: (spoken: String, display: String, route: String, lang: ReplyLanguage) -> Unit
    ): CommandOutcome {
        val modelRoute = "GEMINI FALLBACK (${GeminiFallbackClient.MODEL_ID})"
        val lang = result.language
        return when (result.action) {
            "OPEN_SETTING" -> {
                val toggle = when (result.target.lowercase(Locale.ROOT)) {
                    "microphone" -> FeatureToggle.MICROPHONE
                    "accessibility" -> FeatureToggle.ACCESSIBILITY
                    "overlay" -> FeatureToggle.OVERLAY
                    "notifications" -> FeatureToggle.NOTIFICATIONS
                    "storage" -> FeatureToggle.STORAGE
                    "alarms" -> FeatureToggle.ALARMS
                    else -> null
                }
                if (toggle != null) {
                    context.startActivity(settingsStore.buildDeepLinkIntent(toggle))
                } else {
                    context.startActivity(Intent(context, SettingsActivity::class.java))
                }
                CommandOutcome.Handled(result.reply, result.reply, lang, modelRoute)
            }
            "TORCH_ON" -> toggleFlashlight(true, lang)
            "TORCH_OFF" -> toggleFlashlight(false, lang)
            "OPEN_APP" -> openExternalAppOrWebsite(result.target, lang)
            "NET_SEARCH" -> {
                val query = result.target.ifBlank { result.reply }
                telemetry.runWebSearchSummary(query) { summary ->
                    onAsyncResult(summary, "Net Search [$query]:\n$summary", "$modelRoute -> NET SEARCH", lang)
                }
                CommandOutcome.AsyncPending(modelRoute, "Searching web for \"$query\"...")
            }
            "OPEN_DEVICE_SETTING" -> {
                val intent = when (result.target.lowercase(Locale.ROOT)) {
                    "wifi" -> Intent(Settings.ACTION_WIFI_SETTINGS)
                    "bluetooth" -> Intent(Settings.ACTION_BLUETOOTH_SETTINGS)
                    "internet" -> if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.Q) {
                        Intent(Settings.Panel.ACTION_INTERNET_CONNECTIVITY)
                    } else {
                        Intent(Settings.ACTION_WIRELESS_SETTINGS)
                    }
                    else -> Intent(Settings.ACTION_SETTINGS)
                }
                context.startActivity(intent)
                CommandOutcome.Handled(result.reply, result.reply, lang, modelRoute)
            }
            "RUN_DIAGNOSTICS" -> CommandOutcome.Handled(
                diagnosticsManager.buildSpokenSummary(),
                diagnosticsManager.buildFullReport(),
                lang,
                "$modelRoute -> LOCAL DIAGNOSTICS"
            )
            "LOCK_APP" -> {
                profileManager.setLocked(true)
                val txt = msg(lang, "جانی اے آئی لاک ہو گیا ہے۔", "HUD locked.")
                CommandOutcome.Handled(txt, txt, lang, modelRoute)
            }
            else -> CommandOutcome.Handled(result.reply, result.reply, lang, modelRoute)
        }
    }

    fun openExternalSearchInBrowser(query: String) {
        val encoded = URLEncoder.encode(query, "UTF-8")
        context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://duckduckgo.com/?q=$encoded")))
    }

    private fun blockedOutcome(toggle: FeatureToggle, lang: ReplyLanguage): CommandOutcome.Blocked {
        val txt = msg(
            lang,
            "${toggle.displayName} کی اجازت اینڈرائیڈ سیٹنگز میں بند ہے۔ براہ کرم نیچے بٹن دبا کر اسے آن کریں۔",
            "${toggle.displayName} is OFF in Android Settings. Tap below to enable it."
        )
        return CommandOutcome.Blocked(toggle, txt, txt, lang)
    }

    private fun findRequestedSettingToggle(lower: String): FeatureToggle? {
        if (!lower.contains("setting") && !lower.contains("permission") && !lower.contains("toggle") && !lower.contains("enable")) {
            return null
        }
        return when {
            lower.contains("mic") -> FeatureToggle.MICROPHONE
            lower.contains("accessibility") || lower.contains("clicker") -> FeatureToggle.ACCESSIBILITY
            lower.contains("overlay") || lower.contains("draw over") -> FeatureToggle.OVERLAY
            lower.contains("notification") -> FeatureToggle.NOTIFICATIONS
            lower.contains("storage") || lower.contains("media") -> FeatureToggle.STORAGE
            lower.contains("alarm") || lower.contains("reminder") -> FeatureToggle.ALARMS
            else -> null
        }
    }

    private fun toggleFlashlight(turnOn: Boolean, lang: ReplyLanguage): CommandOutcome {
        return try {
            val cameraManager = context.getSystemService(Context.CAMERA_SERVICE) as CameraManager
            val cameraId = cameraManager.cameraIdList.firstOrNull { id ->
                cameraManager.getCameraCharacteristics(id)
                    .get(CameraCharacteristics.FLASH_INFO_AVAILABLE) == true
            }
            if (cameraId == null) {
                diagnosticsManager.logFault("Flashlight", "No camera flash hardware found")
                val txt = msg(lang, "اس ڈیوائس میں فلیش لائٹ دستیاب نہیں ہے۔", "No camera flashlight found.")
                CommandOutcome.Handled(txt, txt, lang)
            } else {
                cameraManager.setTorchMode(cameraId, turnOn)
                val txt = if (turnOn) {
                    msg(lang, "فلیش لائٹ آن کر دی گئی ہے۔", "Flashlight turned ON.")
                } else {
                    msg(lang, "فلیش لائٹ بند کر دی گئی ہے۔", "Flashlight turned OFF.")
                }
                CommandOutcome.Handled(txt, txt, lang)
            }
        } catch (e: Exception) {
            diagnosticsManager.logFault("Flashlight", e.localizedMessage ?: "Torch error")
            val txt = msg(lang, "فلیش لائٹ تبدیل کرنے میں خرابی آئی۔", "Flashlight error: ${e.localizedMessage}")
            CommandOutcome.Handled(txt, txt, lang)
        }
    }

    private fun isInternetConnected(): Boolean {
        val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
        val network = cm.activeNetwork ?: return false
        val caps = cm.getNetworkCapabilities(network) ?: return false
        return caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
    }

    private fun scheduleLocalTimer(lower: String, lang: ReplyLanguage): CommandOutcome {
        val minutesMatch = Regex("(\\d+)\\s*(minute|min)").find(lower)
        val secondsMatch = Regex("(\\d+)\\s*(second|sec)").find(lower)
        val delayMs = when {
            minutesMatch != null -> minutesMatch.groupValues[1].toLong() * 60_000L
            secondsMatch != null -> secondsMatch.groupValues[1].toLong() * 1_000L
            else -> 60_000L
        }
        val label = "Timer (${delayMs / 1000L}s)"
        val intent = Intent(context, AlarmReceiver::class.java).putExtra("alarm_label", label)
        val pending = PendingIntent.getBroadcast(
            context,
            (System.currentTimeMillis() % 10000).toInt(),
            intent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as AlarmManager
        alarmManager.setExactAndAllowWhileIdle(AlarmManager.RTC_WAKEUP, System.currentTimeMillis() + delayMs, pending)
        settingsStore.saveAlarmSummary(label)
        val txt = msg(lang, "ٹائمر مقامی طور پر سیٹ کر دیا گیا ہے۔", "$label scheduled locally.")
        return CommandOutcome.Handled(txt, "$txt ($label)", lang)
    }

    private fun openExternalAppOrWebsite(targetRaw: String, lang: ReplyLanguage): CommandOutcome {
        val target = targetRaw.trim().lowercase(Locale.ROOT)
        if (target == "dummy_web" || target.contains("dummy") || target.contains("test")) {
            context.startActivity(Intent(context, DummyWebActivity::class.java))
            val txt = msg(lang, "ٹیسٹ ویب پیج کھولا جا رہا ہے۔", "Opening dummy test page.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        if (target.startsWith("http://") || target.startsWith("https://") || target.contains(".com")) {
            val url = if (target.startsWith("http")) target else "https://$target"
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(url)))
            val txt = msg(lang, "ویب سائٹ کھولی جا رہی ہے۔", "Opening website $url.")
            return CommandOutcome.Handled(txt, "$txt ($url)", lang)
        }

        val packageCandidates = when {
            target.contains("whatsapp") -> listOf("com.whatsapp", "com.whatsapp.w4b")
            target.contains("tiktok") -> listOf("com.zhiliaoapp.musically", "com.ss.android.ugc.trill")
            target.contains("youtube") -> listOf("com.google.android.youtube")
            target.contains("chrome") || target.contains("browser") -> listOf("com.android.chrome")
            else -> emptyList()
        }

        val pm = context.packageManager
        for (pkg in packageCandidates) {
            val launchIntent = pm.getLaunchIntentForPackage(pkg)
            if (launchIntent != null) {
                context.startActivity(launchIntent)
                val txt = msg(lang, "$targetRaw کھولا جا رہا ہے۔", "Opening $targetRaw.")
                return CommandOutcome.Handled(txt, "$txt ($pkg)", lang)
            }
        }

        if (target.contains("browser")) {
            context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse("https://duckduckgo.com")))
            val txt = msg(lang, "براؤزر کھولا جا رہا ہے۔", "Opening browser.")
            return CommandOutcome.Handled(txt, txt, lang)
        }

        val errorMsg = msg(
            lang,
            "$targetRaw اس فون میں انسٹال نہیں ہے۔",
            "App \"$targetRaw\" is not installed on this device."
        )
        diagnosticsManager.logFault("AppLauncher", "Not installed: $targetRaw")
        return CommandOutcome.Handled(errorMsg, errorMsg, lang)
    }

    private fun handleAccessibilityAction(
        service: JaniAccessibilityService,
        rawInput: String,
        lower: String,
        lang: ReplyLanguage
    ): CommandOutcome {
        return when {
            lower.contains("read screen") || lower.contains("inspect screen") -> {
                val nodes = service.inspectVisibleNodes()
                if (nodes.isEmpty()) {
                    val txt = msg(lang, "اسکرین پر کوئی عنصر نہیں ملا۔", "No visible UI nodes found.")
                    CommandOutcome.Handled(txt, txt, lang)
                } else {
                    val spoken = msg(
                        lang,
                        "اسکرین پر ${nodes.size} عناصر موجود ہیں۔",
                        "Found ${nodes.size} UI elements on screen."
                    )
                    CommandOutcome.Handled(spoken, nodes.joinToString("\n"), lang)
                }
            }
            lower.contains("scroll down") -> {
                val ok = service.scrollScreen(forward = true)
                val txt = if (ok) msg(lang, "نیچے اسکرول کر دیا گیا ہے۔", "Scrolled down.") else msg(lang, "نیچے اسکرول نہیں ہو سکا۔", "Could not scroll down.")
                CommandOutcome.Handled(txt, txt, lang)
            }
            lower.contains("scroll up") -> {
                val ok = service.scrollScreen(forward = false)
                val txt = if (ok) msg(lang, "اوپر اسکرول کر دیا گیا ہے۔", "Scrolled up.") else msg(lang, "اوپر اسکرول نہیں ہو سکا۔", "Could not scroll up.")
                CommandOutcome.Handled(txt, txt, lang)
            }
            lower.startsWith("click ") || lower.startsWith("tap ") -> {
                val target = rawInput.replaceFirst(Regex("(?i)^(click|tap)\\s+"), "").trim()
                val ok = service.findAndClickByText(target)
                val txt = if (ok) {
                    msg(lang, "$target پر کلک کر دیا گیا ہے۔", "Clicked $target.")
                } else {
                    msg(lang, "اسکرین پر $target نہیں ملا۔", "Could not find $target on screen.")
                }
                CommandOutcome.Handled(txt, txt, lang)
            }
            lower.startsWith("type ") || lower.startsWith("reply ") || lower.startsWith("send message ") -> {
                val text = rawInput.replaceFirst(Regex("(?i)^(type|reply|send message)\\s+"), "").trim()
                service.inputTextStepByStep(null, text) { _, _ -> }
                val txt = msg(lang, "پیغام ٹائپ کیا جا رہا ہے۔", "Typing \"$text\" step-by-step.")
                CommandOutcome.Handled(txt, txt, lang)
            }
            else -> CommandOutcome.NeedsGeminiFallback(lang)
        }
    }
}
