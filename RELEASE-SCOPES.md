# Offline study candidate · curriculum review

The candidate covers **109 sections and 835 bank prompts**. Learners can practise both kana scripts, work through the first three lesson packs, and apply the patterns in short scenarios. The six advanced sections sample tasks such as interpreting a weather bulletin and correcting a broadcast. Broader proficiency and real conversation remain unmeasured.

| Study area | Sections | Bank prompts | Test-out items | Different from section practice |
| --- | ---: | ---: | ---: | ---: |
| Hiragana and katakana | 55 | 442 | 442 | 0 |
| Greetings and numbers | 6 | 42 | 24 | 0 |
| Lessons 1–3 | 18 | 126 | 72 | 36 |
| Number and time kanji | 15 | 105 | 60 | 30 |
| Extensions and advanced scenarios | 12 | 84 | 48 | 0 |
| Welcome desk, charity stall and film club | 3 | 36 | 10 | 0 |
| **Total** | **109** | **835** | **656** | **66** |

The 66 replacements sit outside the bank count. Each of the 18 sections in Lessons 1–3 gets a typed reading and a grammar choice. In 2.1, learners enter the price of the item near the listener and choose a word for a distant bicycle. Each of the 15 kanji sections gets a typed price or time and a pronunciation choice. For 七, learners enter the price 七百五円 in digits and choose the reading of 七万円. **590 test-out items reuse practice cues.** The 66 alternatives can become familiar on repeat attempts.

## What the results mean

Placement and Test out defer answer explanations until the last response. Learners can then review their answers in the summary. Earlier practice and clues in another question can still influence a score. In 3.3 the location check accepts `cafe`, `café` and `coffeehouse`.

- **Placement** gives advice by skill. A quick check uses up to three prompts per selected skill. Two fresh independent successes with no miss or ungraded response in that skill can suggest Test out. The learner chooses whether to take it. A section passes Test out only when every item earns a verified, unassisted correct answer.
- **Independent evidence** requires a graded response in the intended mode. Grammar and application choices measure selection. Listening requires playback. Reading the transcript gives assisted reading evidence. Kana choices measure recognition. Speaking, model replies, self-ratings and unverified free responses earn no independent credit.
- **Follow-up** pairs 69 transfer prompts with 69 reserved prompts. The charity stall, for example, asks learners to identify an item from a spoken request. After an independent graded attempt, the next check opens seven days after the latest practice on that target. A skipped or assisted first exposure consumes the fresh check. Simulated timing passed for all 69 pairs. A real seven-day learner return and retention outcome remain unconfirmed.

## Human review still needed

- [ ] Have a Japanese instructor check wording, register, prerequisite vocabulary, answer alternatives, distractors and feedback. For the kanji forms, check whether clock conversion and place value hide a learner’s reading ability. Ask the learner to read the sign aloud before resolving a disputed price or hour.
- [ ] Run both question orders in 2.3 and 3.5. Check whether the bookstore prompt helps learners choose the post office location or the café invitation supplies the ending for the music invitation. Record prior practice and which question came first.
- [ ] Ask learners to enter the dictionary form in 3.1 using both はなす and hanasu. Check whether they understand why はなし misses. Record further valid answers that the grader rejects and resolve disputed grades before using the result to advise progression.
- [ ] Have a fluent listener check **all 254 MP3s** against the intended words and readings, including 102 vocabulary recordings and 152 synthetic lesson clips. Check intelligibility, timing and disconnected playback on target devices. The curriculum audit checks file structure for 57 listening prompts.
- [ ] Observe learners completing placement, independent checks and a return after seven real days. Record help, prior exposure, disputed grades and missed returns separately.
- [ ] Compare learners who tested out with learners who practised the section. At the charity stall, check whether both groups can switch viewpoint when the customer holds the item. Compare first attempts on the reserved task by skill and track how often each group needs to revisit the section.

Run `node release-map-test.mjs --json` to reproduce the counts. Run `node answer-audit.mjs` and `node --test testout-test.mjs placement-test.mjs field-review-test.mjs` for grading and progression checks. See [Offline study instructions](OFFLINE.md) for the learner workflow and [Alternate prompts](testout.js) for the form bank.

## Known coverage limits

- **Audio identity and accent.** For the same word, try a bundled recording, device speech and a personal MP3. Check which source played and which exposure the app recorded. Ask a fluent reviewer to assess pitch accent and naturalness by ear.
- **Independent attempts.** Record prior practice, previews and help. Confirm that a transcript, model or earlier exposure cannot earn fresh listening credit. Familiarity outside the app depends on learner reports.
- **Placement.** Automated checks use simulated starting levels and answer histories. Compare each suggested section with the learner’s first unaided response on a different task before judging the advice.
- **Browser transfer.** Automatic folder sharing depends on browser support, permission, a visible tab and an existing sync service. Verify delivery between two devices, then repeat with manual file transfer and check for duplicate attempts.
- **Elapsed time.** Record the actual gap since the learner last practised each target. Report first-attempt scores and missed returns separately after seven days. Simulated clocks establish when the app opens a check.
