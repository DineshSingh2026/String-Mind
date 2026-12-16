# LeaveLedger: Threat Model and Security Requirements
Brief: cs-dev-06

## Executive summary

LeaveLedger is the in-house leave tool for about 600 employees: a Django application with PostgreSQL on one office VM, reached over the internal network and VPN, with single sign-on through the corporate identity provider. This model finds 16 threats: 0 Critical, 6 High, 9 Medium and 1 Low. The highest are T-08 (score 16: the weekly payroll file sits on a widely readable shared drive), T-03 (score 15: doctors' notes can be fetched by another employee) and T-02 (score 12: any signed-in employee can open another person's record). The most important decision is SR-03: doctors' notes are health data, so they are encrypted with a key kept off the VM and served only through an authorised, logged view. Eleven requirements are needed before go-live, which fits the four security days available.

## Scope and security objectives

**In scope:** the Django web application, the document upload and download module, the email notifier, the PostgreSQL database, the file storage on the VM, the weekly payroll file on the shared drive, and the sign-in integration with the identity provider.

**Out of scope:**
- The corporate identity provider and its directory: owned by the identity team, and we model only how LeaveLedger consumes its tokens and claims.
- The corporate VPN and office network: run by IT under a separate programme, so we assume it limits access to staff.
- The payroll system itself: the payroll team owns it, and we model only the file that reaches it.

**Assets** (classification scheme: Internal / Confidential / Restricted)

| ID | Asset | Classification | Why it matters |
|---|---|---|---|
| A-01 | Leave and absence records, including sick-leave entries | Confidential | Personal data about 600 people, and a record of who was absent and when |
| A-02 | Doctors' notes (PDF or photo) | Restricted | Health data, a special category of personal data |
| A-03 | Weekly payroll CSV | Confidential | Drives pay; a change or leak affects salaries and privacy |
| A-04 | Approval integrity and the manager hierarchy | Internal | Decides who may approve which leave |
| A-05 | User sessions and the identity claims the app trusts | Restricted | A stolen session acts with the person's full rights |
| A-06 | Availability of the application and VM | Internal | Leave booking stops if the single VM fails |

**Security objectives**
1. A-02: only the employee and the named HR administrators ever read a doctor's note, and every read is recorded.
2. A-01 and A-04: a person sees or changes only the records their role allows, and every change is attributable to a person.
3. A-03: the payroll file is readable only by HR administrators and the payroll team, and cannot be altered unnoticed.
4. A-05: a login is accepted only if the identity provider really issued it.
5. A-06: the service survives a full disk or a bad upload without a long outage.

**Drivers:** none stated in the brief. Because the notes are health data, we assume data-protection law applies to this system and list that as an assumption.

## System description

**External entities**

| ID | Entity | Description | Trust level |
|---|---|---|---|
| E-01 | Employee | Any of about 600 staff requesting leave | Authenticated, low privilege |
| E-02 | Line manager | Approves leave for their direct reports | Authenticated, medium privilege |
| E-03 | HR administrator | One of 4 people who can edit any record and export the payroll CSV | Authenticated, high privilege |
| E-04 | Corporate identity provider | Issues OpenID Connect tokens, including the manager claim | Trusted internal service |
| E-05 | Payroll team | Reads the weekly CSV from the shared drive | Internal, separate team |
| E-06 | Corporate SMTP relay | Delivers notification emails | Trusted internal service |

**Components**

| ID | Component | Technology | Trust zone | Notes |
|---|---|---|---|---|
| C-01 | Leave web application | Python and Django | LeaveLedger VM | Requests, approvals, edits and the CSV export |
| C-02 | Document handler | Django module | LeaveLedger VM | Receives and serves doctors' notes |
| C-03 | Email notifier | Django email backend | LeaveLedger VM | Sends request and decision emails |

**Data stores**

| ID | Store | Technology | Data held (asset IDs) | Encryption at rest |
|---|---|---|---|---|
| D-01 | Application database | PostgreSQL on the VM | A-01, A-04 | Not stated |
| D-02 | Note storage | Files on the VM disk | A-02 | Not stated |
| D-03 | Payroll drop folder | Shared network drive | A-03 | Not stated |

**Authentication and authorisation as described:** staff sign in with the corporate identity provider over OpenID Connect, and the app reads the line manager from the manager claim. HR administrators can edit any record. Authorisation inside the app is not described, so we assume role checks exist only in the views we have not seen. Nobody has asked for an audit trail.

## Trust boundaries

| ID | Boundary | Separates | What crosses it (DF IDs) |
|---|---|---|---|
| TB-01 | Staff devices to the LeaveLedger VM | Employee, manager and HR browsers from the application host | DF-01, DF-02, DF-03, DF-04, DF-12 |
| TB-02 | VM to the identity provider | The application from the corporate identity service | DF-05 |
| TB-03 | HR and payroll to the shared drive | The payroll file from the application host and its administrators | DF-10, DF-11 |
| TB-04 | VM to the SMTP relay | Application email from every mailbox in the company | DF-09 |

- **TB-01:** every request carries a user's identity, and the privilege of the user changes what the app should allow.
- **TB-02:** the app must trust what the identity provider says, so the claims arrive from outside our control.
- **TB-03:** the file leaves the application's access controls and is governed by drive permissions.
- **TB-04:** once an email leaves the app, we no longer control who reads or forwards it.

## Data-flow diagram

Legend: `[[ ]]` external entity, `( )` process or component, `[( )]` data store. A subgraph labelled with a TB ID is the inside of that boundary.

```mermaid
flowchart LR
  E01[["E-01 Employee"]]
  E02[["E-02 Line manager"]]
  E03[["E-03 HR administrator"]]
  E05[["E-05 Payroll team"]]
  subgraph TB01["TB-01 LeaveLedger VM"]
    C01("C-01 Leave web application")
    C02("C-02 Document handler")
    C03("C-03 Email notifier")
    D01[("D-01 Application database")]
    D02[("D-02 Note storage")]
  end
  subgraph TB02["TB-02 Identity provider"]
    E04[["E-04 Corporate identity provider"]]
  end
  subgraph TB03["TB-03 Shared network drive"]
    D03[("D-03 Payroll drop folder")]
  end
  subgraph TB04["TB-04 SMTP relay"]
    E06[["E-06 Corporate SMTP relay"]]
  end
  E01 -->|"DF-01 HTTPS leave requests"| C01
  E01 -->|"DF-02 HTTPS note upload"| C02
  E02 -->|"DF-03 HTTPS approvals"| C01
  E03 -->|"DF-04 HTTPS edits and export"| C01
  E04 -->|"DF-05 OIDC tokens and claims"| C01
  C01 -->|"DF-06 SQL"| D01
  C02 -->|"DF-07 file writes"| D02
  C01 -->|"DF-08 notification requests"| C03
  C03 -->|"DF-09 SMTP email"| E06
  E03 -->|"DF-10 SMB CSV copy"| D03
  E05 -->|"DF-11 SMB CSV read"| D03
  C02 -->|"DF-12 HTTPS note download"| E03
```

| ID | From | To | Data (asset IDs) | Protocol | Authentication | Crosses |
|---|---|---|---|---|---|---|
| DF-01 | E-01 | C-01 | Leave requests (A-01) | HTTPS | OIDC session cookie | TB-01 |
| DF-02 | E-01 | C-02 | Doctor's note uploads (A-02) | HTTPS | OIDC session cookie | TB-01 |
| DF-03 | E-02 | C-01 | Approval decisions (A-01, A-04) | HTTPS | OIDC session cookie | TB-01 |
| DF-04 | E-03 | C-01 | Record edits and the CSV export (A-01, A-03) | HTTPS | OIDC session cookie | TB-01 |
| DF-05 | E-04 | C-01 | Identity assertion and manager claim (A-04, A-05) | OIDC authorisation code flow over HTTPS | Signed ID token, client secret | TB-02 |
| DF-06 | C-01 | D-01 | Records and approvals (A-01, A-04) | PostgreSQL protocol on the same host | Database password | None |
| DF-07 | C-02 | D-02 | Uploaded notes (A-02) | Local filesystem | Operating-system file permissions | None |
| DF-08 | C-01 | C-03 | Notification requests (A-01) | In-process call | None | None |
| DF-09 | C-03 | E-06 | Notification emails (A-01) | SMTP | Not stated; the relay accepts internal hosts | TB-04 |
| DF-10 | E-03 | D-03 | Weekly payroll CSV (A-03) | SMB file share | Domain account of the administrator | TB-03 |
| DF-11 | E-05 | D-03 | Payroll CSV read (A-03) | SMB file share | Domain account of the payroll user | TB-03 |
| DF-12 | C-02 | E-03 | Doctor's note downloads (A-02) | HTTPS | OIDC session cookie | TB-01 |

## Rating method

We use a semi-quantitative rating in the style of NIST SP 800-30 Rev. 1. Score = Likelihood × Impact.

| Level | Likelihood | Impact |
|---|---|---|
| 1 | Rare: needs a compromise of the identity provider or several insiders | Negligible: no personal data exposed |
| 2 | Unlikely: needs a privileged insider or a skilled attacker on the internal network | Minor: one employee's routine leave data exposed or altered |
| 3 | Possible: any curious employee with a browser and moderate effort | Moderate: leave data of many employees, or one person's health information |
| 4 | Likely: any signed-in employee with little effort, or a common misconfiguration | Major: health information of several people, or wrong pay for many staff |
| 5 | Almost certain: already true today or automated | Severe: bulk exposure of health data, or a regulator and staff-trust incident |

Bands: Low 1–4, Medium 5–9, High 10–16, Critical 20–25.

## STRIDE analysis

| ID | Element | STRIDE | Threat | L | I | Score | Band | Mitigations |
|---|---|---|---|---|---|---|---|---|
| T-01 | C-01 | Elevation of privilege | An employee whose directory entry names themselves, or a friend, as line manager approves their own leave, because the app trusts the manager claim without checking for self-reference or loops (A-04) | 3 | 3 | 9 | Medium | SR-01 |
| T-02 | C-01 | Elevation of privilege | Any signed-in employee changes the record number in a request and reads or edits another person's leave record, because object-level checks are missing (A-01) | 4 | 3 | 12 | High | SR-02 |
| T-03 | C-02 | Information disclosure | An employee guesses or counts upload paths and downloads another person's doctor's note, because files sit under predictable names (A-02) | 3 | 5 | 15 | High | SR-03 |
| T-04 | D-02 | Information disclosure | An administrator or any account with shell access to the single VM copies unencrypted doctors' notes straight from the disk (A-02) | 3 | 4 | 12 | High | SR-03, SR-04 |
| T-05 | C-02 | Tampering | An employee uploads something that is not a note, such as a script, a decompression bomb or an oversized photo, which is stored and later served to HR or fills the disk (A-06) | 3 | 3 | 9 | Medium | SR-05 |
| T-06 | E-03 | Spoofing | An attacker who takes over a signed-in HR administrator's browser session on an unlocked workstation edits records and exports payroll data (A-01, A-03) | 2 | 4 | 8 | Medium | SR-06 |
| T-07 | C-01 | Repudiation | An HR administrator changes a leave balance or approval and later denies it, because no audit trail records who changed what (A-01) | 4 | 3 | 12 | High | SR-07 |
| T-08 | D-03 | Information disclosure | Anyone with read access to the shared drive, which in many offices is a broad group, reads the weekly CSV listing leave and absence for 600 employees (A-03) | 4 | 4 | 16 | High | SR-08 |
| T-09 | D-03 | Tampering | A person with write access to the drive edits the CSV before payroll collects it, changing pay for sick or unpaid leave (A-03) | 2 | 4 | 8 | Medium | SR-08 |
| T-10 | DF-10 | Information disclosure | The CSV is downloaded to an HR administrator's workstation and copied to the drive, and copies stay in the downloads folder and in backups (A-03) | 3 | 3 | 9 | Medium | SR-08, SR-09 |
| T-11 | DF-05 | Tampering | A forged or replayed token, accepted because the app skips checks on issuer, audience, nonce or signature of the identity provider's token, lets an attacker sign in as any employee (A-05) | 2 | 5 | 10 | High | SR-10 |
| T-12 | C-03 | Information disclosure | Notification emails state the leave type or a sick-leave reason and travel to mailboxes, phones and forwarding rules outside the app's control (A-01) | 3 | 3 | 9 | Medium | SR-11 |
| T-13 | D-01 | Denial of service | A full disk or a failed update on the single VM takes the database and the app down during a peak booking period, and there is no standby (A-06) | 3 | 2 | 6 | Medium | SR-12 |
| T-14 | C-01 | Denial of service | One misbehaving script or user sends thousands of requests and slows the shared VM for everyone (A-06) | 2 | 2 | 4 | Low | SR-12 |
| T-15 | D-01 | Tampering | A developer or database administrator edits approval status or balances directly in PostgreSQL, skipping the app's checks and leaving no trace (A-04) | 2 | 4 | 8 | Medium | SR-04, SR-07 |
| T-16 | C-01 | Information disclosure | Django is left in debug mode or shows full error pages, revealing settings, the client secret or database details to any user who triggers an error (A-05) | 2 | 4 | 8 | Medium | SR-13 |

**STRIDE-per-element coverage**

| Element | S | T | R | I | D | E |
|---|---|---|---|---|---|---|
| C-01 Leave web application | NF | NF | T-07 | T-16 | T-14 | T-01, T-02 |
| C-02 Document handler | NF | T-05 | NF | T-03 | NF | NF |
| C-03 Email notifier | NF | NF | NF | T-12 | NF | NF |
| D-01 Application database | — | T-15 | NF | NF | T-13 | — |
| D-02 Note storage | — | NF | NF | T-04 | NF | — |
| D-03 Payroll drop folder | — | T-09 | NF | T-08 | NF | — |
| DF-01 to DF-04, DF-12 (TB-01) | — | NF | — | NF | NF | — |
| DF-05 (TB-02) | — | T-11 | — | NF | NF | — |
| DF-10, DF-11 (TB-03) | — | NF | — | T-10 | NF | — |
| DF-09 (TB-04) | — | NF | — | NF | NF | — |

Notes on NF cells:
- **C-01 S and T:** spoofing of users is handled at the identity provider (T-11) and at HR sessions (T-06). Tampering with requests is handled by the access checks behind T-02.
- **C-02 and C-03:** the remaining categories reduce to the upload risks in T-05 and the email risk in T-12. Privilege and spoofing paths run through C-01.
- **D-01 to D-03, R and D:** the stores keep no evidence of their own, which is covered by the audit rows in SR-07, and their availability is covered at the VM in T-13.
- **Flows in TB-01 and TB-04:** TLS inside the internal network protects the web traffic, and email disclosure is rated at C-03 (T-12), so no separate threat is raised on the flow.

## Security requirements

Priority: P1 before go-live, P2 within 90 days after go-live, P3 backlog.

| ID | Requirement | Mitigates | Reference | Verification | Priority |
|---|---|---|---|---|---|
| SR-01 | The application shall take the approver only from the manager claim of the current signed token, shall refuse a claim that names the requester or creates a reporting loop, and shall send such requests to an HR administrator for manual approval | T-01 | ASVS 5.0 V8 Authorization; NIST SP 800-53 AC-5 | automated test | P2 |
| SR-02 | Every view, edit and download shall check on the server that the caller is the record owner, the owner's current manager or an HR administrator; record identifiers shall be random UUIDs, and an automated test shall assert a 403 for each role pair on every endpoint | T-02 | ASVS 5.0 V8 Authorization; OWASP Top 10:2025 A01 Broken Access Control | automated test | P1 |
| SR-03 | Doctors' notes shall be stored outside the web root under random 128-bit names, encrypted at rest with AES-256 using a key held outside the VM's data disk, and served only through a view that checks authorisation and writes a log entry for each read | T-03, T-04 | ASVS 5.0 V14 Data Protection; NIST SP 800-53 SC-28 | design review | P1 |
| SR-04 | Shell and database access to the VM shall be limited to named accounts of the 3 developers and the infrastructure team, over the VPN, with every session logged and database backups encrypted | T-04, T-15 | NIST SP 800-53 AC-6; NIST SP 800-53 AU-2 | configuration check | P1 |
| SR-05 | Uploads shall be limited to PDF, JPEG and PNG of at most 10 MB, the type shall be verified from file content and not the extension, files shall be scanned by the corporate antivirus, and downloads shall be sent as attachments with the nosniff header | T-05 | OWASP File Upload Cheat Sheet; ASVS 5.0 V5 File Handling | automated test | P1 |
| SR-06 | HR administrator actions shall require a sign-in within the last 30 minutes through the identity provider, and administrator sessions shall end after 15 minutes without activity | T-06 | ASVS 5.0 V7 Session Management; OWASP Session Management Cheat Sheet | automated test | P2 |
| SR-07 | Every create, update, approval and delete shall write an audit row holding actor, time and old and new values into a table the application role can only insert into, and no HR administrator shall have a way to delete audit rows | T-07, T-15 | ASVS 5.0 V16 Security Logging and Error Handling; NIST SP 800-53 AU-10 | automated test | P1 |
| SR-08 | The payroll folder shall allow write access only to the 4 HR administrators and read access only to the payroll team, shall hold the file encrypted with a key shared out of band together with a SHA-256 checksum file, and the payroll team shall delete each file after 30 days | T-08, T-09, T-10 | NIST SP 800-53 AC-3; NIST SP 800-53 SC-28 | configuration check | P1 |
| SR-09 | The export shall contain only employee number, dates and a leave-type code, never a reason or medical detail, and the export screen shall remind the administrator to delete the local copy once the file is on the drive | T-10 | ASVS 5.0 V14 Data Protection | code review | P2 |
| SR-10 | The sign-in client shall use the authorisation code flow with PKCE, shall validate signature, issuer, audience, expiry and nonce on every login, and shall keep its client secret in a vault and not in the repository | T-11 | ASVS 5.0 V10 OAuth and OIDC; OWASP Secrets Management Cheat Sheet | automated test | P1 |
| SR-11 | Notification emails shall contain only the request status and a link to the application, and never the leave type, dates of sick leave or any reason | T-12 | ASVS 5.0 V14 Data Protection | code review | P2 |
| SR-12 | The VM shall alert at 70% and 90% disk use, keep daily encrypted backups with a restore test each quarter, and the reverse proxy shall limit each user to 60 requests a minute | T-13, T-14 | NIST SP 800-53 CP-9; NIST SP 800-53 SC-5 | configuration check | P2 |
| SR-13 | Production shall run with debug disabled, a fixed list of allowed hosts and secrets taken from the vault, and the Django deployment check shall pass in the release pipeline | T-16 | ASVS 5.0 V13 Configuration; OWASP Secrets Management Cheat Sheet | automated test | P2 |

## Residual risk

| Threat | Inherent score (band) | Residual L | Residual I | Residual score (band) | Rationale |
|---|---|---|---|---|---|
| T-02 | 12 (High) | 2 | 3 | 6 (Medium) | Server-side checks and tests close the obvious paths; a logic gap could remain in a rarely used view |
| T-03 | 15 (High) | 1 | 5 | 5 (Medium) | Random names, encryption and an authorised view make guessing pointless, but the impact of a note leak stays severe |
| T-04 | 12 (High) | 2 | 4 | 8 (Medium) | Encryption with an off-VM key stops a casual copy; a full administrator compromise could still read keys in use |
| T-07 | 12 (High) | 2 | 3 | 6 (Medium) | The audit trail makes denial impossible for normal edits; a database administrator could still act around the app |
| T-08 | 16 (High) | 2 | 4 | 8 (Medium) | A narrow access list and encryption reduce exposure, and the payroll team still holds a copy |
| T-11 | 10 (High) | 1 | 5 | 5 (Medium) | Full token validation removes the common flaws, and the identity provider stays a single point of trust |

No threat is accepted. Every residual score is Medium or below, so no acceptance table is needed.

## Verification and maintenance

- **Automated tests:** the role-pair test for SR-02, the upload tests for SR-05, the token validation tests for SR-10 and the audit-row tests for SR-07 run in the pipeline on every merge.
- **Configuration checks:** a script run by the infrastructure team compares the drive permissions (SR-08), VM accounts (SR-04) and backup settings (SR-12) with the requirements each month.
- **Design and code reviews:** the second developer reviews the note storage design (SR-03), the export fields (SR-09) and the email templates (SR-11) before go-live.
- **Penetration test:** a one-day test of the record access paths and note downloads is run by the security contact before go-live.

**Re-model triggers:** a change of identity provider or claim format; remote access without the VPN; a new data type such as expense claims; moving off the single VM or into the cloud; a new integration such as direct payroll posting; any incident involving a doctor's note.

This is a design-time analysis. It does not replace security testing of the running system.

## Assumptions

1. **Conflict in the brief:** the app lets HR administrators edit any record, yet nobody has asked for an audit trail. We assume that an audit trail is needed because HR data and health data are involved, and we require it in SR-07.
2. The office network and VPN admit only staff, so there is no direct exposure to the internet.
3. Data-protection law applies, because notes are health data about employees.
4. Role checks inside the app have not been written yet, so we model the worst case.
5. The shared drive is readable by a wider group than payroll and HR today.
6. The identity provider can issue the manager claim, and tokens are signed with rotating keys.

## Open questions

1. Identity team: can the identity provider enforce a recent-login requirement for HR administrators? The answer changes SR-06 and T-06.
2. Payroll team: can payroll accept an encrypted CSV and a checksum file? SR-08 and T-09 depend on it.
3. Infrastructure lead: where can the note encryption key be stored outside the VM? SR-03 and T-04 depend on the answer.
4. HR director: are doctors' notes needed after the leave is approved, and for how long? The answer changes SR-03 and T-03.
5. Data protection officer: is a review of the notes workflow required before go-live? The result may add requirements to SR-03 and SR-09.

## References

- OWASP Application Security Verification Standard 5.0.0: https://github.com/OWASP/ASVS
- OWASP Top 10:2025: https://owasp.org/Top10/2025/
- OWASP Cheat Sheet Series: https://cheatsheetseries.owasp.org/
- NIST SP 800-53 Rev. 5: https://csrc.nist.gov/pubs/sp/800/53/r5/upd1/final
- NIST SP 800-30 Rev. 1: https://csrc.nist.gov/pubs/sp/800/30/r1/final
