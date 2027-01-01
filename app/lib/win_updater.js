/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';

// Windows self-updater script builders for both fast resources/app.asar patches
// and full Portable .zip archive updates. Generates native cmd.exe (.cmd)
// scripts (zero PowerShell for writable portable installs, avoiding Windows 11
// Defender/AMSI .ps1 blocks) using chcp 65001, tasklist + ping wait loops,
// copy/move staging for .asar, built-in tar.exe + robocopy for .zip while
// preserving "Timotheos Data" and "portable.json", and full logging to
// %TEMP%\timotheos-update.log.

const path = require('path');

function psQuote(s) {
  return `'${String(s == null ? '' : s).replace(/'/g, "''")}'`;
}

function cmdEscape(s) {
  return String(s == null ? '' : s).replace(/%/g, '%%');
}

function resolveCmdExe(env, existsSyncFn) {
  const e = env || process.env;
  const sysRoot = e.SystemRoot || e.WINDIR || 'C:\\Windows';
  const full = path.win32.join(sysRoot, 'System32', 'cmd.exe');
  if (typeof existsSyncFn === 'function') {
    try {
      if (existsSyncFn(full)) return full;
    } catch (_) {}
  }
  return full;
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

function resolveWscriptExe(env, existsSyncFn) {
  const e = env || process.env;
  const sysRoot = e.SystemRoot || e.WINDIR || 'C:\\Windows';
  const full = path.win32.join(sysRoot, 'System32', 'wscript.exe');
  if (typeof existsSyncFn === 'function') {
    try {
      if (existsSyncFn(full)) return full;
    } catch (_) {}
  }
  return full;
}

/** VBScript that starts apply.cmd in a hidden console and returns at once.
 *  Write it as UTF-16LE with a BOM (see encodeVbs) so non-ASCII user names work. */
function buildHiddenLauncherVbs(cmdPath, cmdExe) {
  const line = `"${cmdExe}" /d /c ""${cmdPath}""`;
  const lit = '"' + String(line).replace(/"/g, '""') + '"';
  return [
    'Option Explicit',
    'Dim sh',
    'Set sh = CreateObject("WScript.Shell")',
    `sh.Run ${lit}, 0, False`,
  ].join('\r\n') + '\r\n';
}

/** Buffer for a .vbs file: UTF-16LE with BOM, which wscript.exe reads natively. */
function encodeVbs(text) {
  return Buffer.from('\ufeff' + String(text), 'utf16le');
}

function buildCmdSpawnSpec(cmdPath, opts) {
  const o = opts || {};
  const cmdExe = o.cmdExe || resolveCmdExe(o.env, o.existsSync);
  if (!o.elevated) {
    if (o.vbsPath) {
      // wscript.exe is a GUI program: it opens no console. The launcher .vbs starts cmd.exe
      // hidden (window style 0), so apply.cmd and every tool it runs share ONE hidden console
      // instead of each tool popping up its own window.
      return {
        exe: o.wscriptExe || resolveWscriptExe(o.env, o.existsSync),
        args: ['//B', '//Nologo', String(o.vbsPath)],
        hiddenLauncher: true,
      };
    }
    return {
      exe: cmdExe,
      args: ['/d', '/c', String(cmdPath)],
    };
  }
  const psExe = o.psExe || resolvePowerShellExe(o.env, o.existsSync);
  const quotedCmd = `('"' + ${psQuote(cmdPath)} + '"')`;
  const cmd = `Start-Process -FilePath ${psQuote(cmdExe)} -Verb RunAs -WindowStyle Hidden -ArgumentList @('/d','/c',${quotedCmd})`;
  return {
    exe: psExe,
    args: ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-Command', cmd],
  };
}

function buildCmdWaitBlock({ pid, execPath, logPath }) {
  const exeDir = path.win32.dirname(execPath).replace(/\\+$/, '');
  const exeFile = path.win32.basename(execPath);
  return [
    '@echo off',
    'setlocal DisableDelayedExpansion',
    'chcp 65001 >nul 2>&1',
    `set "LOG=${cmdEscape(logPath)}"`,
    `set "EXEPATH=${cmdEscape(execPath)}"`,
    `set "EXEDIR=${cmdEscape(exeDir)}"`,
    `set "EXEFILE=${cmdEscape(exeFile)}"`,
    `set "PID=${Number(pid) || 0}"`,
    'echo [apply.cmd] Started for PID %PID% >> "%LOG%"',
    // No pipes (tasklist | find could hang): tasklist writes to a file next to this script,
    // findstr reads the file. The filter means the file only lists matching processes (the
    // "no tasks" message, in any language, never contains the PID or exe name).
    // Each wait gives up after a fixed time and carries on.
    'set "PIDFILE=%~dp0pid.txt"',
    'set "W=0"',
    ':wait_pid',
    'tasklist /NH /FO CSV /FI "PID eq %PID%" > "%PIDFILE%" 2>nul',
    'findstr /C:"%PID%" "%PIDFILE%" >nul 2>&1',
    'if errorlevel 1 goto pid_gone',
    'set /a W+=1',
    'if %W% GEQ 25 goto pid_timeout',
    'ping -n 2 127.0.0.1 >nul',
    'goto wait_pid',
    ':pid_timeout',
    'echo [apply.cmd] App PID %PID% still running after %W% checks; continuing. >> "%LOG%"',
    'goto wait_siblings',
    ':pid_gone',
    'echo [apply.cmd] App PID %PID% closed after %W% checks. >> "%LOG%"',
    ':wait_siblings',
    'set "W=0"',
    ':wait_sib_loop',
    'tasklist /NH /FO CSV /FI "IMAGENAME eq %EXEFILE%" > "%PIDFILE%" 2>nul',
    'findstr /I /C:"%EXEFILE%" "%PIDFILE%" >nul 2>&1',
    'if errorlevel 1 goto sib_gone',
    'set /a W+=1',
    'if %W% GEQ 15 goto sib_timeout',
    'ping -n 2 127.0.0.1 >nul',
    'goto wait_sib_loop',
    ':sib_timeout',
    'echo [apply.cmd] Other %EXEFILE% processes still running after %W% checks; continuing. >> "%LOG%"',
    'goto wait_done',
    ':sib_gone',
    'echo [apply.cmd] All %EXEFILE% processes closed after %W% checks. >> "%LOG%"',
    ':wait_done',
    'ping -n 2 127.0.0.1 >nul',
  ];
}

function buildAsarUpdateCmd({ pid, execPath, srcPkg, targetAsar, tmpDir, logPath }) {
  const stageAsar = String(targetAsar) + '.new';
  const lines = [
    ...buildCmdWaitBlock({ pid, execPath, logPath }),
    `set "SRCPKG=${cmdEscape(srcPkg)}"`,
    `set "TARGETASAR=${cmdEscape(targetAsar)}"`,
    `set "STAGEASAR=${cmdEscape(stageAsar)}"`,
    `set "TMPDIR=${cmdEscape(tmpDir)}"`,
    'echo [apply.cmd] Updating app.asar from "%SRCPKG%" to "%TARGETASAR%" >> "%LOG%"',
    'set "N=0"',
    ':copy_loop',
    'set /a N+=1',
    'copy /y "%SRCPKG%" "%STAGEASAR%" >> "%LOG%" 2>&1',
    'if errorlevel 1 goto copy_retry',
    'move /y "%STAGEASAR%" "%TARGETASAR%" >> "%LOG%" 2>&1',
    'if not errorlevel 1 goto copy_ok',
    ':copy_retry',
    'del /f /q "%STAGEASAR%" >nul 2>&1',
    'if %N% LSS 30 (',
    '  ping -n 2 127.0.0.1 >nul',
    '  goto copy_loop',
    ')',
    'echo [apply.cmd] FAILED: Could not replace resources\\app.asar after 30 attempts. >> "%LOG%"',
    'goto fail',
    ':copy_ok',
    'echo [apply.cmd] Replaced resources\\app.asar successfully. >> "%LOG%"',
    'del /f /q "%SRCPKG%" >nul 2>&1',
    'start "" /d "%EXEDIR%" "%EXEPATH%"',
    'echo [apply.cmd] Relaunched "%EXEPATH%". >> "%LOG%"',
    'rd /s /q "%TMPDIR%" >nul 2>&1',
    'exit /b 0',
    ':fail',
    'if exist "%EXEPATH%" start "" /d "%EXEDIR%" "%EXEPATH%"',
    'exit /b 1',
  ];
  return lines.join('\r\n') + '\r\n';
}

function buildPortableZipUpdateCmd({ pid, execPath, zipPath, tmpDir, logPath }) {
  const exDir = path.win32.join(tmpDir, 'ex');
  const lines = [
    ...buildCmdWaitBlock({ pid, execPath, logPath }),
    `set "ZIPPATH=${cmdEscape(zipPath)}"`,
    `set "TMPDIR=${cmdEscape(tmpDir)}"`,
    `set "EXDIR=${cmdEscape(exDir)}"`,
    'echo [apply.cmd] Updating portable install from "%ZIPPATH%" to "%EXEDIR%" >> "%LOG%"',
    'mkdir "%EXDIR%" >nul 2>&1',
    'tar.exe -xf "%ZIPPATH%" -C "%EXDIR%" >> "%LOG%" 2>&1',
    'if errorlevel 1 (',
    '  echo [apply.cmd] FAILED: tar.exe could not extract "%ZIPPATH%". >> "%LOG%"',
    '  goto fail',
    ')',
    'set "SRCDIR=%EXDIR%"',
    'if not exist "%SRCDIR%\\%EXEFILE%" (',
    '  for /d %%D in ("%EXDIR%\\*") do (',
    '    if exist "%%~fD\\%EXEFILE%" set "SRCDIR=%%~fD"',
    '  )',
    ')',
    'if not exist "%SRCDIR%\\%EXEFILE%" (',
    '  echo [apply.cmd] FAILED: Extracted archive does not contain %EXEFILE%. >> "%LOG%"',
    '  goto fail',
    ')',
    'echo [apply.cmd] Running robocopy from "%SRCDIR%" to "%EXEDIR%" >> "%LOG%"',
    'robocopy "%SRCDIR%" "%EXEDIR%" /E /IS /IT /R:15 /W:1 /XD "Timotheos Data" /XF "portable.json" /NFL /NDL /NJH /NJS >> "%LOG%" 2>&1',
    'if errorlevel 8 (',
    '  echo [apply.cmd] FAILED: robocopy exited with errorlevel %errorlevel%. >> "%LOG%"',
    '  goto fail',
    ')',
    'echo [apply.cmd] Portable files updated successfully. >> "%LOG%"',
    'del /f /q "%ZIPPATH%" >nul 2>&1',
    'start "" /d "%EXEDIR%" "%EXEPATH%"',
    'echo [apply.cmd] Relaunched "%EXEPATH%". >> "%LOG%"',
    'rd /s /q "%TMPDIR%" >nul 2>&1',
    'exit /b 0',
    ':fail',
    'if exist "%EXEPATH%" start "" /d "%EXEDIR%" "%EXEPATH%"',
    'exit /b 1',
  ];
  return lines.join('\r\n') + '\r\n';
}

module.exports = {
  psQuote,
  cmdEscape,
  resolveCmdExe,
  resolvePowerShellExe,
  resolveWscriptExe,
  buildHiddenLauncherVbs,
  encodeVbs,
  buildCmdSpawnSpec,
  buildAsarUpdateCmd,
  buildPortableZipUpdateCmd,
};
