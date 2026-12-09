package com.janiai.assistant.data

import android.content.Context
import java.util.Locale

data class UserProfile(
    val name: String,
    val mobileNumber: String,
    val photoUri: String
)

class ProfileManager(context: Context) {

    private val prefs = context.getSharedPreferences("jani_ai_profile", Context.MODE_PRIVATE)

    fun saveProfile(name: String, mobileNumber: String, photoUri: String) {
        prefs.edit()
            .putString("user_name", name.trim())
            .putString("mobile_number", mobileNumber.trim())
            .putString("photo_uri", photoUri.trim())
            .apply()
    }

    fun getProfile(): UserProfile {
        return UserProfile(
            name = prefs.getString("user_name", "") ?: "",
            mobileNumber = prefs.getString("mobile_number", "") ?: "",
            photoUri = prefs.getString("photo_uri", "") ?: ""
        )
    }

    fun isProfileConfigured(): Boolean {
        return getProfile().name.isNotBlank()
    }

    fun isLocked(): Boolean {
        if (!isProfileConfigured()) return false
        return prefs.getBoolean("is_locked", true)
    }

    fun setLocked(locked: Boolean) {
        prefs.edit().putBoolean("is_locked", locked).apply()
    }

    /**
     * Zero Gemini API call voice/phrase unlock check against locally saved name/password.
     */
    fun verifyUnlockPhrase(spokenInput: String): Boolean {
        val savedName = getProfile().name.trim().lowercase(Locale.ROOT)
        if (savedName.isBlank()) {
            setLocked(false)
            return true
        }
        val normalizedInput = spokenInput
            .trim()
            .lowercase(Locale.ROOT)
            .replace(Regex("[^a-z0-9 ]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

        val normalizedTarget = savedName
            .replace(Regex("[^a-z0-9 ]"), " ")
            .replace(Regex("\\s+"), " ")
            .trim()

        if (normalizedInput.isBlank() || normalizedTarget.isBlank()) return false

        val matched = normalizedInput == normalizedTarget ||
            normalizedInput.contains(normalizedTarget) ||
            normalizedInput == "unlock $normalizedTarget"

        if (matched) {
            setLocked(false)
        }
        return matched
    }
}
