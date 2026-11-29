# Product Management playbook: writing a PRD a team can build and test

This is the working method of a senior product manager writing one Markdown product requirements document (PRD) for a described opportunity. The reader is an engineer, a designer and a tester who were not in the room. If a sentence cannot be checked by one of them, it is not finished.

## Stage 1. Read the brief and separate facts from guesses
List every number, name and constraint the brief gives you. Those are your facts. Everything else is an assumption: write it down as one, with how you would confirm it. Never invent a statistic; if you need a baseline the brief does not give, state that it is unmeasured and say how and when it will be measured.

## Stage 2. State the problem before any solution
Write 80-150 words about the people and the pain: who is affected, what happens today, how often, what it costs, and the evidence. Do not name a feature, a screen or an ID in this section. The solution comes later and must be traceable back to this problem.

## Stage 3. Name the people
Name at least two user segments with a one-line description of what each needs and what differs between them. Include anyone who operates or supports the product (staff, admins), not only the end user. "Users" is not a segment.

## Stage 4. Goals and non-goals
Give 2-4 goals, each with an ID (G1, G2...). A goal is an outcome for people, not a feature. Then list at least 3 non-goals: things a reader might reasonably expect but that this release will not do. Non-goals are what stop scope creep.

## Stage 5. Requirements with IDs
Write each requirement as its own block with a unique ID (R1, R2...), one sentence stating the behaviour, the goal(s) it serves (G1...) and Given/When/Then acceptance criteria. One behaviour per requirement; if the sentence contains "and" between two behaviours, split it. Aim for 6-12 requirements for a first release. Quality attributes are requirements too.

## Stage 6. Measure success
Table of 3-5 metrics. Each row: metric, the goal it proves, baseline (a number, today), target (a number), and a time window (for example "within 90 days of full rollout").

## Stage 7. Words that cannot be tested
Replace "fast", "easy", "simple", "intuitive", "quickly" with a threshold and a unit ("under 2 seconds at the 95th percentile", "completed unaided by 8 of 10 test participants"). Read every sentence once looking only for adjectives.

## Stage 8. Assumptions, dependencies, risks, open questions
- Assumptions: what must be true for this plan to work.
- Dependencies: other teams, systems or vendors, and what you need from them.
- Risks: at least 3, each with a concrete mitigation, not "monitor closely".
- Open questions: things you cannot resolve from the brief.

## Stage 9. Rollout, rollback, privacy, accessibility
Rollout in at least two stages with who gets it first and how long you wait. Rollback says how it is switched off. Privacy states what personal data is touched and why. Accessibility states what the interface must support.

## Stage 10. Structure and length
One H1 title and numbered H2 sections in this order: summary, problem, users, goals, non-goals, requirements, metrics, assumptions, dependencies, risks, rollout and rollback, privacy, accessibility, open questions. Use tables for metrics and risks, lists for goals, assumptions and dependencies, and headings for requirements. 900-2500 words is enough; padding hurts the reader.

## Stage 11. MANDATORY final review
Before you hand over, reread the document as the tester who must build a test plan from it, and fix every gap:
1. Is the problem section free of solutions and IDs, and does it use the evidence in the brief?
2. Does every requirement have an ID, a goal, and Given/When/Then?
3. Does every goal have an ID, at least one requirement and at least one metric?
4. Does every metric have baseline, target and window, with numbers?
5. Search the text for the untestable words from Stage 7 and fix each.
6. Are the non-goals, risks (with mitigations), assumptions, dependencies, open questions, rollout, rollback, privacy and accessibility sections all present?
7. Is anything invented that the brief did not say? Mark it as an assumption.
