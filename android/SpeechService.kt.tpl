// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Bro. Ed
package __PKG__

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.graphics.drawable.Icon
import android.media.AudioAttributes
import android.media.AudioFocusRequest
import android.media.AudioManager
import android.media.MediaMetadata
import android.media.session.MediaSession
import android.media.session.PlaybackState
import android.os.Build
import android.os.Bundle
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import android.speech.tts.TextToSpeech
import android.speech.tts.UtteranceProgressListener
import org.json.JSONArray
import org.json.JSONObject
import java.util.Locale

// Reading aloud that goes on with the screen off. The page hands over a whole playlist (verse by verse, several chapters
// ahead) and this foreground service speaks it with Android's own text-to-speech, so nothing depends on the web page being
// awake: the service holds audio focus for the whole reading, keeps the CPU awake (wake lock) and shows a media notification
// with previous / pause / next / stop that also appears on the lock screen. Pieces are queued two ahead, so there is no gap
// between verses. The page hears what is being read through SpeechState.sink (window.__twTts).
object SpeechState {
  @Volatile var sink: ((String) -> Unit)? = null
  @Volatile var playing = false
  @Volatile var paused = false
  @Volatile var index = 0
  @Volatile var total = 0
  @Volatile var snapshot = "{}"
  fun emit(json: String) { try { sink?.invoke(json) } catch (e: Exception) { /* the page is gone */ } }
}

class SpeechService : Service() {
  companion object {
    @Volatile var instance: SpeechService? = null
    @Volatile var pendingStart: String? = null
    val pendingAppends = ArrayList<String>()
    const val CHANNEL = "timotheos_speech"
    const val NOTE_ID = 7420
    const val ACT_PAUSE = "org.timotheos.bible.SPEECH_PAUSE"
    const val ACT_PREV = "org.timotheos.bible.SPEECH_PREV"
    const val ACT_NEXT = "org.timotheos.bible.SPEECH_NEXT"
    const val ACT_STOP = "org.timotheos.bible.SPEECH_STOP"
    const val ACT_BEGIN = "org.timotheos.bible.SPEECH_BEGIN"

    fun begin(ctx: Context, json: String) {
      synchronized(pendingAppends) { pendingAppends.clear() }
      pendingStart = json
      val i = Intent(ctx, SpeechService::class.java).setAction(ACT_BEGIN)
      if (Build.VERSION.SDK_INT >= 26) ctx.startForegroundService(i) else ctx.startService(i)
    }

    fun enqueueAppend(json: String) {
      if (pendingStart != null || instance == null) {
        synchronized(pendingAppends) { pendingAppends.add(json) }
      } else {
        instance?.append(json)
      }
    }
  }

  private val main = Handler(Looper.getMainLooper())
  private var tts: TextToSpeech? = null
  private var ready = false
  private var failed = false
  private var whenReady: Runnable? = null

  private val piecesLock = Any()
  private val pieces = ArrayList<JSONObject>()
  private var loop = false
  private var hasMore = false
  private var fillRetries = 0
  private var voiceId = ""
  private var lang = ""
  private var rate = 1f
  private var pitch = 1f
  private var volume = 1f
  private var ctx = ""
  private var label = ""
  private var gen = 0
  private var cur = 0          // the piece being read (counts on past the end of the list when it loops)
  private var queued = -1      // the last piece handed to the engine
  private var playing = false
  private var paused = false
  private var focusAt = 0L
  private var session: MediaSession? = null
  private var wake: PowerManager.WakeLock? = null
  private var focusReq: AudioFocusRequest? = null
  private var wasPlayingBeforeLoss = false

  override fun onBind(intent: Intent?): IBinder? = null

  override fun onCreate() {
    super.onCreate()
    instance = this
    val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
    if (Build.VERSION.SDK_INT >= 26) {
      val ch = NotificationChannel(CHANNEL, "Reading aloud", NotificationManager.IMPORTANCE_LOW)
      ch.description = "The player shown while Timotheos reads aloud"
      ch.setShowBadge(false)
      nm.createNotificationChannel(ch)
    }
    try {
      val s = MediaSession(this, "TimotheosSpeech")
      s.setCallback(object : MediaSession.Callback() {
        override fun onPlay() { main.post { if (paused) resume() } }
        override fun onPause() { main.post { if (!paused) pause() } }
        override fun onSkipToNext() { main.post { skip(1) } }
        override fun onSkipToPrevious() { main.post { skip(-1) } }
        override fun onStop() { main.post { finish("stopped") } }
      })
      session = s
    } catch (e: Exception) { session = null }
  }

  override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
    val act = intent?.action
    // a foreground service must show its notification at once, whatever else it was asked
    startFg()
    when (act) {
      ACT_BEGIN -> { val j = pendingStart; pendingStart = null; if (j != null) begin(j) else finish("stopped") }
      ACT_PAUSE -> if (paused) resume() else pause()
      ACT_PREV -> skip(-1)
      ACT_NEXT -> skip(1)
      ACT_STOP -> finish("stopped")
      else -> if (!playing && !paused) finish("stopped")
    }
    return START_NOT_STICKY
  }

  private fun startFg() {
    val n = note()
    if (Build.VERSION.SDK_INT >= 29) startForeground(NOTE_ID, n, android.content.pm.ServiceInfo.FOREGROUND_SERVICE_TYPE_MEDIA_PLAYBACK)
    else startForeground(NOTE_ID, n)
  }

  private fun pi(act: String, code: Int): PendingIntent {
    val i = Intent(this, SpeechService::class.java).setAction(act)
    return PendingIntent.getService(this, code, i, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE)
  }

  private fun action(icon: Int, title: String, act: String, code: Int): Notification.Action =
    Notification.Action.Builder(Icon.createWithResource(this, icon), title, pi(act, code)).build()

  private fun note(): Notification {
    val b = if (Build.VERSION.SDK_INT >= 26) Notification.Builder(this, CHANNEL) else Notification.Builder(this)
    val open = packageManager.getLaunchIntentForPackage(packageName)
    val content = if (open != null) PendingIntent.getActivity(this, 0, open, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE) else null
    b.setSmallIcon(android.R.drawable.ic_btn_speak_now)
      .setContentTitle(if (label.isEmpty()) "Timotheos" else label)
      .setContentText(if (paused) "Paused" else "Reading aloud")
      .setOngoing(true)
      .setOnlyAlertOnce(true)
      .setShowWhen(false)
      .setVisibility(Notification.VISIBILITY_PUBLIC)
    if (content != null) b.setContentIntent(content)
    b.addAction(action(android.R.drawable.ic_media_previous, "Previous verse", ACT_PREV, 1))
    b.addAction(action(if (paused) android.R.drawable.ic_media_play else android.R.drawable.ic_media_pause, if (paused) "Continue" else "Pause", ACT_PAUSE, 2))
    b.addAction(action(android.R.drawable.ic_media_next, "Next verse", ACT_NEXT, 3))
    b.addAction(action(android.R.drawable.ic_menu_close_clear_cancel, "Stop", ACT_STOP, 4))
    val st = Notification.MediaStyle().setShowActionsInCompactView(0, 1, 2)
    session?.let { st.setMediaSession(it.sessionToken) }
    b.setStyle(st)
    return b.build()
  }

  private fun refreshUi() {
    try { (getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager).notify(NOTE_ID, note()) } catch (e: Exception) { /* keep going */ }
    try {
      val s = session ?: return
      val acts = PlaybackState.ACTION_PLAY or PlaybackState.ACTION_PAUSE or PlaybackState.ACTION_PLAY_PAUSE or
        PlaybackState.ACTION_SKIP_TO_NEXT or PlaybackState.ACTION_SKIP_TO_PREVIOUS or PlaybackState.ACTION_STOP
      val state = if (paused) PlaybackState.STATE_PAUSED else PlaybackState.STATE_PLAYING
      s.setPlaybackState(PlaybackState.Builder().setActions(acts).setState(state, PlaybackState.PLAYBACK_POSITION_UNKNOWN, 1f).build())
      s.setMetadata(MediaMetadata.Builder().putString(MediaMetadata.METADATA_KEY_TITLE, if (label.isEmpty()) "Timotheos" else label)
        .putString(MediaMetadata.METADATA_KEY_ARTIST, "Timotheos").build())
      s.isActive = true
    } catch (e: Exception) { /* the notification still works */ }
  }

  // ---- the reading ----

  private fun begin(json: String) {
    try {
      val o = JSONObject(json)
      val arr = o.getJSONArray("pieces")
      val extra = ArrayList<String>()
      synchronized(pendingAppends) { extra.addAll(pendingAppends); pendingAppends.clear() }
      synchronized(piecesLock) {
        pieces.clear()
        for (k in 0 until arr.length()) pieces.add(arr.getJSONObject(k))
        for (ej in extra) {
          try {
            val ea = JSONArray(ej)
            for (k in 0 until ea.length()) pieces.add(ea.getJSONObject(k))
          } catch (e: Exception) { /* ignore malformed buffered append */ }
        }
      }
      loop = o.optBoolean("loop", false)
      hasMore = o.optBoolean("hasMore", false)
      voiceId = o.optString("voice", ""); lang = o.optString("lang", "")
      rate = o.optDouble("rate", 1.0).toFloat(); pitch = o.optDouble("pitch", 1.0).toFloat(); volume = o.optDouble("volume", 1.0).toFloat()
      ctx = o.optString("ctx", ""); label = o.optString("label", "")
      val start = o.optInt("start", 0).coerceIn(0, (pieces.size - 1).coerceAtLeast(0))
      if (pieces.isEmpty()) { finish("stopped"); return }
      playing = true; paused = false; fillRetries = 0; retriedPieces.clear()
      acquire()
      refreshUi()
      publish()
      withEngine { speakFrom(start) }
    } catch (e: Exception) { SpeechState.emit("{\"t\":\"err\",\"msg\":\"" + (e.message ?: "bad playlist").replace("\"", "'") + "\"}"); finish("error") }
  }

  fun append(json: String) {
    try {
      val arr = JSONArray(json)
      synchronized(piecesLock) {
        for (k in 0 until arr.length()) pieces.add(arr.getJSONObject(k))
      }
      publish()
      if (playing && !paused) fill()
    } catch (e: Exception) { /* keep what is queued */ }
  }

  fun setHasMore(more: Boolean) {
    hasMore = more
  }

  fun seek(index: Int) {
    if (!playing || pieces.isEmpty()) return
    val i = index.coerceIn(0, pieces.size - 1)
    val base = cur - (if (loop) cur % pieces.size else 0)
    cur = base + i
    val l = at(cur).optString("l", "")
    if (l.isNotEmpty()) label = l
    if (!paused) {
      speakFrom(cur)
    } else {
      gen++
      try { tts?.stop() } catch (e: Exception) { /* idle */ }
      try { PiperEngine.stop() } catch (_: Throwable) {}
    }
    refreshUi(); publish(); emitState()
  }

  private fun isPiper(): Boolean = voiceId.startsWith("piper:")

  private fun withEngine(run: () -> Unit) {
    if (isPiper()) { run(); return }
    if (ready) { run(); return }
    whenReady = Runnable { run() }
    if (tts == null) {
      tts = TextToSpeech(applicationContext) { status ->
        main.post {
          if (status == TextToSpeech.SUCCESS) {
            ready = true
            try {
              tts?.setAudioAttributes(AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build())
              tts?.setOnUtteranceProgressListener(listener)
            } catch (e: Exception) { /* defaults */ }
            val r = whenReady; whenReady = null; r?.run()
          } else {
            failed = true
            SpeechState.emit("{\"t\":\"err\",\"msg\":\"The text-to-speech engine did not start\"}")
            finish("error")
          }
        }
      }
    }
  }

  private val retriedPieces = HashSet<Int>()

  private val listener = object : UtteranceProgressListener() {
    override fun onStart(id: String?) { val p = parse(id) ?: return; main.post { started(p.first, p.second) } }
    override fun onDone(id: String?) { val p = parse(id) ?: return; main.post { done(p.first, p.second) } }
    @Deprecated("Superseded by onError(String, Int)")
    override fun onError(id: String?) { val p = parse(id) ?: return; main.post { onUtteranceError(p.first, p.second) } }
    override fun onError(id: String?, code: Int) { val p = parse(id) ?: return; main.post { onUtteranceError(p.first, p.second) } }
  }

  private fun parse(id: String?): Pair<Int, Int>? {
    if (id == null) return null
    val a = id.split(":"); if (a.size != 2) return null
    return try { Pair(a[0].toInt(), a[1].toInt()) } catch (e: Exception) { null }
  }

  private fun at(n: Int): JSONObject = pieces[if (loop) n % pieces.size else n]

  private fun applyVoice() {
    val t = tts ?: return
    try {
      var set = false
      if (voiceId.isNotEmpty()) {
        val v = t.voices?.firstOrNull { it.name == voiceId }
        if (v != null) { t.voice = v; set = true }
      }
      if (!set && lang.isNotEmpty()) t.language = Locale.forLanguageTag(lang)
      t.setSpeechRate(rate); t.setPitch(pitch)
    } catch (e: Exception) { /* the engine's own voice */ }
  }

  private fun speakFrom(n: Int) {
    gen++
    val g = gen
    try { tts?.stop() } catch (e: Exception) { /* idle */ }
    try { PiperEngine.stop() } catch (_: Throwable) {}
    if (!requestFocus()) { /* speak anyway: some devices refuse focus while another app plays */ }
    cur = n; queued = n - 1
    focusAt = System.currentTimeMillis()
    acquire()
    if (isPiper()) {
      startPiperLoop(g, n)
      return
    }
    if (tts == null) return
    applyVoice()
    fill()
  }

  private fun onUtteranceError(g: Int, n: Int) {
    if (g != gen || !playing || paused) return
    // Retry a transiently failed utterance once instead of silently skipping the verse/piece
    if (retriedPieces.add(n)) {
      val retryGen = gen
      main.postDelayed({
        if (retryGen == gen && playing && !paused) speakFrom(n)
      }, 180)
      return
    }
    done(g, n)
  }

  private fun startPiperLoop(g: Int, startIdx: Int) {
    Thread({
      try { android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_AUDIO) } catch (_: Throwable) {}
      var idx = startIdx
      val ex = java.util.concurrent.Executors.newSingleThreadExecutor { r ->
        Thread({
          try { android.os.Process.setThreadPriority(android.os.Process.THREAD_PRIORITY_MORE_FAVORABLE) } catch (_: Throwable) {}
          r.run()
        }, "TimotheosPiperSynth").apply { isDaemon = false }
      }
      val ahead = HashMap<Int, java.util.concurrent.Future<PiperEngine.PiperPcm?>>()
      PiperEngine.beginStream()
      try {
        while (g == gen && playing && !paused) {
          val piece: JSONObject? = synchronized(piecesLock) {
            if (pieces.isEmpty()) null
            else if (loop) pieces[idx % pieces.size]
            else if (idx < pieces.size) pieces[idx]
            else null
          }
          if (piece == null) {
            if (!loop && hasMore) {
              main.post { if (g == gen && !paused) SpeechState.emit("{\"t\":\"need\"}") }
              var waited = 0
              while (waited < 15000 && g == gen && playing && !paused) {
                val hasNow = synchronized(piecesLock) { idx < pieces.size }
                if (hasNow) break
                if (waited == 5000 || waited == 10000) {
                  main.post { if (g == gen && !paused) SpeechState.emit("{\"t\":\"need\"}") }
                }
                try { Thread.sleep(150) } catch (_: InterruptedException) { break }
                waited += 150
              }
              val readyNow = synchronized(piecesLock) { idx < pieces.size }
              if (readyNow) continue
            }
            if (g == gen && playing && !paused) {
              main.post {
                if (g == gen && playing && !paused) {
                  SpeechState.emit("{\"t\":\"end\"}")
                  finish("ended")
                }
              }
            }
            break
          }
          val curIdx = idx
          queued = curIdx
          main.post { started(g, curIdx) }
          val txt = piece.optString("t", "").trim()
          if (txt.isNotEmpty()) {
            val vId = voiceId; val rt = rate; val vol = volume
            fun order(n: Int, t: String): java.util.concurrent.Future<PiperEngine.PiperPcm?> {
              val f = java.util.concurrent.FutureTask<PiperEngine.PiperPcm?> { PiperEngine.synthPcm(applicationContext, vId, t, rt, vol) }
              ex.execute(f); return f
            }
            val mine = ahead.remove(curIdx) ?: order(curIdx, txt)
            for (k in 1..2) {
              val nx = curIdx + k
              if (ahead.containsKey(nx)) continue
              val nt = synchronized(piecesLock) { if (nx < pieces.size) pieces[nx].optString("t", "").trim() else "" }
              if (nt.isNotEmpty()) ahead[nx] = order(nx, nt)
            }
            var res = JSONObject().put("ok", true)
            try {
              var pcm: PiperEngine.PiperPcm? = null
              while (g == gen && playing && !paused) {
                try { pcm = mine.get(300, java.util.concurrent.TimeUnit.MILLISECONDS); break }
                catch (_: java.util.concurrent.TimeoutException) { /* still synthesizing */ }
                catch (_: java.util.concurrent.ExecutionException) { break }
              }
              if (pcm == null && g == gen && playing && !paused && PiperEngine.isInstalled(applicationContext, vId.removePrefix("piper:"))) {
                // Retry once on transient synthesis miss so words are not silently skipped
                pcm = PiperEngine.synthPcm(applicationContext, vId, txt, rt, vol)
              }
              if (g == gen && playing && !paused) {
                res = if (pcm != null) {
                  PiperEngine.playPcmContinuous(pcm)
                } else if (!PiperEngine.isInstalled(applicationContext, vId.removePrefix("piper:"))) {
                  JSONObject().put("ok", false).put("error", "Piper voice not installed")
                } else {
                  JSONObject().put("ok", true)
                }
              }
            } catch (_: InterruptedException) { break }
            if (g != gen || !playing || paused) break
            if (!res.optBoolean("ok", true) && !res.optBoolean("canceled", false)) {
              val errMsg = res.optString("error", "Piper speech error").replace("\"", "'")
              main.post {
                if (g == gen) {
                  SpeechState.emit("{\"t\":\"err\",\"msg\":\"$errMsg\"}")
                  finish("error")
                }
              }
              break
            }
          }
          if (g != gen || !playing || paused) break
          cur = curIdx
          idx++
        }
      } finally {
        ex.shutdownNow()
        if (g == gen) PiperEngine.endStream()
      }
    }, "TimotheosPiperPlay").apply { isDaemon = false; start() }
  }

  private fun total(): Int = if (loop) Int.MAX_VALUE else pieces.size

  private fun fill() {
    if (isPiper()) return
    val t = tts ?: return
    val g = gen
    while (queued + 1 < total() && queued + 1 < cur + 2) {
      val n = queued + 1
      val p = at(n)
      val params = Bundle(); params.putFloat(TextToSpeech.Engine.KEY_PARAM_VOLUME, volume)
      val r = t.speak(p.optString("t", ""), TextToSpeech.QUEUE_ADD, params, "$g:$n")
      if (r != TextToSpeech.SUCCESS) {
        if (fillRetries < 4) {
          fillRetries++
          main.postDelayed({ if (playing && !paused && g == gen) fill() }, 400)
        }
        break
      }
      fillRetries = 0
      queued = n
    }
  }

  private fun started(g: Int, n: Int) {
    if (g != gen) return
    cur = n
    val p = at(n)
    val l = p.optString("l", "")
    if (l.isNotEmpty() && l != label) { label = l; refreshUi() }
    publish()
    SpeechState.emit("{\"t\":\"piece\",\"i\":" + (if (loop) n % pieces.size else n) + "}")
    if (!loop && hasMore && pieces.size - n <= 20) SpeechState.emit("{\"t\":\"need\"}")
  }

  private fun done(g: Int, n: Int) {
    if (g != gen) return
    if (n > cur) cur = n
    if (!loop && n + 1 >= pieces.size) {
      if (hasMore) {
        // more chapters remain in the Bible: ask the page to top up and allow time for fetch/wake
        SpeechState.emit("{\"t\":\"need\"}")
        main.postDelayed({
          if (g == gen && !paused && cur == n && queued + 1 >= pieces.size) SpeechState.emit("{\"t\":\"need\"}")
        }, 2500)
        main.postDelayed({
          if (g == gen && !paused && cur == n && queued + 1 >= pieces.size) {
            SpeechState.emit("{\"t\":\"end\"}")
            finish("ended")
          }
        }, 8000)
      } else {
        main.postDelayed({
          if (g == gen && !paused && cur == n && queued + 1 >= pieces.size) {
            SpeechState.emit("{\"t\":\"end\"}")
            finish("ended")
          }
        }, 500)
      }
      return
    }
    fill()
  }

  fun skip(d: Int) {
    if (!playing || pieces.isEmpty()) return
    val base = cur - (if (loop) cur % pieces.size else 0)
    val i = if (loop) cur % pieces.size else cur
    val g = at(cur).optInt("g", 0)
    var target = i
    if (d > 0) {
      var k = i; while (k < pieces.size && pieces[k].optInt("g", 0) <= g) k++
      if (k >= pieces.size) { if (loop) k = 0 else { return } }
      target = k
    } else {
      var k = i; while (k >= 0 && pieces[k].optInt("g", 0) >= g) k--
      if (k < 0) { target = 0 } else { val pg = pieces[k].optInt("g", 0); while (k > 0 && pieces[k - 1].optInt("g", 0) == pg) k--; target = k }
    }
    cur = base + target
    if (paused) { paused = false; acquire() }
    speakFrom(cur)
    refreshUi(); publish(); emitState()
  }

  fun pause() {
    if (!playing || paused) return
    paused = true; gen++
    try { tts?.stop() } catch (e: Exception) { /* idle */ }
    try { PiperEngine.stop() } catch (_: Throwable) {}
    refreshUi(); publish(); emitState()
  }

  fun resume() {
    if (!playing || !paused) return
    paused = false
    acquire()
    speakFrom(cur)      // the piece that was being read is read again from its start
    refreshUi(); publish(); emitState()
  }

  fun stopNow() { main.post { finish("stopped") } }

  private fun finish(why: String) {
    playing = false; paused = false; gen++
    try { tts?.stop() } catch (e: Exception) { /* idle */ }
    try { PiperEngine.stop() } catch (_: Throwable) {}
    abandonFocus()
    releaseWake()
    try { session?.isActive = false } catch (e: Exception) { /* gone */ }
    SpeechState.playing = false; SpeechState.paused = false; SpeechState.snapshot = "{}"
    SpeechState.emit("{\"t\":\"state\",\"playing\":false,\"paused\":false,\"why\":\"" + why + "\"}")
    stopForegroundCompat()
    stopSelf()
  }

  @Suppress("DEPRECATION")
  private fun stopForegroundCompat() {
    try { stopForeground(true) } catch (e: Exception) { /* not in the foreground */ }
  }

  private fun emitState() {
    SpeechState.emit("{\"t\":\"state\",\"playing\":" + playing + ",\"paused\":" + paused + "}")
  }

  /** what the page may ask for when it comes back (state() and snapshot()) */
  private fun publish() {
    SpeechState.playing = playing; SpeechState.paused = paused
    SpeechState.index = if (pieces.isEmpty()) 0 else (if (loop) cur % pieces.size else Math.min(cur, pieces.size - 1))
    SpeechState.total = pieces.size
  }

  fun buildSnapshot(): String {
    return try {
      val o = JSONObject()
      val idx = if (pieces.isEmpty()) 0 else (if (loop) cur % pieces.size else Math.min(cur, pieces.size - 1))
      o.put("playing", playing); o.put("paused", paused); o.put("idx", idx); o.put("loop", loop); o.put("ctx", ctx); o.put("label", label)
      val a = JSONArray()
      synchronized(piecesLock) {
        for (p in pieces) { val q = JSONObject(); q.put("g", p.optInt("g", 0)); q.put("l", p.optString("l", "")); q.put("r", p.optString("r", "")); a.put(q) }
      }
      o.put("pieces", a)
      o.toString()
    } catch (e: Exception) { "{}" }
  }

  // ---- audio focus, wake lock ----

  private val focusListener = AudioManager.OnAudioFocusChangeListener { change ->
    main.post {
      when (change) {
        AudioManager.AUDIOFOCUS_LOSS, AudioManager.AUDIOFOCUS_LOSS_TRANSIENT -> {
          // a call or another player; a loss right after our own start is the engine's own focus request, not a reason to stop
          if (playing && !paused && System.currentTimeMillis() - focusAt > 1500) { wasPlayingBeforeLoss = true; pause() }
        }
        AudioManager.AUDIOFOCUS_GAIN -> { if (wasPlayingBeforeLoss && paused) { wasPlayingBeforeLoss = false; resume() } }
      }
    }
  }

  private fun requestFocus(): Boolean {
    val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return false
    val attrs = AudioAttributes.Builder().setUsage(AudioAttributes.USAGE_MEDIA).setContentType(AudioAttributes.CONTENT_TYPE_SPEECH).build()
    return if (Build.VERSION.SDK_INT >= 26) {
      if (focusReq == null) focusReq = AudioFocusRequest.Builder(AudioManager.AUDIOFOCUS_GAIN).setAudioAttributes(attrs).setOnAudioFocusChangeListener(focusListener).build()
      am.requestAudioFocus(focusReq!!) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED
    } else {
      legacyFocus(am)
    }
  }

  @Suppress("DEPRECATION")
  private fun legacyFocus(am: AudioManager): Boolean =
    am.requestAudioFocus(focusListener, AudioManager.STREAM_MUSIC, AudioManager.AUDIOFOCUS_GAIN) == AudioManager.AUDIOFOCUS_REQUEST_GRANTED

  @Suppress("DEPRECATION")
  private fun legacyAbandon(am: AudioManager) { am.abandonAudioFocus(focusListener) }

  private fun abandonFocus() {
    val am = getSystemService(Context.AUDIO_SERVICE) as? AudioManager ?: return
    try {
      if (Build.VERSION.SDK_INT >= 26) { focusReq?.let { am.abandonAudioFocusRequest(it) } } else { legacyAbandon(am) }
    } catch (e: Exception) { /* none held */ }
  }

  private fun acquire() {
    try {
      if (wake == null) {
        wake = (getSystemService(Context.POWER_SERVICE) as PowerManager).newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "timotheos:speech").apply {
          setReferenceCounted(false)
        }
      }
      wake?.acquire(6 * 60 * 60 * 1000L)
    } catch (e: Exception) { /* the foreground service alone keeps it going */ }
  }

  private fun releaseWake() { try { if (wake?.isHeld == true) wake?.release() } catch (e: Exception) { /* released */ } }

  override fun onDestroy() {
    playing = false
    try { PiperEngine.stop() } catch (_: Throwable) {}
    releaseWake(); abandonFocus()
    try { tts?.stop(); tts?.shutdown() } catch (e: Exception) { /* gone */ }
    tts = null; ready = false
    try { session?.release() } catch (e: Exception) { /* gone */ }
    session = null
    instance = null
    super.onDestroy()
  }
}
