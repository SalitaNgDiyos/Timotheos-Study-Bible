/* SPDX-License-Identifier: AGPL-3.0-or-later
 * Copyright (C) 2026 Bro. Ed */
'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const mp = require('../../app/lib/modprops');

test('plain .usfm module properties can be read and edited without altering verses', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'tm-usfm-props-'));
  const f = path.join(dir, 'sample.usfm');
  fs.writeFileSync(f, '# timotheos.title=Old Title\n\\id GEN\n\\c 1\n\\p\n\\v 1 In the beginning.\n', 'utf8');
  try {
    const r1 = await mp.read(f);
    assert.equal(r1.editable, true);
    const w = await mp.write(
      f,
      { title: 'Updated USFM', abbrev: 'UUSFM', lang: 'en', author: 'Bro. Ed', description: 'Sample Bible' },
      '<p>About text</p>'
    );
    const byKey = Object.fromEntries(w.info.fields.map(x => [x.key, x.value]));
    assert.equal(byKey.title, 'Updated USFM');
    assert.equal(byKey.abbrev, 'UUSFM');
    assert.equal(byKey.lang, 'en');
    assert.equal(byKey.author, 'Bro. Ed');
    assert.equal(byKey.description, 'Sample Bible');
    assert.match(w.info.about, /About text/);
    const raw = fs.readFileSync(f, 'utf8');
    assert.match(raw, /\\v 1 In the beginning\./);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
