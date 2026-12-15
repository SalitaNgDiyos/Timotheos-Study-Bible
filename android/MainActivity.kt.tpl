// SPDX-License-Identifier: AGPL-3.0-or-later
// Copyright (C) 2026 Edmund P. Valdez
package __PKG__

import android.app.Activity
import android.app.NotificationManager
import android.Manifest
import android.content.ContentValues
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.os.Environment
import android.os.PowerManager
import android.graphics.Color
import android.net.Uri
import android.provider.DocumentsContract
import android.provider.MediaStore
import android.provider.OpenableColumns
import android.provider.Settings
import android.util.Base64
import org.json.JSONArray
import org.json.JSONObject
import android.os.Build
import android.os.Bundle
import android.view.View
import android.view.WindowManager
import android.webkit.JavascriptInterface
import android.webkit.WebView
import androidx.core.content.FileProvider
import androidx.core.view.ViewCompat
import androidx.core.view.WindowCompat
import androidx.core.view.WindowInsetsCompat
import androidx.core.view.WindowInsetsControllerCompat
import java.io.BufferedOutputStream
import java.io.File
import java.io.FileInputStream
import java.io.FileOutputStream
import java.util.zip.ZipEntry
import java.util.zip.ZipOutputStream

// Android 15 draws every app under the status bar and the navigation bar. The web view is kept between them:
// the content view gets the size of the bars (and of the keyboard) as padding, and the page tells us which colour
// to paint behind the bars and whether their icons must be light or dark (TwBars.set).
// On the Bible view the page asks for the navigation bar to be see-through (TwBars.edge(true)): the web view then
// reaches the bottom of the screen and the text runs under the bar; the page learns the bar's height as --nav-h.
class MainActivity : TauriActivity() {
  private var web: WebView? = null
  private var content: View? = null
  private var lastInsets: WindowInsetsCompat? = null
  private var edge = false
  private var hideStatusBar = false
  private var bibleMode = false
  private var bibleModeScope = "all"
  private var dndApplied = false
  private var prevDndFilter = NotificationManager.INTERRUPTION_FILTER_ALL
  private var prevPolicy: NotificationManager.Policy? = null
  private var policyChanged = false

  override fun onCreate(savedInstanceState: Bundle?) {
    WindowCompat.setDecorFitsSystemWindows(window, false)
    super.onCreate(savedInstanceState)
    window.decorView.setBackgroundColor(Color.parseColor("#0d0f13"))
    @Suppress("DEPRECATION") window.navigationBarColor = Color.TRANSPARENT
    if (Build.VERSION.SDK_INT >= 29) window.isNavigationBarContrastEnforced = false   // no grey veil behind the buttons
    if (Build.VERSION.SDK_INT >= 28) window.attributes.layoutInDisplayCutoutMode = if (Build.VERSION.SDK_INT >= 30) WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_ALWAYS else WindowManager.LayoutParams.LAYOUT_IN_DISPLAY_CUTOUT_MODE_SHORT_EDGES
    val c = findViewById<View>(android.R.id.content); content = c
    ViewCompat.setOnApplyWindowInsetsListener(c) { v, insets -> lastInsets = insets; pad(v, insets); WindowInsetsCompat.CONSUMED }
    ViewCompat.requestApplyInsets(c)
  }

  private fun pad(v: View, insets: WindowInsetsCompat) {
    val bars = insets.getInsets(WindowInsetsCompat.Type.systemBars() or WindowInsetsCompat.Type.displayCutout())
    val cutout = insets.getInsets(WindowInsetsCompat.Type.displayCutout())
    val ime = insets.getInsets(WindowInsetsCompat.Type.ime())
    val top = if (hideStatusBar) 0 else bars.top
    val bottom = if (ime.bottom > 0) ime.bottom else if (edge) 0 else bars.bottom
    v.setPadding(bars.left, top, bars.right, bottom)
    val h = bars.bottom / resources.displayMetrics.density
    web?.evaluateJavascript("document.documentElement.style.setProperty('--nav-h','${h}px')", null)
  }

  private fun applyStatusBar(hide: Boolean) {
    try {
      val c = WindowCompat.getInsetsController(window, window.decorView)
      c.systemBarsBehavior = WindowInsetsControllerCompat.BEHAVIOR_SHOW_TRANSIENT_BARS_BY_SWIPE
      if (hide) c.hide(WindowInsetsCompat.Type.statusBars())
      else c.show(WindowInsetsCompat.Type.statusBars())
      val v = content; val i = lastInsets
      if (v != null && i != null) pad(v, i)
    } catch (e: Exception) { /* keep as is */ }
  }

  private fun applyBibleModeDnd(active: Boolean) {
    try {
      if (active) window.addFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
      else window.clearFlags(WindowManager.LayoutParams.FLAG_KEEP_SCREEN_ON)
    } catch (e: Exception) { /* keep as is */ }
    try {
      val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
      if (active) {
        if (nm.isNotificationPolicyAccessGranted) {
          if (!dndApplied) {
            prevDndFilter = nm.currentInterruptionFilter
            prevPolicy = nm.notificationPolicy
          }
          val mediaCat = if (Build.VERSION.SDK_INT >= 28) NotificationManager.Policy.PRIORITY_CATEGORY_MEDIA else 0
          val cats = when (bibleModeScope) {
            "notifications" -> mediaCat or NotificationManager.Policy.PRIORITY_CATEGORY_CALLS or NotificationManager.Policy.PRIORITY_CATEGORY_REPEAT_CALLERS or NotificationManager.Policy.PRIORITY_CATEGORY_ALARMS
            "calls" -> mediaCat or NotificationManager.Policy.PRIORITY_CATEGORY_ALARMS
            else -> mediaCat
          }
          nm.notificationPolicy = NotificationManager.Policy(
            cats,
            NotificationManager.Policy.PRIORITY_SENDERS_ANY,
            NotificationManager.Policy.PRIORITY_SENDERS_STARRED
          )
          policyChanged = true
          nm.setInterruptionFilter(NotificationManager.INTERRUPTION_FILTER_PRIORITY)
          dndApplied = true
        }
      } else if (dndApplied) {
        if (nm.isNotificationPolicyAccessGranted) {
          if (policyChanged && prevPolicy != null) { nm.notificationPolicy = prevPolicy; policyChanged = false }
          nm.setInterruptionFilter(prevDndFilter)
        }
        dndApplied = false
      }
    } catch (e: Exception) { /* keep as is */ }
  }

  override fun onWindowFocusChanged(hasFocus: Boolean) {
    super.onWindowFocusChanged(hasFocus)
    if (hasFocus && hideStatusBar) applyStatusBar(true)
  }

  override fun onResume() {
    super.onResume()
    if (bibleMode) applyBibleModeDnd(true)
    if (hideStatusBar) applyStatusBar(true)
  }

  override fun onWebViewCreate(webView: WebView) {
    web = webView
    webView.setBackgroundColor(Color.parseColor("#0d0f13"))
    webView.settings.setSupportZoom(false)          // the page never zooms; a pinch on module text changes its size (see app.js)
    webView.settings.builtInZoomControls = false
    webView.settings.displayZoomControls = false
    webView.addJavascriptInterface(Bars(), "TwBars")
    webView.addJavascriptInterface(Files(), "TwFiles")
    webView.addJavascriptInterface(Speech(), "TwSpeech")
    webView.addJavascriptInterface(PiperBridge(), "TwPiper")
    // what the reading service says goes to the page (window.__twTts), as long as the page is there
    SpeechState.sink = { json -> runOnUiThread { web?.evaluateJavascript("window.__twTts && window.__twTts($json)", null) } }
  }

  override fun onPause() {
    if (dndApplied) applyBibleModeDnd(false)
    try { web?.evaluateJavascript("window.__twFlushState && window.__twFlushState()", null) } catch (e: Exception) { /* closing */ }
    super.onPause()
  }

  override fun onStop() {
    if (dndApplied) applyBibleModeDnd(false)
    try { web?.evaluateJavascript("window.__twFlushState && window.__twFlushState()", null) } catch (e: Exception) { /* closing */ }
    super.onStop()
  }

  override fun onDestroy() {
    if (dndApplied) applyBibleModeDnd(false)
    SpeechState.sink = null
    super.onDestroy()
  }

  // Exports (topics, verse lists, reading plans): the page writes the file into the app's own "exports" folder and
  // then asks for it to be saved where the user chooses (Android's own "Save to" screen, e.g. Downloads or Drive).
  // The page hears the outcome through window.__twSaved("saved" | "cancelled" | "failed").
  private var pendingSave: File? = null
  private val saveRequest = 7411
  private val backupTreeRequest = 7413
  private val backupOpenRequest = 7414
  private fun saved(how: String) { web?.evaluateJavascript("window.__twSaved && window.__twSaved('$how')", null) }
  private fun jsCall(code: String) { runOnUiThread { web?.evaluateJavascript(code, null) } }

  private fun treeLabel(treeUri: Uri): String {
    return try {
      val docId = DocumentsContract.getTreeDocumentId(treeUri)
      val tail = docId.substringAfterLast(':').ifBlank { docId }
      tail.trimEnd('/')
    } catch (_: Exception) { treeUri.lastPathSegment ?: "Selected folder" }
  }

  private fun readUriToJs(uri: Uri) {
    Thread {
      try {
        var name = "backup.tmbak"
        contentResolver.query(uri, arrayOf(OpenableColumns.DISPLAY_NAME), null, null, null)?.use { c ->
          if (c.moveToFirst() && !c.isNull(0)) name = c.getString(0)
        }
        val outFile = File(cacheDir, "timotheos-restore.tmbak")
        var total = 0L
        contentResolver.openInputStream(uri)?.use { inp ->
          FileOutputStream(outFile).use { out ->
            val buf = ByteArray(65536)
            while (true) {
              val n = inp.read(buf)
              if (n <= 0) break
              out.write(buf, 0, n)
              total += n
            }
            out.flush()
          }
        } ?: throw Exception("Could not read file")
        val payload = JSONObject().apply {
          put("ok", true); put("name", name); put("uri", uri.toString()); put("path", outFile.absolutePath); put("sizeBytes", total)
        }.toString()
        jsCall("window.__twBackupRead && window.__twBackupRead(" + JSONObject.quote(payload) + ")")
      } catch (e: Throwable) {
        val payload = JSONObject().apply { put("ok", false); put("error", e.message ?: "Could not read backup") }.toString()
        jsCall("window.__twBackupRead && window.__twBackupRead(" + JSONObject.quote(payload) + ")")
      }
    }.start()
  }

  @Deprecated("Deprecated in Java")
  override fun onActivityResult(requestCode: Int, resultCode: Int, data: Intent?) {
    super.onActivityResult(requestCode, resultCode, data)
    if (requestCode == backupTreeRequest) {
      val uri = data?.data
      if (resultCode != Activity.RESULT_OK || uri == null) {
        jsCall("window.__twBackupFolderPicked && window.__twBackupFolderPicked('')")
        return
      }
      try {
        val flags = (data.flags and (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION))
          .let { if (it == 0) (Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION) else it }
        contentResolver.takePersistableUriPermission(uri, flags)
      } catch (_: Exception) {}
      val label = treeLabel(uri)
      getSharedPreferences("timotheos_backup", Context.MODE_PRIVATE).edit()
        .putString("tree_uri", uri.toString())
        .putString("tree_label", label)
        .apply()
      val payload = JSONObject().apply { put("uri", uri.toString()); put("label", label) }.toString()
      jsCall("window.__twBackupFolderPicked && window.__twBackupFolderPicked(" + JSONObject.quote(payload) + ")")
      return
    }
    if (requestCode == backupOpenRequest) {
      val uri = data?.data
      if (resultCode != Activity.RESULT_OK || uri == null) {
        val payload = JSONObject().apply { put("ok", false); put("canceled", true) }.toString()
        jsCall("window.__twBackupRead && window.__twBackupRead(" + JSONObject.quote(payload) + ")")
        return
      }
      readUriToJs(uri)
      return
    }
    if (requestCode != saveRequest) return
    val src = pendingSave; pendingSave = null
    val uri = data?.data
    if (resultCode != Activity.RESULT_OK || uri == null || src == null) { saved("cancelled"); return }
    try {
      contentResolver.openOutputStream(uri)?.use { out -> src.inputStream().use { it.copyTo(out) } } ?: throw Exception("no stream")
      saved("saved")
    } catch (e: Exception) { saved("failed") }
  }

  // An update that the page has downloaded into the app's cache folder: Android's own installer screen takes it from here
  // (the user taps Install there; Android never installs silently). The first time, Android asks to let this app install apps.
  // The page hears the outcome through window.__twInstall("started" | "permission" | "failed").
  private fun installed(how: String) { web?.evaluateJavascript("window.__twInstall && window.__twInstall('$how')", null) }

  inner class Files {
    @JavascriptInterface
    fun install(path: String) {
      runOnUiThread {
        try {
          val f = File(path).canonicalFile
          // only an .apk inside the app's own cache folder
          if (!f.isFile || !f.name.endsWith(".apk") || !f.path.startsWith(cacheDir.canonicalPath)) { installed("failed"); return@runOnUiThread }
          if (Build.VERSION.SDK_INT >= 26 && !packageManager.canRequestPackageInstalls()) {
            startActivity(Intent(Settings.ACTION_MANAGE_UNKNOWN_APP_SOURCES, Uri.parse("package:$packageName")))
            installed("permission"); return@runOnUiThread
          }
          val uri = FileProvider.getUriForFile(this@MainActivity, "$packageName.updates", f)
          val i = Intent(Intent.ACTION_VIEW)
          i.setDataAndType(uri, "application/vnd.android.package-archive")
          i.addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_ACTIVITY_NEW_TASK)
          startActivity(i); installed("started")
        } catch (e: Exception) { installed("failed") }
      }
    }

    @JavascriptInterface
    fun saveAs(path: String, name: String) {
      runOnUiThread {
        try {
          val f = File(path).canonicalFile
          // only a file of the app's own exports folder may leave this way
          if (!f.isFile || f.parentFile?.name != "exports") { saved("failed"); return@runOnUiThread }
          pendingSave = f
          val i = Intent(Intent.ACTION_CREATE_DOCUMENT)
          i.addCategory(Intent.CATEGORY_OPENABLE)
          i.type = "application/octet-stream"
          i.putExtra(Intent.EXTRA_TITLE, name)
          @Suppress("DEPRECATION") startActivityForResult(i, saveRequest)
        } catch (e: Exception) { pendingSave = null; saved("failed") }
      }
    }

    @JavascriptInterface
    fun sendCorrectionEmail(to: String, subject: String, body: String) {
      runOnUiThread {
        try {
          val i = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:")).apply {
            putExtra(Intent.EXTRA_EMAIL, arrayOf(to))
            putExtra(Intent.EXTRA_SUBJECT, subject)
            putExtra(Intent.EXTRA_TEXT, body)
          }
          startActivity(Intent.createChooser(i, "Send correction email"))
          web?.evaluateJavascript("window.__twEmailSent && window.__twEmailSent('started')", null)
        } catch (e: Exception) {
          try {
            val fallback = Intent(Intent.ACTION_SEND).apply {
              type = "text/plain"
              putExtra(Intent.EXTRA_EMAIL, arrayOf(to))
              putExtra(Intent.EXTRA_SUBJECT, subject)
              putExtra(Intent.EXTRA_TEXT, body)
            }
            startActivity(Intent.createChooser(fallback, "Send correction email"))
            web?.evaluateJavascript("window.__twEmailSent && window.__twEmailSent('started')", null)
          } catch (ex: Exception) {
            web?.evaluateJavascript("window.__twEmailSent && window.__twEmailSent('failed')", null)
          }
        }
      }
    }

    @JavascriptInterface
    fun saveTbmCorrection(fileName: String, jsonBody: String) {
      Thread {
        var ok = false
        try {
          val raw = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
          val safeName = if (raw.endsWith(".json", ignoreCase = true)) raw else "$raw.json"
          val bytes = jsonBody.toByteArray(Charsets.UTF_8)
          if (Build.VERSION.SDK_INT >= 29) {
            val cv = ContentValues().apply {
              put(MediaStore.MediaColumns.DISPLAY_NAME, safeName)
              put(MediaStore.MediaColumns.MIME_TYPE, "application/json")
              put(MediaStore.MediaColumns.RELATIVE_PATH, Environment.DIRECTORY_DOCUMENTS + "/TBM-Corrections/")
              put(MediaStore.MediaColumns.IS_PENDING, 1)
            }
            val uri = contentResolver.insert(MediaStore.Files.getContentUri("external"), cv)
            if (uri != null) {
              contentResolver.openOutputStream(uri)?.use { it.write(bytes); it.flush() }
              val done = ContentValues().apply { put(MediaStore.MediaColumns.IS_PENDING, 0) }
              contentResolver.update(uri, done, null, null)
              ok = true
            }
          } else {
            @Suppress("DEPRECATION")
            val dir = File(Environment.getExternalStoragePublicDirectory(Environment.DIRECTORY_DOCUMENTS), "TBM-Corrections")
            dir.mkdirs()
            File(dir, safeName).writeBytes(bytes)
            ok = true
          }
        } catch (_: Exception) { ok = false }
        val status = if (ok) "ok" else "failed"
        runOnUiThread {
          web?.evaluateJavascript("window.__twTbmSaved && window.__twTbmSaved('$status')", null)
        }
      }.start()
    }

    @JavascriptInterface
    fun getBackupFolder(): String {
      val prefs = getSharedPreferences("timotheos_backup", Context.MODE_PRIVATE)
      val uri = prefs.getString("tree_uri", "") ?: ""
      val label = prefs.getString("tree_label", "") ?: ""
      if (uri.isBlank()) return ""
      return JSONObject().apply { put("uri", uri); put("label", label.ifBlank { "Selected folder" }) }.toString()
    }

    @JavascriptInterface
    fun pickBackupFolder() {
      runOnUiThread {
        try {
          val i = Intent(Intent.ACTION_OPEN_DOCUMENT_TREE).apply {
            addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION or Intent.FLAG_GRANT_WRITE_URI_PERMISSION or Intent.FLAG_GRANT_PERSISTABLE_URI_PERMISSION or Intent.FLAG_GRANT_PREFIX_URI_PERMISSION)
          }
          @Suppress("DEPRECATION") startActivityForResult(i, backupTreeRequest)
        } catch (_: Exception) {
          jsCall("window.__twBackupFolderPicked && window.__twBackupFolderPicked('')")
        }
      }
    }

    @JavascriptInterface
    fun writeBackupZipToFolder(fileName: String, planJson: String) {
      Thread {
        var stageDir: File? = null
        try {
          val prefs = getSharedPreferences("timotheos_backup", Context.MODE_PRIVATE)
          val treeStr = prefs.getString("tree_uri", "") ?: ""
          if (treeStr.isBlank()) throw Exception("No backup folder selected")
          val plan = JSONObject(planJson)
          val stagePath = plan.optString("stageDir", "")
          if (stagePath.isNotBlank()) stageDir = File(stagePath)
          val entries = plan.optJSONArray("entries") ?: JSONArray()
          val treeUri = Uri.parse(treeStr)
          val parentDocId = DocumentsContract.getTreeDocumentId(treeUri)
          val parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, parentDocId)
          val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
          val docUri = DocumentsContract.createDocument(contentResolver, parentUri, "application/octet-stream", safeName)
            ?: throw Exception("Could not create backup file in selected folder")
          contentResolver.openOutputStream(docUri)?.use { rawOut ->
            ZipOutputStream(BufferedOutputStream(rawOut, 65536)).use { zos ->
              val buf = ByteArray(65536)
              val seen = HashSet<String>()
              for (idx in 0 until entries.length()) {
                val item = entries.optJSONObject(idx) ?: continue
                val zipPath = item.optString("zipPath", "").replace('\\', '/').trimStart('/')
                val fsPath = item.optString("fsPath", "")
                if (zipPath.isBlank() || fsPath.isBlank() || !seen.add(zipPath)) continue
                val f = File(fsPath)
                if (!f.isFile) continue
                zos.putNextEntry(ZipEntry(zipPath))
                FileInputStream(f).use { inp ->
                  while (true) {
                    val n = inp.read(buf)
                    if (n <= 0) break
                    zos.write(buf, 0, n)
                  }
                }
                zos.closeEntry()
              }
              zos.finish()
            }
          } ?: throw Exception("Could not open backup file for writing")
          var sizeBytes = 0L
          try {
            contentResolver.query(docUri, arrayOf(OpenableColumns.SIZE), null, null, null)?.use { c ->
              if (c.moveToFirst() && !c.isNull(0)) sizeBytes = c.getLong(0)
            }
          } catch (_: Throwable) {}
          val payload = JSONObject().apply {
            put("ok", true); put("name", safeName); put("uri", docUri.toString()); put("sizeBytes", sizeBytes)
          }.toString()
          jsCall("window.__twBackupSaved && window.__twBackupSaved(" + JSONObject.quote(payload) + ")")
        } catch (e: Throwable) {
          val payload = JSONObject().apply { put("ok", false); put("error", e.message ?: "Backup save failed") }.toString()
          jsCall("window.__twBackupSaved && window.__twBackupSaved(" + JSONObject.quote(payload) + ")")
        } finally {
          try { stageDir?.deleteRecursively() } catch (_: Throwable) {}
        }
      }.start()
    }

    @JavascriptInterface
    fun saveBackupToFolder(fileName: String, b64: String) {
      Thread {
        try {
          val prefs = getSharedPreferences("timotheos_backup", Context.MODE_PRIVATE)
          val treeStr = prefs.getString("tree_uri", "") ?: ""
          if (treeStr.isBlank()) throw Exception("No backup folder selected")
          val treeUri = Uri.parse(treeStr)
          val parentDocId = DocumentsContract.getTreeDocumentId(treeUri)
          val parentUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, parentDocId)
          val safeName = fileName.replace(Regex("[^A-Za-z0-9._-]"), "_")
          val docUri = DocumentsContract.createDocument(contentResolver, parentUri, "application/octet-stream", safeName)
            ?: throw Exception("Could not create backup file in selected folder")
          val bytes = Base64.decode(b64, Base64.DEFAULT)
          contentResolver.openOutputStream(docUri)?.use { it.write(bytes); it.flush() }
            ?: throw Exception("Could not open backup file for writing")
          val payload = JSONObject().apply {
            put("ok", true); put("name", safeName); put("uri", docUri.toString()); put("sizeBytes", bytes.size)
          }.toString()
          jsCall("window.__twBackupSaved && window.__twBackupSaved(" + JSONObject.quote(payload) + ")")
        } catch (e: Throwable) {
          val payload = JSONObject().apply { put("ok", false); put("error", e.message ?: "Backup save failed") }.toString()
          jsCall("window.__twBackupSaved && window.__twBackupSaved(" + JSONObject.quote(payload) + ")")
        }
      }.start()
    }

    @JavascriptInterface
    fun listFolderBackups(): String {
      val arr = JSONArray()
      try {
        val prefs = getSharedPreferences("timotheos_backup", Context.MODE_PRIVATE)
        val treeStr = prefs.getString("tree_uri", "") ?: ""
        if (treeStr.isBlank()) return "[]"
        val treeUri = Uri.parse(treeStr)
        val parentDocId = DocumentsContract.getTreeDocumentId(treeUri)
        val childrenUri = DocumentsContract.buildChildDocumentsUriUsingTree(treeUri, parentDocId)
        val proj = arrayOf(
          DocumentsContract.Document.COLUMN_DOCUMENT_ID,
          DocumentsContract.Document.COLUMN_DISPLAY_NAME,
          DocumentsContract.Document.COLUMN_SIZE,
          DocumentsContract.Document.COLUMN_LAST_MODIFIED
        )
        val rows = ArrayList<JSONObject>()
        contentResolver.query(childrenUri, proj, null, null, null)?.use { c ->
          while (c.moveToNext()) {
            val docId = c.getString(0) ?: continue
            val name = c.getString(1) ?: continue
            if (!name.endsWith(".tmbak", ignoreCase = true) && !name.endsWith(".tmbak.bin", ignoreCase = true)) continue
            val size = if (c.isNull(2)) 0L else c.getLong(2)
            val mtime = if (c.isNull(3)) 0L else c.getLong(3)
            val docUri = DocumentsContract.buildDocumentUriUsingTree(treeUri, docId)
            rows.add(JSONObject().apply {
              put("name", name)
              put("uri", docUri.toString())
              put("sizeBytes", size)
              put("mtime", mtime)
            })
          }
        }
        rows.sortByDescending { it.optLong("mtime", 0L) }
        for (r in rows) arr.put(r)
      } catch (_: Exception) {}
      return arr.toString()
    }

    @JavascriptInterface
    fun readBackupUri(uriStr: String) {
      readUriToJs(Uri.parse(uriStr))
    }

    @JavascriptInterface
    fun deleteBackupUri(uriStr: String): String {
      return try {
        val ok = DocumentsContract.deleteDocument(contentResolver, Uri.parse(uriStr))
        JSONObject().apply { put("ok", ok); if (!ok) put("error", "Could not delete backup file") }.toString()
      } catch (e: Throwable) {
        JSONObject().apply { put("ok", false); put("error", e.message ?: "Could not delete backup file") }.toString()
      }
    }

    @JavascriptInterface
    fun pickBackupFile() {
      runOnUiThread {
        try {
          val i = Intent(Intent.ACTION_OPEN_DOCUMENT).apply {
            addCategory(Intent.CATEGORY_OPENABLE)
            type = "*/*"
          }
          @Suppress("DEPRECATION") startActivityForResult(i, backupOpenRequest)
        } catch (e: Exception) {
          val payload = JSONObject().apply { put("ok", false); put("error", e.message ?: "Could not open file picker") }.toString()
          jsCall("window.__twBackupRead && window.__twBackupRead(" + JSONObject.quote(payload) + ")")
        }
      }
    }
  }

  // Reading aloud in the background: the playlist goes to SpeechService (a foreground service with its own speech engine, a
  // media notification with lock-screen buttons and a wake lock), so it goes on with the screen off. The page keeps the
  // verse marks and tops the playlist up. allowBackground() asks Android to leave the app out of battery optimisation.
  inner class Speech {
    @JavascriptInterface
    fun start(json: String) {
      runOnUiThread {
        try {
          if (Build.VERSION.SDK_INT >= 33 && checkSelfPermission(Manifest.permission.POST_NOTIFICATIONS) != PackageManager.PERMISSION_GRANTED)
            requestPermissions(arrayOf(Manifest.permission.POST_NOTIFICATIONS), 7412)
          SpeechService.begin(this@MainActivity, json)
        } catch (e: Exception) { SpeechState.emit("{\"t\":\"err\",\"msg\":\"Could not start the reading service\"}") }
      }
    }
    @JavascriptInterface fun append(json: String) { runOnUiThread { SpeechService.enqueueAppend(json) } }
    @JavascriptInterface fun seek(index: Int) { runOnUiThread { SpeechService.instance?.seek(index) } }
    @JavascriptInterface fun setHasMore(more: Boolean) { runOnUiThread { SpeechService.instance?.setHasMore(more) } }
    @JavascriptInterface fun pause() { runOnUiThread { SpeechService.instance?.pause() } }
    @JavascriptInterface fun resume() { runOnUiThread { SpeechService.instance?.resume() } }
    @JavascriptInterface fun stop() { SpeechService.instance?.stopNow() }
    @JavascriptInterface fun next() { runOnUiThread { SpeechService.instance?.skip(1) } }
    @JavascriptInterface fun prev() { runOnUiThread { SpeechService.instance?.skip(-1) } }
    @JavascriptInterface fun state(): String = "{\"playing\":" + SpeechState.playing + ",\"paused\":" + SpeechState.paused + ",\"idx\":" + SpeechState.index + ",\"total\":" + SpeechState.total + "}"
    @JavascriptInterface fun snapshot(): String = SpeechService.instance?.buildSnapshot() ?: SpeechState.snapshot
    @JavascriptInterface
    fun batteryOk(): Boolean = try { (getSystemService(Context.POWER_SERVICE) as PowerManager).isIgnoringBatteryOptimizations(packageName) } catch (e: Exception) { true }
    @JavascriptInterface
    fun allowBackground() {
      runOnUiThread {
        try { startActivity(Intent(Settings.ACTION_REQUEST_IGNORE_BATTERY_OPTIMIZATIONS, Uri.parse("package:$packageName"))) }
        catch (e: Exception) {
          try { startActivity(Intent(Settings.ACTION_APPLICATION_DETAILS_SETTINGS, Uri.parse("package:$packageName"))) } catch (x: Exception) { /* no settings screen */ }
        }
      }
    }
  }

  inner class PiperBridge {
    private fun emitDone(reqId: String, json: String) {
      val safeId = org.json.JSONObject.quote(reqId)
      runOnUiThread { web?.evaluateJavascript("window.__twPiperDone && window.__twPiperDone($safeId, $json)", null) }
    }
    private fun emitProgress(json: String) {
      runOnUiThread { web?.evaluateJavascript("window.__twPiperProgress && window.__twPiperProgress($json)", null) }
    }
    @JavascriptInterface fun catalog(): String = PiperEngine.catalogJson(this@MainActivity)
    @JavascriptInterface fun installed(): String = PiperEngine.installedVoicesJson(this@MainActivity)
    @JavascriptInterface fun stop() { PiperEngine.stop() }
    @JavascriptInterface
    fun install(reqId: String, id: String) {
      Thread {
        val res = PiperEngine.installVoice(this@MainActivity, id) { prog -> emitProgress(prog) }
        emitDone(reqId, res.toString())
      }.start()
    }
    @JavascriptInterface
    fun speak(reqId: String, voiceId: String, text: String, rate: Float, volume: Float) {
      Thread {
        val res = PiperEngine.speakLocal(this@MainActivity, voiceId, text, rate, volume)
        emitDone(reqId, res.toString())
      }.start()
    }
    @JavascriptInterface
    fun synthWav(reqId: String, voiceId: String, backend: String, lang: String, text: String, rate: Float, volume: Float) {
      Thread {
        val f = if (backend == "piper" || voiceId.startsWith("piper:")) {
          PiperEngine.synthPiperWav(this@MainActivity, voiceId, text, rate, volume)
        } else {
          PiperEngine.synthSystemWav(this@MainActivity, voiceId, lang, text, rate)
        }
        val res = if (f != null && f.isFile) {
          org.json.JSONObject().put("ok", true).put("path", f.absolutePath)
        } else {
          org.json.JSONObject().put("ok", false).put("error", "Could not synthesize audio")
        }
        emitDone(reqId, res.toString())
      }.start()
    }
  }

  inner class Bars {
    @JavascriptInterface
    fun set(color: String, lightBackground: Boolean) {
      runOnUiThread {
        try {
          window.decorView.setBackgroundColor(Color.parseColor(color))
          val c = WindowCompat.getInsetsController(window, window.decorView)
          c.isAppearanceLightStatusBars = lightBackground
          c.isAppearanceLightNavigationBars = lightBackground
        } catch (e: Exception) { /* keep the colours as they are */ }
      }
    }

    @JavascriptInterface
    fun edge(on: Boolean) {
      runOnUiThread {
        edge = on
        val v = content; val i = lastInsets
        if (v != null && i != null) pad(v, i)
      }
    }

    @JavascriptInterface
    fun statusBar(hide: Boolean) {
      runOnUiThread {
        hideStatusBar = hide
        applyStatusBar(hide)
      }
    }

    @JavascriptInterface
    fun hasDndAccess(): Boolean {
      return try {
        val nm = getSystemService(Context.NOTIFICATION_SERVICE) as NotificationManager
        nm.isNotificationPolicyAccessGranted
      } catch (e: Exception) { false }
    }

    @JavascriptInterface
    fun requestDndAccess() {
      runOnUiThread {
        try {
          val i = Intent(Settings.ACTION_NOTIFICATION_POLICY_ACCESS_SETTINGS)
          i.addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
          startActivity(i)
        } catch (e: Exception) { /* unavailable */ }
      }
    }

    @JavascriptInterface
    fun setBibleMode(on: Boolean, scope: String) {
      runOnUiThread {
        bibleMode = on
        bibleModeScope = if (scope == "notifications" || scope == "calls" || scope == "all") scope else "all"
        applyBibleModeDnd(on)
        if (!on) { hideStatusBar = false; applyStatusBar(false) }
      }
    }
  }
}

// the file provider that hands a downloaded update to Android's installer (declared in the manifest by the build)
class UpdateFileProvider : FileProvider()
