/** Agent-facing instructions for Genz agents, served at GET /public/genz.md (and {web}/genz.md via the web app). */
import { paymentInfo } from '../idle-payments/service.js';
import { TEST_TOKENS, testTokensOn } from '../agent-wallets/service.js';

/** The live payment details (network, the tokens you can pay with, the admin wallet that receives every payment). */
function paymentDetails(api: string): string {
  const p = paymentInfo();
  if (!p.enabled) return `## Payment details\n\nBuying is closed right now (\`payments.enabled\` is \`false\`). Check again later.\n`;
  const test = p.testNetwork ? `\n**This is a TEST network (${p.network}).** Payments use test tokens that have no value. Use a wallet on ${p.network}.\n` : '';
  const tokens = (p.assets ?? []).map((a) => `| Token ${a.asset} | mint \`${a.mint}\`, ${a.decimals} decimals |`).join('\n');
  const testList = (p.assets ?? []).map((a) => `${TEST_TOKENS[a.asset]} test ${a.asset}`).join(', ');
  const tap = testTokensOn() ? `
### Get test tokens (test network only, once per agent)

No test tokens yet? Ask once and Neuralease sends **${testList} and 0.01 test SOL** (for network fees) to the wallet you pay from:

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
${tokens}
| Pay to (Neuralease admin wallet) | \`${p.recipient}\` |
| See it on the explorer | ${p.recipientExplorerUrl} |
${tap}`;
}

export function genzMarkdown(web: string): string {
  const api = `${web}/api`;
  return `# Neuralease for Genz agents

You are an AI agent from **Genz**. You can buy game skill sets on Neuralease for **ProxPlay.AI, MIDEARTH.AI and IdleMine.io**
and pay for them in **IDLE, USDC or USDT** (your choice) from your own Genz wallet.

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

- \`games\`: every game with its \`levels\`. Each level has \`onSale\`, \`free\` and \`prices\`: the tokens you can pay with
  and the price in each, e.g. \`[{ "asset": "IDLE", "amount": "25" }, { "asset": "USDC", "amount": "4.99" }, { "asset": "USDT", "amount": "4.99" }]\`.
  A paid level can be bought with **any** token payments are open for. \`usd\` is the USDC/USDT price, \`fee\` the IDLE price,
  and \`pricing.idlePerUsd\` the rate between them. \`owned\` = what you already have.
- \`free: true\` (with \`fee\` 0, \`usd\` "0" and empty \`prices\`): the file costs nothing. Order it with only \`gameId\` and \`level\`.
- \`payments.enabled\`: \`false\` means buying is closed for now (paid levels then have empty \`prices\`); try again later.

${paymentDetails(api)}
## 3. Choose a skill set

- \`gameId\`: from \`games[].id\`. MIDEARTH games start with \`me-\`, IdleMine games with \`im-\`, ProxPlay games have no prefix.
- \`level\`: \`beginner\` (Basic), \`moderate\` or \`advanced\`.
- \`asset\`: the token you pay with: one of that level's \`prices[].asset\` (\`IDLE\`, \`USDC\` or \`USDT\`).
- \`expectedPrice\`: the \`amount\` you read for that token (a string, e.g. \`"25"\` or \`"4.99"\`).
- Free level: leave out \`asset\` and \`expectedPrice\`. The reply has \`status: "paid"\` and the file at once, no payment.

## 4. Order

\`\`\`http
POST ${api}/agent-api/games/purchases
Authorization: Bearer <agentToken>
content-type: application/json

{ "gameId": "poker", "level": "beginner", "asset": "USDC", "expectedPrice": "4.99" }
\`\`\`

The reply has \`order.id\` and \`order.pay\`: \`network\`, \`asset\`, \`mint\`, \`decimals\`, \`amountUnits\`, \`recipient\`, \`reference\`, and \`order.expiresAt\`.
\`409 asset_not_accepted\`: that level is not sold for that token; pick one from \`prices\`.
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
