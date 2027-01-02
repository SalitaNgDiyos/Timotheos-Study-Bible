// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Bro. Ed
package __PKG__

import android.content.Context
import android.media.AudioAttributes
import android.media.AudioFormat
import android.media.AudioTrack
import android.os.Bundle
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import com.k2fsa.sherpa.onnx.OfflineTts
import com.k2fsa.sherpa.onnx.OfflineTtsConfig
import com.k2fsa.sherpa.onnx.OfflineTtsModelConfig
import com.k2fsa.sherpa.onnx.OfflineTtsVitsModelConfig
import org.apache.commons.compress.archivers.tar.TarArchiveInputStream
import org.apache.commons.compress.compressors.bzip2.BZip2CompressorInputStream
import org.json.JSONArray
import org.json.JSONObject
import java.io.BufferedInputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.io.RandomAccessFile
import java.net.HttpURLConnection
import java.net.URL
import java.nio.ByteBuffer
import java.nio.ByteOrder
import java.util.Locale
import java.util.concurrent.CountDownLatch
import java.util.concurrent.TimeUnit
import java.util.concurrent.atomic.AtomicBoolean

data class PiperVoiceSpec(
  val id: String,
  val name: String,
  val lang: String,
  val group: String,
  val archive: String,
  val approxMb: Int
)

object PiperEngine {
  private const val BASE_URL = "https://github.com/k2-fsa/sherpa-onnx/releases/download/tts-models/"

  val CATALOG: List<PiperVoiceSpec> = listOf(
    PiperVoiceSpec("en_US-amy-medium", "Amy (US Natural)", "en-US", "English (US)", "vits-piper-en_US-amy-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("en_US-lessac-medium", "Lessac (US Natural)", "en-US", "English (US)", "vits-piper-en_US-lessac-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("en_US-ryan-medium", "Ryan (US Natural)", "en-US", "English (US)", "vits-piper-en_US-ryan-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("en_GB-alan-medium", "Alan (UK Natural)", "en-GB", "English (UK)", "vits-piper-en_GB-alan-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("en_GB-alba-medium", "Alba (UK Natural)", "en-GB", "English (UK)", "vits-piper-en_GB-alba-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("el_GR-rapunzelina-low", "Rapunzelina (Greek Natural)", "el-GR", "Greek", "vits-piper-el_GR-rapunzelina-low-int8.tar.bz2", 21),
    PiperVoiceSpec("es_ES-davefx-medium", "Davefx (Spanish Natural)", "es-ES", "Spanish", "vits-piper-es_ES-davefx-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("fr_FR-siwis-medium", "Siwis (French Natural)", "fr-FR", "French", "vits-piper-fr_FR-siwis-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("de_DE-thorsten-medium", "Thorsten (German Natural)", "de-DE", "German", "vits-piper-de_DE-thorsten-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("pt_BR-faber-medium", "Faber (Portuguese Natural)", "pt-BR", "Portuguese", "vits-piper-pt_BR-faber-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("it_IT-paola-medium", "Paola (Italian Natural)", "it-IT", "Italian", "vits-piper-it_IT-paola-medium-int8.tar.bz2", 21),
    PiperVoiceSpec("ru_RU-dmitri-medium", "Dmitri (Russian Natural)", "ru-RU", "Russian", "vits-piper-ru_RU-dmitri-medium-int8.tar.bz2", 21)
  )

  private val engineLock = Any()
  private var loadedId: String = ""
  private var ttsEngine: OfflineTts? = null
  private val sysTtsLock = Any()
  private var sysTts: TextToSpeech? = null
  private var sysTtsReady = false
  @Volatile private var activeTrack: AudioTrack? = null
  @Volatile private var activeTrackRate: Int = 0
  private val trackLock = Any()
  private val stopFlag = AtomicBoolean(false)

  private fun voicesRoot(ctx: Context): File = File(ctx.filesDir, "piper_voices").apply { mkdirs() }
  private fun voiceDir(ctx: Context, id: String): File = File(voicesRoot(ctx), id)

  private fun findModelFiles(dir: File): Triple<File, File, File?>? {
    if (!dir.isDirectory) return null
    var onnx: File? = null
    var tokens: File? = null
    var dataDir: File? = null
    dir.walkTopDown().maxDepth(4).forEach { f ->
      if (f.isFile && f.name.endsWith(".onnx") && onnx == null) onnx = f
      else if (f.isFile && f.name == "tokens.txt" && tokens == null) tokens = f
      else if (f.isDirectory && f.name == "espeak-ng-data" && File(f, "phontab").isFile && dataDir == null) dataDir = f
    }
    return if (onnx != null && tokens != null) Triple(onnx!!, tokens!!, dataDir) else null
  }

  fun isInstalled(ctx: Context, id: String): Boolean = findModelFiles(voiceDir(ctx, id)) != null

  fun catalogJson(ctx: Context): String {
    val arr = JSONArray()
    for (v in CATALOG) {
      val obj = JSONObject()
      obj.put("id", v.id)
      obj.put("name", v.name)
      obj.put("lang", v.lang)
      obj.put("group", v.group)
      obj.put("sizeMB", v.approxMb)
      obj.put("sizeMb", v.approxMb)
      obj.put("installed", isInstalled(ctx, v.id))
      arr.put(obj)
    }
    return JSONObject().put("voices", arr).toString()
  }

  fun installedVoicesJson(ctx: Context): String {
    val arr = JSONArray()
    for (v in CATALOG) {
      if (!isInstalled(ctx, v.id)) continue
      val obj = JSONObject()
      obj.put("voiceURI", "piper:" + v.id)
      obj.put("name", "Piper · " + v.name)
      obj.put("rawVoice", v.id)
      obj.put("lang", v.lang)
      obj.put("backend", "piper")
      obj.put("localService", true)
      arr.put(obj)
    }
    return arr.toString()
  }

  fun installVoice(ctx: Context, id: String, onProgress: (String) -> Unit): JSONObject {
    val spec = CATALOG.find { it.id == id } ?: return JSONObject().put("ok", false).put("error", "Unknown Piper voice: $id")
    val targetDir = voiceDir(ctx, id)
    val tmpTar = File(ctx.cacheDir, "piper_${id}.tar.bz2")
    val tmpDir = File(ctx.cacheDir, "piper_unpack_${id}")
    try {
      onProgress(JSONObject().put("id", id).put("phase", "download").put("pct", 0).put("msg", "Downloading ${spec.name} (~${spec.approxMb} MB)…").toString())
      var conn = URL(BASE_URL + spec.archive).openConnection() as HttpURLConnection
      conn.instanceFollowRedirects = true
      conn.connectTimeout = 20000
      conn.readTimeout = 30000
      conn.setRequestProperty("User-Agent", "Timotheos-Android")
      var code = conn.responseCode
      var redirects = 0
      while (code in 301..308 && redirects < 5) {
        val loc = conn.getHeaderField("Location") ?: break
        conn.disconnect()
        conn = URL(loc).openConnection() as HttpURLConnection
        conn.instanceFollowRedirects = true
        conn.connectTimeout = 20000
        conn.readTimeout = 30000
        code = conn.responseCode
        redirects++
      }
      if (code !in 200..299) return JSONObject().put("ok", false).put("error", "Download failed (HTTP $code)")
      val total = conn.contentLengthLong
      var done = 0L
      var lastPct = -1
      conn.inputStream.use { inp ->
        FileOutputStream(tmpTar).use { out ->
          val buf = ByteArray(32768)
          while (true) {
            val n = inp.read(buf)
            if (n <= 0) break
            out.write(buf, 0, n)
            done += n
            val pct = if (total > 0) ((done * 100) / total).toInt().coerceIn(0, 99) else 0
            if (pct != lastPct && (pct % 4 == 0 || pct == 99)) {
              lastPct = pct
              onProgress(JSONObject().put("id", id).put("phase", "download").put("pct", pct).put("msg", "Downloading ${spec.name}… $pct%").toString())
            }
          }
        }
      }
      conn.disconnect()

      onProgress(JSONObject().put("id", id).put("phase", "extract").put("pct", 99).put("msg", "Unpacking ${spec.name}…").toString())
      if (tmpDir.exists()) tmpDir.deleteRecursively()
      tmpDir.mkdirs()
      val canonicalRoot = tmpDir.canonicalPath + File.separator
      FileInputStream(tmpTar).use { fis ->
        BufferedInputStream(fis).use { bis ->
          BZip2CompressorInputStream(bis).use { bzis ->
            TarArchiveInputStream(bzis).use { tis ->
              while (true) {
                val entry = tis.nextTarEntry ?: break
                val outFile = File(tmpDir, entry.name)
                if (!outFile.canonicalPath.startsWith(canonicalRoot)) continue
                if (entry.isDirectory) {
                  outFile.mkdirs()
                } else {
                  outFile.parentFile?.mkdirs()
                  FileOutputStream(outFile).use { fos -> tis.copyTo(fos) }
                }
              }
            }
          }
        }
      }
      if (findModelFiles(tmpDir) == null) {
        return JSONObject().put("ok", false).put("error", "Voice archive was incomplete")
      }
      if (targetDir.exists()) targetDir.deleteRecursively()
      if (!tmpDir.renameTo(targetDir)) {
        tmpDir.copyRecursively(targetDir, overwrite = true)
        tmpDir.deleteRecursively()
      }
      onProgress(JSONObject().put("id", id).put("phase", "done").put("pct", 100).put("msg", "Installed ${spec.name}").toString())
      return JSONObject()
        .put("ok", true)
        .put("voice", JSONObject()
          .put("voiceURI", "piper:" + spec.id)
          .put("name", "Piper · " + spec.name)
          .put("rawVoice", spec.id)
          .put("lang", spec.lang)
          .put("backend", "piper"))
    } catch (e: Exception) {
      return JSONObject().put("ok", false).put("error", e.message ?: "Install failed")
    } finally {
      try { tmpTar.delete() } catch (_: Exception) {}
      try { if (tmpDir.exists()) tmpDir.deleteRecursively() } catch (_: Exception) {}
    }
  }

  private fun ensureEngine(ctx: Context, rawId: String): OfflineTts? {
    val id = rawId.removePrefix("piper:")
    synchronized(engineLock) {
      if (ttsEngine != null && loadedId == id) return ttsEngine
      val files = findModelFiles(voiceDir(ctx, id)) ?: return null
      try { ttsEngine?.release() } catch (_: Throwable) {}
      ttsEngine = null
      loadedId = ""
      val vits = OfflineTtsVitsModelConfig(
        model = files.first.absolutePath,
        tokens = files.second.absolutePath,
        dataDir = files.third?.absolutePath ?: ""
      )
      val cfg = OfflineTtsConfig(
        model = OfflineTtsModelConfig(vits = vits, numThreads = maxOf(2, minOf(4, Runtime.getRuntime().availableProcessors() / 2)), debug = false, provider = "cpu")
      )
      ttsEngine = OfflineTts(assetManager = null, config = cfg)
      loadedId = id
      return ttsEngine
    }
  }

  private fun writeWav(outFile: File, samples: FloatArray, sampleRate: Int, volume: Float) {
    val pcm = ByteArray(samples.size * 2)
    val bb = ByteBuffer.wrap(pcm).order(ByteOrder.LITTLE_ENDIAN)
    val vol = volume.coerceIn(0f, 1f)
    for (s in samples) {
      val clamped = (s * vol).coerceIn(-1f, 1f)
      bb.putShort((clamped * 32767f).toInt().toShort())
    }
    val dataSize = pcm.size
    FileOutputStream(outFile).use { out ->
      val hdr = ByteBuffer.allocate(44).order(ByteOrder.LITTLE_ENDIAN)
      hdr.put("RIFF".toByteArray(Charsets.US_ASCII))
      hdr.putInt(36 + dataSize)
      hdr.put("WAVE".toByteArray(Charsets.US_ASCII))
      hdr.put("fmt ".toByteArray(Charsets.US_ASCII))
      hdr.putInt(16)
      hdr.putShort(1) // PCM
      hdr.putShort(1) // mono
      hdr.putInt(sampleRate)
      hdr.putInt(sampleRate * 2)
      hdr.putShort(2)
      hdr.putShort(16)
      hdr.put("data".toByteArray(Charsets.US_ASCII))
      hdr.putInt(dataSize)
      out.write(hdr.array())
      out.write(pcm)
    }
  }

  fun synthPiperWav(ctx: Context, voiceId: String, text: String, rate: Float, volume: Float): File? {
    return try {
      val clean = text.trim()
      if (clean.isEmpty()) return null
      val eng = ensureEngine(ctx, voiceId) ?: return null
      val audio = eng.generate(text = clean, sid = 0, speed = rate.coerceIn(0.5f, 2.0f))
      if (audio.samples.isEmpty()) return null
      val outFile = File(ctx.cacheDir, "tv_piper_${System.currentTimeMillis()}.wav")
      writeWav(outFile, audio.samples, audio.sampleRate, volume)
      outFile
    } catch (_: Throwable) {
      null
    }
  }

  private fun ensureSysTts(ctx: Context): TextToSpeech? {
    synchronized(sysTtsLock) {
      if (sysTts != null && sysTtsReady) return sysTts
      try { sysTts?.shutdown() } catch (_: Throwable) {}
      sysTts = null
      sysTtsReady = false
      val latch = CountDownLatch(1)
      var ok = false
      val inst = TextToSpeech(ctx.applicationContext) { status ->
        ok = (status == TextToSpeech.SUCCESS)
        latch.countDown()
      }
      if (!latch.await(8, TimeUnit.SECONDS) || !ok) {
        try { inst.shutdown() } catch (_: Throwable) {}
        return null
      }
      sysTts = inst
      sysTtsReady = true
      return inst
    }
  }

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
        val params = Bundle()
        val r = t.synthesizeToFile(clean, params, outFile, uttId)
        if (r != TextToSpeech.SUCCESS) return null
        doneLatch.await(25, TimeUnit.SECONDS)
        return if (synthOk && outFile.isFile && outFile.length() > 44) outFile else null
      } catch (_: Throwable) {
        return null
      }
    }
  }

  /** sound made ahead of time: the reading service prepares the next sentences while the current one is played */
  class PiperPcm(val pcm: ShortArray, val sampleRate: Int)

  /** make the sound of a text (no playing); null when there is nothing to say or the voice is missing */
  fun synthPcm(ctx: Context, voiceId: String, text: String, rate: Float, volume: Float): PiperPcm? {
    return try {
      val clean = text.trim()
      if (clean.isEmpty()) return null
      val eng = ensureEngine(ctx, voiceId) ?: return null
      val audio = eng.generate(text = clean, sid = 0, speed = rate.coerceIn(0.5f, 2.0f))
      if (audio.samples.isEmpty()) return null
      val pcm = ShortArray(audio.samples.size)
      val vol = volume.coerceIn(0f, 1f)
      for (i in audio.samples.indices) {
        pcm[i] = ((audio.samples[i] * vol).coerceIn(-1f, 1f) * 32767f).toInt().toShort()
      }
      PiperPcm(pcm, audio.sampleRate)
    } catch (_: Throwable) {
      null
    }
  }

  private fun buildTrack(sampleRate: Int): AudioTrack {
    val minBuf = AudioTrack.getMinBufferSize(sampleRate, AudioFormat.CHANNEL_OUT_MONO, AudioFormat.ENCODING_PCM_16BIT)
    return AudioTrack.Builder()
      .setAudioAttributes(
        AudioAttributes.Builder()
          .setUsage(AudioAttributes.USAGE_MEDIA)
          .setContentType(AudioAttributes.CONTENT_TYPE_SPEECH)
          .build()
      )
      .setAudioFormat(
        AudioFormat.Builder()
          .setEncoding(AudioFormat.ENCODING_PCM_16BIT)
          .setSampleRate(sampleRate)
          .setChannelMask(AudioFormat.CHANNEL_OUT_MONO)
          .build()
      )
      .setBufferSizeInBytes(maxOf(minBuf * 2, 8192))
      .setTransferMode(AudioTrack.MODE_STREAM)
      .build()
  }

  private fun acquireStreamTrack(sampleRate: Int): AudioTrack {
    synchronized(trackLock) {
      val cur = activeTrack
      if (cur != null && activeTrackRate == sampleRate && cur.state == AudioTrack.STATE_INITIALIZED) {
        if (cur.playState != AudioTrack.PLAYSTATE_PLAYING) cur.play()
        return cur
      }
      if (cur != null) {
        try { cur.stop(); cur.release() } catch (_: Exception) {}
        activeTrack = null
        activeTrackRate = 0
      }
      val t = buildTrack(sampleRate)
      t.play()
      activeTrack = t
      activeTrackRate = sampleRate
      return t
    }
  }

  fun beginStream() {
    stop()
    stopFlag.set(false)
  }

  /** stream a synthesized sentence through the persistent AudioTrack so Android keeps the audio pipeline active with the screen off */
  fun playPcmContinuous(p: PiperPcm): JSONObject {
    if (stopFlag.get()) return JSONObject().put("ok", true).put("canceled", true)
    return try {
      val pcm = p.pcm
      var track = acquireStreamTrack(p.sampleRate)
      var off = 0
      var retried = false
      while (off < pcm.size && !stopFlag.get()) {
        val len = minOf(2048, pcm.size - off)
        val written = track.write(pcm, off, len)
        if (written <= 0) {
          if (!retried && !stopFlag.get()) {
            retried = true
            synchronized(trackLock) {
              try { track.stop(); track.release() } catch (_: Exception) {}
              if (activeTrack === track) { activeTrack = null; activeTrackRate = 0 }
            }
            track = acquireStreamTrack(p.sampleRate)
            continue
          }
          break
        }
        off += written
      }
      JSONObject().put("ok", true).put("canceled", stopFlag.get())
    } catch (e: Throwable) {
      JSONObject().put("ok", false).put("error", e.message ?: e.javaClass.simpleName)
    }
  }

  fun endStream() {
    val t: AudioTrack?
    val rate: Int
    synchronized(trackLock) {
      t = activeTrack
      rate = activeTrackRate
      activeTrack = null
      activeTrackRate = 0
    }
    if (t != null) {
      try {
        if (!stopFlag.get() && t.state == AudioTrack.STATE_INITIALIZED && t.playState == AudioTrack.PLAYSTATE_PLAYING) {
          val pad = ShortArray(((if (rate > 0) rate else 22050) * 0.14).toInt().coerceAtLeast(1024))
          t.write(pad, 0, pad.size)
          try { Thread.sleep(160) } catch (_: InterruptedException) {}
        }
      } catch (_: Exception) {}
      try { t.stop(); t.release() } catch (_: Exception) {}
    }
  }

  /** play sound that was made before; returns when it has been played or stop() was called */
  fun playPcm(p: PiperPcm): JSONObject {
    beginStream()
    val res = playPcmContinuous(p)
    if (!stopFlag.get()) endStream()
    return res
  }

  fun speakLocal(ctx: Context, voiceId: String, text: String, rate: Float, volume: Float): JSONObject {
    stop()
    stopFlag.set(false)
    val clean = text.trim()
    if (clean.isEmpty()) return JSONObject().put("ok", true)
    if (ensureEngine(ctx, voiceId) == null) return JSONObject().put("ok", false).put("error", "Piper voice not installed")
    val p = synthPcm(ctx, voiceId, clean, rate, volume) ?: return JSONObject().put("ok", true).put("canceled", stopFlag.get())
    if (stopFlag.get()) return JSONObject().put("ok", true).put("canceled", true)
    return playPcm(p)
  }

  fun stop() {
    stopFlag.set(true)
    synchronized(trackLock) {
      val t = activeTrack
      activeTrack = null
      activeTrackRate = 0
      if (t != null) {
        try { t.pause(); t.flush(); t.stop(); t.release() } catch (_: Exception) {}
      }
    }
  }
}
