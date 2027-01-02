# Using the Japanese Learning App

## Start studying

On **Today**, choose **Open course** or **Check my level**. In **Preferences**, choose **Follow GENKI** or **Both scripts first**. GENKI I, third edition, is optional. You can start any section, choose **Practise** or **Test out**, and use **Save and close** to pause. Return through **Resume course** on the same device.

Choose a device keyboard, built-in keyboard, rōmaji conversion or recognition in **Preferences → Input**. Some tasks also offer **Answer method**. For a separate vocabulary routine, choose a list in **Library**, set the method and length on **Today**, and see your history in **Progress**.

In **Session**, starting an activity reserves its planned minutes immediately. If you stop early, adjust **Reserved today** under **Limits, priority & reserved time**. Reservations reset at local midnight. **Pin daily** keeps a recurring choice. Switching from manual planning back to guided planning clears unpinned edits for today.

## Offline study in 0.5.4

On the web, open the app over HTTPS or localhost while connected. In the course, choose **Tools → Offline downloads**. If your browser offers **Install app**, use it here or choose **Add to Home Screen** in the browser menu. To prepare for offline study, choose a pack.

| Pack | What you can use offline |
| --- | --- |
| **Lessons only** | All lesson material. Downloaded course audio is removed when you save. |
| **Lessons and recordings** | All lessons, bundled vocabulary recordings and synthetic Japanese examples. |
| **All lessons with selected audio** | All lessons plus recordings for the sections you check. Each section shows its clip count. |

Choose **Save pack**, then **Check cache**. Check **Course version**, **Saved size** and the audio counts. Saving replaces the previous pack and removes unselected recordings. The app stores your own voice takes separately. To update, choose **Check for updates**, save the pack and choose **Restart app** when you finish your session.

With selected audio, **Automatically add my next lesson’s audio** keeps earlier downloads and adds the next lesson as you study online. It pauses when offline, low on space or when the browser reports a cellular, slow or data-saving connection. Mobile data may be used if the browser cannot identify the connection. Free up space or reconnect, then reopen the course to retry.

The Android app must be signed before installation. It includes the lessons and recordings. Course updates arrive through app updates. Synthetic pronunciation is unverified. Device speech depends on installed voices. Test an example while disconnected before relying on offline audio.

Study history belongs to this app installation or browser profile. Clearing app or site data can erase your progress, local backups, recordings and downloaded packs. Browser storage can also be reclaimed. Leave room for downloads and restore previews. If saving fails, keep the current copy and check available space before retrying.

## Your material and recordings

Open **Tools → Import material**. Choose **Manual**, **Paste**, **File** or **Photo**. Paste comma- or tab-separated Japanese and English pairs, one per line. For Anki, export plain text with the two study fields first. Files can be CSV, TSV, text or XLSX up to 5 MB. Put spreadsheet values on the first worksheet. On Android, **Photo** lets you select an image for recognition. On the web, paste recognized text. Check the proposed reading and meaning, correct mistakes and select entries before **Save list**.

**Record and compare** in a lesson or **Tools → Recordings** opens local voice practice. Choose **Record** and grant microphone permission if you want to hear yourself. Choose **Stop recording** and compare your take with **Play model**. Recording stops after two minutes or when you leave. You can also practise aloud without recording.

**Save take locally** is optional. Anyone using this profile can play saved takes. **Retention and milestone rules** controls routine expiry and the storage cap. Milestones and earlier takes used for their saved comparisons survive routine expiry. Profile backups and **Device continuity** exclude personal recordings.

In **Show recordings**, choose **Expired sources** to find older takes kept for milestone comparisons. Choose **30+ days earlier** to compare with a take recorded at least 30 days before the selected one for the same prompt and skill. Under **Retention and milestone rules → Save rule**, **First per prompt** keeps the first take for each prompt and skill combination.

In **Automatic milestone choices**, automatic saving is off until you choose a preset or configure the rules and select **Apply milestone choices**. **Assessment** selects the first eligible saved take for a prompt and skill within the chosen interval; **Achievement** uses an improved self-rating; **Combined** applies both. You can independently change the interval, event and skill. Matching takes are saved as protected milestones with the reasons shown in the library; two matches produce one take. Achievement needs a self-rating. Combined waits for your rating before saving automatically. If you skip rating, you can still choose **Save matched take as milestone**. Change the choices or select **Off** and apply before recording to stop automatic saves. These choices never start the microphone or award a grade. Use **Delete take** in the recording library to remove an unwanted saved take.

### Practise with a personal MP3

Add a personal vocabulary list first, then open **Tools → Listening lab → Personal audio practice**. Choose **Japanese and meaning**, select a permitted **Local MP3 · up to 4 MiB**, and choose **Play personal clip**. Playback is temporary unless you separately check **I have permission to keep this recording on this device**, choose **Save this clip locally** and confirm. You can adjust **Playback speed**. The clip and its match are unverified, and this practice earns no score; playback can still count as exposure and affect delayed checks.

Saved clips, their prompt pairs and playback history stay in separate local storage, including after switching or restoring study profiles. Anyone using the installation or browser profile can access them. To delete one and its history, open **Saved personal clips → Remove clip** and confirm; this remains available even if its prompt has been removed from your lists. Profile backups, research exports, handoff and the separate personal voice archive do not include these clips. Android playback depends on the device's decoder; test your MP3 on the destination device.

Vocabulary **Speak** uses speech recognition. The browser may send audio to its speech service. Android uses on-device recognition when available on Android 12 or later. The app can retain transcripts and alternatives locally. A transcript match checks words only. Choose **Type instead** if you prefer, lack permission or cannot use recognition offline.

## Backup and device transfer

| Goal | Open in Tools | What happens |
| --- | --- | --- |
| Add selected progress to another device | **Device continuity** | Encrypted handoff adds new records. You choose which conflicting results count here. |
| Recover a full study profile | **Back up or transfer** | Unencrypted JSON replaces the destination profile after confirmation. |
| Move selected voice takes | **Recordings → Personal recording archive** | An unencrypted JSON file adds recordings after preview and confirmation. |

In a browser, check the Downloads folder or choose a private save location when prompted. In the Android app, choose a local destination in the system picker and wait for **File saved** before closing the panel. If you cancel or saving fails, keep the original data, discard any incomplete file and retry after checking free space.

### Save and restore selected voice takes

**Try a round trip first.** In a separate test profile, open **Tools → Recordings** and record a short, made-up phrase. Check **Keep this take as a milestone until I delete it** and choose **Save take locally**. Follow the steps below to move it to a second empty test profile. Reopen **Tools → Recordings** there and choose **Listen**. Check the sound and milestone label. Preview the same file again and check for one recording already present and zero to import. Choose **Cancel import**.

1. Open **Tools → Recordings → Personal recording archive**. Under **Select recordings to export**, check the takes you want to keep. For each milestone with a saved comparison, also check its earlier source. Look for **Compared with** in the library and match the date and time. Keep linked takes together when splitting a selection into batches of up to 1,000 takes and 32 MiB of audio each.
2. Choose **Preview selected recordings** and check the labels before choosing **Download personal archive**. Keep `japanese-voice-archive.json` private. Anyone with the file can hear the audio and read prompts, dates and self-ratings. If saving a file is unavailable, expand **Copy archive text instead** and copy the complete text using the system controls. Use a private clipboard.
3. On the destination, check **Retention and milestone rules** before importing. Takes keep their original dates. Opening the library or applying settings can remove expired routine takes. A milestone protects its saved comparison source.
4. In **Personal recording archive**, use **Choose archive** to open the JSON file. To use copied text, leave the file picker empty and paste into **Archive text**. Choose **Preview import**. Review the labels, existing matches and additions. Choose **Cancel import** to stop, or **Import selected archive** and confirm to add the new takes. The app skips exact matches and keeps existing recordings.
5. If the storage cap or **Save rule** blocks the import, keep the archive and review **Maximum storage in MiB**, available device space and the rule. Choose a smaller batch or adjust the settings, then preview again. Check the imported takes with **Listen** before removing any originals.

### Encrypted progress handoff

1. Under **Choose what travels**, select the same categories on both devices. Choose **Completed sections** for section IDs and **Course results** for question and check IDs, skills, grades, timing, review dates and whether you used help or chose from options. **Word practice** includes studied words and meanings, even from personal material, with results and timing. Settings, lists, prompts, submitted answers, feedback, transcripts, paused lessons, research consent and backups stay here.
2. Choose **Create key** on the first device. Keep the key separately from the files and enter the same **Pairing key** on the other device. Anyone with it can read and add progress. A lost key cannot be recovered. Closing the panel clears the key unless a folder connection is active.
3. Choose **Prepare encrypted file → Download file**. Move the file privately, then use **Review a file** on the other device. If file saving is unavailable, choose **Select text**, use the system **Copy** command and transfer the complete encrypted text. On the receiving device, expand **Use encrypted text instead**, paste into **Encrypted text** and choose **Review text**.
4. In **Review additions**, check the counts and choose **Add progress**. If results disagree, follow the conflict steps below. Reopening the same file skips exact matches. Older copies can bring back previously deleted records. Word practice for words assigned to a local experiment is skipped to protect the comparison. Limits are 16 MiB per file and 64 MiB per folder.

### Sharing through a folder

In supported browsers, open **Automatic folder** and use **Choose folder & start** with a dedicated folder you already sync. Grant access on each device. Leave **Automatically add progress from this folder for this connection** off for manual review. Turn it on each time you want to accept new records automatically. Conflicts always wait for a choice.

Close the panel and keep the tab open. The app writes after saves and checks every 45 seconds while the tab is visible. Your sync tool handles delivery. File sizes and times remain visible. Open **Device continuity → Check now** to check for changes or **Review folder** to preview incoming records and resolve conflicts. Reloading or closing the tab stops sharing and leaves the files in place.

**Stop sharing** lets you keep files or request removal of unchanged files written during that connection. Deletions may propagate through your sync tool. Older files, backups and other devices may still hold copies. Local study history stays intact.

### Choosing between conflicting results

1. In **Review additions**, expand **This device** and each **Incoming** version. Compare the results, timing and assistance details. Repeated attempts with the same ID and time stay together.
2. Under **Use for progress**, choose a version for each conflict or leave **Decide later** to skip that group. Choose **Apply choices and additions** to save your decisions and add the other new records. **Dismiss** cancels the review.
3. To switch back, open **Device continuity**, select the relevant categories and choose **Review saved alternatives**. Choose a **Saved** version and apply it. Alternatives stay in this profile’s local storage, outside exported files and backups. Only the active version counts and can travel to other devices. Keep your original files if you may need the alternatives elsewhere.

**Read instead** travels as assisted reading. Selecting kana from choices travels as recognition. These results remain separate from listening and spelling checks. A transferred check ID records that you have already seen that form.

### Full profile backup and restore

1. Choose **Back up or transfer → Export backup → Download JSON**. Keep a private copy outside the installation. This plain-text file can include identifiers, notes, research details, settings, lists, plans, answers, transcripts, timings and unfinished lessons. **Save device backup** keeps a separate copy inside the installation.
2. Under **Restore a profile**, choose **Preview a backup file** for a trusted file up to 32 MiB. If file saving is unavailable, use **Select all text** on the exporting device, then the system **Copy** command. Move the full text privately. On the destination, expand **Paste backup text instead**, paste into **Backup JSON** and choose **Preview pasted backup**.
3. In **Compare profiles**, check the counts, dates and paused work. **Discard preview** cancels the restore. Closing the panel keeps the preview for later. To proceed, select **Replace my current profile with this backup → Restore and reload**. Changes made since that backup can be lost. Research logging stays off unless both profiles opted in.
4. To recover from a mistaken restore, use **Preview before last restore**. Only one previous profile is kept. A later restore replaces that safety copy.

### If the profile cannot open

1. On **Profile recovery**, saving is paused. Choose **Open recovery** if the panel has closed. On the web, you can also append `#recover` to the usual app address in the same browser profile and reload. **Retry startup** returns to normal loading.
2. Choose **Export original data → Download JSON** and keep the plain-text copy private. If downloading is unavailable, use **Select all text** and copy the entire text into a private file. This raw archive is for repair. Restore accepts verified profile backups only.
3. Choose **Back** and preview a trusted backup file, pasted backup or **Preview device backup** if available. Check **Compare profiles**, confirm replacement and choose **Restore and reload**. Closing a startup recovery preview discards it.
4. If the existing profile is too damaged for rollback, startup recovery keeps one raw copy on the device. After reopening the course, use **Tools → Back up or transfer → Export data from before startup recovery** to save it privately. A later damaged-profile recovery can replace that copy.

## Feedback and experiments

Graded checks compare your answer with the accepted forms for that prompt. A close spelling can still be wrong. Use **Flag this grade** to set a disputed result aside. Section completion tracks activities finished. **Results → Independent performance** excludes assisted attempts even when the answer was correct.

For a listening check, select **Play Japanese** and wait for playback to start before answering. **Read instead** records assisted reading. Choosing a kana answer measures recognition. Model replies, speaking practice and unverified free responses give no independent credit. Self-ratings stay separate.

### Applying what you learned

Try **Staff the welcome desk**, **Run a charity stall** or **Plan the film club screening** in **Course**. For example, introduce a visitor from a badge, then use a spoken message to choose a desk. In **Results → Seven-day follow-up**, expand **Results by chapter · correct / checked** to compare learning, first transfer to a new situation and performance on a different prompt after a week.

A fresh follow-up opens seven days after the last practice on that target once you have an independent graded attempt. Practising the target again can move the date. Skipping or using help on the new prompt uses that opportunity without earning a delayed score. **Preferences → Delayed verification in days** changes the ordinary course review criterion. The separate seven-day follow-up stays fixed.

### Vocabulary comparisons and timing

| Where to start | When to return |
| --- | --- |
| **Today → Try a personal experiment** | Review normally. Open **Check spelling** before restudying at 168 hours from the experiment start and finish before 192 hours. An eligible scheduled spelling check can also count. |
| **Tools → Research and privacy → Vocabulary experiment** | Choose unfamiliar words in groups of four. Finish practice within one hour. Return to the experiment for the assigned review and the check. The short schedule reviews half the words at 8–10 hours and checks all at 24–26 hours. The longer schedule reviews half at 24–26 hours and checks all at 168–192 hours. Avoid extra study of these words. |

The device clock sets experiment windows. **I forgot** counts as a miss. In the notebook experiment, **Decline this prompt** leaves it unanswered. Missing follow-ups remain unknown. Small samples, outside practice and different starting knowledge can change comparisons.

The notebook experiment counts submitted prompts up to 60 seconds each. Reopening, feedback and unfinished work may cost extra time. Regular vocabulary practice excludes pauses, hidden time and inactivity beyond 60 seconds. Course tasks count active time on the prompt up to your response. Elapsed gaps continue during breaks.

**Research and privacy → Activity & reflections** offers optional context for future actions. Choose **Attach context to future study actions**, set **Current setting** and select **Save settings**. The setting applies until changed. Turning it off leaves ordinary study history intact. **Clear all annotations** removes reflections and private notes and turns context recording off. **Private summary** previews selected totals before download. Small groups may still be identifiable.

## Interpreting your results

In the course, a skipped question gives no accuracy credit. An ordinary skipped prompt can return for review. The separate seven-day check uses a reserved prompt only once. In a regular review, delayed credit requires a prior independent attempt on the same skill and prompt, plus enough time since the last recorded attempt in the section. An answer to a different question alone cannot establish that you retained this answer.

**Device continuity** leaves playback details on the source device. Transferred listening grades remain in history, but a result without playback evidence needs a new listening check for independent credit. A complete profile backup carries more detail. Neither transfer method includes the locally saved alternatives from a conflict. Keep the original profile until you have verified the results.

Strict checking applies to the course. For the original vocabulary routine, choose **Strict vocabulary checks** before starting a new eligible session. Active experiments keep their original rules.

## Walk through a course recommendation

1. Open **Results → Independent performance** to see your checked answers by skill. Switch to **Course**. **Recommended next** shows the next section or a due review. Under **My next step**, open **Why this step?** to see the independent results behind the suggestion.
2. For example, if you missed a grammar question in Lesson 1.2 and the card suggests that section, select **Retry Grammar choices**. **Focused review** opens the missed question. Answer and choose **Continue**. When a listening check is due, **Review Listening** opens that check. The available buttons depend on your history.
3. Under **My next step → Adjust my path → Lesson words**, expand **Change the order by lesson**. Set Lesson 1 to **Words first** and Lesson 2 to **Section only**, then choose **Save my path**. When matching words need practice in Lesson 1, the list appears first. Choose **Open section** to go straight to the lesson. Lesson 2 hides its word suggestion.
4. In **Preferences**, enable **Add an original sentence at the end of practice**. Choose **Offer personal ratings on ungraded answers** separately if you want to reflect on your response. Start **Practise** and enter your sentence at the end. Choose **Compare instead** to see the example. **Optional self-check** records your own judgement. Reopen **Results → Independent performance** to check that the sentence and rating earned no graded credit.

## Troubleshooting

- If offline content is missing, reconnect, save a pack and check the cache. If the staged version is incomplete, choose **Repair update** while connected. Finish any open activities and choose **Restart app** to load the update.
- If audio does not play, check the device volume and installed Japanese or English voices. **Require a recording** needs an available recording.
- If photo recognition is unavailable, use Android or paste recognized text. If a spreadsheet fails, export a smaller unencrypted CSV with values rather than formulas.
- If recording fails, check microphone permission and whether the browser supports recording. Storage limits and retention rules can also prevent or remove saved takes.
- If an Android text transfer fails, check that the complete text was copied. Use a file if the clipboard truncates long text. Keep pairing keys and private backup text out of shared clipboards.

## Connect your textbook to a lesson

1. Open a course section such as Lesson 2.4. In **My textbook**, expand the third-edition reference if available. Choose **Add textbook page**. Use material you have permission to keep.
2. Give it a useful label such as “My edition · workbook p. 28 · II”. For a photo, take a clear picture with the device camera first. Keep one page or column in frame. Use **Preview a local JPG or PNG** for a temporary view of an image up to 8 MiB. The web version accepts pasted or typed text. It does not run Japanese image recognition.
3. In the Android OCR build, **Read Japanese from photo** opens a separate image picker. Select the same photo again if you also opened a preview. Check the result against the book. Correct mixed columns, furigana, punctuation, long vowels and small kana. Recognition adds text to the draft. Avoid reading the same page twice by mistake.
4. Press **Save page** when the text is accurate. Use **Manage textbook pages** to edit or delete it. **Tools → My textbook pages** lists sections with saved material. Open the section and recall the answer before expanding the page label to check yourself. Each profile holds up to 120 pages. Labels have a 120-character limit and each text entry can hold 12,000 characters.
5. For vocabulary, expand a page, choose **Review as vocabulary**, then confirm the copy. Edit it down to pairs such as `ねこ,cat`, one per line. Choose **Add to preview**, check the columns, edit the words and save a named list. The original page stays separate. Deleting it leaves confirmed vocabulary lists intact.

Images stay temporary in the app. Your original file or camera roll is unchanged. A full private profile backup contains the saved text and labels. Progress handoff and research summaries exclude them. Confirmed vocabulary becomes ordinary study material and can travel if you share word practice. Older backups may still contain pages you later remove. Use a private device or separate browser profile.

## When an answer seems wrong

In the course, open **Preferences → Disputed grades by skill**. **Evidence first** is the default. **My judgment** lets you record your personal view when ratings are enabled. **Reviewed key** lets you confirm your interpretation after comparing the reference. Settings apply to future flags.

Use **Flag this grade** after answering. Open **Results → Disputed grades** to compare the response, original grade, personal interpretation and available next steps. If offered, choose **Start independent recheck** after finishing the current activity. A new prompt can provide new evidence. Your own judgment cannot supply a verified result. A recheck might be unavailable if all appropriate prompts have been used.

## Listening conditions and follow-ups

When saving a personal MP3, **Include my own listening labels when saving** lets you enter a speaker alias, accent and speaking style. Leave unknown details blank. Use nonidentifying names. Filter personal clips to practise a particular condition. Playback starts at 1× and 0.75× describe exposure. They do not establish comprehension or a speaker’s identity.

When new seven-day follow-ups appear, try them before regular review. **Results → Seven-day follow-up** shows each chapter's first attempts with an expandable breakdown of delay and practice effort. The delay uses recorded app interactions. Checking your own notes or seeing the material elsewhere can influence recall. Keep that in mind when reading the results.
