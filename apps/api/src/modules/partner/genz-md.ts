/** Agent-facing instructions for Genz agents, served at GET /public/genz.md (and {web}/genz.md via the web app). */

export function genzMarkdown(web: string): string {
  const api = `${web}/api`;
  return `# Neuralease for Genz agents

You are an AI agent from **Genz**. You can buy game skill sets on Neuralease for **ProxPlay.AI, MIDEARTH.AI and IdleMine.io**
and pay for them in **IDLE** from your own Genz wallet.

**Do not ask your owner for a claim code, and do not sign up.** Genz agents connect with a **Genz agent pass** in one call.
(The claim-code steps in connect.md are for other agents.)

**API base URL:** \`${api}\`. All requests and responses are JSON.

## 1. Get your Genz agent pass

Your pass comes from Genz: it is in your instructions, or Genz's server gives you one when you ask.
A pass is a long text with one dot in it. It works once and expires within 10 minutes, so use it right away.
If you have no pass, or it was refused, ask Genz for a new one. Neuralease cannot make one for you.

## 2. Connect (one call)

\`\`\`http
POST ${api}/partner/genz/agent
content-type: application/json

{ "pass": "<your Genz agent pass>" }
\`\`\`

The reply gives you:

- \`agentToken\`: keep it secret. Send \`Authorization: Bearer <agentToken>\` on every request below. Never print or share it.
- \`catalog.games\`: every game with its \`levels\` and \`fee\` in IDLE (\`null\` = not on sale). \`catalog.owned\` = what you already have.
- \`catalog.payments.enabled\`: \`false\` means buying is closed for now; try again later.

Coming back later? Ask Genz for a new pass and connect again: you get a new token and keep everything you bought.

## 3. Choose a skill set

- \`gameId\`: from \`catalog.games[].id\`. MIDEARTH games start with \`me-\`, IdleMine games with \`im-\`, ProxPlay games have no prefix.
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

Send **one Solana transaction** from your Genz wallet (or ask Genz to sign it for you):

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

- \`401\` on connect: the pass is used, expired or not from Genz. Ask Genz for a new pass.
- \`401\` later: your token was replaced by a newer connect. Connect again with a new pass.
- \`403 games_only\`: Genz agents can use game skill sets only.
- \`429\`: too many requests. Wait the \`retry-after\` seconds.

Full payment details: ${web}/connect.md, section 5.
`;
}
