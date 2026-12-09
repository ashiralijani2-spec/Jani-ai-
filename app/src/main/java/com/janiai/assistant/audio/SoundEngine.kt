package com.janiai.assistant.audio

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioManager
import android.media.AudioTrack
import com.janiai.assistant.data.AppSettingsStore
import java.util.concurrent.Executors
import kotlin.math.PI
import kotlin.math.sin

class SoundEngine(
    private val context: Context,
    private val settingsStore: AppSettingsStore
) {
    private val audioExecutor = Executors.newSingleThreadExecutor()
    private val sampleRate = 22050

    private fun canPlay(): Boolean {
        if (!settingsStore.isSoundEffectsEnabled()) return false
        val am = context.getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return true
        return am.ringerMode != AudioManager.RINGER_MODE_SILENT
    }

    fun playWakeChime() {
        playToneSequence(
            listOf(
                ToneStep(520.0, 780.0, 85, 0.45),
                ToneStep(980.0, 1280.0, 110, 0.50)
            )
        )
    }

    fun playClickTick() {
        playToneSequence(
            listOf(
                ToneStep(1320.0, 680.0, 28, 0.35)
            )
        )
    }

    fun playScanSweep() {
        playToneSequence(
            listOf(
                ToneStep(340.0, 1480.0, 180, 0.38),
                ToneStep(1480.0, 640.0, 90, 0.28)
            )
        )
    }

    fun playCommandConfirm() {
        playToneSequence(
            listOf(
                ToneStep(660.0, 660.0, 55, 0.38),
                ToneStep(990.0, 1180.0, 95, 0.44)
            )
        )
    }

    fun playAlertTone() {
        playToneSequence(
            listOf(
                ToneStep(420.0, 280.0, 95, 0.48),
                ToneStep(420.0, 240.0, 120, 0.48)
            )
        )
    }

    private data class ToneStep(
        val startFreq: Double,
        val endFreq: Double,
        val durationMs: Int,
        val volume: Double
    )

    private fun playToneSequence(steps: List<ToneStep>) {
        if (!canPlay()) return
        audioExecutor.execute {
            try {
                val totalSamples = steps.sumOf { (sampleRate * it.durationMs) / 1000 }
                if (totalSamples <= 0) return@execute
                val buffer = ShortArray(totalSamples)
                var offset = 0
                var phase = 0.0

                for (step in steps) {
                    val count = (sampleRate * step.durationMs) / 1000
                    for (i in 0 until count) {
                        val progress = i.toDouble() / count.coerceAtLeast(1)
                        val freq = step.startFreq + (step.endFreq - step.startFreq) * progress
                        val envelope = when {
                            i < count * 0.12 -> i / (count * 0.12)
                            i > count * 0.72 -> 1.0 - (i - count * 0.72) / (count * 0.28)
                            else -> 1.0
                        }.coerceIn(0.0, 1.0)

                        phase += 2.0 * PI * freq / sampleRate
                        // Rich harmonic blend for punchy sci-fi hacker texture
                        val wave = 0.75 * sin(phase) + 0.25 * sin(phase * 2.0)
                        val sample = (wave * envelope * step.volume * Short.MAX_VALUE).toInt()
                        buffer[offset + i] = sample.coerceIn(Short.MIN_VALUE.toInt(), Short.MAX_VALUE.toInt()).toShort()
                    }
                    offset += count
                }

                val track = AudioTrack.Builder()
                    .setAudioAttributes(
                        AudioAttributes.Builder()
                            .setUsage(AudioAttributes.USAGE_ASSISTANCE_SONIFICATION)
                            .setContentType(AudioAttributes.CONTENT_TYPE_SONIFICATION)
                            .build()
                    )
                    .setAudioFormat(
                        AudioFormat.Builder()
                            .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
                            .setSampleRate(sampleRate)
                            .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
                            .build()
                    )
                    .setBufferSizeInBytes(buffer.size * 2)
                    .setTransferMode(AudioTrack.MODE_STATIC)
                    .build()

                if (track.state == AudioTrack.STATE_INITIALIZED) {
                    track.write(buffer, 0, buffer.size)
                    track.play()
                    val sleepMs = steps.sumOf { it.durationMs }.toLong() + 40L
                    Thread.sleep(sleepMs)
                    track.stop()
                }
                track.release()
            } catch (_: Throwable) {
            }
        }
    }

    fun release() {
        audioExecutor.shutdownNow()
    }
}
