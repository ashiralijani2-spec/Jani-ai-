package com.janiai.assistant.service

import android.accessibilityservice.AccessibilityService
import android.accessibilityservice.GestureDescription
import android.graphics.Path
import android.graphics.Rect
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.view.accessibility.AccessibilityEvent
import android.view.accessibility.AccessibilityNodeInfo

class JaniAccessibilityService : AccessibilityService() {

    private val mainHandler = Handler(Looper.getMainLooper())

    override fun onServiceConnected() {
        super.onServiceConnected()
        instance = this
    }

    override fun onAccessibilityEvent(event: AccessibilityEvent?) {
        // Intentionally empty: strictly user-triggered inspection only, zero background scanning.
    }

    override fun onInterrupt() {
        // Required override; user-triggered actions only.
    }

    override fun onDestroy() {
        super.onDestroy()
        if (instance === this) {
            instance = null
        }
    }

    fun inspectVisibleNodes(): List<String> {
        val root = rootInActiveWindow ?: return emptyList()
        val labels = mutableListOf<String>()
        collectNodeLabels(root, labels, 0)
        return labels.distinct().take(40)
    }

    private fun collectNodeLabels(node: AccessibilityNodeInfo, out: MutableList<String>, depth: Int) {
        if (depth > 14 || out.size >= 50) return
        val text = node.text?.toString()?.trim().orEmpty()
        val desc = node.contentDescription?.toString()?.trim().orEmpty()
        val cls = node.className?.toString()?.substringAfterLast('.') ?: "View"
        if (text.isNotEmpty() || desc.isNotEmpty()) {
            val label = if (text.isNotEmpty()) text else desc
            val clickableTag = if (node.isClickable) " [clickable]" else ""
            val editableTag = if (node.isEditable) " [input]" else ""
            out.add("$cls: $label$clickableTag$editableTag")
        }
        for (i in 0 until node.childCount) {
            node.getChild(i)?.let { collectNodeLabels(it, out, depth + 1) }
        }
    }

    fun findAndClickByText(query: String): Boolean {
        val root = rootInActiveWindow ?: return false
        val target = findNodeByTextOrDesc(root, query.trim().lowercase()) ?: return false
        return clickNodeOrParent(target)
    }

    private fun findNodeByTextOrDesc(node: AccessibilityNodeInfo, queryLower: String): AccessibilityNodeInfo? {
        val text = node.text?.toString()?.lowercase().orEmpty()
        val desc = node.contentDescription?.toString()?.lowercase().orEmpty()
        val hint = node.hintText?.toString()?.lowercase().orEmpty()

        if ((text.isNotEmpty() && text.contains(queryLower)) ||
            (desc.isNotEmpty() && desc.contains(queryLower)) ||
            (hint.isNotEmpty() && hint.contains(queryLower))
        ) {
            return node
        }

        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findNodeByTextOrDesc(child, queryLower)
            if (match != null) return match
        }
        return null
    }

    private fun clickNodeOrParent(node: AccessibilityNodeInfo): Boolean {
        var current: AccessibilityNodeInfo? = node
        while (current != null) {
            if (current.isClickable) {
                return current.performAction(AccessibilityNodeInfo.ACTION_CLICK)
            }
            current = current.parent
        }
        val rect = Rect()
        node.getBoundsInScreen(rect)
        if (!rect.isEmpty) {
            return performTapAt(rect.centerX().toFloat(), rect.centerY().toFloat())
        }
        return false
    }

    private fun performTapAt(x: Float, y: Float): Boolean {
        val path = Path().apply { moveTo(x, y) }
        val stroke = GestureDescription.StrokeDescription(path, 0L, 60L)
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    fun scrollScreen(forward: Boolean): Boolean {
        val root = rootInActiveWindow ?: return false
        val scrollable = findFirstScrollable(root)
        if (scrollable != null) {
            val action = if (forward) {
                AccessibilityNodeInfo.ACTION_SCROLL_FORWARD
            } else {
                AccessibilityNodeInfo.ACTION_SCROLL_BACKWARD
            }
            if (scrollable.performAction(action)) return true
        }
        // Fallback swipe gesture
        val path = Path().apply {
            if (forward) {
                moveTo(360f, 1100f)
                lineTo(360f, 420f)
            } else {
                moveTo(360f, 420f)
                lineTo(360f, 1100f)
            }
        }
        val stroke = GestureDescription.StrokeDescription(path, 0L, 280L)
        val gesture = GestureDescription.Builder().addStroke(stroke).build()
        return dispatchGesture(gesture, null, null)
    }

    private fun findFirstScrollable(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.isScrollable) return node
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val found = findFirstScrollable(child)
            if (found != null) return found
        }
        return null
    }

    /**
     * Step-by-step human-like text entry:
     * Step 1: Locate & focus editable field (after 250ms)
     * Step 2: Input text via ACTION_SET_TEXT (after 300ms)
     */
    fun inputTextStepByStep(
        targetHint: String?,
        textToType: String,
        onComplete: (Boolean, String) -> Unit
    ) {
        val root = rootInActiveWindow
        if (root == null) {
            onComplete(false, "No active window available to inspect.")
            return
        }

        val editable = if (!targetHint.isNullOrBlank()) {
            findNodeByTextOrDesc(root, targetHint.trim().lowercase())
                ?.takeIf { it.isEditable }
                ?: findFirstEditable(root)
        } else {
            findFirstEditable(root)
        }

        if (editable == null) {
            onComplete(false, "Could not find an editable text box on the current screen.")
            return
        }

        mainHandler.postDelayed({
            editable.performAction(AccessibilityNodeInfo.ACTION_FOCUS)
            editable.performAction(AccessibilityNodeInfo.ACTION_CLICK)

            mainHandler.postDelayed({
                val args = Bundle().apply {
                    putCharSequence(
                        AccessibilityNodeInfo.ACTION_ARGUMENT_SET_TEXT_CHARSEQUENCE,
                        textToType
                    )
                }
                val ok = editable.performAction(AccessibilityNodeInfo.ACTION_SET_TEXT, args)
                if (ok) {
                    onComplete(true, "Typed \"$textToType\" step-by-step into the active input box.")
                } else {
                    onComplete(false, "Failed to insert text into the target field.")
                }
            }, 300L)
        }, 250L)
    }

    private fun findFirstEditable(node: AccessibilityNodeInfo): AccessibilityNodeInfo? {
        if (node.isEditable) return node
        for (i in 0 until node.childCount) {
            val child = node.getChild(i) ?: continue
            val match = findFirstEditable(child)
            if (match != null) return match
        }
        return null
    }

    companion object {
        @Volatile
        var instance: JaniAccessibilityService? = null
    }
}
