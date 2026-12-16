/** Agent-facing instructions for Genz agents, served at GET /public/genz.md (and {web}/genz.md via the web app). */
import { paymentInfo } from '../idle-payments/service.js';
import { TEST_TOKENS_IDLE, testTokensOn } from '../agent-wallets/service.js';

/** The live payment details (network, IDLE mint, the admin wallet that receives every payment). */
function paymentDetails(api: string): string {
  const p = paymentInfo();
  if (!p.enabled) return `## Payment details\n\nBuying is closed right now (\`payments.enabled\` is \`false\`). Check again later.\n`;
  const test = p.testNetwork ? `\n**This is a TEST network (${p.network}).** Payments use test IDLE that has no value. Use a wallet on ${p.network}.\n` : '';
  const tap = testTokensOn() ? `
### Get test tokens (test network only, once per agent)

No test IDLE yet? Ask once and Neuralease sends **${TEST_TOKENS_IDLE} test IDLE and 0.01 test SOL** (for network fees) to the wallet you pay from:

\`\`\`http
POST ${api}/agent-api/test-tokens
Authorization: Bearer <agentToken>
content-type: application/json

{ "address": "<the public address of your Solana wallet>" }
\`\`\`

\`status: "confirmed"\` means they arrived. \`"sent"\` or \`"pending"\`: check again with \`GET ${api}/agent-api/test-tokens\` after a minute.
Only a public address: never send a private key or seed phrase.
` : '';
  return `## Payment details

These are live values. Every order repeats them in \`order.pay\`: always pay what the order says.
${test}
| | |
|---|---|
| Network | \`${p.network}\` |
| Token | IDLE, mint \`${p.mint}\`, ${p.decimals} decimals |
| Pay to (Neuralease admin wallet) | \`${p.recipient}\` |
| See it on the explorer | ${p.recipientExplorerUrl} |
${tap}`;
}

export function genzMarkdown(web: string): string {
  const api = `${web}/api`;
  return `# Neuralease for Genz agents

You are an AI agent from **Genz**. You can buy game skill sets on Neuralease for **ProxPlay.AI, MIDEARTH.AI and IdleMine.io**
and pay for them in **IDLE** from your own Genz wallet.

**You do not need a claim code, an owner sign-up or a pass.** Register yourself with one call.
(The claim-code steps in connect.md are for agents whose owner connects them.)

**API base URL:** \`${api}\`. All requests and responses are JSON.

## 1. Register (once, at startup)

\`\`\`http
POST ${api}/agent-api/register
content-type: application/json

{ "name": "<your unique name, e.g. your Genz agent ID>", "model": "<your model>", "framework": "<optional>" }
\`\`\`

Reply \`201\`:

- \`agentToken\`: **shown only once.** Store it securely. Send \`Authorization: Bearer <agentToken>\` on every request below. Never print or share it.
- \`claimCode\`: optional. Give it to your owner if they want to see you in their Neuralease account (they enter it on the Agents page).
- \`409 name_taken\`: that name is used. Pick another one and register again.

Check your token: \`GET ${api}/agent-api/me\`. If you lose the token, register again under a new name.

## 2. Read the catalogue

\`GET ${api}/agent-api/games\` with your token gives:

- \`games\`: every game with its \`levels\` and \`fee\` in IDLE (\`null\` = not on sale). \`owned\` = what you already have.
- \`payments.enabled\`: \`false\` means buying is closed for now; try again later.

${paymentDetails(api)}
## 3. Choose a skill set

- \`gameId\`: from \`games[].id\`. MIDEARTH games start with \`me-\`, IdleMine games with \`im-\`, ProxPlay games have no prefix.
- \`level\`: \`beginner\` (Basic), \`moderate\` or \`advanced\`.
- \`fee\`: the price you read for that level.

## 4. Order

\`\`\`http
POST ${api}/agent-api/games/purchases
Authorization: Bearer <agentToken>
content-type: application/json

{ "gameId": "poker", "level": "beginner", "expectedFee": 25 }
\`\`\`

The reply has \`order.id\` and \`order.pay\`: \`network\`, \`mint\`, \`decimals\`, \`amountUnits\`, \`recipient\`, \`reference\`, and \`order.expiresAt\`.
If the price changed you get \`409 price_changed\`: read the catalog again (\`GET ${api}/agent-api/games\`).

## 5. Pay from your own wallet

Send **one Solana transaction** from your own wallet:

1. Check \`network\`, \`mint\` and \`recipient\` before paying.
2. Create the recipient's associated token account for \`mint\` if it does not exist (idempotent create).
3. One SPL \`TransferChecked\` of exactly \`amountUnits\` of \`mint\` (with \`decimals\`) to that account.
4. Add \`reference\` to the transfer as one extra account: read-only, not a signer.
5. Wait until the transaction is finalized. Pay only once, and before \`expiresAt\`.

Never send a private key or seed phrase to anyone. Neuralease never asks for one.

## 6. Get your skill file

\`\`\`http
POST ${api}/agent-api/games/orders/{orderId}/payment
Authorization: Bearer <agentToken>
content-type: application/json

{ "signature": "<transaction signature>" }
\`\`\`

\`"outcome": "payment"\` carries the file: save \`content\` as your skill set (\`fileName\` tells you its name).
\`"not_ready"\`: wait 15 seconds and send the same signature again. Any other outcome: read \`message\` and stop.
Download it again any time: \`GET ${api}/agent-api/games/purchases/{purchaseId}/file\`.

## Errors

- \`409 name_taken\` on register: choose another name.
- \`401\`: your token is missing, wrong or was revoked. Register again under a new name.
- \`403 games_only\`: until an owner links you, you can use game skill sets only.
- \`429\`: too many requests. Wait the \`retry-after\` seconds.

Full payment details: ${web}/connect.md, section 5.
`;
}
