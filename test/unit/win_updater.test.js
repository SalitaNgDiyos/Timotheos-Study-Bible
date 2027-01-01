/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const winUpdater = require('../../app/lib/win_updater');

test('resolveCmdExe builds full System32 cmd.exe path', () => {
  const exe = winUpdater.resolveCmdExe({ SystemRoot: 'D:\\Windows' }, () => true);
  assert.equal(exe, 'D:\\Windows\\System32\\cmd.exe');
});

test('buildCmdSpawnSpec uses direct cmd.exe (zero PowerShell) for writable installs and quotes elevated RunAs safely', () => {
  const cmdPath = "C:\\Users\\O'Connor Family\\AppData\\Local\\Temp\\timotheos-upd-1\\apply.cmd";
  const plain = winUpdater.buildCmdSpawnSpec(cmdPath, {
    elevated: false,
    cmdExe: 'C:\\Windows\\System32\\cmd.exe',
  });
  assert.equal(plain.exe, 'C:\\Windows\\System32\\cmd.exe');
  assert.deepEqual(plain.args, ['/d', '/c', cmdPath]);

  const elev = winUpdater.buildCmdSpawnSpec(cmdPath, {
    elevated: true,
    cmdExe: 'C:\\Windows\\System32\\cmd.exe',
    psExe: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  });
  assert.equal(elev.exe, 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
  assert.equal(elev.args[5], '-Command');
  assert.match(elev.args[6], /-Verb RunAs/);
  assert.match(elev.args[6], /O''Connor Family/);
  assert.match(elev.args[6], /\('"' \+ '.*apply\.cmd' \+ '"'\)/);
});

test('buildAsarUpdateCmd writes clean UTF-8 (no BOM) cmd.exe script with chcp 65001, tasklist/ping wait, copy+move staging, logging, and relaunch', () => {
  const s = winUpdater.buildAsarUpdateCmd({
    pid: 4242,
    execPath: 'C:\\Apps\\Timotheos Portable\\Timotheos.exe',
    srcPkg: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-downloads\\Timotheos_app.asar.pkg',
    targetAsar: 'C:\\Apps\\Timotheos Portable\\resources\\app.asar',
    tmpDir: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-asar-1',
    logPath: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-update.log',
  });
  assert.notEqual(s.charCodeAt(0), 0xFEFF, 'cmd.exe scripts must NOT start with a UTF-8 BOM');
  assert.match(s, /^@echo off\r\n/);
  assert.match(s, /chcp 65001/);
  assert.match(s, /set "PID=4242"/);
  assert.match(s, /tasklist \/NH \/FO CSV \/FI "PID eq %PID%" > "%PIDFILE%"/);
  assert.doesNotMatch(s, /\| *find/, 'no tasklist | find pipes (they could hang in their own window)');
  assert.match(s, /findstr \/C:"%PID%" "%PIDFILE%"/);
  assert.match(s, /if %W% GEQ 25 goto pid_timeout/);
  assert.match(s, /closed after %W% checks/);
  assert.match(s, /ping -n 2 127\.0\.0\.1/);
  assert.match(s, /copy \/y "%SRCPKG%" "%STAGEASAR%"/);
  assert.match(s, /move \/y "%STAGEASAR%" "%TARGETASAR%"/);
  assert.match(s, /start "" \/d "%EXEDIR%" "%EXEPATH%"/);
});

test('buildPortableZipUpdateCmd uses built-in tar.exe and robocopy excluding Timotheos Data and portable.json', () => {
  const s = winUpdater.buildPortableZipUpdateCmd({
    pid: 9001,
    execPath: 'C:\\Apps\\Timotheos Portable\\Timotheos.exe',
    zipPath: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-downloads\\Timotheos_Windows_x64_Portable.zip',
    tmpDir: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-upd-1',
    logPath: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-update.log',
  });
  assert.notEqual(s.charCodeAt(0), 0xFEFF, 'cmd.exe scripts must NOT start with a UTF-8 BOM');
  assert.match(s, /tar\.exe -xf "%ZIPPATH%" -C "%EXDIR%"/);
  assert.match(s, /robocopy "%SRCDIR%" "%EXEDIR%" \/E \/IS \/IT \/R:15 \/W:1 \/XD "Timotheos Data" \/XF "portable\.json"/);
  assert.match(s, /if errorlevel 8/);
  assert.match(s, /start "" \/d "%EXEDIR%" "%EXEPATH%"/);
});

test('non-elevated spawn uses a hidden wscript launcher when a .vbs path is given', () => {
  const spec = winUpdater.buildCmdSpawnSpec('C:\\T\\apply.cmd', {
    elevated: false,
    cmdExe: 'C:\\Windows\\System32\\cmd.exe',
    wscriptExe: 'C:\\Windows\\System32\\wscript.exe',
    vbsPath: 'C:\\T\\launch.vbs',
  });
  assert.equal(spec.exe, 'C:\\Windows\\System32\\wscript.exe');
  assert.deepEqual(spec.args, ['//B', '//Nologo', 'C:\\T\\launch.vbs']);
  assert.equal(spec.hiddenLauncher, true);
});

test('launcher .vbs runs apply.cmd hidden (style 0, no wait) with correctly doubled quotes, encoded UTF-16LE', () => {
  const vbs = winUpdater.buildHiddenLauncherVbs('C:\\Users\\José\\Temp\\apply.cmd', 'C:\\Windows\\System32\\cmd.exe');
  assert.match(vbs, /CreateObject\("WScript\.Shell"\)/);
  assert.ok(vbs.includes('sh.Run """C:\\Windows\\System32\\cmd.exe"" /d /c """"C:\\Users\\José\\Temp\\apply.cmd""""", 0, False'));
  const buf = winUpdater.encodeVbs(vbs);
  assert.equal(buf[0], 0xFF); assert.equal(buf[1], 0xFE);
  assert.equal(buf.slice(2).toString('utf16le'), vbs);
});
