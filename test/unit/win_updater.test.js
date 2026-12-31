/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const winUpdater = require('../../app/lib/win_updater');

test('resolvePowerShellExe builds full System32 WindowsPowerShell path', () => {
  const exe = winUpdater.resolvePowerShellExe({ SystemRoot: 'D:\\Windows' }, () => true);
  assert.equal(exe, 'D:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe');
});

test('buildPowerShellArgs quotes script path safely for elevated RunAs with spaces and apostrophes', () => {
  const psPath = "C:\\Users\\O'Connor Family\\AppData\\Local\\Temp\\timotheos-upd-1\\apply.ps1";
  const plain = winUpdater.buildPowerShellArgs(psPath, { elevated: false });
  assert.deepEqual(plain, ['-NoProfile', '-ExecutionPolicy', 'Bypass', '-WindowStyle', 'Hidden', '-File', psPath]);

  const elev = winUpdater.buildPowerShellArgs(psPath, {
    elevated: true,
    psExe: 'C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe',
  });
  assert.equal(elev[5], '-Command');
  assert.match(elev[6], /-Verb RunAs/);
  assert.match(elev[6], /O''Connor Family/);
  assert.match(elev[6], /\('"' \+ '.*apply\.ps1' \+ '"'\)/);
});

test('buildAsarUpdateScript writes UTF-8 BOM, waits for all sibling processes, stages .new, logs, and relaunches', () => {
  const s = winUpdater.buildAsarUpdateScript({
    pid: 4242,
    execPath: 'C:\\Apps\\Timotheos Portable\\Timotheos.exe',
    srcPkg: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-downloads\\Timotheos_app.asar.pkg',
    targetAsar: 'C:\\Apps\\Timotheos Portable\\resources\\app.asar',
    tmpDir: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-asar-1',
    logPath: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-update.log',
  });
  assert.equal(s.charCodeAt(0), 0xFEFF, 'must start with UTF-8 BOM for PowerShell 5.1');
  assert.match(s, /Wait-Process -Id 4242/);
  assert.match(s, /Get-Process -Name \$exeBase/);
  assert.match(s, /\$stageAsar = \$targetAsar \+ '\.new'/);
  assert.match(s, /Move-Item -LiteralPath \$stageAsar -Destination \$targetAsar -Force/);
  assert.match(s, /Start-Process -FilePath \$exePath -WorkingDirectory \$exeDir/);
  assert.match(s, /Show-UpdateError/);
  assert.match(s, /Write-Log/);
});

test('buildPortableZipUpdateScript uses robocopy excluding Timotheos Data and portable.json', () => {
  const s = winUpdater.buildPortableZipUpdateScript({
    pid: 9001,
    execPath: 'C:\\Apps\\Timotheos Portable\\Timotheos.exe',
    zipPath: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-downloads\\Timotheos_Windows_x64_Portable.zip',
    tmpDir: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-upd-1',
    logPath: 'C:\\Users\\Ed\\AppData\\Local\\Temp\\timotheos-update.log',
  });
  assert.equal(s.charCodeAt(0), 0xFEFF, 'must start with UTF-8 BOM for PowerShell 5.1');
  assert.match(s, /Expand-Archive -LiteralPath \$zipPath -DestinationPath \$ex -Force/);
  assert.match(s, /& robocopy \$srcClean \$dstClean \/E \/IS \/IT \/R:15 \/W:1 \/XD "Timotheos Data" \/XF "portable\.json"/);
  assert.match(s, /if \(\$rc -ge 8\)/);
  assert.match(s, /Start-Process -FilePath \$exePath -WorkingDirectory \$exeDir/);
  assert.match(s, /Show-UpdateError/);
});
