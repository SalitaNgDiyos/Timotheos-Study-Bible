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

function buildCmdSpawnSpec(cmdPath, opts) {
  const o = opts || {};
  const cmdExe = o.cmdExe || resolveCmdExe(o.env, o.existsSync);
  if (!o.elevated) {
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
    'set "W=0"',
    ':wait_pid',
    'tasklist /FI "PID eq %PID%" 2>nul | find "%PID%" >nul',
    'if errorlevel 1 goto wait_siblings',
    'set /a W+=1',
    'if %W% LSS 25 (',
    '  ping -n 2 127.0.0.1 >nul',
    '  goto wait_pid',
    ')',
    ':wait_siblings',
    'set "W=0"',
    ':wait_sib_loop',
    'tasklist /FI "IMAGENAME eq %EXEFILE%" 2>nul | find /I "%EXEFILE%" >nul',
    'if errorlevel 1 goto wait_done',
    'set /a W+=1',
    'if %W% LSS 15 (',
    '  ping -n 2 127.0.0.1 >nul',
    '  goto wait_sib_loop',
    ')',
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
  buildCmdSpawnSpec,
  buildAsarUpdateCmd,
  buildPortableZipUpdateCmd,
};
