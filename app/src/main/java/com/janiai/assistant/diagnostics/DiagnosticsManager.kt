package com.janiai.assistant.diagnostics

import android.content.Context
import com.janiai.assistant.data.ApiKeyEntry
import com.janiai.assistant.data.AppSettingsStore
import com.janiai.assistant.data.FeatureToggle
import com.janiai.assistant.data.ProfileManager
import com.janiai.assistant.service.JaniAccessibilityService
import org.json.JSONArray
import org.json.JSONObject
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

data class ModuleStatus(
    val fileName: String,
    val title: String,
    val isActive: Boolean,
    val note: String
)

class DiagnosticsManager(
    context: Context,
    private val settingsStore: AppSettingsStore,
    private val profileManager: ProfileManager
) {
    private val prefs = context.getSharedPreferences("jani_ai_diagnostics", Context.MODE_PRIVATE)
    private val timeFormat = SimpleDateFormat("HH:mm:ss", Locale.US)

    fun logFault(component: String, detail: String) {
        val existing = loadFaultObjects().toMutableList()
        val obj = JSONObject().apply {
            put("time", timeFormat.format(Date()))
            put("component", component)
            put("detail", detail)
        }
        existing.add(0, obj)
        val array = JSONArray()
        existing.take(20).forEach { array.put(it) }
        prefs.edit().putString("faults_log", array.toString()).apply()
    }

    fun clearFaults() {
        prefs.edit().putString("faults_log", "[]").apply()
    }

    private fun loadFaultObjects(): List<JSONObject> {
        val raw = prefs.getString("faults_log", "[]") ?: "[]"
        val out = mutableListOf<JSONObject>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                out.add(arr.getJSONObject(i))
            }
        } catch (_: Exception) {
        }
        return out
    }

    fun getRecentFaultLines(): List<String> {
        return loadFaultObjects().map {
            "${it.optString("time")} - ${it.optString("component")}: ${it.optString("detail")}"
        }
    }

    fun getModules(): List<ModuleStatus> {
        val mic = settingsStore.isEffectivelyEnabled(FeatureToggle.MICROPHONE)
        val acc = settingsStore.isEffectivelyEnabled(FeatureToggle.ACCESSIBILITY) &&
            JaniAccessibilityService.instance != null
        val alarms = settingsStore.isEffectivelyEnabled(FeatureToggle.ALARMS)
        val profileOk = profileManager.isProfileConfigured()
        val keys = settingsStore.getApiKeys()
        val readyKeys = keys.count { it.status == ApiKeyEntry.STATUS_READY }

        return listOf(
            ModuleStatus("MainActivity.kt", "Live Cyber HUD Dashboard", true, "Portrait & Landscape Adaptive"),
            ModuleStatus("SettingsActivity.kt", "Deep-Link Permissions & Key Pool", true, "${settingsStore.activeToggleCount()}/6 toggles ON"),
            ModuleStatus("ProfileManager.kt", "Local Profile & Voice Password", profileOk, if (profileOk) "User: ${profileManager.getProfile().name}" else "Not configured"),
            ModuleStatus("LocalCommandRouter.kt", "Deterministic Local Rules (0 API)", true, "Active"),
            ModuleStatus("VoiceEngine.kt", "Persistent Mic & Wake Gate", mic, if (mic) "Wake: Jani baat suno" else "Mic OFF"),
            ModuleStatus("SoundEngine.kt", "Synthesized Hacker Audio", settingsStore.isSoundEffectsEnabled(), if (settingsStore.isSoundEffectsEnabled()) "AudioTrack ON" else "Muted"),
            ModuleStatus("LiveSystemTelemetry.kt", "System Metrics, Weather & Search", true, "Zero Gemini API calls"),
            ModuleStatus("JaniAccessibilityService.kt", "Step-by-Step UI Clicker", acc, if (acc) "Bound" else "Service OFF"),
            ModuleStatus("GeminiFallbackClient.kt", "gemini-3.5-flash-lite Pool", keys.isNotEmpty(), "$readyKeys/${keys.size} keys ready"),
            ModuleStatus("DummyWebActivity.kt", "Safe Test Sandbox", true, "Ready"),
            ModuleStatus("AlarmReceiver.kt", "Local Alarms", alarms, if (alarms) "Enabled" else "Alarms OFF")
        )
    }

    fun buildSpokenSummary(): String {
        val disabled = FeatureToggle.values().filter { !settingsStore.isEffectivelyEnabled(it) }
        val faults = getRecentFaultLines()
        val keys = settingsStore.getApiKeys()
        val readyKeys = keys.count { it.status == ApiKeyEntry.STATUS_READY }
        val keyMsg = if (keys.isEmpty()) "No Gemini keys saved." else "$readyKeys of ${keys.size} Gemini keys ready."
        val toggleMsg = if (disabled.isEmpty()) {
            "All six permission toggles are active."
        } else {
            "${disabled.size} toggles are off: ${disabled.joinToString(", ") { it.displayName }}."
        }
        val faultMsg = if (faults.isEmpty()) {
            "Zero recent faults."
        } else {
            "Latest fault: ${faults.first()}"
        }
        return "Cyber HUD diagnostics complete. $toggleMsg $keyMsg $faultMsg"
    }

    fun buildFullReport(): String {
        val keys = settingsStore.getApiKeys()
        val activeEntry = settingsStore.getActiveApiKeyEntry()
        val sb = StringBuilder()
        sb.appendLine("JANI AI v1.0 CYBER HUD DIAGNOSTICS (0 API CALLS)")
        sb.appendLine("Active Toggles: ${settingsStore.activeToggleCount()} of ${FeatureToggle.values().size}")
        sb.appendLine("Sound Engine: ${if (settingsStore.isSoundEffectsEnabled()) "ON (Synthesized)" else "OFF"}")
        sb.appendLine("Mic Control: Manual Lock (OFF by default) · Wake Gate: ${if (settingsStore.isWakeGateEnabled()) "Jani baat suno" else "Open"}")
        sb.appendLine("Gemini Key Pool: ${keys.size} saved · Active: ${activeEntry?.label ?: "None"}")
        sb.appendLine("Lock State: ${if (profileManager.isLocked()) "Locked" else "Unlocked"}")
        sb.appendLine()
        sb.appendLine("MODULE INVENTORY:")
        getModules().forEach {
            val tag = if (it.isActive) "ON" else "OFF"
            sb.appendLine("[$tag] ${it.fileName} - ${it.title} (${it.note})")
        }
        sb.appendLine()
        sb.appendLine("RECENT FAULTS:")
        val faults = getRecentFaultLines()
        if (faults.isEmpty()) {
            sb.appendLine("None recorded.")
        } else {
            faults.forEach { sb.appendLine(it) }
        }
        return sb.toString()
    }
}
