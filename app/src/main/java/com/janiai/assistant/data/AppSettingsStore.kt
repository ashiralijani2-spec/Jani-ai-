package com.janiai.assistant.data

import android.Manifest
import android.app.AlarmManager
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.net.Uri
import android.os.Build
import android.provider.Settings
import android.text.TextUtils
import androidx.core.app.NotificationManagerCompat
import androidx.core.content.ContextCompat
import com.janiai.assistant.service.JaniAccessibilityService
import org.json.JSONArray
import org.json.JSONObject
import java.util.UUID

enum class FeatureToggle(
    val prefKey: String,
    val displayName: String,
    val description: String
) {
    MICROPHONE(
        "toggle_microphone",
        "Microphone (Voice Input)",
        "Requires real Android RECORD_AUDIO permission. Never auto-toggles."
    ),
    ACCESSIBILITY(
        "toggle_accessibility",
        "Accessibility Auto-Clicker",
        "Requires real Android Accessibility Service enabled in System Settings."
    ),
    OVERLAY(
        "toggle_overlay",
        "Overlay / Draw Over Apps",
        "Requires real Android SYSTEM_ALERT_WINDOW permission."
    ),
    NOTIFICATIONS(
        "toggle_notifications",
        "Notifications",
        "Requires real Android app notification permission enabled."
    ),
    STORAGE(
        "toggle_storage",
        "Storage & Media",
        "Requires real Android Storage / Media permission granted."
    ),
    ALARMS(
        "toggle_alarms",
        "Alarms & Reminders",
        "Requires exact alarm capability in Android System Settings."
    )
}

data class LocalNote(
    val id: Long,
    val text: String,
    val createdAt: Long
)

data class ApiKeyEntry(
    val id: String,
    val label: String,
    val key: String,
    val status: String = STATUS_READY,
    val lastError: String = ""
) {
    companion object {
        const val STATUS_READY = "READY"
        const val STATUS_QUOTA_FULL = "QUOTA_FULL"
        const val STATUS_ERROR = "ERROR"
    }
}

class AppSettingsStore(private val context: Context) {

    private val prefs = context.getSharedPreferences("jani_ai_settings", Context.MODE_PRIVATE)

    fun isSystemPermissionGranted(toggle: FeatureToggle): Boolean {
        return when (toggle) {
            FeatureToggle.MICROPHONE -> {
                ContextCompat.checkSelfPermission(
                    context,
                    Manifest.permission.RECORD_AUDIO
                ) == PackageManager.PERMISSION_GRANTED
            }
            FeatureToggle.ACCESSIBILITY -> isAccessibilityServiceEnabled()
            FeatureToggle.OVERLAY -> Settings.canDrawOverlays(context)
            FeatureToggle.NOTIFICATIONS -> {
                val enabled = NotificationManagerCompat.from(context).areNotificationsEnabled()
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    enabled && ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.POST_NOTIFICATIONS
                    ) == PackageManager.PERMISSION_GRANTED
                } else {
                    enabled
                }
            }
            FeatureToggle.STORAGE -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.READ_MEDIA_IMAGES
                    ) == PackageManager.PERMISSION_GRANTED
                } else {
                    ContextCompat.checkSelfPermission(
                        context,
                        Manifest.permission.READ_EXTERNAL_STORAGE
                    ) == PackageManager.PERMISSION_GRANTED
                }
            }
            FeatureToggle.ALARMS -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    val alarmManager = context.getSystemService(Context.ALARM_SERVICE) as? AlarmManager
                    alarmManager?.canScheduleExactAlarms() ?: false
                } else {
                    prefs.getBoolean(toggle.prefKey, false)
                }
            }
        }
    }

    /**
     * Real Android system permission state only (never a fake frontend flag).
     */
    fun isEffectivelyEnabled(toggle: FeatureToggle): Boolean {
        return isSystemPermissionGranted(toggle)
    }

    fun setLegacyAlarmsOptIn(enabled: Boolean) {
        prefs.edit().putBoolean(FeatureToggle.ALARMS.prefKey, enabled).apply()
    }

    fun activeToggleCount(): Int {
        return FeatureToggle.values().count { isEffectivelyEnabled(it) }
    }

    fun isAccessibilityServiceEnabled(): Boolean {
        val expectedComponent = ComponentName(context, JaniAccessibilityService::class.java)
        val enabledServices = Settings.Secure.getString(
            context.contentResolver,
            Settings.Secure.ENABLED_ACCESSIBILITY_SERVICES
        ) ?: return false

        val splitter = TextUtils.SimpleStringSplitter(':')
        splitter.setString(enabledServices)
        while (splitter.hasNext()) {
            val componentStr = splitter.next()
            val enabledComponent = ComponentName.unflattenFromString(componentStr)
            if (enabledComponent != null && enabledComponent == expectedComponent) {
                return true
            }
        }
        return false
    }

    fun buildDeepLinkIntent(toggle: FeatureToggle): Intent {
        val packageUri = Uri.parse("package:${context.packageName}")
        return when (toggle) {
            FeatureToggle.ACCESSIBILITY -> Intent(Settings.ACTION_ACCESSIBILITY_SETTINGS)
            FeatureToggle.OVERLAY -> Intent(Settings.ACTION_MANAGE_OVERLAY_PERMISSION, packageUri)
            FeatureToggle.NOTIFICATIONS -> {
                Intent(Settings.ACTION_APP_NOTIFICATION_SETTINGS).apply {
                    putExtra(Settings.EXTRA_APP_PACKAGE, context.packageName)
                }
            }
            FeatureToggle.ALARMS -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    Intent(Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM, packageUri)
                } else {
                    Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
                }
            }
            FeatureToggle.MICROPHONE, FeatureToggle.STORAGE -> {
                Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, packageUri)
            }
        }
    }

    fun isSoundEffectsEnabled(): Boolean = prefs.getBoolean("sound_effects_enabled", true)
    fun setSoundEffectsEnabled(enabled: Boolean) {
        prefs.edit().putBoolean("sound_effects_enabled", enabled).apply()
    }

    fun isWakeGateEnabled(): Boolean = prefs.getBoolean("wake_gate_enabled", true)
    fun setWakeGateEnabled(enabled: Boolean) {
        prefs.edit().putBoolean("wake_gate_enabled", enabled).apply()
    }

    fun getWeatherCity(): String = prefs.getString("weather_city", "Karachi") ?: "Karachi"
    fun setWeatherCity(city: String) {
        prefs.edit().putString("weather_city", city.trim().ifEmpty { "Karachi" }).apply()
    }

    fun getApiKeys(): List<ApiKeyEntry> {
        val raw = prefs.getString("gemini_api_pool_json", null)
        if (raw == null) {
            val legacy = prefs.getString("gemini_api_key", "")?.trim().orEmpty()
            if (legacy.isNotEmpty()) {
                val migrated = listOf(
                    ApiKeyEntry(
                        id = UUID.randomUUID().toString(),
                        label = "Primary Key #1",
                        key = legacy
                    )
                )
                saveApiKeys(migrated)
                return migrated
            }
            return emptyList()
        }

        val result = mutableListOf<ApiKeyEntry>()
        try {
            val arr = JSONArray(raw)
            for (i in 0 until arr.length()) {
                val obj = arr.getJSONObject(i)
                val keyStr = obj.optString("key", "").trim()
                if (keyStr.isNotEmpty()) {
                    result.add(
                        ApiKeyEntry(
                            id = obj.optString("id", UUID.randomUUID().toString()),
                            label = obj.optString("label", "Key #${i + 1}"),
                            key = keyStr,
                            status = obj.optString("status", ApiKeyEntry.STATUS_READY),
                            lastError = obj.optString("lastError", "")
                        )
                    )
                }
            }
        } catch (_: Exception) {
        }
        return result
    }

    private fun saveApiKeys(list: List<ApiKeyEntry>) {
        val arr = JSONArray()
        list.forEach { entry ->
            arr.put(
                JSONObject().apply {
                    put("id", entry.id)
                    put("label", entry.label)
                    put("key", entry.key)
                    put("status", entry.status)
                    put("lastError", entry.lastError)
                }
            )
        }
        prefs.edit().putString("gemini_api_pool_json", arr.toString()).apply()
    }

    fun getActiveKeyIndex(): Int {
        val keys = getApiKeys()
        if (keys.isEmpty()) return 0
        val idx = prefs.getInt("gemini_active_key_index", 0)
        return idx.coerceIn(0, keys.lastIndex)
    }

    fun setActiveKeyIndex(index: Int) {
        val keys = getApiKeys()
        val safe = if (keys.isEmpty()) 0 else index.coerceIn(0, keys.lastIndex)
        prefs.edit().putInt("gemini_active_key_index", safe).apply()
    }

    fun addApiKey(label: String, key: String) {
        val trimmed = key.trim()
        if (trimmed.isEmpty()) return
        val list = getApiKeys().toMutableList()
        val cleanLabel = label.trim().ifEmpty { "Key #${list.size + 1}" }
        list.add(
            ApiKeyEntry(
                id = UUID.randomUUID().toString(),
                label = cleanLabel,
                key = trimmed,
                status = ApiKeyEntry.STATUS_READY
            )
        )
        saveApiKeys(list)
    }

    fun removeApiKey(id: String) {
        val list = getApiKeys().filterNot { it.id == id }
        saveApiKeys(list)
        setActiveKeyIndex(getActiveKeyIndex())
    }

    fun moveApiKey(index: Int, delta: Int) {
        val list = getApiKeys().toMutableList()
        val target = index + delta
        if (index !in list.indices || target !in list.indices) return
        val item = list.removeAt(index)
        list.add(target, item)
        saveApiKeys(list)
        if (getActiveKeyIndex() == index) {
            setActiveKeyIndex(target)
        } else if (getActiveKeyIndex() == target) {
            setActiveKeyIndex(index)
        }
    }

    fun markKeyStatus(id: String, status: String, errorMsg: String) {
        val list = getApiKeys().map { entry ->
            if (entry.id == id) {
                entry.copy(status = status, lastError = errorMsg)
            } else {
                entry
            }
        }
        saveApiKeys(list)
    }

    fun resetAllKeyStatuses() {
        val list = getApiKeys().map { it.copy(status = ApiKeyEntry.STATUS_READY, lastError = "") }
        saveApiKeys(list)
    }

    fun getActiveApiKeyEntry(): ApiKeyEntry? {
        val keys = getApiKeys()
        if (keys.isEmpty()) return null
        return keys[getActiveKeyIndex()]
    }

    fun hasGeminiApiKey(): Boolean = getApiKeys().isNotEmpty()

    fun saveNote(text: String) {
        val notes = getNotes().toMutableList()
        notes.add(0, LocalNote(System.currentTimeMillis(), text.trim(), System.currentTimeMillis()))
        val array = JSONArray()
        notes.take(50).forEach { note ->
            val obj = JSONObject()
            obj.put("id", note.id)
            obj.put("text", note.text)
            obj.put("createdAt", note.createdAt)
            array.put(obj)
        }
        prefs.edit().putString("local_notes_json", array.toString()).apply()
    }

    fun getNotes(): List<LocalNote> {
        val raw = prefs.getString("local_notes_json", "[]") ?: "[]"
        val list = mutableListOf<LocalNote>()
        try {
            val array = JSONArray(raw)
            for (i in 0 until array.length()) {
                val obj = array.getJSONObject(i)
                list.add(
                    LocalNote(
                        id = obj.optLong("id", i.toLong()),
                        text = obj.optString("text", ""),
                        createdAt = obj.optLong("createdAt", 0L)
                    )
                )
            }
        } catch (_: Exception) {
        }
        return list
    }

    fun saveAlarmSummary(summary: String) {
        val current = getAlarmSummaries().toMutableList()
        current.add(0, summary)
        val array = JSONArray()
        current.take(20).forEach { array.put(it) }
        prefs.edit().putString("local_alarms_json", array.toString()).apply()
    }

    fun getAlarmSummaries(): List<String> {
        val raw = prefs.getString("local_alarms_json", "[]") ?: "[]"
        val list = mutableListOf<String>()
        try {
            val array = JSONArray(raw)
            for (i in 0 until array.length()) {
                list.add(array.optString(i, ""))
            }
        } catch (_: Exception) {
        }
        return list
    }
}
