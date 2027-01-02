# Offline Android candidate with Japanese photo reading

Use the Gradle release variant for photo reading. The stock Python build serves
the lesson without the bundled Japanese recognizer. Its output is a different APK.

## Repeat the local build

Use PowerShell on Windows with Python 3.9+ and Node 22+ on PATH. Set
`JAVA_HOME` to a JDK 17 or 21 and `ANDROID_HOME` to the SDK with platform 35
and build-tools 34.0.0. If unset, the helper looks for Android Studio’s bundled
JBR and the SDK under the current user’s AppData/Local/Android/Sdk.

Run from the release workspace. Keep one build at a time in this checkout.

```powershell
.\build-offline.ps1
```

The helper uses a cached Gradle 8.9 distribution, then checks GRADLE_HOME
and PATH. For a standalone install, pass the absolute path to its launcher.

```powershell
.\build-offline.ps1 -GradlePath 'C:\Tools\gradle-8.9\bin\gradle.bat'
```

Gradle runs `assembleRelease --offline` with SDK downloads disabled. The
Android Gradle plugin 8.7.3, Japanese text recognition 16.0.1 and transitive
dependencies must already be cached. The helper uses the current Gradle cache
settings. It never runs the wrapper, signs a build, contacts a device or publishes.

The output is `android/build/outputs/apk/release/JapaneseLearningApp-release-unsigned.apk`.
Keep the candidate and generated lesson assets from the same checkout together.
To repeat the checks without launching Gradle, use the following command.

```powershell
.\build-offline.ps1 -AuditOnly
```

## What the checks cover

- `pack-audit.py` reads the compiled manifest with Android SDK tools. It
  checks the package, launcher, version against VERSION, SDK 26/35, microphone
  permission, backup settings and absence of network permissions. It checks for
  the expected unsigned result, OCR model files, native libraries for four
  architectures, recording assets and a valid ZIP inventory.
- `device-probe.py` checks local tool and cache filenames and looks for reader
  and recognizer references in the supplied APK. Emulator files are optional.
  The helper accepts an installed Gradle 8.9 launcher when the wrapper cache
  alone is missing.
- `node assets-check.mjs --gradle` checks the staged lesson audio and synthetic
  offline cache. The helper compares the exact bytes of each lesson asset in
  the source, Gradle staging directory and APK using Python. If a file changes
  after Gradle has staged it, rebuild the candidate before accepting results.

The local cache probe found the Japanese AAR, plugin and toolchain. A Gradle
0.5.0 candidate compiled and passed package inspection with the Japanese model, four
native ABIs and 254 uncompressed MP3s, including 152 lesson recordings. Repeat
the audit after each change to the version or course. A previous APK cannot
verify a new candidate.

## What still needs an installable build

An unsigned candidate cannot demonstrate actual first-use recognition,
recording permissions, measured accuracy or a signed upgrade. When a separately
approved installable build is available, use a fresh test profile with no
personal data. Keep networking off before the first launch. Run
`python -I device-probe.py --html` to print a local report with a synthetic
two-line Japanese test card. Capture the card as an image for the following checks.

1. Open **Tools → Import material → Photo**. Select the card and compare
   both recognized lines with the source. Edit a reading and confirm the
   correction survives saving and reopening the list.
2. Try a blank image, a rotated card, cancellation and retry. Confirm existing
   lists stay intact and manual entry remains available. Include a device on
   API 26 or 27 to exercise the older image decoder.
3. Try the first recording with microphone permission denied and then granted.
   Verify playback, expiry and protected milestones. Reopen lessons offline.

Collect timing and correction counts during ordinary imports. No separate
speed study is required to offer photo reading.

### Save and reopen a personal recording archive

These manual checks need separate approval for the device, installation,
microphone and test files. Use two disposable profiles, A and B, with a
private local folder accessible to the tester. Keep networking off. Use only
made-up phrases and an authorized test voice. The recording archive contains
unencrypted audio and labels. Profile backups and encrypted progress files
leave voice takes behind.

1. In profile A, open a speaking prompt and choose **Record and compare**.
   Use **Record → Stop recording → Save take locally** for two short takes of
   the same prompt. Mark the second
   as a milestone and choose **Keep comparison**. Save a third, distinct take
   to leave out of the archive.
2. Open **Personal recording archive**. Select the milestone alone and choose
   **Preview selected recordings**. Expect a request for its comparison
   source. Include that source, preview again and check the two labels and
   count. The selection limit is 32 MiB of audio.
3. Choose **Download personal archive**. Cancel Android’s system file picker
   and check for **Save cancelled.** The original takes must still play.
   Retry, choose a local destination in the Storage Access Framework picker
   and wait for **File saved.** Check that the new JSON file has a nonzero
   size. Keep the original takes while verifying its contents.
4. If the test setup supports a provider that can reject a write, use it for
   a separate save. Expect **Save failed. Discard any incomplete file and try
   again.** Keep the earlier good copy. Remove only the incomplete test file
   if authorized, then retry with a writable destination and verify the new
   file. Record this case as pending if you cannot induce a failure safely.
5. In profile B, open **Tools → Recordings → Personal recording archive →
   Choose archive** and cancel the picker. Check that the library stays
   empty. Select the saved file and choose **Preview import**. Expect two
   additions and zero matches. Choose **Cancel import** and verify the count
   stays at zero. Preview again, choose **Import selected archive** and
   confirm.
6. Reopen the library. Use **Listen** to check both takes. Select **Saved
   comparison** and choose **Compare** on the milestone. Verify the excluded take is
   absent. Preview the same file again. Expect two matches and zero additions.
   Choose **Cancel import**.

### Restore progress across an Android course update

Use two separately approved, installable releases with the same package and
signing identity and different course versions. Choose a source release that
records the course version on paused activities. Use two independently
updatable test installations so the original stays available for comparison.
A signed upgrade needs its own authorization.

1. Record synthetic progress, review dates and any test experiment history.
   Pause at a listening question with **Save and close**. Use **Tools → Back
   up or transfer → Export backup → Download JSON** and save a private copy
   outside the installation. Keep the original profile available.
2. On the matching release in the second disposable profile, choose **Preview
   a backup file** under **Back up or transfer**. Check **Compare profiles**
   for the expected lists, course attempts and paused lesson. **Discard
   preview** must leave the destination unchanged. Preview again, select
   **Replace my current profile with this backup**, then **Restore and
   reload**. Verify the saved progress and paused question.
3. After the authorized in-place update of the second profile, check the
   same history and dates offline. Reopen the paused question. Confirm the
   course version warning appears and **Tools → Offline downloads** identifies
   the required version. **Read instead** should record assisted reading
   without a listening score. Resume the original listening check on the
   matching release in the first profile. Keep the backup until comparison
   is complete.
