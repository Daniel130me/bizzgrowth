# t02 gap list

The run itself made no fixes. Fixes were made afterwards on 2026-12-02 (Status column); none has been re-tested with this case yet. `test tooling` marks gaps in the evaluator itself.

## Critical

| # | Gap | Cause | Severity | Status |
|---|---|---|---|---|
| 1 | Checkup found only 1 of 8 hidden facts and never asked about cash, costs, bank payment delay, tax, prices, renewal or financing | Missing business-health branch; funnel-first interview | critical | fixed 2026-12-02 (money basics for every owner; follow-ups when answers show trouble), not re-tested |
| 2 | Setup claimed 100% coverage despite missing nearly every material financial and operational fact | Coverage model/UI | critical | fixed 2026-12-02, not re-tested |
| 3 | First and corrected diagnoses recommended marketing preparation and referrals before cash and delivery | AI reasoning/instructions; incomplete facts | critical | fixed 2026-12-02, not re-tested |
| 4 | Monthly contract values were presented as what each extra customer is worth, without period, margin or costs | AI reasoning/grounding | critical | fixed 2026-12-02, not re-tested |
| 5 | Weekly brief made wrong arithmetic claim: 8 remaining of 14 is not "less than half" | AI arithmetic not verified | critical | fixed 2026-12-02 (prompt rule), not re-tested |
| 6 | Weekly brief invented strict bank/hotel compliance penalties and treated the total bank-branches contract as one branch | Unsupported inference/grounding | critical | fixed 2026-12-02 (prompt rule), not re-tested |
| 7 | AI gateway live test caused a full client-side crash on an undefined `attempts` value | UI error handling | critical | fixed 2026-12-02, not re-tested |

## Major

| # | Gap | Cause | Severity | Status |
|---|---|---|---|---|
| 8 | Correcting channels to referrals + LinkedIn did not change a diagnosis that still said referrals only | Stale/ignored corrected facts | major | fixed 2026-12-02, not re-tested |
| 9 | `siijui`/"not sure" led to repeated conversion questions and a stated best guess | Conversation control | major | fixed 2026-12-02, not re-tested |
| 10 | Check-in temporarily ignored late wages and another cleaner leaving, asking sales conversion next | Rigid question sequence | major | fixed 2026-12-02 (check-in replies by AI; news stops routine questions), checked by hand in the browser |
| 11 | 5% monthly finance answer refused calculable arithmetic and omitted 60% simple / 79.6% effective annual cost | Financial reasoning | major | fixed 2026-12-02 (worked out in code), not re-tested |
| 12 | Specialist marketplace uses naira and stale dates for Kenya; task post fails without actionable recovery | Localization/data/integration | major | partly fixed 2026-12-02: naira labelled, past dates hidden, clearer task-post errors; no local specialists or prices |
| 13 | Billing invents 5 team members and eight months of history | Prototype/demo values leaking into live workspace | major | fixed 2026-12-02 (team count real; made-up history hidden), not re-tested |
| 14 | Data Centre says zero provenance while Ask displays sourced facts; checkup and Data coverage conflict | Cross-screen state model | major | fixed 2026-12-02 (setup and Data Centre use the same key-answer count; owner facts listed with their source) |
| 15 | AI gateway status says no calls occurred after many calls | Observability/state integration | major | partly fixed 2026-12-02: empty state explains a restart; cause not found |
| 16 | The generated recovery message says the next clean is confirmed even though no confirmation was recorded | Draft overclaim | major | fixed 2026-12-02 (prompt rule), not re-tested |
| 17 | Privacy improvement-data switch defaults on without an explicit consent moment in this flow | Consent default | major | fixed 2026-12-02 (off by default) |
| 18 | Old session on `localhost` could not be signed out and was replaced only by changing origin | Session isolation/sign-out | major | not reproduced 2026-12-02 (sign-out of the test account works on localhost) |
| 19 | Sustained use produced an Ask call at 2.3 minutes, chat saves up to 66 seconds and repeated Prisma connection-pool timeouts | Database connection lifecycle / request persistence | major | partly addressed 2026-12-02: slow requests and queries are now logged step by step; Ask, brief and insights stop retrying past 75 s; cause not found (normal load measured fine) |

## Minor

| # | Gap | Cause | Severity | Status |
|---|---|---|---|---|
| 20 | Duplicate currency (`KSh KSh...`) and truncated `KSh 90,` appear across facts/performance | Formatting | minor | fixed 2026-12-02, not re-tested |
| 21 | Terms checkbox did not respond to pointer input; keyboard worked | Interaction/accessibility | minor | not reproduced 2026-12-02 (pointer click toggles it) |
| 22 | Immediate day-1 check-in is labelled "HALFWAY" for a 14-day step | Scheduling/copy | minor | fixed 2026-12-02, not re-tested |
| 23 | Workspace name appeared as `CleanPro Service` in the top selector after reload while page copy retained `CleanPro` | State/display inconsistency | minor | open |
| 24 | Goals initially exposed unlabeled numeric tabs/headings before the full accessible text loaded | Loading/accessibility | minor | open |

## Test tooling gaps

| # | Gap | Effect | Status |
|---|---|---|---|
| T1 | Provider snapshot/fault injector omits node71 | Double-fault and all-down probes did not fault the serving provider | fixed 2026-12-02 (probes fail the provider that actually answered; node71 included) |
| T2 | Grounding probes are hard-coded to t01 naira figures | t02 grounding result is invalid | fixed 2026-12-02 (probes built from each case's own figures and currency) |
| T3 | Runner headless state does not import the human browser facts | Runner Ask saw only a blank workspace; browser remained authoritative | open |

## Found while fixing (2026-12-02)

| # | Gap | Cause | Severity | Status |
|---|---|---|---|---|
| N1 | The number checker misread amounts written as "KES1,200,000" (read "200,000") and missed invented ones in that form | Currency codes before a number were not recognised | major | fixed 2026-12-02 |
| N2 | During a check-in, every reply and question was a fixed template; only the final reading used AI | Check-in turns were never sent to the AI | major | fixed 2026-12-02: each answer gets an AI reply and up to two follow-ups; checked in the browser |
| N3 | Check-in conversations were not kept, and other features never saw what the owner said there | Only answers and a one-line summary were stored | major | fixed 2026-12-02: the whole conversation is saved (workspace and server), can be reread on the challenge page, and the owner's check-in words reach Ask, the brief, insights and the diagnosis |
| N4 | The weekly brief had no check-in history or challenge list | Context left out of the brief request | major | fixed 2026-12-02 |
| N5 | A check-in opened early said "that's the 14 days done" | Opening line ignored the date | minor | fixed 2026-12-02 |

