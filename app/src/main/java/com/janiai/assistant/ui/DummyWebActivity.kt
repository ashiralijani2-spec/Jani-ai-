package com.janiai.assistant.ui

import android.os.Bundle
import androidx.appcompat.app.AppCompatActivity
import com.janiai.assistant.databinding.ActivityDummyWebBinding

class DummyWebActivity : AppCompatActivity() {

    private lateinit var binding: ActivityDummyWebBinding
    private var likeCount = 0

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        binding = ActivityDummyWebBinding.inflate(layoutInflater)
        setContentView(binding.root)

        binding.btnDummyBack.setOnClickListener { finish() }

        binding.btnDummyLike.setOnClickListener {
            likeCount++
            binding.tvDummyStatus.text = "Dummy Like Post clicked ($likeCount times)."
        }

        binding.btnDummySubmit.setOnClickListener {
            val reply = binding.etDummyInput.text?.toString()?.trim().orEmpty()
            binding.tvDummyStatus.text = if (reply.isEmpty()) {
                "Dummy input box is empty."
            } else {
                "Submitted dummy reply: \"$reply\""
            }
        }

        val dummyHtml = """
            <!DOCTYPE html>
            <html>
            <head>
              <meta name="viewport" content="width=device-width, initial-scale=1.0">
              <style>
                body { font-family: monospace; padding: 14px; background: #020813; color: #ecfeff; }
                .card { background: #06152b; border: 1px solid #00f3ff55; border-radius: 8px; padding: 12px; margin-bottom: 10px; }
                button { background: #00f3ff; color: #020813; border: none; padding: 10px 14px; border-radius: 6px; font-size: 13px; font-weight: bold; }
              </style>
            </head>
            <body>
              <div class="card">
                <h3>JANI AI Safe Cyber Test Page</h3>
                <p>Test accessibility clicks, scrolling, and step-by-step text input safely here.</p>
                <button onclick="document.getElementById('log').innerText='Web Test Button Tapped!'">Test Action</button>
                <p id="log">Waiting for user-triggered test...</p>
              </div>
              <div class="card"><h4>Node Block 01</h4><p>Local test node ready.</p></div>
              <div class="card"><h4>Node Block 02</h4><p>Zero Gemini API quota used.</p></div>
              <div class="card"><h4>Node Block 03</h4><p>End of safe test feed.</p></div>
            </body>
            </html>
        """.trimIndent()

        binding.webViewDummy.settings.javaScriptEnabled = true
        binding.webViewDummy.loadDataWithBaseURL(null, dummyHtml, "text/html", "UTF-8", null)
    }
}
