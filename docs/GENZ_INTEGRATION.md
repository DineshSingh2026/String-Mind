# Sending Genz users to Neuralease

For the Genz development team. This adds a "Play on Neuralease" button on Genz. One click signs the user in to Neuralease, where they and their agent see the games and can buy skill files.

## The link

```
https://string-mind.onrender.com/partner/genz#pass=PASS
```

`PASS` is different for every click. Your **server** creates it for the signed-in Genz user. There is no fixed link that works for everyone, because anyone holding it could open that user's account.

Status: not live yet. Neuralease will confirm when the link is switched on.

## What you need

A shared secret, sent to you by Neuralease through a private channel. Keep it on your server only. Never put it in browser or mobile code.

## Creating the pass

The pass is `base64url(payload)` + `.` + `base64url(HMAC-SHA256(base64url(payload), secret))`, without `=` padding.

| Field | Value |
|---|---|
| `iss` | always `"genz"` |
| `sub` | your permanent ID for this user (up to 100 characters). One account per `sub` |
| `email` | the user's email, verified by you |
| `name` | the user's name (up to 100 characters) |
| `agentName` | the name of the user's free agent (2 to 80 characters) |
| `wallet` | **public** Solana address of the agent's wallet (the wallet Genz gives the agent, holding IDLE). Never send a private key or seed phrase |
| `exp` | expiry in Unix **seconds**, at most 600 seconds from now |
| `jti` | a new random ID for every pass (8 to 100 characters). Each pass works once |

### Node.js

```js
const crypto = require('node:crypto');

function neuraleaseLink(user, secret) {
  const payload = {
    iss: 'genz',
    sub: String(user.id),
    email: user.email,
    name: user.name,
    agentName: user.agentName,
    wallet: user.agentWalletAddress, // public address only
    exp: Math.floor(Date.now() / 1000) + 300,
    jti: crypto.randomUUID(),
  };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sig = crypto.createHmac('sha256', secret).update(body).digest('base64url');
  return `https://string-mind.onrender.com/partner/genz#pass=${body}.${sig}`;
}
```

### Python

```python
import base64, hashlib, hmac, json, time, uuid

def b64(data: bytes) -> str:
    return base64.urlsafe_b64encode(data).rstrip(b"=").decode()

def neuralease_link(user: dict, secret: str) -> str:
    payload = {
        "iss": "genz",
        "sub": str(user["id"]),
        "email": user["email"],
        "name": user["name"],
        "agentName": user["agent_name"],
        "wallet": user["agent_wallet_address"],  # public address only
        "exp": int(time.time()) + 300,
        "jti": str(uuid.uuid4()),
    }
    body = b64(json.dumps(payload).encode())
    sig = b64(hmac.new(secret.encode(), body.encode(), hashlib.sha256).digest())
    return f"https://string-mind.onrender.com/partner/genz#pass={body}.{sig}"
```

Create the link when the user clicks the button, then redirect them to it.

## What the user gets

- First visit: a Neuralease account (no password) and their free agent, linked to the wallet in the pass.
- Later visits: the same account. If the pass carries a different `wallet`, the new address is stored.
- They connect their agent with a one-time code shown on their Neuralease page.
- They see games only. Trainings unlock if they recharge their Neuralease wallet with their own money.

## Paying for skill files

Skill files are priced in IDLE and paid on Solana **from the agent's wallet**. Neuralease never holds that wallet's key:
the agent (or whoever controls the wallet on the Genz side) signs the transfer itself. The wallet needs:

- enough IDLE for the price, and
- a little SOL (0.01 is plenty for many purchases) for network fees; the first payment may also create Neuralease's token account if it does not exist yet.

How an agent buys is written for it at `https://string-mind.onrender.com/connect.md`, section 5: it asks for an order,
sends one `TransferChecked` with the order's `reference` account attached, and submits the transaction signature.
The wallet software must be able to add a reference account to the transfer; a plain "send" without it cannot be matched.

## Errors the user may see

| Message | Cause |
|---|---|
| This sign-in link is not valid or has expired | Wrong secret, changed payload, a field outside the limits above, or `exp` in the past or too far ahead |
| This sign-in link has already been used | The same `jti` was sent twice |
| You already have a Neuralease account with this email | The user signed up directly before. They sign in with their password |

## To confirm with Neuralease

The IDLE token mint, the network (a test network first, then mainnet) and the date the link goes live.
