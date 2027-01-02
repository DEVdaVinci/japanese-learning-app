# Japanese Learning App

## 0.5.4 offline release candidate

Start with the [learner guide](OFFLINE.md) and [release notes](CHANGELOG-0.5.4.md). Both pull request checks and Android publishing use the [Gradle release build](device-check.md). Before signing, the workflow checks the Japanese recognition model, native libraries, offline permissions and lesson assets.

Serve the web package from a private localhost origin or HTTPS and keep the same origin across upgrades. Install and save **Lessons and recordings** before disconnecting. To run locally from unpacked web files, use `python -m http.server 8080 --bind 127.0.0.1` and visit http://127.0.0.1:8080/.

## Vocabulary sessions

Practise recalling Japanese and English together, then check each direction separately. Version 0.5.2 saves lessons and word histories on this device. Choose a topic in Library or add 2–30 pairs in Library. Enter one pair per line, for example `おちゃ, tea, green tea`. Additional meanings are accepted as alternatives. Use a Japanese keyboard to type kana.

## Plan a lesson

In Planner, choose a date and add topics or individual words in your preferred order. Save the day. To plan several days, set the word goal and number of calendar days, then choose **Fill from selected date**. This saves open dates in Genki order, skipping words already started or reserved by another plan. Stop at lesson boundaries is optional. Select any date to edit its words. Today's plan appears above the regular lesson. The daily limit of 30 is a product constraint. One-word plans skip multiple choice.

After two fresh lessons, the planner estimates today's word target using your median active time per word across up to ten recent lessons with the same method. Once you complete a scheduled review, it also reserves time for currently due words using your median review pace. You choose the daily target. Exercise choices, list size and material can change the estimate.

## Set up practice

Choose **Today → Practice settings**. Guided practice starts with one typed meaning and one typed kana response. An optional spoken Japanese response goes between them. Any miss or Hard rating in the last three spelling or review prompts adds another kana entry. A failed entry shows the pair and requires a retry. A missed checkpoint or test requires a separate correction with at least two successful answers, including typing the missed direction with the answer hidden. The original score stays in the history.

Choose **Build my own** to configure first encounters and corrections independently. Each field specifies the prompt, answer and repeat count. Add as many fields as needed or add a single extra field after finishing a word. Written and spoken prompts use the opposite language. You can also show both sides or hide both. Audio-only and read-and-hear prompts play even with general autoplay off. The autoplay switch plays Japanese on model cards and the cue on questions. Blank recall stays silent.

Rōmaji is an answer option during practice. Use `gakkou` for がっこう, `ko-hi-` for コーヒー and `n'` before a vowel for ん. The converter covers common spellings. Switch to kana for other forms. Blank-page checks, spelling and scheduled reviews still require kana. On the writing pad, draw with a stylus or finger. Select **Compare without typing** to rate your writing against the model or enter kana for a graded spelling check. Self-checks appear in the word history and are excluded from graded accuracy.

### Speaking and privacy

Tap **Speak** to request microphone access. Android 12 and later can use an installed [on-device recognizer](https://developer.android.com/reference/android/speech/SpeechRecognizer). If unavailable, use the typed fallback. On the web, [browser speech recognition](https://developer.mozilla.org/en-US/docs/Web/API/SpeechRecognition) may require a network service that receives audio. Only use Speak if comfortable with that service.

Choose the transcript that matches what you said, re-record, or type instead. The app stores text alternatives and supplied confidence values locally, without saving recordings. Confidence describes the recognizer's guess. It cannot rate accent, pitch, or intelligibility to a human. Japanese matching handles kana and a limited set of kanji transcriptions. A valid reading may still be misheard or missing from the dictionary.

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

## Try a personal experiment

In **Today → Study plan**, choose a list, length and method. Select **Try a personal experiment** and choose at least two meanings you believe you cannot spell in Japanese yet. The app excludes entries with recorded study, audio previews or previous assignments on this device. This screen relies on your judgment about outside experience.

Within each adjacent pair of selected words, the app randomly assigns one extra English-to-kana field to one word. An odd final word gets its own coin flip. Your normal first practice, correction rules and checkpoint method stay in place. You can still add more practice yourself. The assignment is saved with the lesson and survives a pause or reload. Stopping the lesson retains the assigned list.

Review normally. Between 168 and 192 hours after **starting** the experiment, use **Today → Check spelling** before studying the list again. An ordinary scheduled spelling check also qualifies. The first review prompt opened in the window must be answered before it closes. “I forgot” counts as an incorrect response. The dedicated check can come less than a day after another contact. This exception keeps the experiment on a fixed calendar. Recent contacts are flagged.

Open **Progress → One extra kana attempt**. Compare both groups' correct answers, missing checks and time per assigned word. The range shows the lowest and highest possible number correct if all missing on-time answers were wrong or right. An unanswered field, another study session or a voluntary extra field leaves the assignment unchanged. Time covers recorded work before the check or the close of the window. It excludes the check and can miss unfinished work. Late reviews remain visible. Experimental words are separate from ordinary method scores.

This tests the effect of assigning an extra field under your usual review routine. Extra corrections, learner choices and time between words can all change. Shared checkpoints can affect both groups. Results from one small list cannot establish a best routine, a minimum number of repetitions or speaking ability. The experiment stays local. See the speech privacy information above if your routine uses speech.

## Reading Progress

Select a meaning for its timeline. Completed study displays, answers, confirmations, corrections and feedback count as contacts. Library audio requests after study also count, even if playback fails. Previews before study exclude the word from fresh comparisons. Unsubmitted mental guesses, distractors and outside practice are uncounted. The timer excludes pauses, hidden time and inactivity beyond 60 seconds. Long reflection may be undercounted. Shared screens divide time equally across targets. Histories combine the same kana and primary meaning across lists.

**Practice and later recall** compares first recognition and English responses within a lesson with the first scheduled kana prompt 24 to under 48 hours after the last lesson contact. Repeat study disqualifies the delayed comparison. Each group shows how many words were introduced and how many actually contributed to each score. Time per word uses the qualifying delayed sample. Only complete, fresh lessons started with the new timer qualify. Prior histories remain available. Session details show breaks and elapsed time. A matching wrong answer is a possible mix-up and can also be a typo.

### Why count practice separately?

[Karpicke and Roediger](https://pubmed.ncbi.nlm.nih.gov/18276894/) found a delayed benefit from continuing retrieval after a first success. [Nakata](https://www.cambridge.org/core/journals/studies-in-second-language-acquisition/article/abs/does-repeated-practice-make-perfect-the-effects-of-withinsession-repeated-retrieval-on-second-language-vocabulary-learning/F14BA8A576CD2563D14CEA46E35D842E) found that higher vocabulary test scores with more repetitions came at a time cost. [Rawson and Dunlosky](https://pubmed.ncbi.nlm.nih.gov/21707204/) found diminishing benefits of extra initial practice as later relearning increased in their conceptual learning tasks. A [second-language vocabulary experiment](https://eric.ed.gov/?id=EJ1404417) found advantages for spaced practice on delayed tests.

These findings motivate checked answers, follow-up tests and comparison per unit of time. The app treats initial fluency and delayed performance separately. It makes no assumption about a fixed memory capacity, fatigue threshold or strength-times-duration equation. Guided counts, the idle cutoff and the comparison window are adjustable design choices in the code. Observed associations can reflect difficulty, prior exposure or self-selection.

Milestones preserve the work spent up to each first success, even after a later miss. A correct day-seven answer can follow a day-one review. A separate milestone requires seven full days away. Ratings describe perceived effort. The tests measure recall of these pairs, with no assessment of conversation, listening or use in sentences.

To compare methods, rotate fresh, similarly difficult lists of equal size. Do scheduled checks before restudying. Compare the share reaching delayed success alongside median attempts for those who succeeded. The efficiency measure divides correct eligible week answers by prior active time for all eligible words, including misses, in ten-minute units. Eligibility requires a first week check 168 to under 192 hours after first kana practice, at least 24 hours away and no repeat lesson before the check. Late checks still appear in the history. Missing checks remain unknown.

Today estimates session time from two or more completed fresh lessons of the same size and method. Progress projects week recall for ten similar words from six or more eligible checks per method. These are descriptive estimates. Small samples, pre-existing knowledge, skipped reviews and differences between lists can change the results.

Study data stays in local IndexedDB storage. There is no cloud sync. Clearing app or site data or uninstalling can erase the history. Updating in place keeps the existing database.

## Android 8 and later

Install [Obtainium](https://obtainium.imranr.dev/) and scan the code below or paste this URL into Add App. Choose GitHub, tap Add and install the APK. Allow Obtainium to install apps when Android prompts. Use the same entry for future updates.

    https://github.com/DEVdaVinci/japanese-learning-app

![Add to Obtainium](obtainium.png)

[Download the latest signed release](https://github.com/DEVdaVinci/japanese-learning-app/releases/latest) · [Signing certificate SHA-256](certificate.sha256)

## Development

Open index.html locally or run the web lesson through Docker.

    docker build -t japanese-learning-app .
    docker run --rm -p 127.0.0.1:8080:8080 japanese-learning-app

Visit http://127.0.0.1:8080/. Run `node check.mjs` with Node 22 or newer. For Android use Python 3, JDK 17 or 21 (JAVA_HOME) and Android SDK platform 35 with build-tools 34.0.0 (ANDROID_HOME). Use Gradle 8.9 with `gradle -p android assembleRelease` and follow the [package checks](device-check.md). The Python comparison build omits photo recognition.

For the optional mobile browser test, set `PLAYWRIGHT_CORE` to an installed playwright-core module path and `CHROME` to a Chromium executable. Set `PREVIOUS_HTML` to a local 0.3.0 index.html to test resuming a previous session. Run `node browser-check.cjs`. The test uses an isolated browser profile and simulated recognition results.

## Shipping an update

Review the pull request from codex-main and merge it into main. Each push to main runs the checks and queues a release. A failed check stops publication. To retry, use Actions → Test and distribute → Run workflow on main. A rerun skips a commit already covered by the latest release.

The release job increments the latest published patch version. It rolls 999 into the next minor or major version. VERSION sets a minimum for an intentional version jump. Keep the index.html footer in sync with that minimum. The job writes the actual version into the temporary build and footer, tags the tested main commit, publishes one signed APK and verifies its download. The tag and APK carry the shipped version. For a local reproduction, run release.py with the previous release tag in a clean temporary checkout before building.

The android-release environment allows deployments from main only. ANDROID_KEYSTORE_BASE64 holds the encoded original PKCS12 keystore and ANDROID_KEYSTORE_PASSWORD holds its password. Protect changes to workflows and review them before merging. Keep the original key and password backed up securely. The release verifies the signing identity against certificate.sha256.

Refresh Obtainium or let its scheduled check discover the latest GitHub release. Install the APK over the existing app to keep local progress.
