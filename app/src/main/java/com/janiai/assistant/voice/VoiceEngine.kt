package com.janiai.assistant.voice

import android.content.Context
import android.content.Intent
import android.media.AudioAttributes
import android.media.AudioManager
import android.media.audiofx.NoiseSuppressor
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.speech.RecognitionListener
import android.speech.RecognizerIntent
import android.speech.SpeechRecognizer
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.util.Locale

enum class ReplyLanguage(val code: String, val displayName: String) {
    URDU("ur", "Urdu"),
    ENGLISH("en", "English"),
    HINDI("hi", "Hindi"),
    CHINESE("zh", "Chinese")
}

data class WakeParseResult(
    val wakeMatched: Boolean,
    val strippedCommand: String,
    val onlyWakePhrase: Boolean
)

class VoiceEngine(
    private val context: Context,
    private val onErrorLog: (String) -> Unit
) : TextToSpeech.OnInitListener {

    private var tts: TextToSpeech? = createTtsSafe()
    private var ttsReady = false
    private var speechRecognizer: SpeechRecognizer? = null
    private val mainHandler = Handler(Looper.getMainLooper())

    private fun createTtsSafe(): TextToSpeech? {
        return try {
            TextToSpeech(context.applicationContext, this)
        } catch (t: Throwable) {
            onErrorLog("TTS unavailable: ${t.localizedMessage ?: t.javaClass.simpleName}")
            null
        }
    }

    var isUrduTtsAvailable: Boolean = false
        private set

    var onTtsStatusChanged: ((urduAvailable: Boolean) -> Unit)? = null

    /**
     * Strictly user-controlled mic state:
     * Starts false (OFF). Only changes when user explicitly taps MIC ON or MIC OFF.
     * Never auto-toggles or auto-resets.
     */
    var userMicLockedOn: Boolean = false
        private set

    private var isForegroundActive: Boolean = true
    private var isSpeaking: Boolean = false
    private var lastOnResult: ((String) -> Unit)? = null
    private var lastOnStatus: ((String) -> Unit)? = null
    private var lastOnRms: ((Float) -> Unit)? = null

    override fun onInit(status: Int) {
        if (status == TextToSpeech.SUCCESS) {
            try {
                tts?.setAudioAttributes(
                    AudioAttributes.Builder()
                        .setUsage(AudioAttributes.USAGE_ASSISTANCE_NAVIGATION_GUIDANCE)
                        .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
                        .build()
                )
                tts?.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
                    override fun onStart(utteranceId: String?) {
                        isSpeaking = true
                    }

                    override fun onDone(utteranceId: String?) {
                        isSpeaking = false
                        mainHandler.post { rearmRecognizerIfUserMicLockedOn(300L) }
                    }

                    @Deprecated("Deprecated in Java")
                    override fun onError(utteranceId: String?) {
                        isSpeaking = false
                        mainHandler.post { rearmRecognizerIfUserMicLockedOn(350L) }
                    }
                })

                isUrduTtsAvailable = checkAndSetUrduLocale()
                ttsReady = true
                mainHandler.post { onTtsStatusChanged?.invoke(isUrduTtsAvailable) }
            } catch (t: Throwable) {
                ttsReady = false
                isUrduTtsAvailable = false
                mainHandler.post {
                    onErrorLog("TTS init error: ${t.localizedMessage ?: "unknown"}")
                    onTtsStatusChanged?.invoke(false)
                }
            }
        } else {
            ttsReady = false
            isUrduTtsAvailable = false
            mainHandler.post {
                onErrorLog("TextToSpeech initialization failed (code $status)")
                onTtsStatusChanged?.invoke(false)
            }
        }
    }

    private fun checkAndSetUrduLocale(): Boolean {
        return try {
            val engine = tts ?: return false
            val urPk = Locale("ur", "PK")
            val resPk = engine.setLanguage(urPk)
            if (resPk != TextToSpeech.LANG_MISSING_DATA && resPk != TextToSpeech.LANG_NOT_SUPPORTED) {
                return true
            }
            val urBase = Locale("ur")
            val resBase = engine.setLanguage(urBase)
            resBase != TextToSpeech.LANG_MISSING_DATA && resBase != TextToSpeech.LANG_NOT_SUPPORTED
        } catch (_: Throwable) {
            false
        }
    }

    fun refreshUrduTtsAvailability(): Boolean {
        if (!ttsReady) return false
        isUrduTtsAvailable = checkAndSetUrduLocale()
        onTtsStatusChanged?.invoke(isUrduTtsAvailable)
        return isUrduTtsAvailable
    }

    fun buildTtsSettingsIntent(): Intent {
        return Intent("com.android.settings.TTS_SETTINGS")
    }

    fun isNoiseSuppressionSupported(): Boolean {
        return try {
            NoiseSuppressor.isAvailable()
        } catch (_: Exception) {
            false
        }
    }

    fun speak(message: String, language: ReplyLanguage = ReplyLanguage.URDU) {
        if (!ttsReady || message.isBlank()) return
        val engine = tts ?: return

        try {
            when (language) {
                ReplyLanguage.URDU -> {
                    if (!checkAndSetUrduLocale()) {
                        isUrduTtsAvailable = false
                        mainHandler.post { onTtsStatusChanged?.invoke(false) }
                        return
                    }
                }
                ReplyLanguage.ENGLISH -> engine.setLanguage(Locale.US)
                ReplyLanguage.HINDI -> engine.setLanguage(Locale("hi", "IN"))
                ReplyLanguage.CHINESE -> engine.setLanguage(Locale.SIMPLIFIED_CHINESE)
            }

            isSpeaking = true
            engine.speak(message, TextToSpeech.QUEUE_FLUSH, null, "jani_tts_${System.currentTimeMillis()}")
        } catch (t: Throwable) {
            isSpeaking = false
            onErrorLog("TTS speak error: ${t.localizedMessage ?: "failed"}")
        }
    }

    fun onHostForegroundChanged(foreground: Boolean) {
        isForegroundActive = foreground
        if (!foreground) {
            stopRecognizerOnly()
        } else if (userMicLockedOn && !isSpeaking) {
            // Only resume recognizer if the user explicitly kept MIC locked ON
            rearmRecognizerIfUserMicLockedOn(250L)
        }
    }

    fun turnMicOn(
        onResult: (String) -> Unit,
        onStatus: (String) -> Unit,
        onRms: (Float) -> Unit
    ) {
        lastOnResult = onResult
        lastOnStatus = onStatus
        lastOnRms = onRms

        if (!SpeechRecognizer.isRecognitionAvailable(context)) {
            val msg = "SpeechRecognizer دستیاب نہیں ہے۔"
            onErrorLog("SpeechRecognizer unavailable")
            userMicLockedOn = false
            onStatus(msg)
            return
        }

        userMicLockedOn = true
        beginRecognitionSession()
    }

    fun turnMicOff() {
        userMicLockedOn = false
        mainHandler.removeCallbacksAndMessages(null)
        stopRecognizerOnly()
        lastOnRms?.invoke(0f)
        lastOnStatus?.invoke("Standby (MIC OFF · Wake: Jani baat suno)")
    }

    private fun beginRecognitionSession() {
        if (!userMicLockedOn || !isForegroundActive || isSpeaking) return
        val onResult = lastOnResult ?: return
        val onStatus = lastOnStatus ?: return
        val onRms = lastOnRms ?: return

        val audioManager = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager
        try {
            audioManager?.mode = AudioManager.MODE_IN_COMMUNICATION
        } catch (_: Exception) {
        }

        stopRecognizerOnly()
        speechRecognizer = SpeechRecognizer.createSpeechRecognizer(context).apply {
            setRecognitionListener(object : RecognitionListener {
                override fun onReadyForSpeech(params: Bundle?) {
                    onStatus("MIC ON · Wake: Jani baat suno")
                }

                override fun onBeginningOfSpeech() {}

                override fun onRmsChanged(rmsdB: Float) {
                    onRms(rmsdB)
                }

                override fun onBufferReceived(buffer: ByteArray?) {}
                override fun onEndOfSpeech() {
                    onRms(0f)
                }

                override fun onPartialResults(partialResults: Bundle?) {}
                override fun onEvent(eventType: Int, params: Bundle?) {}

                override fun onError(error: Int) {
                    resetAudioMode(audioManager)
                    onRms(0f)
                    if (error == SpeechRecognizer.ERROR_INSUFFICIENT_PERMISSIONS) {
                        // System permission revoked externally -> cannot keep mic active
                        userMicLockedOn = false
                        onErrorLog("Microphone permission revoked")
                        onStatus("MIC OFF · Permission missing")
                        return
                    }
                    // Keep user's locked ON state without resetting! Rearm recognition loop quietly.
                    if (userMicLockedOn && isForegroundActive && !isSpeaking) {
                        val delay = if (error == SpeechRecognizer.ERROR_RECOGNIZER_BUSY) 700L else 320L
                        rearmRecognizerIfUserMicLockedOn(delay)
                    }
                }

                override fun onResults(results: Bundle?) {
                    resetAudioMode(audioManager)
                    onRms(0f)
                    val matches = results?.getStringArrayList(SpeechRecognizer.RESULTS_RECOGNITION)
                    val best = matches?.firstOrNull()?.trim().orEmpty()
                    if (best.isNotEmpty()) {
                        onResult(best)
                    }
                    if (userMicLockedOn && isForegroundActive && !isSpeaking) {
                        rearmRecognizerIfUserMicLockedOn(320L)
                    }
                }
            })
        }

        val intent = Intent(RecognizerIntent.ACTION_RECOGNIZE_SPEECH).apply {
            putExtra(RecognizerIntent.EXTRA_LANGUAGE_MODEL, RecognizerIntent.LANGUAGE_MODEL_FREE_FORM)
            putExtra(RecognizerIntent.EXTRA_LANGUAGE, "ur-PK")
            putExtra(RecognizerIntent.EXTRA_MAX_RESULTS, 3)
        }
        speechRecognizer?.startListening(intent)
    }

    private fun rearmRecognizerIfUserMicLockedOn(delayMs: Long) {
        if (!userMicLockedOn || !isForegroundActive || isSpeaking) return
        mainHandler.removeCallbacksAndMessages(null)
        mainHandler.postDelayed({
            if (userMicLockedOn && isForegroundActive && !isSpeaking) {
                beginRecognitionSession()
            }
        }, delayMs)
    }

    private fun stopRecognizerOnly() {
        try {
            speechRecognizer?.stopListening()
            speechRecognizer?.destroy()
        } catch (_: Exception) {
        }
        speechRecognizer = null
    }

    fun release() {
        turnMicOff()
        try {
            tts?.stop()
            tts?.shutdown()
        } catch (_: Exception) {
        }
        tts = null
    }

    private fun resetAudioMode(audioManager: AudioManager?) {
        try {
            audioManager?.mode = AudioManager.MODE_NORMAL
        } catch (_: Exception) {
        }
    }

    companion object {
        private val WAKE_PHRASES = listOf(
            "jani baat suno",
            "jani suno meri baat",
            "جانی بات سنو",
            "جانی سنو میری بات",
            "jani",
            "جانی"
        )

        fun parseWakePhrase(rawSpoken: String): WakeParseResult {
            val cleaned = rawSpoken.trim()
            val lower = cleaned.lowercase(Locale.ROOT)
                .replace(Regex("[.,!?،؟]"), " ")
                .replace(Regex("\\s+"), " ")
                .trim()

            for (phrase in WAKE_PHRASES) {
                if (lower == phrase) {
                    return WakeParseResult(wakeMatched = true, strippedCommand = "", onlyWakePhrase = true)
                }
                if (lower.startsWith("$phrase ")) {
                    val cmd = lower.removePrefix(phrase).trim()
                    return WakeParseResult(wakeMatched = true, strippedCommand = cmd, onlyWakePhrase = cmd.isEmpty())
                }
                val idx = lower.indexOf(" $phrase ")
                if (idx >= 0) {
                    val after = lower.substring(idx + phrase.length + 2).trim()
                    return WakeParseResult(wakeMatched = true, strippedCommand = after, onlyWakePhrase = after.isEmpty())
                }
                if (lower.endsWith(" $phrase")) {
                    return WakeParseResult(wakeMatched = true, strippedCommand = "", onlyWakePhrase = true)
                }
            }
            return WakeParseResult(wakeMatched = false, strippedCommand = "", onlyWakePhrase = false)
        }

        fun detectRequestedLanguage(input: String, currentDefault: ReplyLanguage): Pair<ReplyLanguage, Boolean> {
            val lower = input.lowercase(Locale.ROOT)
            return when {
                lower.contains("انگلش میں") || lower.contains("english mein") ||
                    lower.contains("in english") || lower.contains("answer in english") ||
                    lower.contains("speak english") -> Pair(ReplyLanguage.ENGLISH, true)

                lower.contains("اردو میں") || lower.contains("urdu mein") ||
                    lower.contains("in urdu") || lower.contains("answer in urdu") ||
                    lower.contains("speak urdu") -> Pair(ReplyLanguage.URDU, true)

                lower.contains("ہندی میں") || lower.contains("hindi mein") ||
                    lower.contains("in hindi") || lower.contains("answer in hindi") ||
                    lower.contains("speak hindi") -> Pair(ReplyLanguage.HINDI, true)

                lower.contains("چائنیز میں") || lower.contains("chinese mein") ||
                    lower.contains("in chinese") || lower.contains("answer in chinese") ||
                    lower.contains("speak chinese") -> Pair(ReplyLanguage.CHINESE, true)

                // Script detection for explicit Hindi/Chinese input
                input.any { it in '\u0900'..'\u097F' } -> Pair(ReplyLanguage.HINDI, false)
                input.any { it in '\u4E00'..'\u9FFF' } -> Pair(ReplyLanguage.CHINESE, false)

                // Explicit conversational English questions (not short system keywords)
                isExplicitEnglishQuestion(lower) -> Pair(ReplyLanguage.ENGLISH, false)

                else -> Pair(currentDefault, false)
            }
        }

        private fun isExplicitEnglishQuestion(lower: String): Boolean {
            val starters = listOf(
                "what is ", "who is ", "how to ", "how do ", "why is ", "why do ",
                "explain ", "tell me ", "can you ", "please answer ", "write a ", "define "
            )
            return starters.any { lower.startsWith(it) }
        }
    }
}
