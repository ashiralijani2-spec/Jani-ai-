package com.janiai.assistant.ui

import android.Manifest
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.view.LayoutInflater
import android.view.View
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import androidx.appcompat.widget.SwitchCompat
import androidx.core.content.ContextCompat
import com.janiai.assistant.R
import com.janiai.assistant.audio.SoundEngine
import com.janiai.assistant.data.ApiKeyEntry
import com.janiai.assistant.data.AppSettingsStore
import com.janiai.assistant.data.FeatureToggle
import com.janiai.assistant.databinding.ActivitySettingsBinding
import com.janiai.assistant.databinding.ItemApiKeyBinding
import com.janiai.assistant.databinding.ItemSettingToggleBinding

class SettingsActivity : AppCompatActivity() {

    private lateinit var binding: ActivitySettingsBinding
    private lateinit var settingsStore: AppSettingsStore
    private lateinit var soundEngine: SoundEngine

    private val toggleBindings = mutableMapOf<FeatureToggle, ItemSettingToggleBinding>()
    private var suppressSwitchListener = false
    private var pendingRuntimeToggle: FeatureToggle? = null

    private val requestPermissionLauncher = registerForActivityResult(
        ActivityResultContracts.RequestPermission()
    ) { granted ->
        val pending = pendingRuntimeToggle
        pendingRuntimeToggle = null
        if (!granted && pending != null) {
            Toast.makeText(
                this,
                "Permission denied. Opening Android App Settings...",
                Toast.LENGTH_SHORT
            ).show()
            startActivity(settingsStore.buildDeepLinkIntent(pending))
        }
        refreshAllToggles()
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivitySettingsBinding.inflate(layoutInflater)
        setContentView(binding.root)

        settingsStore = AppSettingsStore(this)
        soundEngine = SoundEngine(this, settingsStore)

        binding.btnSettingsBack.setOnClickListener {
            soundEngine.playClickTick()
            finish()
        }

        binding.btnOpenTtsSettings.setOnClickListener {
            soundEngine.playClickTick()
            try {
                startActivity(Intent("com.android.settings.TTS_SETTINGS"))
            } catch (_: Exception) {
                startActivity(Intent(android.provider.Settings.ACTION_SETTINGS))
            }
        }

        setupAudioAndWakeSwitches()
        buildToggleRows()
        setupApiKeyPoolSection()
    }

    override fun onResume() {
        super.onResume()
        refreshAllToggles()
        refreshApiKeyList()
    }

    override fun onDestroy() {
        super.onDestroy()
        soundEngine.release()
    }

    private fun setupAudioAndWakeSwitches() {
        binding.switchSoundEngine.isChecked = settingsStore.isSoundEffectsEnabled()
        binding.switchSoundEngine.setOnCheckedChangeListener { _, isChecked ->
            settingsStore.setSoundEffectsEnabled(isChecked)
            if (isChecked) soundEngine.playWakeChime()
        }

        // Hide legacy persistent-auto switch row if present or keep strictly wake-gate
        binding.rowPersistentMic.visibility = View.GONE

        binding.switchWakeGate.isChecked = settingsStore.isWakeGateEnabled()
        binding.switchWakeGate.setOnCheckedChangeListener { _, isChecked ->
            soundEngine.playClickTick()
            settingsStore.setWakeGateEnabled(isChecked)
        }
    }

    private fun buildToggleRows() {
        val inflater = LayoutInflater.from(this)
        binding.containerToggles.removeAllViews()
        toggleBindings.clear()

        FeatureToggle.values().forEach { toggle ->
            val row = ItemSettingToggleBinding.inflate(inflater, binding.containerToggles, false)
            row.tvToggleTitle.text = toggle.displayName
            row.tvToggleDesc.text = toggle.description

            row.switchToggle.setOnCheckedChangeListener { _, isChecked ->
                if (suppressSwitchListener) return@setOnCheckedChangeListener
                handleToggleChanged(toggle, isChecked, row.switchToggle)
            }

            toggleBindings[toggle] = row
            binding.containerToggles.addView(row.root)
        }
    }

    private fun handleToggleChanged(
        toggle: FeatureToggle,
        wantOn: Boolean,
        switchView: SwitchCompat
    ) {
        soundEngine.playClickTick()

        // Never fake frontend toggle state: always revert switch to real Android state until OS grants/revokes it.
        val realGranted = settingsStore.isSystemPermissionGranted(toggle)
        suppressSwitchListener = true
        switchView.isChecked = realGranted
        suppressSwitchListener = false

        if (!wantOn) {
            if (toggle == FeatureToggle.ALARMS && Build.VERSION.SDK_INT < Build.VERSION_CODES.S) {
                settingsStore.setLegacyAlarmsOptIn(false)
                refreshAllToggles()
                return
            }
            if (realGranted) {
                Toast.makeText(
                    this,
                    "Revoke ${toggle.displayName} in Android System Settings.",
                    Toast.LENGTH_SHORT
                ).show()
                startActivity(settingsStore.buildDeepLinkIntent(toggle))
            }
            return
        }

        if (realGranted) {
            refreshAllToggles()
            return
        }

        when (toggle) {
            FeatureToggle.MICROPHONE -> {
                pendingRuntimeToggle = FeatureToggle.MICROPHONE
                requestPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            }
            FeatureToggle.STORAGE -> {
                pendingRuntimeToggle = FeatureToggle.STORAGE
                val perm = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    Manifest.permission.READ_MEDIA_IMAGES
                } else {
                    Manifest.permission.READ_EXTERNAL_STORAGE
                }
                requestPermissionLauncher.launch(perm)
            }
            FeatureToggle.NOTIFICATIONS -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
                    pendingRuntimeToggle = FeatureToggle.NOTIFICATIONS
                    requestPermissionLauncher.launch(Manifest.permission.POST_NOTIFICATIONS)
                } else {
                    startActivity(settingsStore.buildDeepLinkIntent(toggle))
                }
            }
            FeatureToggle.ALARMS -> {
                if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.S) {
                    startActivity(settingsStore.buildDeepLinkIntent(toggle))
                } else {
                    settingsStore.setLegacyAlarmsOptIn(true)
                    refreshAllToggles()
                }
            }
            FeatureToggle.ACCESSIBILITY,
            FeatureToggle.OVERLAY -> {
                startActivity(settingsStore.buildDeepLinkIntent(toggle))
            }
        }
    }

    private fun refreshAllToggles() {
        suppressSwitchListener = true
        FeatureToggle.values().forEach { toggle ->
            val row = toggleBindings[toggle] ?: return@forEach
            val systemGranted = settingsStore.isSystemPermissionGranted(toggle)
            row.switchToggle.isChecked = systemGranted

            if (systemGranted) {
                row.tvToggleStatus.text = "ON · Real Android permission granted"
                row.tvToggleStatus.setTextColor(ContextCompat.getColor(this, R.color.cyber_green))
            } else {
                row.tvToggleStatus.text = "OFF · Denied / Not enabled in Android Settings"
                row.tvToggleStatus.setTextColor(ContextCompat.getColor(this, R.color.cyber_red))
            }
        }
        suppressSwitchListener = false
    }

    private fun setupApiKeyPoolSection() {
        binding.btnAddApiKey.setOnClickListener {
            val label = binding.etNewKeyLabel.text?.toString()?.trim().orEmpty()
            val key = binding.etGeminiApiKey.text?.toString()?.trim().orEmpty()
            if (key.isEmpty()) {
                Toast.makeText(this, "Enter a Gemini API key first.", Toast.LENGTH_SHORT).show()
                return@setOnClickListener
            }
            soundEngine.playCommandConfirm()
            settingsStore.addApiKey(label, key)
            binding.etNewKeyLabel.setText("")
            binding.etGeminiApiKey.setText("")
            refreshApiKeyList()
            Toast.makeText(this, "API key added to pool.", Toast.LENGTH_SHORT).show()
        }

        binding.btnResetAllKeys.setOnClickListener {
            soundEngine.playClickTick()
            settingsStore.resetAllKeyStatuses()
            refreshApiKeyList()
            Toast.makeText(this, "All API keys reset to READY.", Toast.LENGTH_SHORT).show()
        }
    }

    private fun refreshApiKeyList() {
        val inflater = LayoutInflater.from(this)
        binding.containerApiKeys.removeAllViews()
        val keys = settingsStore.getApiKeys()
        val activeIdx = settingsStore.getActiveKeyIndex()

        keys.forEachIndexed { idx, entry ->
            val row = ItemApiKeyBinding.inflate(inflater, binding.containerApiKeys, false)
            val isActive = idx == activeIdx
            row.tvKeyLabel.text = if (isActive) "${entry.label} [ACTIVE]" else entry.label
            val masked = if (entry.key.length > 10) {
                "${entry.key.take(6)}••••••${entry.key.takeLast(4)}"
            } else {
                "••••••••"
            }
            row.tvKeyMasked.text = masked
            row.tvKeyStatus.text = entry.status
            val statusColor = when (entry.status) {
                ApiKeyEntry.STATUS_READY -> R.color.cyber_green
                ApiKeyEntry.STATUS_QUOTA_FULL -> R.color.cyber_amber
                else -> R.color.cyber_red
            }
            row.tvKeyStatus.setTextColor(ContextCompat.getColor(this, statusColor))

            row.btnUseKey.setOnClickListener {
                soundEngine.playClickTick()
                settingsStore.setActiveKeyIndex(idx)
                refreshApiKeyList()
            }
            row.btnKeyUp.setOnClickListener {
                soundEngine.playClickTick()
                settingsStore.moveApiKey(idx, -1)
                refreshApiKeyList()
            }
            row.btnKeyDown.setOnClickListener {
                soundEngine.playClickTick()
                settingsStore.moveApiKey(idx, 1)
                refreshApiKeyList()
            }
            row.btnDeleteKey.setOnClickListener {
                soundEngine.playAlertTone()
                settingsStore.removeApiKey(entry.id)
                refreshApiKeyList()
            }

            binding.containerApiKeys.addView(row.root)
        }
    }
}
