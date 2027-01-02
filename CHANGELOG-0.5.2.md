# Japanese Learning App 0.5.2 · Release candidate

## Choosing what to practise

- **My next step** explains why it suggests a skill. Use **Retry** for a missed prompt or **Review** for a due check to practise that question without repeating the whole section.
- In **Adjust my path**, choose **Words first** or **Section only** for individual lessons. Other lessons follow your usual setting.
- **Test out** adds alternate reading and pronunciation questions for number and time kanji. For example, you may need to enter a price in digits or choose how to read a sign.
- In **Preferences**, you can enable personal ratings on ungraded answers independently of the extra writing exercise. Ratings stay separate from grades and review dates.

## Seven-day follow-up

**Results → Seven-day follow-up** reserves a different question for each of 69 targets. After an independently graded attempt, the check opens seven days after the last practice on that target. Further practice can move the date. **Preferences → Delayed verification in days** controls ordinary review separately.

**Listen and respond** now keeps three follow-up recordings out of the practice pool. Skipping the new question or using help on its first appearance uses that opportunity without a delayed score. Expand **Results by chapter · correct / checked** to compare **Learning**, **First transfer** and **New after 7 days**.

## Listening history

**Listening lab** distinguishes prior word study from hearing the recording. Choose **No score yet** to include words you may have previewed. Choose **No recorded word contact** to exclude words with logged exposure. Earlier results can have unknown contact history.

In **Personal audio practice**, select a word from your list and an MP3 up to 4 MiB. Previewing and replaying the clip earn no listening grade. If you choose **Save this clip locally**, the audio, prompt and playback history stay on that device across profile changes. Anyone using that installation can hear them. Open **Saved personal clips** to remove a clip and its history.

A delayed check now requires 24 hours since both the last score in that skill and the latest recorded word contact. For example, previewing a word tonight moves tomorrow morning’s check to tomorrow evening at the earliest. An interrupted start resets the wait and earns no score.

## Upgrading from 0.5.1

A Chromium check loaded the 0.5.1 web package, created a sample profile and switched to 0.5.2 at the same site address. The learner could resume a paused kana question, choose **Flag this grade** and answer a second question. The saved results, activity annotations and vocabulary history survived another reload. The app blocked an older tab from overwriting the changes.

The upgrade check used simulated study activity with the offline update worker disabled. It covered one browser profile. Offline cache updates and installed Android upgrades need separate checks. The seven-day timing tests used a simulated clock. Actual learner returns and retention after a week remain unconfirmed.

## Offline course updates

The web app keeps a downloaded update separate until you restart. Finish the current activity and close other course tabs before switching versions. If a saved listening check needs a different course version, **Tools → Offline downloads** shows which one. Reinstall it if the site still offers it, or resume on the original device with the matching Android release. **Read instead** gives assisted reading practice.

## Personal archives and privacy

- **Device continuity** keeps local activity notes linked to the original attempt when records change order. When an incoming result replaces that attempt, **Activity & reflections** labels the old entry **Replaced result**. Private notes stay on the original device during this transfer.
- In **Recordings → Automatic milestone choices**, opt in to save matching takes on this device. Choose a time interval or an improved self-rating, then filter by **Event** and **Skill**. Select **Apply milestone choices**. You start the microphone with **Record**. Matching milestones survive routine expiry and use storage until you delete them.
- In **Recordings → Personal recording archive**, select up to 32 MiB of audio and preview your selection before saving. Include the earlier recording linked to each milestone. The JSON contains **unencrypted audio and labels**. Store it privately, separate from profile backups and encrypted progress transfers.
- Preview an incoming archive to see duplicates and new takes, then confirm import. Existing takes stay intact. Routine expiry and storage limits still apply.
- Backup previews treat unclear research settings in older profiles as off. Future research logging requires explicit consent in both the current profile and the backup.
- On Android, the app requests a local save location through the system file picker for backups, encrypted progress, research summaries and recordings. **Copy archive text instead** provides a fallback for recordings. File picker behaviour and recording playback still need checks on an installed Android build.
