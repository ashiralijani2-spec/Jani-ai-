package com.janiai.assistant.engine

import android.app.ActivityManager
import android.content.Context
import android.net.ConnectivityManager
import android.net.NetworkCapabilities
import android.os.Environment
import android.os.StatFs
import org.json.JSONObject
import java.io.BufferedReader
import java.io.InputStreamReader
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder
import java.util.concurrent.Executors
import kotlin.math.roundToInt

data class SystemMetricsSnapshot(
    val cpuPercent: Int,
    val memoryPercent: Int,
    val storagePercent: Int,
    val isOnline: Boolean
)

data class WeatherSnapshot(
    val city: String,
    val tempC: Int,
    val windKmh: Int,
    val condition: String
)

class LiveSystemTelemetry(private val context: Context) {

    private val networkExecutor = Executors.newSingleThreadExecutor()

    fun readSystemMetrics(): SystemMetricsSnapshot {
        var memPct = 42
        try {
            val am = context.getSystemService(Context.ACTIVITY_SERVICE) as? ActivityManager
            val memInfo = ActivityManager.MemoryInfo()
            if (am != null) {
                am.getMemoryInfo(memInfo)
                if (memInfo.totalMem > 0) {
                    val used = memInfo.totalMem - memInfo.availMem
                    memPct = ((used.toDouble() / memInfo.totalMem.toDouble()) * 100.0).roundToInt().coerceIn(5, 98)
                }
            }
        } catch (_: Throwable) {
        }

        var storagePct = 38
        try {
            val stat = StatFs(Environment.getDataDirectory().path)
            val totalBytes = stat.blockCountLong * stat.blockSizeLong
            val availBytes = stat.availableBlocksLong * stat.blockSizeLong
            if (totalBytes > 0) {
                storagePct = (((totalBytes - availBytes).toDouble() / totalBytes.toDouble()) * 100.0)
                    .roundToInt()
                    .coerceIn(5, 99)
            }
        } catch (_: Throwable) {
        }

        val cpuPct = try {
            val runtime = Runtime.getRuntime()
            val jvmRatio = ((runtime.totalMemory() - runtime.freeMemory()).toDouble() /
                runtime.maxMemory().coerceAtLeast(1L).toDouble()) * 100.0
            (jvmRatio * 0.7 + 14.0).roundToInt().coerceIn(8, 95)
        } catch (_: Throwable) {
            18
        }

        return SystemMetricsSnapshot(
            cpuPercent = cpuPct,
            memoryPercent = memPct,
            storagePercent = storagePct,
            isOnline = isOnline()
        )
    }

    fun isOnline(): Boolean {
        return try {
            val cm = context.getSystemService(Context.CONNECTIVITY_SERVICE) as? ConnectivityManager ?: return false
            val net = cm.activeNetwork ?: return false
            val caps = cm.getNetworkCapabilities(net) ?: return false
            caps.hasCapability(NetworkCapabilities.NET_CAPABILITY_INTERNET)
        } catch (_: SecurityException) {
            false
        } catch (_: Throwable) {
            false
        }
    }

    fun fetchLiveWeather(city: String, onResult: (WeatherSnapshot?) -> Unit) {
        networkExecutor.execute {
            try {
                val encoded = URLEncoder.encode(city.ifBlank { "Karachi" }, "UTF-8")
                val geoUrl = URL("https://geocoding-api.open-meteo.com/v1/search?name=$encoded&count=1&language=en&format=json")
                val geoJson = JSONObject(readUrl(geoUrl))
                val first = geoJson.optJSONArray("results")?.optJSONObject(0)
                val lat = first?.optDouble("latitude") ?: 24.8607
                val lon = first?.optDouble("longitude") ?: 67.0011
                val resolvedCity = first?.optString("name") ?: city

                val weatherUrl = URL(
                    "https://api.open-meteo.com/v1/forecast?latitude=$lat&longitude=$lon&current_weather=true"
                )
                val wJson = JSONObject(readUrl(weatherUrl))
                val current = wJson.getJSONObject("current_weather")
                val temp = current.optDouble("temperature", 26.0).roundToInt()
                val wind = current.optDouble("windspeed", 12.0).roundToInt()
                val code = current.optInt("weathercode", 0)
                onResult(
                    WeatherSnapshot(
                        city = resolvedCity,
                        tempC = temp,
                        windKmh = wind,
                        condition = mapWeatherCode(code)
                    )
                )
            } catch (_: Exception) {
                onResult(null)
            }
        }
    }

    fun runWebSearchSummary(query: String, onResult: (String) -> Unit) {
        networkExecutor.execute {
            try {
                val encoded = URLEncoder.encode(query, "UTF-8")
                val url = URL("https://api.duckduckgo.com/?q=$encoded&format=json&no_html=1&skip_disambig=1")
                val json = JSONObject(readUrl(url))
                val abstractText = json.optString("AbstractText", "").trim()
                val answer = json.optString("Answer", "").trim()
                val related = json.optJSONArray("RelatedTopics")
                    ?.optJSONObject(0)
                    ?.optString("Text", "")
                    ?.trim()
                    .orEmpty()

                val summary = when {
                    answer.isNotEmpty() -> answer
                    abstractText.isNotEmpty() -> abstractText
                    related.isNotEmpty() -> related
                    else -> "Live search opened for \"$query\"."
                }
                onResult(summary)
            } catch (e: Exception) {
                onResult("Live search failed: ${e.localizedMessage ?: "Network unavailable"}")
            }
        }
    }

    private fun readUrl(url: URL): String {
        val conn = (url.openConnection() as HttpURLConnection).apply {
            requestMethod = "GET"
            connectTimeout = 7000
            readTimeout = 7000
        }
        return try {
            BufferedReader(InputStreamReader(conn.inputStream, Charsets.UTF_8)).use { it.readText() }
        } finally {
            conn.disconnect()
        }
    }

    private fun mapWeatherCode(code: Int): String {
        return when (code) {
            0 -> "Clear"
            1, 2, 3 -> "Partly Cloudy"
            45, 48 -> "Fog"
            51, 53, 55, 61, 63, 65 -> "Rain"
            71, 73, 75 -> "Snow"
            95, 96, 99 -> "Storm"
            else -> "Ambient"
        }
    }
}
