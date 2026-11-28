# JoinerQuote: Web Price Range and Site Visit Booking for a Custom Cabinet Workshop

## 1. Summary

JoinerQuote is a web tool for a 14-person custom cabinet workshop. A customer chooses a cabinet type, enters dimensions and materials, sees a price range, and can book a site measure visit. Any configuration whose price range exceeds 8,000 euros is held for review by the estimator, Dan, before it becomes final. Prices come from the workshop's materials spreadsheet, which changes monthly. The launch target is 4 months from project start, with a budget for one contract developer. Customers are homeowners and small kitchen-fitting contractors.

## 2. Problem

Today, a customer emails photos and measurements, and the workshop replies with a written quote. The reply takes 3 working days on average, so a homeowner or small kitchen-fitting contractor waits days for a first price. The workshop receives about 220 enquiries a month and wins 18% of them. About 40% of enquiries never get a reply from the customer after the quote, so for a large share of enquiries the quoting effort produces no follow-up. The brief gives no cost of estimator time per quote, no value for a lost enquiry, and no count of quotes sent each month. These are unmeasured today and appear as open questions.

## 3. Users

- **Homeowners.** People renovating a kitchen or building cabinets who want a likely price before committing to a visit. They need plain choices for cabinet type, dimensions and materials, a clear price range, and a way to book a visit. They may not know trade terms and are assumed to use a phone.
- **Kitchen-fitting contractors.** Small businesses that fit kitchens for their own clients. They need the same steps as homeowners, repeated for several jobs, and a way to book a measure visit for a client. They know trade terms and are assumed to be repeat users.
- **Estimator (Dan).** Reviews any configuration over 8,000 euros before it is final. He needs the configuration, the price range and the customer's contact details in one place, and a way to approve or change the price.
- **Workshop staff and owner (operators).** Keep the monthly materials price list current, receive enquiries and bookings, and can switch the tool off. They need to update prices without a developer (assumption, to be confirmed).

## 4. Goals

- **G1.** A customer learns the likely price of a cabinet configuration without waiting for a reply from the workshop.
- **G2.** Fewer customers go silent after they receive a price, so more enquiries reach a reply and a site visit.
- **G3.** The workshop wins a larger share of the enquiries it receives.

## 5. Non-goals

- Pricing bespoke or non-standard cabinets, or producing a price from customer photos alone.
- Taking payments or deposits online.
- Replacing the site measure visit or changing how measurements are taken.
- Changing the materials spreadsheet automatically. The spreadsheet stays the source of truth.
- Managing estimator rotas. Bookings use visit slots that the workshop has released.
- Serving customers in languages other than the one the workshop chooses for launch.

## 6. Requirements

### R1. Customer enters a configuration
The tool accepts one cabinet type, one set of dimensions and one material choice for each configuration, using the lists from the active price list. Serves: G1.
- **Given** a customer on the configuration step, **When** they choose a cabinet type, enter width, height and depth, and choose a material, **Then** the tool accepts the entry and moves to the price step.
- **Given** a dimension outside the range the workshop lists for that cabinet type, **When** the customer tries to continue, **Then** the tool names the dimension that is out of range and does not show a price.

### R2. Customer sees a price range
The tool shows a lower and an upper price in euros for each valid configuration. Serves: G1.
- **Given** a valid configuration, **When** the customer asks for a price, **Then** the lower and upper euro amounts are shown within 3 seconds at the 95th percentile (proposed threshold).
- **Given** a valid configuration, **When** the price is shown, **Then** the lower amount is never higher than the upper amount.

### R3. Configurations over 8,000 euros go to Dan
The tool holds any configuration whose upper price exceeds 8,000 euros for estimator review before showing it as final. Serves: G1.
- **Given** a configuration whose upper price exceeds 8,000 euros, **When** the customer asks for a price, **Then** the customer sees a message that the price is under review, and the configuration appears in Dan's review queue.
- **Given** a configuration in Dan's review queue, **When** Dan approves or changes the price and saves it, **Then** the customer sees the approved price, and the saved price is recorded with Dan's name and the time.

### R4. Price ranges come from the active price list
The tool calculates every price range from the price list that is active at the time of the request, and stores the list version with the configuration. Serves: G1.
- **Given** price list version 2 is active, **When** a customer requests a price, **Then** the stored configuration records version 2.
- **Given** the active price list has no price for the chosen material, **When** the customer requests a price, **Then** the tool shows no price and records the missing item for staff.

### R5. Customer books a site measure visit
The tool lets a customer book one site measure visit from the price step, using a released slot and their contact and site address details. Serves: G2.
- **Given** a customer who has seen a price range, **When** they choose a released slot and submit their name, phone, email and site address, **Then** the booking is saved and the customer receives a confirmation email.
- **Given** no released slot is free, **When** the customer reaches the booking step, **Then** the tool shows that no slot is available and does not save a booking.

### R6. Staff receive each enquiry promptly
The tool sends each completed enquiry, with its configuration, price range and contact details, to the workshop's staff email address. Serves: G2.
- **Given** a customer who has submitted contact details, **When** the enquiry is complete, **Then** the staff email address receives the enquiry within 1 minute (proposed threshold).

### R7. Reminder to customers who go quiet
The tool sends one reminder email to a customer who has a price range but has not booked a visit within 3 working days. Serves: G2.
- **Given** a customer with a price range and no booking after 3 working days, **When** the day closes, **Then** one reminder is sent and the customer is not sent a second reminder for the same configuration.
- **Given** a customer who has already booked a visit, **When** the day closes, **Then** no reminder is sent.

### R8. Staff update the price list without a developer
Staff upload the monthly materials spreadsheet in the agreed format. The tool validates every row and activates the new list only when no row fails. Serves: G3.
- **Given** a spreadsheet in the agreed format with no failing rows, **When** staff upload it, **Then** the new list becomes active and the previous list is kept.
- **Given** a spreadsheet with at least one failing row, **When** staff upload it, **Then** the tool lists every failing row and the previous list stays active.

### R9. Staff switch the tool off
Staff can turn the tool off from the staff area. While it is off, customers are sent to the workshop's email address and see no prices. Serves: G1, G2.
- **Given** the tool is switched off, **When** a customer opens it, **Then** the customer sees the workshop's email address and no prices or booking step.
- **Given** the tool is switched off, **When** staff switch it on again, **Then** customers can use the tool within 5 minutes (proposed threshold).

### R10. Works on phone-width screens
Every step works on a 360-pixel-wide screen without horizontal scrolling. Serves: G1, G2.
- **Given** a 360-pixel-wide screen, **When** a customer completes the configuration, price and booking steps, **Then** every control is reachable without horizontal scrolling.

## 7. Metrics

| Metric | Goal it proves | Baseline (today) | Target | Window |
| --- | --- | --- | --- | --- |
| Share of price requests answered with a range within 3 seconds, at the 95th percentile | G1 | 0%. No self-serve price exists; a written quote averages 3 working days | 95% | Within 90 days of full rollout |
| Share of enquiries that receive a reply after the price | G2 | 60% (100% minus the 40% who never reply) | 75% (proposed) | Within 90 days of full rollout |
| Share of price ranges followed by a booked site visit | G2 | 0 online bookings (assumed: none exist today) | 25% (proposed) | Within 90 days of full rollout |
| Win rate on enquiries | G3 | 18% of about 220 enquiries a month | 22% (proposed) | Within 6 months of full rollout |
| Share of configurations over 8,000 euros reviewed by Dan before being shown as final | G1 | Unmeasured today; the tool logs every review from launch | 100% | Checked weekly from the first day of rollout |

## 8. Assumptions

- A "standard configuration" is a cabinet type, dimensions and material that appear in the active price list. Confirm with the owner.
- Dimensions are entered in millimetres and prices are shown in euros. Confirm whether prices include or exclude VAT.
- The price range is built from the materials spreadsheet. How a single spreadsheet price becomes a lower and upper amount is not in the brief. Confirm with the owner.
- The 8,000-euro check applies to the upper end of the price range. Confirm with Dan.
- Dan can review a held configuration within 2 working days. Confirm with Dan.
- Workshop staff release visit slots themselves.
- EU privacy rules apply, inferred from the euro currency.
- Every target marked "proposed" is a suggestion from this document and must be confirmed by the owner before launch.
- One contract developer can deliver R1 to R10 in 4 months. This is untested.

## 9. Dependencies

- **Materials spreadsheet (owner).** A monthly file in an agreed column layout, with a sample of two months before build starts.
- **Estimator Dan.** Time to review configurations over 8,000 euros, and to approve visit slots.
- **Contract developer.** One person for the 4-month window, with named hours each week.
- **Email sending service.** Needed for confirmations, staff notices and the reminder in R7. The provider, sender domain and sending rules must be chosen by the owner.
- **Hosting.** Not in the brief. The owner decides the host and who holds the account.

## 10. Risks

| Risk | Mitigation |
| --- | --- |
| A price range differs from what the workshop would actually quote | Before launch, Dan compares the price range for 30 past enquiries with the quote the workshop sent. Rollout stops if more than 10% (proposed) of ranges fall outside the final quote. |
| A monthly spreadsheet change breaks prices | R8 rejects any file with a failing row. The previous month's list stays active until a valid one is uploaded. |
| One contract developer cannot finish in 4 months | R1 to R5 and R10 are the release scope. R6 to R9 move to the next release if not complete. Go or no-go check at week 8 (proposed). |
| Dan becomes a bottleneck for configurations over 8,000 euros | Dan sets a daily review window. The customer is told the review time. Review time is reported weekly. |
| Customers abandon the form at the dimensions step | Five contractors and five homeowners test the flow before stage 2. Drop-off per step is logged from launch. |
| Customer personal data is exposed | Access limited to staff roles. Data encrypted in transit and at rest. The retention period is an open question. |

## 11. Rollout and rollback

**Rollout, in three stages:**

1. **Staff only, 2 weeks (proposed).** Dan and the office run 20 real enquiries through the tool alongside the current process and compare the results.
2. **Kitchen-fitting contractors, 4 weeks (proposed).** Repeat users who are likely to give feedback. Stage 3 starts only when the metrics in section 7 are on track.
3. **All homeowners and contractors.** Full rollout, with the 90-day metric windows starting here.

**Rollback.** Staff switch the tool off from the staff area (R9). Customers are then sent to the workshop's email address. Existing bookings and saved enquiries are kept. If a price list is wrong, staff reactivate the previous list version (R8).

## 12. Privacy

- **Personal data touched:** name, phone, email, site address, uploaded photos, home measurements, and the chosen visit time.
- **Why:** to price a configuration, contact the customer, and book a site visit. Only the data needed for these steps is collected.
- **Consent:** customers accept the terms before they submit. Whether the reminder in R7 needs separate consent is an open question.
- **Access:** staff roles only. Dan sees configurations he must review.
- **Retention:** not specified in the brief. Open question.

## 13. Accessibility

- Every step works on a 360-pixel-wide screen without horizontal scrolling (R10).
- Every step can be completed with a keyboard alone.
- Every form field has a visible label. Errors are announced to screen readers and shown in text.
- Prices are given as text with the euro sign, not by colour alone.
- Target: WCAG 2.2 level AA (proposed; not in the brief).

## 14. Open questions

- Does the 8,000-euro check use the upper end or the midpoint of the price range? Can a configuration below 8,000 euros become final without review?
- What are the allowed dimension ranges for each cabinet type?
- What is the layout of the materials spreadsheet, and who updates it each month?
- Do contractors get trade accounts or different prices?
- Who sets visit slots, and how far ahead can a customer book?
- Does the reminder in R7 need consent under EU privacy rules?
- How long are enquiries and photos kept?
- Which language does the tool use at launch?
- Baselines for lost enquiries and estimator time are unmeasured. Measure them by counting 4 weeks of enquiries and quotes before build starts.
- Which email provider, sender domain and hosting does the owner choose?
