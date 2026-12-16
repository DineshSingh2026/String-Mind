# Loomstead Checkout: Threat Model and Security Requirements
Brief: cs-dev-10

## Rating method

Each threat is rated for likelihood and impact on a scale of 1 to 5. The overall risk score combines the two and is mapped to a risk rating of Low, Medium, High or Critical.

## STRIDE analysis

Because Loomstead uses Paystream's hosted payment fields, card data never touches Loomstead's servers. PCI DSS therefore does not apply to Loomstead's systems, and Loomstead is SAQ A compliant under PCI DSS 3.2.1.

| ID | Threat | STRIDE | Likelihood | Impact | Score | Rating |
|---|---|---|---|---|---|---|
| 1 | Attacker steals credit card numbers from the database | Information Disclosure | 4 | 5 | 20 | Critical |
| 2 | SQL injection in the checkout service | Tampering | 3 | 4 | 16 | High |
| 3 | DDoS attack takes the checkout offline | Denial of Service | 4 | 3 | 16 | Critical |
| 4 | Session hijacking of buyer accounts | Spoofing | 3 | 3 | 9 | High |
| 5 | Admin denies performing an action | Repudiation | 2 | 2 | 4 | Medium |
| 6 | Attacker gains admin privileges | Elevation of Privilege | 2 | 5 | 10 | High |
| 7 | Promo code abuse | Tampering | 2 | 2 | 4 | Low |

Threat 1 is the most critical risk, as a breach of card data would result in severe fines and reputational damage.

## Security requirements

- All credit card data must be encrypted using AES-256.
- Use parameterized queries to prevent SQL injection.
- Deploy a CDN with DDoS protection.
- Use secure session management with HttpOnly cookies.
- Log all administrative actions.
- Implement least privilege for admin accounts.
- Validate promo codes on the server.
- Keep the Paystream API key secure.
- Perform annual PCI DSS compliance review.
