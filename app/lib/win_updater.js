/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';

// Windows self-updater script builders for both fast resources/app.asar patches
// and full Portable .zip archive updates. Generates UTF-8-with-BOM PowerShell
// scripts that wait for all sibling Electron processes in the same folder to
// exit, log progress to %TEMP%\timotheos-update.log, preserve user data
// ("Timotheos Data" and "portable.json"), and relaunch or alert on failure.

const path = require('path');

function psQuote(s) {
  return `'${String(s == null ? '' : s).replace(/'/g, "''")}'`;
}

function resolvePowerShellExe(env, existsSyncFn) {
  const e = env || process.env;
  const sysRoot = e.SystemRoot || e.WINDIR || 'C:\\Windows';
  const full = path.win32.join(sysRoot, 'System32', 'WindowsPowerShell', 'v1.0', 'powershell.exe');
  if (typeof existsSyncFn === 'function') {
    try {
      if (existsSyncFn(full)) return full;
    } catch (_) {}
  }
  return full;
}

function buildPowerShellArgs(psPath, opts) {
  const o = opts || {};
  if (!o.elevated) {
    return ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', String(psPath)];
  }
  const psExe = o.psExe || 'powershell.exe';
  // PowerShell's Start-Process -ArgumentList does not auto-quote array items with spaces,
  // so wrap the script path in literal double quotes for the elevated powershell.exe invocation.
  const quotedFileExpr = `('"' + ${psQuote(psPath)} + '"')`;
  const cmd = `Start-Process -FilePath ${psQuote(psExe)} -Verb RunAs -WindowStyle Hidden -ArgumentList @('-NoProfile','-ExecutionPolicy','Bypass','-WindowStyle','Hidden','-File',${quotedFileExpr})`;
  return ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', cmd];
}

function buildCommonHeader({ pid, execPath, logPath }) {
  const exeDir = path.win32.dirname(execPath);
  const exeFile = path.win32.basename(execPath);
  const exeBase = exeFile.replace(/\.exe$/i, '');
  return [
    '$ErrorActionPreference = "Stop"',
    `$logPath = ${psQuote(logPath)}`,
    `$exePath = ${psQuote(execPath)}`,
    `$exeDir = ${psQuote(exeDir)}`,
    `$exeFile = ${psQuote(exeFile)}`,
    `$exeBase = ${psQuote(exeBase)}`,
    'function Write-Log([string]$msg) {',
    '  try { Add-Content -LiteralPath $logPath -Value ("[" + (Get-Date -Format "yyyy-MM-dd HH:mm:ss") + "] " + $msg) -Encoding UTF8 } catch {}',
    '}',
    'function Show-UpdateError([string]$msg) {',
    '  try {',
    '    Add-Type -AssemblyName System.Windows.Forms -ErrorAction Stop',
    '    [System.Windows.Forms.MessageBox]::Show($msg, "Timotheos Update", [System.Windows.Forms.MessageBoxButtons]::OK, [System.Windows.Forms.MessageBoxIcon]::Warning) | Out-Null',
    '  } catch {',
    '    try { (New-Object -ComObject WScript.Shell).Popup($msg, 0, "Timotheos Update", 48) | Out-Null } catch {}',
    '  }',
    '}',
    'function Wait-TimotheosExit {',
    `  Wait-Process -Id ${Number(pid) || 0} -Timeout 25 -ErrorAction SilentlyContinue`,
    '  $exeNorm = $exePath.ToLowerInvariant()',
    '  for ($w = 0; $w -lt 60; $w++) {',
    '    $alive = @(Get-Process -Name $exeBase -ErrorAction SilentlyContinue | Where-Object {',
    '      try { $_.Path -and $_.Path.ToLowerInvariant() -eq $exeNorm } catch { $false }',
    '    })',
    '    if ($alive.Count -eq 0) { break }',
    '    Start-Sleep -Milliseconds 250',
    '  }',
    '  Start-Sleep -Milliseconds 400',
    '}',
  ];
}

function buildAsarUpdateScript({ pid, execPath, srcPkg, targetAsar, tmpDir, logPath }) {
  const lines = [
    ...buildCommonHeader({ pid, execPath, logPath }),
    `$srcPkg = ${psQuote(srcPkg)}`,
    `$targetAsar = ${psQuote(targetAsar)}`,
    `$stageAsar = $targetAsar + '.new'`,
    `$tmpDir = ${psQuote(tmpDir)}`,
    'try {',
    '  Write-Log ("Starting app.asar update from " + $srcPkg + " to " + $targetAsar)',
    '  Wait-TimotheosExit',
    '  $copied = $false',
    '  $lastErr = ""',
    '  for ($i = 0; $i -lt 40; $i++) {',
    '    try {',
    '      Copy-Item -LiteralPath $srcPkg -Destination $stageAsar -Force',
    '      Move-Item -LiteralPath $stageAsar -Destination $targetAsar -Force',
    '      $copied = $true',
    '      break',
    '    } catch {',
    '      $lastErr = $_.Exception.Message',
    '      Remove-Item -LiteralPath $stageAsar -Force -ErrorAction SilentlyContinue',
    '      Start-Sleep -Milliseconds 400',
    '    }',
    '  }',
    '  if (-not $copied) { throw ("Could not replace resources\\app.asar: " + $lastErr) }',
    '  Write-Log "Replaced resources\\app.asar successfully."',
    '  Remove-Item -LiteralPath $srcPkg -Force -ErrorAction SilentlyContinue',
    '  Start-Process -FilePath $exePath -WorkingDirectory $exeDir',
    '  Write-Log "Relaunched Timotheos."',
    '  Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue',
    '} catch {',
    '  $errMsg = $_.Exception.Message',
    '  Write-Log ("FAILED: " + $errMsg)',
    '  Show-UpdateError ("Timotheos could not finish installing the update.`r`n`r`n" + $errMsg + "`r`n`r`nLog: " + $logPath)',
    '  if (Test-Path -LiteralPath $exePath) { Start-Process -FilePath $exePath -WorkingDirectory $exeDir }',
    '  exit 1',
    '}',
  ];
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

function buildPortableZipUpdateScript({ pid, execPath, zipPath, tmpDir, logPath }) {
  const lines = [
    ...buildCommonHeader({ pid, execPath, logPath }),
    `$zipPath = ${psQuote(zipPath)}`,
    `$tmpDir = ${psQuote(tmpDir)}`,
    '$ex = Join-Path $tmpDir "ex"',
    'try {',
    '  Write-Log ("Starting portable ZIP update from " + $zipPath + " to " + $exeDir)',
    '  Wait-TimotheosExit',
    '  Expand-Archive -LiteralPath $zipPath -DestinationPath $ex -Force',
    '  $src = $ex',
    '  if (-not (Test-Path -LiteralPath (Join-Path $src $exeFile))) {',
    '    $sub = Get-ChildItem -LiteralPath $ex -Directory | Where-Object { Test-Path -LiteralPath (Join-Path $_.FullName $exeFile) } | Select-Object -First 1',
    '    if ($sub) { $src = $sub.FullName }',
    '  }',
    '  if (-not (Test-Path -LiteralPath (Join-Path $src $exeFile))) {',
    '    throw ("Portable update archive does not contain " + $exeFile + ".")',
    '  }',
    '  $srcClean = $src.TrimEnd("\\")',
    '  $dstClean = $exeDir.TrimEnd("\\")',
    '  Write-Log ("Copying files with robocopy from " + $srcClean + " to " + $dstClean)',
    '  & robocopy $srcClean $dstClean /E /IS /IT /R:15 /W:1 /XD "Timotheos Data" /XF "portable.json" /NFL /NDL /NJH /NJS | Out-Null',
    '  $rc = $LASTEXITCODE',
    '  if ($rc -ge 8) { throw ("robocopy failed with exit code " + $rc) }',
    '  Write-Log ("Portable files updated (robocopy exit " + $rc + ").")',
    '  Remove-Item -LiteralPath $zipPath -Force -ErrorAction SilentlyContinue',
    '  Start-Process -FilePath $exePath -WorkingDirectory $exeDir',
    '  Write-Log "Relaunched Timotheos."',
    '  Remove-Item -LiteralPath $tmpDir -Recurse -Force -ErrorAction SilentlyContinue',
    '} catch {',
    '  $errMsg = $_.Exception.Message',
    '  Write-Log ("FAILED: " + $errMsg)',
    '  Show-UpdateError ("Timotheos could not finish installing the portable update.`r`n`r`n" + $errMsg + "`r`n`r`nLog: " + $logPath)',
    '  if (Test-Path -LiteralPath $exePath) { Start-Process -FilePath $exePath -WorkingDirectory $exeDir }',
    '  exit 1',
    '}',
  ];
  return '\uFEFF' + lines.join('\r\n') + '\r\n';
}

module.exports = {
  psQuote,
  resolvePowerShellExe,
  buildPowerShellArgs,
  buildAsarUpdateScript,
  buildPortableZipUpdateScript,
};
