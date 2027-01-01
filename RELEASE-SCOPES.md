# Offline study candidate · curriculum review

The candidate covers **109 sections and 835 bank prompts**. Learners can practise both kana scripts, work through the first three lesson packs, and apply the patterns in short scenarios. The six advanced sections sample tasks such as interpreting a weather bulletin and correcting a broadcast. Broader proficiency and real conversation remain unmeasured.

| Study area | Sections | Bank prompts | Test-out items | Different from section practice |
| --- | ---: | ---: | ---: | ---: |
| Hiragana and katakana | 55 | 442 | 442 | 0 |
| Greetings and numbers | 6 | 42 | 24 | 0 |
| Lessons 1–3 | 18 | 126 | 72 | 36 |
| Number and time kanji | 15 | 105 | 60 | 0 |
| Extensions and advanced scenarios | 12 | 84 | 48 | 0 |
| Welcome desk, charity stall and film club | 3 | 36 | 10 | 0 |
| **Total** | **109** | **835** | **656** | **36** |

The 36 replacements sit outside the bank count. Each Lesson 1–3 section gets a typed reading and a grammar choice. In 2.1, learners enter the price of the item near the listener and choose a word for a distant bicycle. **620 test-out items reuse practice cues.** A different cue can still be familiar on repeat attempts.

## What the results mean

Placement and Test out defer answer explanations until the last response. Learners can then review their answers in the summary. Earlier practice and clues in another question can still influence a score. In 3.3 the location check accepts `cafe`, `café` and `coffeehouse`.

- **Placement** gives advice by skill. A quick check uses up to three prompts per selected skill. Two fresh independent successes with no miss or ungraded response in that skill can suggest Test out. The learner chooses whether to take it. A section passes Test out only when every item earns a verified, unassisted correct answer.
- **Independent evidence** requires a graded response in the intended mode. Grammar and application choices measure selection. Listening requires playback. Reading the transcript gives assisted reading evidence. Kana choices measure recognition. Speaking, model replies, self-ratings and unverified free responses earn no independent credit.
- **Follow-up** pairs 69 transfer prompts with 69 reserved prompts. The charity stall, for example, asks learners to identify an item from a spoken request. After an independent graded attempt, the next check opens seven days after the latest practice on that target. A skipped or assisted first exposure consumes the fresh check. Simulated timing passed for all 69 pairs. A real seven-day learner return and retention outcome remain unconfirmed.

## Human review still needed

- [ ] Have a Japanese instructor check wording, register, prerequisite vocabulary, answer alternatives, distractors and feedback. Review whether each new context measures the same objective without revealing the answer.
- [ ] Run both question orders in 2.3 and 3.5. Check whether the bookstore prompt helps learners choose the post office location or the café invitation supplies the ending for the music invitation. Record prior practice and which question came first.
- [ ] Ask learners to enter the dictionary form in 3.1 using both はなす and hanasu. Check whether they understand why はなし misses. Record further valid answers that the grader rejects and resolve disputed grades before using the result to advise progression.
- [ ] Have a fluent listener check **all 254 MP3s** against the intended words and readings, including 102 vocabulary recordings and 152 synthetic lesson clips. Check intelligibility, timing and disconnected playback on target devices. The curriculum audit checks file structure for 57 listening prompts.
- [ ] Observe learners completing placement, independent checks and a return after seven real days. Record help, prior exposure, disputed grades and missed returns separately.
- [ ] Compare learners who tested out with learners who practised the section. At the charity stall, check whether both groups can switch viewpoint when the customer holds the item. Compare first attempts on the reserved task by skill and track how often each group needs to revisit the section.

Reproduce the structural and grading checks with `node release-map-test.mjs --json`, `node answer-audit.mjs` and `node --test testout-test.mjs placement-test.mjs field-review-test.mjs`.
