# Japanese Learning App

Practise recalling Japanese and English together, then check each direction separately. Version 0.3.0 saves lessons and word histories offline on this device. Choose a topic in Library or add 2–30 pairs in Library. Enter one pair per line, for example `おちゃ, tea, green tea`. Additional meanings are accepted as alternatives. Use a Japanese keyboard to type kana.

## Listening

Choose Library → Lesson 1, 2 or 3 → Listen to browse a complete topic. Choose list opens the lesson settings. The 17 topics cover 180 study entries including recurring words. Use kana for input, with Tシャツ and ティーシャツ both accepted. Prompts let you replay the visible language. Model answers play both languages. Listening from Library is ungraded and may affect later recall.

The lesson groups use independent glosses aligned with Genki I, third edition. References include the [publisher's changes](https://bookclub2.japantimes.co.jp/download/files/genki3/genki1_rev_tango_200225.pdf) and the [course outline](https://genki3.japantimes.co.jp/en/intro/). This is an independent companion.

[Tofugu](https://www.tofugu.com) and [WaniKani](https://www.wanikani.com) provided the 102 native Japanese MP3s under [CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/). See the [recording credits and original titles](audio/README.md). Android and the web version use device speech synthesis for other readings and English. Install local Japanese and English speech data for offline playback. A voice missing from the device may require a download in system settings.

## Three ways to practise

- **Full** rebuilds a growing list after each pair. After a mistake, practise the missing words and repeat the entire checkpoint.
- **Short** combines some checkpoints and keeps the same whole-checkpoint retry rule.
- **Adaptive** uses the shorter plan and practises just the missed pairs after a failed checkpoint. In the kana round, a miss or Hard rating triggers a correction and up to one extra attempt after two distinct intervening words, if available.

Each plan ends with recognition, typed English and shuffled typed kana. Correct pairs in different rows get full credit. Come back to Today for scheduled English-to-kana checks. The first check is due after 24 hours away. An ordinary success aims for the one-week mark from the first kana attempt. A miss or Hard review brings the word back after a day. After week one, ordinary successes double the interval within 7–60 days. A new recorded contact always allows at least 24 hours before another scheduled check.

These are experimental schedules. [Research on spacing in second-language learning](https://onlinelibrary.wiley.com/doi/full/10.1111/lang.12479) motivates delayed practice. [Research on retrieval direction](https://www.jstage.jst.go.jp/article/katejournal/30/0/30_11/_article/-char/en) motivates separate scores for meaning and form. [Adaptive scheduling research](https://pubmed.ncbi.nlm.nih.gov/27123574/) motivates testing an individual retry rule. These studies do not establish the best timing, list order or retry count for this app.

## Reading Progress

Select a meaning for its timeline. Each completed study display, reveal, correction, feedback display or scored attempt counts as a contact with the target. Attempts are a subset of contacts. Unsubmitted mental guesses, distractors and outside practice are uncounted. The timer excludes pauses and hidden time but can include idle or typing time. Shared screens divide time equally across targets. Histories combine the same kana and primary meaning across lists.

Milestones preserve the work spent up to each first success, even after a later miss. A correct day-seven answer can follow a day-one review. A separate milestone requires seven full days away. Ratings describe perceived effort. The tests measure recall of these pairs, with no assessment of conversation, listening or use in sentences.

To compare methods, rotate fresh, similarly difficult lists of equal size. Do scheduled checks before restudying. Compare the share reaching delayed success alongside median attempts for those who succeeded. The efficiency measure divides correct eligible week answers by prior active time for all eligible words, including misses, in ten-minute units. Eligibility requires a first week check 168 to under 192 hours after first kana practice, at least 24 hours away and no repeat lesson before the check. Late checks still appear in the history. Missing checks remain unknown.

Today estimates session time from two or more completed fresh lessons of the same size and method. Progress projects week recall for ten similar words from six or more eligible checks per method. These are descriptive estimates. Small samples, pre-existing knowledge, skipped reviews and differences between lists can change the results.

Study data stays in local IndexedDB storage. There is no cloud sync. Clearing app or site data or uninstalling can erase the history. The previous preview kept no durable records to import.

## Android 8 and later

Install [Obtainium](https://obtainium.imranr.dev/) and scan the code below or paste this URL into Add App. Choose GitHub, tap Add and install the APK. Allow Obtainium to install apps when Android prompts. Use the same entry for future updates.

    https://github.com/DEVdaVinci/japanese-learning-app

![Add to Obtainium](obtainium.png)

[Download the latest signed release](https://github.com/DEVdaVinci/japanese-learning-app/releases/latest) · [Signing certificate SHA-256](certificate.sha256)

## Development

Open index.html locally or run the web lesson through Docker.

    docker build -t japanese-learning-app .
    docker run --rm -p 127.0.0.1:8080:8080 japanese-learning-app

Visit http://127.0.0.1:8080/. Run `node check.mjs` with Node 22 or newer. For Android use Python 3, JDK 17 or 21 (JAVA_HOME) and Android SDK platform 35 with build-tools 34.0.0 (ANDROID_HOME). Run `python build.py` for build/unsigned.apk.

## Shipping an update

Only humans merge into main. Work from codex-main and include detailed commit and pull request descriptions. The release workflow runs on codex-main pushes. A release can be public before the source reaches main.

1. Increase VERSION (major.minor.patch, minor and patch below 1000). The Android version code increases with each version. Run the checks and rebuild.
2. On the original Windows signing account run `./sign.ps1`. Back up the release.p12 file under %LOCALAPPDATA%\JapaneseLearningGap\signing and its password securely. The password file depends on the Windows account and machine. Preserve the signing identity for all future updates.
3. Update release.sha256 with the APK SHA-256, two spaces and the exact APK filename. Commit the app, VERSION and checksum on codex-main. Keep signing files out of Git.
4. Create a GitHub Release draft titled Japanese Learning App X.Y.Z targeting codex-main. Attach just the signed JapaneseLearningApp-X.Y.Z.apk and add release notes. Push the matching commit to codex-main. CI runs the lesson checks, Android build and Docker test. The release job checks the draft, signature, checksum, package, version, bundled HTML and branch tip before publishing. Ordinary pushes without a matching draft run checks only.
5. Confirm the published APK download and test an in-place update on Android. Reserve pull requests into main for human approval and merge.
