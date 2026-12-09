package com.janiai.assistant.engine

import com.janiai.assistant.data.ApiKeyEntry
import com.janiai.assistant.data.AppSettingsStore
import com.janiai.assistant.voice.ReplyLanguage
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.io.OutputStreamWriter
import java.net.HttpURLConnection
import java.net.URL
import java.util.Locale
import java.util.concurrent.Executors

data class GeminiFallbackResult(
    val success: Boolean,
    val action: String,
    val target: String,
    val reply: String,
    val language: ReplyLanguage = ReplyLanguage.URDU,
    val failoverNotice: String? = null,
    val errorDetail: String? = null
)

class GeminiFallbackClient {

    private val executor = Executors.newSingleThreadExecutor()

    fun resolveAmbiguousCommand(
        settingsStore: AppSettingsStore,
        userCommand: String,
        userName: String,
        targetLanguage: ReplyLanguage,
        callback: (GeminiFallbackResult) -> Unit
    ) {
        val pool = settingsStore.getApiKeys()
        if (pool.isEmpty()) {
            val reply = when (targetLanguage) {
                ReplyLanguage.ENGLISH -> "Local rules did not match, and no Gemini API keys are saved in Settings."
                else -> "یہ کمانڈ مقامی اصولوں میں نہیں ملی، اور سیٹنگز میں کوئی جیمنائی اے پی آئی کی محفوظ نہیں ہے۔"
            }
            callback(
                GeminiFallbackResult(
                    success = false,
                    action = "NONE",
                    target = "",
                    reply = reply,
                    language = targetLanguage,
                    errorDetail = "No Gemini API keys saved"
                )
            )
            return
        }

        executor.execute {
            val activeIndex = settingsStore.getActiveKeyIndex()
            val indices = orderedKeyIndices(pool, activeIndex)
            val switchNotices = mutableListOf<String>()

            for (idx in indices) {
                val keyEntry = settingsStore.getApiKeys().getOrNull(idx) ?: continue
                settingsStore.setActiveKeyIndex(idx)

                val outcome = runHttpRequest(keyEntry.key, userCommand, userName, targetLanguage)
                if (outcome.success) {
                    settingsStore.markKeyStatus(keyEntry.id, ApiKeyEntry.STATUS_READY, "")
                    callback(
                        GeminiFallbackResult(
                            success = true,
                            action = outcome.action,
                            target = outcome.target,
                            reply = outcome.reply,
                            language = targetLanguage,
                            failoverNotice = switchNotices.joinToString(" | ").ifEmpty { null }
                        )
                    )
                    return@execute
                }

                val quotaHit = outcome.httpCode == 429 ||
                    outcome.errorText.lowercase(Locale.ROOT).contains("resource_exhausted") ||
                    outcome.errorText.lowercase(Locale.ROOT).contains("quota")
                val authOrKeyErr = outcome.httpCode in listOf(400, 401, 403)

                if (quotaHit || authOrKeyErr) {
                    val markStatus = if (quotaHit) ApiKeyEntry.STATUS_QUOTA_FULL else ApiKeyEntry.STATUS_ERROR
                    val shortTag = if (quotaHit) "Quota Full" else "Error ${outcome.httpCode}"
                    settingsStore.markKeyStatus(keyEntry.id, markStatus, outcome.errorText)

                    val nextReadyIdx = indices.firstOrNull { candidateIdx ->
                        candidateIdx != idx &&
                            settingsStore.getApiKeys().getOrNull(candidateIdx)?.status == ApiKeyEntry.STATUS_READY
                    }
                    if (nextReadyIdx != null) {
                        val nextEntry = settingsStore.getApiKeys()[nextReadyIdx]
                        switchNotices.add("${keyEntry.label} ($shortTag) -> switched to ${nextEntry.label}")
                        settingsStore.setActiveKeyIndex(nextReadyIdx)
                        continue
                    } else {
                        val allExhaustedMsg = if (targetLanguage == ReplyLanguage.ENGLISH) {
                            "All saved Gemini API keys reached quota limits or errors. Add or reset keys in Settings."
                        } else {
                            "تمام محفوظ جیمنائی اے پی آئی کیز کا کوٹہ ختم ہو چکا ہے۔ براہ کرم سیٹنگز میں نئی کی شامل کریں۔"
                        }
                        callback(
                            GeminiFallbackResult(
                                success = false,
                                action = "NONE",
                                target = "",
                                reply = allExhaustedMsg,
                                language = targetLanguage,
                                failoverNotice = switchNotices.joinToString(" | ").ifEmpty { "${keyEntry.label}: $shortTag" },
                                errorDetail = outcome.errorText
                            )
                        )
                        return@execute
                    }
                } else {
                    callback(
                        GeminiFallbackResult(
                            success = false,
                            action = "NONE",
                            target = "",
                            reply = outcome.reply,
                            language = targetLanguage,
                            errorDetail = outcome.errorText
                        )
                    )
                    return@execute
                }
            }

            callback(
                GeminiFallbackResult(
                    success = false,
                    action = "NONE",
                    target = "",
                    reply = "کوئی قابلِ استعمال جیمنائی کی موجود نہیں ہے۔",
                    language = targetLanguage,
                    errorDetail = "Pool exhausted"
                )
            )
        }
    }

    private fun orderedKeyIndices(pool: List<ApiKeyEntry>, activeIndex: Int): List<Int> {
        val ready = pool.indices.filter { pool[it].status == ApiKeyEntry.STATUS_READY }.toMutableList()
        if (ready.isEmpty()) {
            return pool.indices.sortedBy { (it - activeIndex + pool.size) % pool.size }
        }
        if (activeIndex in ready) {
            ready.remove(activeIndex)
            ready.add(0, activeIndex)
        }
        return ready
    }

    private class HttpCallOutcome(
        val success: Boolean,
        val httpCode: Int,
        val action: String,
        val target: String,
        val reply: String,
        val errorText: String
    )

    private fun runHttpRequest(
        apiKey: String,
        command: String,
        userName: String,
        targetLanguage: ReplyLanguage
    ): HttpCallOutcome {
        var conn: HttpURLConnection? = null
        return try {
            val url = URL(
                "https://generativelanguage.googleapis.com/v1beta/models/$MODEL_ID:generateContent?key=$apiKey"
            )
            conn = (url.openConnection() as HttpURLConnection).apply {
                requestMethod = "POST"
                connectTimeout = 10000
                readTimeout = 15000
                doOutput = true
                setRequestProperty("Content-Type", "application/json; charset=UTF-8")
            }

            val langRule = when (targetLanguage) {
                ReplyLanguage.URDU -> "Reply strictly in natural Urdu script (اردو)."
                ReplyLanguage.ENGLISH -> "Reply strictly in English."
                ReplyLanguage.HINDI -> "Reply strictly in Hindi (हिन्दी)."
                ReplyLanguage.CHINESE -> "Reply strictly in Simplified Chinese (简体中文)."
            }

            val instruction =
                "You are JANI AI v1.0, a Cyber Personal Assistant. Address user as ${userName.ifBlank { "صارف" }}. " +
                "$langRule " +
                "Respond with ONLY JSON keys: action, target, reply. " +
                "Actions: OPEN_SETTING (microphone|accessibility|overlay|notifications|storage|alarms), " +
                "TORCH_ON, TORCH_OFF, OPEN_APP (whatsapp|tiktok|youtube|browser|dummy_web), " +
                "OPEN_DEVICE_SETTING (wifi|bluetooth|internet|settings), NET_SEARCH, RUN_DIAGNOSTICS, LOCK_APP, ANSWER."

            val body = JSONObject().apply {
                put(
                    "contents",
                    JSONArray().put(
                        JSONObject().put(
                            "parts",
                            JSONArray().put(JSONObject().put("text", "$instruction\nCommand: $command"))
                        )
                    )
                )
                put(
                    "generationConfig",
                    JSONObject().apply {
                        put("temperature", 0.2)
                        put("maxOutputTokens", 240)
                        put("responseMimeType", "application/json")
                    }
                )
            }

            OutputStreamWriter(conn.outputStream, Charsets.UTF_8).use {
                it.write(body.toString())
                it.flush()
            }

            val code = conn.responseCode
            val stream = if (code in 200..299) conn.inputStream else conn.errorStream
            val raw = if (stream != null) {
                BufferedReader(InputStreamReader(stream, Charsets.UTF_8)).use { it.readText() }
            } else {
                ""
            }

            if (code !in 200..299) {
                HttpCallOutcome(false, code, "NONE", "", "Gemini HTTP $code error.", "HTTP $code: $raw")
            } else {
                val root = JSONObject(raw)
                val text = root.optJSONArray("candidates")
                    ?.optJSONObject(0)
                    ?.optJSONObject("content")
                    ?.optJSONArray("parts")
                    ?.optJSONObject(0)
                    ?.optString("text", "")
                    .orEmpty()
                    .trim()
                    .removePrefix("```json")
                    .removePrefix("```")
                    .removeSuffix("```")
                    .trim()
                val parsed = JSONObject(text)
                HttpCallOutcome(
                    success = true,
                    httpCode = code,
                    action = parsed.optString("action", "ANSWER"),
                    target = parsed.optString("target", ""),
                    reply = parsed.optString("reply", "مکمل ہو گیا۔"),
                    errorText = ""
                )
            }
        } catch (e: Exception) {
            HttpCallOutcome(
                false,
                0,
                "NONE",
                "",
                "نیٹ ورک خرابی کی وجہ سے جیمنائی تک رسائی نہیں ہو سکی۔",
                e.localizedMessage ?: "Exception"
            )
        } finally {
            conn?.disconnect()
        }
    }

    companion object {
        const val MODEL_ID = "gemini-3.5-flash-lite"
    }
}
