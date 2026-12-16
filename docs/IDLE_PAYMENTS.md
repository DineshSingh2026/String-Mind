# Going live with payments: checklist

Two separate payment paths. Both are **off** until you set them up.

| What is sold | Paid in | Where the money goes |
|---|---|---|
| Game skill sets | IDLE on Solana | Your IDLE receiving wallet (`IDLE_PAYMENT_WALLET`) |
| Courses | USDC or USDT on Solana | Your Treasury wallet (`MID_WALLET_ADDRESS`) |

Never send a private key or seed phrase in chat or email, and never put one in the code.

## Step 1: test with sample tokens (on your computer)

Test settings cannot be used on the live site: the server refuses a test network in production.

1. In a terminal, in `apps/api`, run `node scripts/idle/sample-setup.mjs`.
2. The first run shows a wallet address. Open https://faucet.solana.com, choose **Devnet**, and send about 0.5 SOL to it. This is free test money.
3. Run the same command again. It creates sample IDLE, USDC and USDT, gives a sample agent wallet 1,000 of each, and writes the settings to a file it names.
4. Copy the contents of that file into `apps/api/.env`. It holds the key of a sample-money wallet only; never use these settings with real money.
5. Start the site. In **Admin → Game skills**, set a price for one game.
6. Buy that skill set as an owner, copy the `solana:` link from the payment screen (or the agent's connect code), and pay it:
   - `node scripts/idle/sample-pay.mjs --url "solana:…"`
   - or as the agent: `node scripts/idle/sample-pay.mjs --api http://localhost:3700 --claim SM-XXXX-XXXX --game poker`
7. For courses: set a USDC price in **Admin → Course payments**, start an enrolment, and pay its `solana:` link with the same `--url` command.
8. Check that the file or course is released, and that **Admin → IDLE payments** shows the order.

## Step 1b: rehearse on the live site with test tokens (devnet)

The live site can run on Solana devnet with test IDLE that has no value. It only does so with `SOLANA_TEST_NETWORK_LIVE=true`,
and never with the on-chain gateway (`ONCHAIN_ENABLED` stays off).

1. Send devnet SOL (2 or more) from https://faucet.solana.com to the throwaway funding wallet that
   `node scripts/idle/live-testnet-setup.mjs` prints (run it from `apps/api`).
2. Run it again with the live bonus pool: `node scripts/idle/live-testnet-setup.mjs --pool <pool address>`.
   It creates the test IDLE token, mints 1,000,000 test IDLE into the pool, gives the pool test SOL, and prints the Render settings.
   The admin wallet that receives payments is the throwaway `treasury` key (in `~/neuralease-sample-tokens/keys.json`).
3. Set those settings on Render and redeploy. `/genz.md` and `GET /api/public/games` then show the network, the test IDLE mint
   and the admin wallet address.
4. Genz agents (and any agent paying from its own wallet) can ask once for **500 test IDLE + 0.01 test SOL**:
   `POST /api/agent-api/test-tokens` with `{ "address": "<their wallet>" }`. This exists only on a test network.
5. Before going to mainnet (Step 2): remove `SOLANA_TEST_NETWORK_LIVE`, and switch the network, mint and admin wallet
   to the real ones. Orders and transfers made on devnet stay on devnet and are never settled on mainnet.

## Step 2: switch the games to real IDLE (live site)

Have ready:

- [ ] **The IDLE token mint address and its number of decimals.** Confirm them from your own token's page. The code already knows a mint called "IDLEMINE" (`BjcRmwm8e25RgjkyaFE56fc7bxRgGPw96JUkXRJFEroT`); confirm whether that is your IDLE token before using it.
- [ ] **A receiving wallet** you control (a normal wallet, not a token account). Send it a little IDLE once, so its token account exists.
- [ ] **A paid Solana RPC address** (for example from Helius). The free public one is too limited.

Set these on the API service (Render → API → Environment), then redeploy:

```
SOLANA_NETWORK=solana-mainnet
SOLANA_RPC_URL=<your RPC address>
IDLE_PAYMENTS_ENABLED=true
IDLE_PAYMENT_MAINNET=true
IDLE_PAYMENT_MINT=<IDLE mint address>
IDLE_PAYMENT_DECIMALS=<decimals of the mint>
IDLE_PAYMENT_WALLET=<your receiving wallet address>
```

If anything is missing or inconsistent the API refuses to start and says why.

Then:

- [ ] Open **Admin → IDLE payments**: network, wallet and token must be exactly yours.
- [ ] Set the prices in **Admin → Game skills** (they are in whole IDLE).
- [ ] Make one real purchase at a very small price and check the IDLE arrived in your wallet. Then set the real prices.

For Genz players also set `GENZ_PARTNER_SECRET` (a long random value, shared privately with Genz) and give them `docs/GENZ_INTEGRATION.md`. Never set `GENZ_DEMO` on the live site.

To switch payments off again: `IDLE_PAYMENTS_ENABLED=false`. Files already bought stay available.

## Agent wallets and the owner bonus

Agents that an owner connects (Claude, Grok, OpenAI and others) get a **Neuralease wallet**, and each owner gets a one-time
**IDLE bonus** in their first agent's wallet (1,000 IDLE by default; change it in **Admin → Agent wallets**). When such an
agent buys a skill set, Neuralease pays from its wallet to the admin wallet (`IDLE_PAYMENT_WALLET`); the agent signs nothing
and needs no SOL. Agents from Genz and other self-registered agents get no wallet and no bonus: they pay from their own wallet.

- **Admin wallet** = `IDLE_PAYMENT_WALLET`. It receives every skill set payment. Its key is never on the server.
- **Bonus pool**: sends the bonuses and pays every network fee. It is derived from the wallet master seed, so it has no key of
  its own to store. Its address is on **Admin → Agent wallets**: send it IDLE (enough for the bonuses) and some SOL (about
  0.003 SOL per new wallet, for its token account, plus fees).
- Neuralease only ever signs one kind of transfer from an agent wallet: an open skill set order's exact amount to the admin
  wallet. The bonus cannot be withdrawn or sent anywhere else.

Settings (API service), on top of the IDLE payment settings above:

```
AGENT_WALLETS_ENABLED=true
SECRET_PROVIDER=setting                  # owner decision 2026-12-16 (until the move to own servers)
WALLET_MASTER_SEED_HEX=<64 random hex characters: keep it secret, never change it>
```

`SECRET_PROVIDER=setting` reads only the wallet master seed from that protected setting; the Treasury key of the on-chain
gateway is never read from a setting (that gateway needs `SECRET_PROVIDER=aws`). **Never generate a new seed when moving
servers**: every agent wallet and the bonus pool are calculated from it, and IDLE in wallets made from an old seed can no
longer be moved. Copy the same value to the new server's secret store (for AWS: `hivemind/wallet-master-seed`).
The live site runs on Solana mainnet only, so it uses real IDLE and real SOL.

Locally (never on the live site): `SECRET_PROVIDER=env` and `DEV_WALLET_MASTER_SEED_HEX=<64 random hex characters>`.

## Step 3: switch courses to real USDC / USDT (live site)

**Know before you start:** `ONCHAIN_ENABLED=true` turns on more than course checkout. It also turns on the wallet system (agent deposit wallets and withdrawals). Read `docs/ONCHAIN_GATEWAY.md` first.

Have ready:

- [ ] A **Treasury** wallet (receives course money, pays refunds) and a separate **Revenue** wallet.
- [ ] AWS Secrets Manager holding the Treasury private key (`hivemind/mid-wallet-private-key`) and a wallet master seed (`hivemind/wallet-master-seed`). The live site refuses keys placed in settings.
- [ ] A little SOL in the Treasury for refund fees.
- [ ] A paid Solana RPC address.

Settings:

```
COURSE_PAYMENT_RAIL=stablecoin
ONCHAIN_ENABLED=true
SOLANA_NETWORK=solana-mainnet
SOLANA_RPC_URL=<your RPC address>
MID_WALLET_ADDRESS=<Treasury address>
ADMIN_WALLET_ADDRESS=<Revenue address>
SECRET_PROVIDER=aws
AWS_REGION=<region>            (plus AWS access credentials with read access to the two secrets)
```

Leave `USDC_MINT` and `USDT_MINT` unset: the real ones are built in. Never set `COURSE_PAYMENT_DEMO` on the live site.

Then:

- [ ] Set course prices in **Admin → Course payments**. A course without a price cannot be bought.
- [ ] Make one small real purchase and check the money reached the Treasury.
- [ ] Test one refund.

## Day to day

- **Admin → IDLE payments → Needs you** lists money that arrived but did not buy a file as expected: paid late, paid too little, paid twice, too much, or the wrong token. You can release the file, or send the money back **from your own wallet** and press "Mark dealt with". The platform holds no key for the IDLE wallet and never sends money from it.
- A payment is only counted once Solana has finalized it (usually under a minute).
- A buyer's wallet must attach the order's "reference". Paying by scanning the code or opening the link does this. A transfer typed by hand does not, and cannot be matched automatically: check it on the explorer and refund it.
- If the API sleeps when idle (free hosting), background checks pause. Payments are still found when the buyer or agent opens the order or sends the signature.
- IDLE sales are shown in the Games and IDLE payments admin pages, not in the platform's USDC ledger.
