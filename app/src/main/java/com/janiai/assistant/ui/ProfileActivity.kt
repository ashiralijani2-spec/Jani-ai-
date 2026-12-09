package com.janiai.assistant.ui

import android.content.Intent
import android.net.Uri
import android.os.Bundle
import android.widget.Toast
import androidx.activity.result.contract.ActivityResultContracts
import androidx.appcompat.app.AppCompatActivity
import com.janiai.assistant.data.ProfileManager
import com.janiai.assistant.databinding.ActivityProfileBinding

class ProfileActivity : AppCompatActivity() {

    private lateinit var binding: ActivityProfileBinding
    private lateinit var profileManager: ProfileManager
    private var selectedPhotoUri: String = ""

    private val photoPickerLauncher = registerForActivityResult(
        ActivityResultContracts.OpenDocument()
    ) { uri ->
        if (uri != null) {
            try {
                contentResolver.takePersistableUriPermission(
                    uri,
                    Intent.FLAG_GRANT_READ_URI_PERMISSION
                )
            } catch (_: Exception) {
            }
            selectedPhotoUri = uri.toString()
            binding.imgProfilePreview.setImageURI(uri)
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityProfileBinding.inflate(layoutInflater)
        setContentView(binding.root)

        profileManager = ProfileManager(this)
        val existing = profileManager.getProfile()
        selectedPhotoUri = existing.photoUri

        binding.etProfileName.setText(existing.name)
        binding.etProfileMobile.setText(existing.mobileNumber)
        if (selectedPhotoUri.isNotBlank()) {
            try {
                binding.imgProfilePreview.setImageURI(Uri.parse(selectedPhotoUri))
            } catch (_: Exception) {
            }
        }

        binding.btnProfileBack.setOnClickListener { finish() }

        binding.btnPickPhoto.setOnClickListener {
            photoPickerLauncher.launch(arrayOf("image/*"))
        }

        binding.btnSaveProfile.setOnClickListener {
            if (saveFields()) {
                profileManager.setLocked(false)
                Toast.makeText(this, "Profile saved locally.", Toast.LENGTH_SHORT).show()
                finish()
            }
        }

        binding.btnSaveAndLock.setOnClickListener {
            if (saveFields()) {
                profileManager.setLocked(true)
                Toast.makeText(this, "Profile saved. Voice lock active.", Toast.LENGTH_SHORT).show()
                finish()
            }
        }
    }

    private fun saveFields(): Boolean {
        val name = binding.etProfileName.text?.toString()?.trim().orEmpty()
        val mobile = binding.etProfileMobile.text?.toString()?.trim().orEmpty()
        if (name.isEmpty()) {
            binding.etProfileName.error = "Enter your name (used as voice password)"
            return false
        }
        profileManager.saveProfile(name, mobile, selectedPhotoUri)
        return true
    }
}
