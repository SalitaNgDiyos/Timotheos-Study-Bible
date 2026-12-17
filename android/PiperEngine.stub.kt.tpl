// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
// Source-only PiperEngine stub for F-Droid builds without prebuilt sherpa-onnx.aar binaries.
package __PKG__

import android.content.Context
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import java.io.File
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit

object PiperEngine {
  class PiperPcm(val pcm: ShortArray, val sampleRate: Int)

  private val sysTtsLock = Any()
  @Volatile private var sysTts: TextToSpeech? = null
  @Volatile private var sysTtsReady = false

  private fun ensureSysTts(ctx: Context): TextToSpeech? {
    synchronized(sysTtsLock) {
      if (sysTts != null && sysTtsReady) return sysTts
      val latch = CountDownLatch(1)
      var ok = false
      val inst = TextToSpeech(ctx.applicationContext) { status ->
        ok = (status == TextToSpeech.SUCCESS)
        latch.countDown()
      }
      latch.await(8, TimeUnit.SECONDS)
      if (!ok) {
        try { inst.shutdown() } catch (_: Throwable) {}
        return null
      }
      sysTts = inst
      sysTtsReady = true
      return inst
    }
  }

  fun catalogJson(ctx: Context): String = "[]"
  fun installedVoicesJson(ctx: Context): String = "[]"
  fun isInstalled(ctx: Context, id: String): Boolean = false
  fun stop() {}
  fun beginStream() {}
  fun endStream() {}
  fun playPcmContinuous(pcm: PiperPcm) {}

  fun installVoice(ctx: Context, id: String, onProgress: (String) -> Unit): String {
    return "{\"ok\":false,\"error\":\"Natural voices are not included in the F-Droid edition; please use Android system voices.\"}"
  }

  fun speakLocal(ctx: Context, voiceId: String, text: String, rate: Float, volume: Float): String {
    return "{\"ok\":false,\"error\":\"Piper engine is not included in the F-Droid edition.\"}"
  }

  fun synthPcm(ctx: Context, voiceId: String, text: String, rate: Float, volume: Float): PiperPcm? = null
  fun synthPiperWav(ctx: Context, voiceId: String, text: String, rate: Float, volume: Float): File? = null

  fun synthSystemWav(ctx: Context, voiceId: String?, lang: String?, text: String, rate: Float): File? {
    val clean = text.trim()
    if (clean.isEmpty()) return null
    val t = ensureSysTts(ctx) ?: return null
    val outFile = File(ctx.cacheDir, "tv_sys_${System.currentTimeMillis()}.wav")
    synchronized(sysTtsLock) {
      try {
        t.setSpeechRate(rate.coerceIn(0.5f, 2.0f))
        if (!voiceId.isNullOrBlank()) {
          val found = t.voices?.firstOrNull { it.name == voiceId }
          if (found != null) t.voice = found
        } else if (!lang.isNullOrBlank()) {
          t.language = Locale.forLanguageTag(lang)
        }
        val doneLatch = CountDownLatch(1)
        var synthOk = false
        val uttId = "twtv_" + System.currentTimeMillis()
        t.setOnUtteranceProgressListener(object : UtteranceProgressListener() {
          override fun onStart(id: String?) {}
          override fun onDone(id: String?) { if (id == uttId) { synthOk = true; doneLatch.countDown() } }
          @Deprecated("Deprecated in Java")
          override fun onError(id: String?) { if (id == uttId) doneLatch.countDown() }
          override fun onError(id: String?, errorCode: Int) { if (id == uttId) doneLatch.countDown() }
        })
        val r = t.synthesizeToFile(clean, Bundle(), outFile, uttId)
        if (r != TextToSpeech.SUCCESS) return null
        doneLatch.await(25, TimeUnit.SECONDS)
        return if (synthOk && outFile.isFile && outFile.length() > 44) outFile else null
      } catch (_: Throwable) {
        return null
      }
    }
  }
}
