# Japanese Learning Gap

Practise recalling Japanese and English together, then check each direction separately. The offline 0.1.0 preview includes a tea shop lesson with 2, 6 or 12 words, two cumulative schedules and retries. Progress lasts for the current session. The day-one and day-seven buttons simulate later checks.

## Android 8 and later

Install [Obtainium](https://obtainium.imranr.dev/) and scan the code below or paste this URL into Add App. Choose GitHub, tap Add and install the APK. Allow Obtainium to install apps when Android prompts. Use the same entry for future updates.

    https://github.com/DEVdaVinci/japanese-learning-gap

![Add to Obtainium](obtainium.png)

[Download the latest signed release](https://github.com/DEVdaVinci/japanese-learning-gap/releases/latest) · [Signing certificate SHA-256](certificate.sha256)

## Development

Open index.html locally or run the web lesson through Docker.

    docker build -t japanese-learning-gap .
    docker run --rm -p 127.0.0.1:8080:8080 japanese-learning-gap

Visit http://127.0.0.1:8080/. Run `node check.mjs` with Node 22 or newer. For Android use Python 3, JDK 17 or 21 (JAVA_HOME) and Android SDK platform 35 with build-tools 34.0.0 (ANDROID_HOME). Run `python build.py` for build/unsigned.apk.

## Shipping an update

Only humans merge into main. Work from codex-main and include detailed commit and pull request descriptions. The release workflow runs on codex-main pushes. A release can be public before the source reaches main.

1. Increase VERSION (major.minor.patch, minor and patch below 1000). The Android version code increases with each version. Run the checks and rebuild.
2. On the original Windows signing account run `./sign.ps1`. Back up the release.p12 file under %LOCALAPPDATA%\JapaneseLearningGap\signing and its password securely. The password file depends on the Windows account and machine. Preserve the signing identity for all future updates.
3. Update release.sha256 with the APK SHA-256, two spaces and the exact APK filename. Commit the app, VERSION and checksum on codex-main. Keep signing files out of Git.
4. Create a GitHub Release draft titled Japanese Learning Gap X.Y.Z targeting codex-main. Attach just the signed JapaneseLearningGap-X.Y.Z.apk and add release notes. Push the matching commit to codex-main. CI runs the lesson checks, Android build and Docker test. The release job checks the draft, signature, checksum, package, version, bundled HTML and branch tip before publishing. Ordinary pushes without a matching draft run checks only.
5. Confirm the published APK download and test an in-place update on Android. Reserve pull requests into main for human approval and merge.
Japanese Learning Gap | Offline Japanese vocabulary practice for Android and the web
