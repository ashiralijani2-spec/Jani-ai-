import buildYml from '../../.github/workflows/build.yml?raw';
import settingsGradle from '../../settings.gradle.kts?raw';
import rootGradle from '../../build.gradle.kts?raw';
import appGradle from '../../app/build.gradle.kts?raw';
import manifestXml from '../../app/src/main/AndroidManifest.xml?raw';
import appSettingsKt from '../../app/src/main/java/com/janiai/assistant/data/AppSettingsStore.kt?raw';
import profileManagerKt from '../../app/src/main/java/com/janiai/assistant/data/ProfileManager.kt?raw';
import soundEngineKt from '../../app/src/main/java/com/janiai/assistant/audio/SoundEngine.kt?raw';
import telemetryKt from '../../app/src/main/java/com/janiai/assistant/engine/LiveSystemTelemetry.kt?raw';
import diagnosticsKt from '../../app/src/main/java/com/janiai/assistant/diagnostics/DiagnosticsManager.kt?raw';
import localRouterKt from '../../app/src/main/java/com/janiai/assistant/engine/LocalCommandRouter.kt?raw';
import geminiClientKt from '../../app/src/main/java/com/janiai/assistant/engine/GeminiFallbackClient.kt?raw';
import accessibilityKt from '../../app/src/main/java/com/janiai/assistant/service/JaniAccessibilityService.kt?raw';
import voiceEngineKt from '../../app/src/main/java/com/janiai/assistant/voice/VoiceEngine.kt?raw';
import cyberViewsKt from '../../app/src/main/java/com/janiai/assistant/ui/views/CyberViews.kt?raw';
import mainActivityKt from '../../app/src/main/java/com/janiai/assistant/ui/MainActivity.kt?raw';
import settingsActivityKt from '../../app/src/main/java/com/janiai/assistant/ui/SettingsActivity.kt?raw';
import profileActivityKt from '../../app/src/main/java/com/janiai/assistant/ui/ProfileActivity.kt?raw';
import dummyWebActivityKt from '../../app/src/main/java/com/janiai/assistant/ui/DummyWebActivity.kt?raw';
import activityMainXml from '../../app/src/main/res/layout/activity_main.xml?raw';
import activityMainLandXml from '../../app/src/main/res/layout-land/activity_main.xml?raw';
import activitySettingsXml from '../../app/src/main/res/layout/activity_settings.xml?raw';
import accessibilityConfigXml from '../../app/src/main/res/xml/jani_accessibility_config.xml?raw';

export interface AndroidProjectFile {
  path: string;
  category: 'GitHub Actions' | 'Gradle' | 'Manifest & XML' | 'Kotlin Core' | 'Kotlin UI';
  content: string;
}

export const ANDROID_PROJECT_FILES: AndroidProjectFile[] = [
  { path: '.github/workflows/build.yml', category: 'GitHub Actions', content: buildYml },
  { path: 'settings.gradle.kts', category: 'Gradle', content: settingsGradle },
  { path: 'build.gradle.kts', category: 'Gradle', content: rootGradle },
  { path: 'app/build.gradle.kts', category: 'Gradle', content: appGradle },
  { path: 'app/src/main/AndroidManifest.xml', category: 'Manifest & XML', content: manifestXml },
  { path: 'app/src/main/res/xml/jani_accessibility_config.xml', category: 'Manifest & XML', content: accessibilityConfigXml },
  { path: 'app/src/main/res/layout/activity_main.xml', category: 'Manifest & XML', content: activityMainXml },
  { path: 'app/src/main/res/layout-land/activity_main.xml', category: 'Manifest & XML', content: activityMainLandXml },
  { path: 'app/src/main/res/layout/activity_settings.xml', category: 'Manifest & XML', content: activitySettingsXml },
  { path: 'app/src/main/java/com/janiai/assistant/data/AppSettingsStore.kt', category: 'Kotlin Core', content: appSettingsKt },
  { path: 'app/src/main/java/com/janiai/assistant/data/ProfileManager.kt', category: 'Kotlin Core', content: profileManagerKt },
  { path: 'app/src/main/java/com/janiai/assistant/audio/SoundEngine.kt', category: 'Kotlin Core', content: soundEngineKt },
  { path: 'app/src/main/java/com/janiai/assistant/engine/LiveSystemTelemetry.kt', category: 'Kotlin Core', content: telemetryKt },
  { path: 'app/src/main/java/com/janiai/assistant/diagnostics/DiagnosticsManager.kt', category: 'Kotlin Core', content: diagnosticsKt },
  { path: 'app/src/main/java/com/janiai/assistant/engine/LocalCommandRouter.kt', category: 'Kotlin Core', content: localRouterKt },
  { path: 'app/src/main/java/com/janiai/assistant/engine/GeminiFallbackClient.kt', category: 'Kotlin Core', content: geminiClientKt },
  { path: 'app/src/main/java/com/janiai/assistant/service/JaniAccessibilityService.kt', category: 'Kotlin Core', content: accessibilityKt },
  { path: 'app/src/main/java/com/janiai/assistant/voice/VoiceEngine.kt', category: 'Kotlin Core', content: voiceEngineKt },
  { path: 'app/src/main/java/com/janiai/assistant/ui/views/CyberViews.kt', category: 'Kotlin UI', content: cyberViewsKt },
  { path: 'app/src/main/java/com/janiai/assistant/ui/MainActivity.kt', category: 'Kotlin UI', content: mainActivityKt },
  { path: 'app/src/main/java/com/janiai/assistant/ui/SettingsActivity.kt', category: 'Kotlin UI', content: settingsActivityKt },
  { path: 'app/src/main/java/com/janiai/assistant/ui/ProfileActivity.kt', category: 'Kotlin UI', content: profileActivityKt },
  { path: 'app/src/main/java/com/janiai/assistant/ui/DummyWebActivity.kt', category: 'Kotlin UI', content: dummyWebActivityKt }
];
