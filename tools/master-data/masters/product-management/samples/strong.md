# PRD: Refill Reminders for the Northgate Pharmacy App

Status: draft v1 for review. Author: product management. Review date: 2026-12-10.

## 1. Summary

Northgate Pharmacy will add proactive refill reminders to its mobile app so that patients on long-term prescriptions pick up refills on time. The first release covers push and SMS reminders for refills that are eligible at 7 days before the supply runs out.

## 2. Problem

Today 14% of maintenance-medication refills are collected more than 7 days after the previous supply ran out, based on the Q3 2026 dispensing log (412,000 refills). Patients who lapse for 7 days or more are 2.3 times more likely to stop the medication within 90 days, according to the pharmacy's internal adherence review. Store staff place about 3,100 outbound reminder calls per week by hand, which costs roughly 520 staff hours per month, and only 38% of those calls reach the patient. Patients have no in-app way to see when a refill is due, and the app currently shows only past orders.

## 3. Users and segments

- **Maintenance patient**: adult (18-79) filling 1 or more recurring prescriptions per month; wants to avoid running out and does not want to call the store.
- **Caregiver**: manages prescriptions for a parent or child through a linked proxy account; needs reminders for the dependent and must not see unrelated patients.
- **Pharmacy technician**: staff member who currently phones patients; needs a list of lapsed patients so manual calls go only to those who did not respond to a reminder.

## 4. Goals

- **G1**: Reduce late refills (collected more than 7 days after supply end) among app users.
- **G2**: Reduce manual outbound reminder calls made by store staff.
- **G3**: Keep reminders trusted and low-friction, so patients do not mute or uninstall because of them.

## 5. Non-goals

- Dose-by-dose medication reminders (taking a pill at a given time) are out of scope for this release.
- No new refill-ordering flow; the existing order flow is reused.
- No marketing or promotional content inside reminders.
- No support for prescriptions of controlled substances in release 1 because they cannot be auto-refilled in our jurisdictions.

## 6. Requirements

### R1: Refill eligibility computation (Priority: P0, goals: G1)
The system must calculate a refill due date from the dispensed quantity and daily dose for each active prescription.
- Given a prescription of 30 tablets dispensed on 2026-03-01 with a dose of 1 per day, When the nightly job runs, Then the due date is stored as 2026-03-31.
- Given a prescription with a dose marked "as needed", When the nightly job runs, Then no reminder is scheduled for it.

### R2: Push reminder at 7 days (Priority: P0, goals: G1, G3)
The app must send a push notification 7 days before the computed due date, 10:00 patient local time.
- Given a refill due on 2026-04-08 and push permission granted, When the clock reaches 2026-04-01 10:00 local time, Then one push notification with the medication name and a "Refill now" button is delivered.
- Given the patient already ordered the refill on 2026-03-30, When 2026-04-01 10:00 arrives, Then no notification is sent.

### R3: SMS fallback (Priority: P1, goals: G1, G2)
The system must send an SMS reminder when push is not enabled or is not opened within 48 hours.
- Given push permission is denied, When a reminder is due, Then an SMS is sent within 5 minutes.
- Given the SMS gateway returns a delivery error, When the retry runs, Then the system retries once after 30 minutes and records "failed" if the second attempt fails.

### R4: Opt-out and quiet hours (Priority: P0, goals: G3)
Patients must be able to opt out per channel and per prescription, and no message is sent between 21:00 and 08:00 local time.
- Given a patient replies "STOP" to an SMS, When the next reminder is due, Then no SMS is sent and the preference shows "SMS off".
- Given a reminder falls at 22:15 local time, When the scheduler evaluates it, Then it is queued and sent at 08:00 the next day.

### R5: Caregiver reminders (Priority: P1, goals: G1)
A linked caregiver must receive reminders for the dependent's prescriptions and only those.
- Given a caregiver linked to dependent "Ana M." with 2 prescriptions, When a refill is due for Ana, Then the caregiver receives one reminder naming the medication and no data from other patients.
- Given the link is revoked by the patient, When a reminder is due, Then the caregiver receives nothing.

### R6: Lapsed-patient call list (Priority: P1, goals: G2)
The staff console must list patients who are 3 days past due with no order, so that technicians call only these patients.
- Given a patient is 3 days past due and ignored 2 reminders, When the technician opens the list, Then the patient appears with the dates of both reminders.
- Given a patient orders at 14:00, When the list refreshes within 15 minutes, Then the patient is removed from the list.

### R7: Reminder delivery performance (Priority: P0, goals: G3)
The nightly scheduling job must complete for 500,000 prescriptions in under 30 minutes, and 99% of due reminders must be sent within 10 minutes of their scheduled time.
- Given 500,000 active prescriptions, When the nightly job runs, Then it finishes in less than 30 minutes.
- Given 20,000 reminders due at 10:00, When the clock reaches 10:10, Then at least 19,800 have a sent timestamp.

## 7. Success metrics

| Metric | Goal | Baseline | Target | Time window |
|---|---|---|---|---|
| Share of refills collected more than 7 days late (app users) | G1 | 14% | 9% | within 90 days of full rollout |
| Manual outbound reminder calls per week | G2 | 3,100 | 1,500 | within 90 days of full rollout |
| Reminder opt-out rate (guardrail) | G3 | 0% (no reminders today) | at most 6% | measured over the first 60 days |
| App uninstall rate among reminded users (guardrail) | G3 | 2.1% per month | at most 2.4% per month | within 60 days of launch |

## 8. Assumptions

- At least 60% of target patients have a verified mobile number on file; we will confirm this from the CRM extract before build starts.
- Dose and quantity data in the dispensing system is accurate for at least 95% of maintenance prescriptions.
- Patients will accept 1 reminder per refill cycle as helpful rather than intrusive.

## 9. Dependencies

- Dispensing system API exposing dose, quantity and fill date (owned by Pharmacy Systems team; read-only endpoint needed by 2026-01-15).
- SMS gateway contract with a 99.9% monthly availability commitment.
- Push notification service in the mobile platform, including iOS and Android permission prompts.

## 10. Risks

| Risk | Likelihood | Impact | Mitigation |
|---|---|---|---|
| Incorrect due dates cause reminders too early or too late | Medium | High | Compare computed dates with pharmacist-confirmed dates for 500 sampled prescriptions before launch and block rollout above 3% error. |
| Reminders disclose health information on a lock screen | Medium | High | Show only "Time to refill" on the lock screen; the medication name appears after unlocking the app. |
| Notification fatigue increases opt-outs | Low | Medium | Cap at 1 reminder per prescription per cycle and monitor the opt-out guardrail weekly. |
| SMS costs exceed the budget | Medium | Low | Prefer push; send SMS only on fallback and review spend after week 2. |

## 11. Rollout and rollback

Rollout stages:
1. Internal staff and 200 volunteer patients for 2 weeks.
2. 10% of app users for 2 weeks, with weekly review of both guardrail metrics.
3. 50% for 2 weeks, then 100%.

Rollback: every channel sits behind a feature flag that support can switch off within 15 minutes. We roll back and pause the stage if the opt-out rate exceeds 6%, if more than 3% of sampled due dates are wrong, or if any message is delivered to a wrong recipient. After rollback, no further messages are sent and affected patients are notified by the standard service message.

## 12. Privacy and data protection

Reminders use only prescription name, due date and phone token. Lock-screen text contains no medication name. Reminder logs are retained for 13 months and then deleted; SMS content is not stored beyond the delivery receipt, kept 30 days. Caregiver access requires explicit patient consent recorded with a timestamp and can be revoked at any time. A data protection impact assessment must be completed before stage 2.

## 13. Accessibility

The reminder settings screens must conform to WCAG 2.2 level AA, including a minimum 4.5:1 text contrast, controls operable by screen reader, touch targets of at least 24 by 24 CSS pixels, and no information conveyed by color alone. SMS text is plain language at a reading level of grade 8 or below.

## 14. Open questions

| Question | Owner | Due |
|---|---|---|
| Can the dispensing system expose dose data for compounded prescriptions? | Pharmacy Systems lead | 2026-01-08 |
| Is consent for caregiver reminders covered by the existing proxy terms? | Legal counsel | 2026-01-12 |
| Which local time zone applies to patients who travel? | Product manager | 2026-01-05 |
