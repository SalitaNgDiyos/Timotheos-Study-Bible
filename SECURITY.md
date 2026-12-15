# Security policy

## Reporting a vulnerability

Please report security problems privately by email to **malayangbiblia@gmail.com** instead of opening a public issue.
Say which version and which device (Windows, Linux or Android) you used, what you did, and what happened. A short
description is enough; please do not include other people's private data.

You will get a reply as soon as the maintainer is able to read the message. Timotheos is maintained by one person
without a paid support team, so there is no promised response time. A fix is published as a new version of the free
software, and the reporter is credited in the release notes if they wish.

## What is covered

The current release of Timotheos, built from this repository. Timotheos works offline: it contains no online account,
no server and no tracking. It reads module files (theWord, e-Sword, MySword, SWORD, USFM, USFX) and documents (.txt, .rtf,
.docx, .odt) that the user chooses, so reports about a crafted file that crashes the program or reads other files are
welcome.

## How the Android app is signed

The Android files are signed with a private key that is never published. Versions up to the change of key were signed
with a public test key, so a file signed with that old key must not be trusted. Its SHA-256 fingerprint begins with
`3fa80e46`. Please download Timotheos only from this repository's Releases page.
