// FAQ — English source items (auto-extracted from the original faq.astro markup).
// Shape: { id (DOM id, language-agnostic), q (question/button + modal <h1>), a (answer HTML) }.
// `a` is rendered with set:html inside .modal-content; `q` is auto-escaped text.
import type { FaqItem } from '../faq';

export const items: FaqItem[] = [
  {
    id: "faq-project",
    q: "Learn about the project",
    a: `<p>
          Almstins exists because crypto portfolios are genuinely hard to understand. Coins move between wallets and exchanges, get traded, staked, gifted, or lost — and most people have no single place that shows the full picture clearly.
        </p>

        <p>
          The goal is simple: open your portfolio and know exactly what you have, where it came from, how long you have held it, and what it is worth. That information is displayed across three pages:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Vault</strong>: live market values for all your connected wallets and exchange accounts. Each coin shows its ticker, amount, current dollar value, profit/loss, and the number of days it has been in your ecosystem. The Vault also surfaces Aave DeFi positions (loan health, collateral breakdown).</li>
          <li><strong>Bookkeeping</strong>: your full transaction history in one place, with what you paid for each coin (cost basis), when you got it, and FIFO lot tracking. Your records, organized for you and your tax professional.</li>
          <li><strong>Research</strong>: a dedicated investigation tool for finding where coins came from, where they went, and resolving any gaps in your history. The transfer matching engine automatically links withdrawals to deposits across sources, and anything it can't resolve automatically shows up in the Needs Attention panel for you to review.</li>
        </ul>

        <p>
          You can delete any tin you no longer need at any time. Your raw transaction data is never modified — everything is stored as imported.
        </p>`,
  },
  {
    id: "faq-getting-started",
    q: "I just signed up. Where do I start?",
    a: `<p>
          When your account has nothing in it yet, the Vault opens with a short welcome. It shows the two ways to start: paste the public address of a wallet you hold yourself into the Add Asset field, and Almstins works out which chain it's on; or upload the CSV file your exchange lets you download, from Coinbase, Kraken or any of the other exchanges listed on the page.
        </p>

        <p>
          The welcome also offers a four-step tour of the page: the Add Asset field, the area where you drop a CSV, the exchange cards and the Portfolio tile. The tour ends with the cursor in the address field. Whichever you choose, the welcome stays closed in that browser, and only your browser keeps that choice. It stops showing for good once you've added your first wallet or CSV.
        </p>

        <p>
          You can also press the camera button beside the address field and point your camera at the QR code under Receive in your wallet, or upload a picture of it. The address goes into the field and nothing is saved until you press Add Wallet, so compare it with your wallet first. The code is read on your device, and no picture is saved or sent. Never scan a recovery phrase or a private key: Almstins never needs one. If a code looks like one, it is not filled in, and a message tells you.
        </p>

        <p>
          When you add a wallet, the page reloads, says which wallet was added and scrolls to it. Until you rename it, a wallet goes by the last five characters of its address.
        </p>`,
  },
  {
    id: "faq-exchanges",
    q: "What about exchanges",
    a: `<p>
          You can add exchanges. The self-custody wallets pull data from APIs,
          exchanges use CSV files. You can just upload the file into the
          project. There's no industry standard format for the csv files, so one
          file may have a table with five columns beginning with gas fees, while
          the other may have ten columns beginning with a unique user ID that
          nobody understands except people who work with databases. So, each
          exchange has a unique upload. These tins will display the tokens in
          your account. and push your transactions to the bookkeeping page for
          storage.
        </p>`,
  },
  {
    id: "faq-transactions",
    q: "What about transactions",
    a: `<p>
          Every coin has a life story. It was bought, traded for, staked, gifted, or sent to you from somewhere — and eventually it was sold, moved, or is still sitting in a wallet. Almstins tracks that entire journey.
        </p>

        <p>
          Transactions are imported from your exchanges via CSV upload and from self-custody wallets via blockchain API. Once imported, every transaction is stored exactly as received and never modified. Notes and disposal labels you add are stored separately alongside the raw data.
        </p>

        <p>
          The Bookkeeping page groups transactions by coin and calculates cost basis using FIFO (first-in, first-out). When you sell or trade a coin, the oldest lot is consumed first. Each lot keeps the date you got it and what you paid, so you and your tax professional can see how long you held each coin.
        </p>

        <p>
          The Research page handles the harder question: what about transactions that don't have an obvious counterpart? When you withdraw from Coinbase and deposit to Kraken, each platform records only its half. The transfer matching engine automatically finds those pairs across all your sources. Anything it can't confidently match surfaces in the Needs Attention panel, where you can investigate, confirm, or annotate it yourself.
        </p>`,
  },
  {
    id: "faq-bookkeeping",
    q: "Bookkeeping page",
    a: `<p>
          The Bookkeeping page is where everything comes together. Every transaction imported from every exchange and wallet appears in one unified history — sorted, searchable, and organized by asset.
        </p>

        <p>
          For each coin you hold, the page shows your full lot history: when you acquired it, what you paid (cost basis), and whether any of it has been disposed of. Sales are matched to purchases first-in, first-out (FIFO), with the lots of each coin pooled across all your wallets and accounts. For sales on or after January 1, 2025, US rules apply FIFO within each wallet or account instead, which Almstins does not calculate yet, so review figures for 2025 and later with your tax professional. Each lot keeps its own dates, so you and your tax professional can see how long you held it.
        </p>

        <p>
          On every plan, you can download your transactions as a CSV file. On the Free plan, the <strong>Download my transactions (CSV)</strong> button on the Wallets or Bookkeeping page gives you one plain CSV of your transactions. On any paid plan, the <strong>Download history by wallet</strong> button on the same pages gives you your history, organized by wallet: one ZIP with a CSV for each wallet and exchange account, a combined CSV, and an index of your wallets. Your records, organized by wallet, for you and your tax professional. You can also add notes to individual transactions, which is useful for annotating gifts, donations, lost coins, or anything your accountant will need context on.
        </p>

        <p>
          At the bottom of the page, the <strong>Reconciliation view</strong> compares the balances the pipeline computed against what your live wallets and exchanges actually show — so you can spot missing data before it becomes a problem at tax time.
        </p>

        <p>
          Near the top, a bar shows how far Almstins has read your wallets. It reaches 100% only when every wallet has been read up to today; a wallet last synced six months ago shows as six months behind, with a Sync now button beside it. Items only you can decide, the ones in Needs Attention, are counted next to the bar and never lower it. Each wallet's <strong>Details</strong> on the Addresses page shows the date it was read through. Once a Bitcoin, Litecoin, Tron or XPR wallet is read to today, its Details also check that the history adds up to the balance on chain, or say how much is unaccounted for. On Tron, the network fee each send burned is read as its own record, so a Tron wallet's TRX adds up too, unless it received TRX from a smart contract or claimed staking rewards, which aren't read yet. TRX transfers worth less than a cent are treated as dust and stay out of Needs Attention. Under the bar, one small block per month shows where you have records: filled months have them, an amber month is an empty month inside your history, and months before your first record or still to come stay plain. Hover a month to see how many records it holds. A year that ends before your first record isn't counted as a gap. The page opens on last year if you have records in it, and on this year if you don't.
        </p>`,
  },
  {
    id: "faq-share-file",
    q: "How do I send someone a file from Almstins?",
    a: `<p>
          On any paid plan, open the <a href="/dashboard/shares">Shared files</a> page, choose a file and press <strong>Create link</strong>. It takes CSV, PDF, JSON, plain text and Markdown files up to 5 MB. We show the link only once, so copy it right away. If you type an email address, we send the link there too.
        </p>

        <p>
          The other person doesn't need an account. Anyone who has the link can download the file, so send it only to someone you trust with it. The link stops working after 7 days or 3 downloads, whichever comes first, and you can have up to 20 working links at a time.
        </p>

        <p>
          <strong>Turn off</strong> ends a link early and deletes our copy of the file. If the link runs out on its own, our copy stays in your account, so turn it off as soon as the other person has the file.
        </p>`,
  },
  {
    id: "faq-privacy",
    q: "Is it private",
    a: `<p>
          Mostly, yes. What you store in Almstins stays in your account and is
          not shown to other users, except what you choose to share, such as a
          wallet address you prove with Verify or a receivable whose ID you
          give out. Blockchain data itself is public: anyone can look up an
          address's history.
        </p>

        <p>
          We measure how the site is used with Google Analytics, and we count
          safety checks using one-way hashes instead of the addresses and IP
          addresses themselves. The Privacy Policy, linked in the footer, lists
          exactly what we collect, who receives it, and how to delete it.
        </p>`,
  },
  {
    id: "faq-support",
    q: "What does the project currently support?",
    a: `<p><strong>Self-custody wallets (live blockchain data)</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>EVM chains: Ethereum, Polygon, Avalanche, and others</li>
          <li>Arbitrum: balances only, with no transaction history or cost basis</li>
          <li>Sui (SUI) — native wallet balances and transaction sync</li>
          <li>Solana (SOL) — native wallet balances</li>
          <li>Bitcoin (BTC) and Litecoin (LTC) — address tracking</li>
          <li>XPR Network (XPR) — account balances (the coin and every token) and transfer history; an account is added by its name</li>
          <li>Tron (TRX): balances of TRX (staked TRX included), of Tether's USDT and of every other TRC-20 token, and their transfer history. Only Tether's own contract counts as USDT; any other token is listed by name and contract, unpriced, so a fake USDT is never counted as USDT. Zero-value transfers are kept in the history so the address-poisoning warnings can see them. The network fee each transaction the wallet sent burned is read as a record of its own. TRC-10 tokens, TRX sent to the wallet by a smart contract and claimed staking rewards are not read yet</li>
          <li>Coin balances, age of holdings, ticker, amount, current value, profit/loss</li>
          <li>Aave DeFi positions — loan health, collateral breakdown, debt tracking</li>
        </ul>

        <p><strong>Exchange CSV imports</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Coinbase</li>
          <li>Crypto.com</li>
          <li>Gemini (Buy, Debit, and Credit rows including staking, airdrops, and learning rewards)</li>
          <li>Kraken (Ledgers export)</li>
          <li>Exodus</li>
          <li>Cash App</li>
          <li>Robinhood</li>
          <li>Venmo</li>
        </ul>

        <p><strong>Bookkeeping</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Full transaction history across all sources in one view</li>
          <li>Purchase history for each coin: when you got it and what you paid (cost basis)</li>
          <li>Year Summary PDF on the Unlimited plan, for your records and your tax professional</li>
          <li>Reconciliation view — compares computed balances against live wallet data</li>
          <li>Downloadable transaction list as a plain CSV (every plan)</li>
          <li>Downloadable history, organized by wallet (paid plans)</li>
        </ul>

        <p><strong>Research page</strong></p>
        <ul style="line-height: 1.8; margin: 0.5rem 0 1rem 1.25rem;">
          <li>Transfer matching engine — automatically links withdrawals to deposits across sources using transaction hash, address, amount, and timing signals</li>
          <li>Needs Attention panel — surfaces unresolved transactions and suggested matches</li>
          <li>Full-text search across all transactions by hash, symbol, date range, or keyword</li>
          <li>Symbol chips for one-click per-asset audit</li>
          <li>Disposal annotations — label any transaction as a sale, trade, gift, donation, or loss directly from the Research page</li>
          <li>Address labels — known wallet addresses labeled automatically; custom labels storable by transaction hash or ID</li>
          <li>Resolved tin — confirmed matches archived at the bottom of the panel</li>
        </ul>`,
  },
  {
    id: "faq-now",
    q: "What are you working on now?",
    a: `<p>The core portfolio tracker, bookkeeping engine, and Research page are live. Here is what is actively being developed or planned next:</p>

        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>More exchange importers.</strong> The eight currently supported exchanges cover the majority of US users, but there are more to add. Bybit, OKX, and Kraken Pro are on the list. If your exchange is not supported, use the Flag for Support option and it will be prioritized.
          </li>
          <li>
            <strong>Historical price backfill for older transactions.</strong> The free CoinGecko API only reaches back 365 days. A paid API key unlocks full history for transactions from 2021 and earlier. This will be added as an optional upgrade for users with deep historical data.
          </li>
          <li>
            <strong>Research page — bulk annotation.</strong> Currently you annotate one transaction at a time. The plan is to allow selecting multiple transactions and applying a disposal type or note to all of them in one step.
          </li>
          <li>
            <strong>Year Summary.</strong> The pipeline classifies every transaction using FIFO lot matching and organizes your gains, losses and income by year. On the Unlimited plan you can download a signed Year Summary PDF for your records and your tax professional. It is not a tax form, and Almstins does not prepare or file returns.
          </li>
          <li>
            <strong>Additional chain support.</strong> Solana and Sui wallets are now live. Cardano is next on the list. Solana transaction history sync (beyond balance) is in progress.
          </li>
          <li>
            <strong>Events page.</strong> A calendar view of significant portfolio events — large deposits, disposals, staking rewards milestones. Currently disabled in the nav; coming soon.
          </li>
        </ol>`,
  },
  {
    id: "faq-tax",
    q: "Is this software for filing returns?",
    a: `<p>
          Almstins is not a tax preparation service and does not file returns on your behalf. What it does is organize the underlying data your accountant or tax software needs — and for crypto, that data is genuinely difficult to assemble on your own.
        </p>

        <p>
          The pipeline classifies every transaction across all your connected exchanges and wallets, runs FIFO lot matching (with lots pooled across all your wallets and accounts) to calculate cost basis, and flags anything that needs your attention (missing prices, unmatched transfers, borrowed assets). On the Unlimited plan you can download a signed <strong>Year Summary PDF</strong>, an organized record for you and your tax professional. It is not a tax form; your tax professional decides what goes on your return.
        </p>

        <p>
          The more complete your imported data, the more accurate the output. Every CSV you upload and every wallet you connect improves the picture. The pipeline gets smarter over time as you resolve flagged items.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>⚠️ This is not tax advice.</strong> Always verify the output with a qualified tax professional before filing. Tax treatment of crypto varies by jurisdiction and individual circumstances.
        </p>`,
  },
  {
    id: "faq-wallet-vs-bookkeeping",
    q: "Why is \"Still in Wallet\" different from my Vault balance?",
    a: `<p>
          These two numbers measure the same assets in completely different ways — and both are correct. Here's the difference:
        </p>

        <p>
          <strong>Vault — Market Value</strong><br />
          The Vault pulls live data directly from the blockchain right now. The dollar value shown is what your coins are worth <em>today</em> at current market prices. If you bought Bitcoin in 2018 for $6,000 and it's now worth $90,000, the Vault shows $90,000.
        </p>

        <p>
          <strong>Bookkeeping — Cost Basis</strong><br />
          "Still in Wallet" on the Bookkeeping page shows what you <em>originally paid</em> for the coins you haven't sold yet — your cost basis. Using the same example, it would show $6,000 for that Bitcoin. This number matters for taxes: when you eventually sell, your taxable gain is the difference between what you sell it for and what you paid (the cost basis).
        </p>

        <p>
          <strong>In short:</strong> Vault = current market value of your portfolio. Bookkeeping = what you paid to build it. The gap between the two is your unrealized profit (or loss).
        </p>`,
  },
  {
    id: "faq-erc20-zero",
    q: "A transaction shows $0 on the block explorer — but my tracker shows $1,000?",
    a: `<p>
          You're not going crazy, and neither is the tracker. This is one of the most
          common points of confusion in crypto bookkeeping, and it comes down to how
          block explorers display token transfers.
        </p>

        <p>
          <strong>Why does Polyscan (or Etherscan) show $0?</strong><br />
          Every transaction on a blockchain has a "Value" field — but that field only
          tracks the <em>native coin</em> (MATIC, ETH, etc.). When you send a token like
          USDC or USDT, the native coin value is literally zero because you aren't moving
          MATIC or ETH. The actual token transfer is recorded separately in the transaction
          logs. To see it, click the <strong>"ERC-20 Token Txns"</strong> tab on the
          transaction page — that's where your 1,000 USDC will appear.
        </p>

        <p>
          <strong>So the tracker is right?</strong><br />
          Yes. The tracker reads the token transfer logs directly, so it correctly records
          the USDC amount and its dollar value at the time of the transfer. The $1,000 you
          see is real — the block explorer is just showing you the wrong field.
        </p>

        <p>
          <strong>How do I clear it from "Needs Attention"?</strong><br />
          Click <strong>Details →</strong> on the item. You'll see a
          <strong>💵 Stablecoin · $1.00</strong> quick button — tap it and hit Save.
          Since you paid $1.00 per USDC and received $1.00 per USDC, the gain
          is effectively $0. The item disappears from the list and nothing changes on
          your Year Summary.
        </p>

        <p>
          <strong>What if the destination wallet is flagged as a scam?</strong><br />
          That's a separate issue — it means your USDC may have been sent to a scammer
          (a common trick called "address poisoning"). The transfer still happened and
          the tracker is still correct. Unfortunately the tokens are likely gone. For
          tax purposes, set the cost basis to $1.00 as above — the loss of the funds
          may be deductible as a theft loss depending on your jurisdiction, so make a
          note of it and talk to your accountant.
        </p>`,
  },
  {
    id: "faq-borrowed-money",
    q: "I borrowed money through Aave — how does that work in bookkeeping?",
    a: `<p>
          Great question, and it trips people up all the time. The short answer:
          <strong>borrowed money is not income</strong>, and the tracker already knows that.
        </p>

        <p>
          <strong>When you borrow from Aave:</strong><br />
          You deposit collateral (say, ETH) and the protocol lends you USDC against it.
          That USDC lands in your wallet as an incoming transfer — but it's a
          <em>loan</em>, not a purchase or a gift. The tracker classifies this as a
          <strong>liability increase</strong> and skips it entirely when building your
          cost basis. It will never show up as a buy lot in "Still in Wallet" because
          you didn't buy it — you owe it back.
        </p>

        <p>
          <strong>Where does it show up?</strong><br />
          On the Bookkeeping page, scroll down to the <strong>🔷 DeFi Positions</strong>
          section. Your collateral (the ETH or USDC you deposited) appears in teal marked
          <em>AAVE</em>. Your outstanding loan appears in red marked <em>DEBT</em>. These
          are separated from your regular wallet holdings on purpose — they follow
          different accounting rules.
        </p>

        <p>
          <strong>When you repay the loan:</strong><br />
          The USDC you send back to Aave is also handled automatically — it's classified
          as a <strong>liability repayment</strong>. The tracker consumes the cost lot for
          that USDC (you're returning something you borrowed) but records no taxable gain
          or loss, because paying back a loan isn't a sale.
        </p>

        <p>
          <strong>What about the interest I'm paying?</strong><br />
          Aave charges interest by slowly increasing the amount you owe — your debt token
          balance grows over time. The tracker tracks this, and the accrued interest shows
          in your DeFi Positions tin. Whether Aave interest is tax-deductible depends on
          how you used the loan (investing vs. personal use) and your local tax law — talk
          to your accountant about that one.
        </p>

        <p>
          <strong>What if I get liquidated?</strong><br />
          If your collateral value drops too far and Aave liquidates your position, part
          of your collateral is seized to repay part of the debt. Almstins adds each
          liquidation to your records, with the collateral seized and its value at the
          time, for you and your tax professional. It checks once a day, and when the
          liquidation email switch under the Aave tin is on, you get an email the same day
          naming the chain, the collateral seized, its value, the debt repaid and the
          penalty. The email goes to your alert email if you set one, otherwise to the
          email you sign in with. Under the liquidation on the Vault you can see when the
          email was sent and to which address, and if it could not be sent, we try again
          the next day.
        </p>`,
  },
  {
    id: "faq-messages",
    q: "Where can I see the emails Almstins sent me?",
    a: `<p>
          Under <strong>Messages</strong>, the pill at the bottom right of every signed-in page,
          next to Help. It keeps a copy of every email Almstins sends you on its own: price
          alerts, Aave health factor warnings, liquidation notices and the other notices from
          your account. Each one shows the subject, the address it went to
          and the time in your own time zone, and opens in its own window with the text as it
          was sent. A red circle on the pill counts the messages you have not opened yet.
        </p>

        <p>
          "Sent" means the mail server accepted the email from Almstins. It does not mean the
          email reached your inbox: a provider can still drop it or file it as spam, and that is
          why the copy is here. If an email could not be sent at all, the message says so and is
          shown here instead, so you still have what it said. Sign-in links and verification
          codes are never kept.
        </p>`,
  },
  {
    id: "faq-reconciliation",
    q: "What is the Reconciliation view?",
    a: `<p>
          The Reconciliation view is a built-in audit tool that sits at the bottom of your
          Bookkeeping page. It compares two independent views of your portfolio side by side:
        </p>

        <ul>
          <li><strong>What the tin thinks you have</strong> — the coins remaining in your FIFO "Still in Wallet" lots, calculated from every transaction you've ever imported.</li>
          <li><strong>What your wallets and exchanges actually show</strong> — live balances pulled directly from your connected wallets and exchange CSV uploads.</li>
        </ul>

        <p>
          For each coin, it shows the difference in both quantity and estimated dollar value,
          and flags the severity with a color:
        </p>

        <ul>
          <li>✅ <strong>Balanced</strong> — within 1%. You're good.</li>
          <li>⚠️ <strong>Over</strong> — your live balance is higher than the tin expects. Usually means there's an inflow the tracker doesn't know about yet.</li>
          <li>🔴 <strong>Under</strong> — your live balance is lower than expected. Usually means a CSV wasn't uploaded, or coins moved somewhere not yet connected.</li>
          <li>🔴 <strong>Missing</strong> — the tin shows coins you should have, but the wallet shows zero. Worth investigating.</li>
          <li>⬜ <strong>Untracked</strong> — coins showing in your wallet that have no transaction history in the system at all.</li>
        </ul>

        <p>
          <strong>What if I can't explain a discrepancy?</strong><br />
          Click any row to expand it. You'll see the last known transaction date, a breakdown
          of which wallets and exchanges are contributing the live balance, and two options:
        </p>

        <ul>
          <li><strong>Add a note</strong> — write down what you think happened so you remember later.</li>
          <li><strong>Flag for support</strong> — check this box and Donnie will be notified directly. He'll look at your data and follow up personally.</li>
        </ul>

        <p>
          The most common causes of a discrepancy are a missing CSV file, an exchange that
          hasn't been connected yet, or a hardware wallet that isn't being tracked. In most
          cases, uploading the missing data resolves it immediately.
        </p>

        <p>
          <em>Note: the estimated Δ USD column uses your average cost basis as a price
          estimate, not the current market price. It's a rough guide, not a live valuation.</em>
        </p>`,
  },
  {
    id: "faq-kraken-export",
    q: "How do I export my Kraken history?",
    a: `<p>
          Kraken offers two CSV exports — make sure you grab the right one:
        </p>
        <ol style="margin: 0.75rem 0 0.75rem 1.25rem; line-height: 1.8;">
          <li>Log in to your Kraken account</li>
          <li>Go to <strong>Account</strong> → <strong>History</strong></li>
          <li>Click <strong>Ledgers</strong> (not Trades)</li>
          <li>Set your date range and click <strong>Export</strong></li>
          <li>Upload the downloaded CSV into your Kraken tin here</li>
        </ol>
        <p>
          The <em>Ledgers</em> export contains every deposit, withdrawal, trade, and staking
          reward in one file. The <em>Trades</em> export only covers spot trades and will not
          import correctly.
        </p>
        <p>
          A trade paid in euros, pounds or another currency keeps that currency and amount.
          Almstins values it in US dollars at the European Central Bank's reference rate for
          the day of the trade; a weekend or bank holiday uses the last business day's rate.
          Until December 2026 the import stored such a trade with the foreign amount as if it
          were dollars. If your Kraken file has trades paid in another currency and you first
          imported it in 2026 or earlier, upload the same file again. Rows already stored are
          skipped, and those trades are corrected. A value you changed yourself is left as it is.
        </p>
        <p>
          Kraken writes a fee on many rows of the file. Almstins keeps each fee as its own record,
          in the coin or currency Kraken charged it in, and leaves the amount and value of the
          movement as the file wrote them. A fee in dollars or another currency is added to what a
          purchase cost and taken off what a sale brought in. A fee in a coin counts as that coin
          leaving your Kraken account, so the tin's balance goes down by it. Your transaction
          downloads show each fee in the Fee and Fee asset columns, and a fee that belongs to no
          stored movement (a margin rollover, for example) has a row of its own. A fee in a coin
          has a dollar value only when the trade itself was paid in money; otherwise the file
          gives no price for it and Almstins stores it with none. Until December 2026 the import
          read the fee column and dropped it. If you imported your Kraken file before then, upload
          the same file again: the fees are added and nothing is stored twice.
        </p>`,
  },
  {
    id: "faq-coinbase-currency",
    q: "My Coinbase account is not in US dollars. How are my transactions valued?",
    a: `<p>
          A Coinbase file gives every value in your account's currency: euros, pounds and so on.
          Almstins keeps that currency and amount on each row and values it in US dollars at the
          European Central Bank's reference rate for the day; a weekend or bank holiday uses the
          last business day's rate. When the bank publishes no rate for the currency, or the
          amount can't be read with certainty, the row is stored with no dollar value and shows
          as a missing price.
        </p>
        <p>
          Until December 2026 the import read every Coinbase file as if it were in US dollars.
          An amount written as a plain number was stored as that many dollars, and an amount
          written with a currency sign was stored with no value. If you imported a Coinbase file
          from an account in another currency in 2026 or earlier, upload the same file again.
          Rows already stored are skipped, and their values are corrected. A value you changed
          yourself is left as it is.
        </p>`,
  },
  {
    id: "faq-pnl",
    q: "What is the P&L number next to Market Value?",
    a: `<p>
          The number shown in green or red next to your Market Value on the Portfolio tile is your <strong>unrealized profit or loss</strong> — how much you're up or down on the coins you're currently holding.
        </p>

        <p>
          <strong>How it's calculated:</strong><br />
          It's the difference between two numbers:
        </p>

        <ul>
          <li><strong>Market Value</strong> — what your coins are worth right now at current prices (pulled live from the blockchain and exchange balances).</li>
          <li><strong>Cost Basis</strong> — what you originally paid for the coins you still hold, calculated using FIFO (first in, first out) matching, with the lots of each coin pooled across all your wallets and accounts. Since 2025, US tax rules track cost basis wallet by wallet, so this figure can differ from per-wallet records.</li>
        </ul>

        <p>
          <strong>P&amp;L = Market Value − Cost Basis</strong>
        </p>

        <p>
          If it's <span style="color: #86efac; font-weight: 600;">green</span>, your portfolio is worth more than you paid — you're sitting on unrealized gains. If it's <span style="color: #fca5a5; font-weight: 600;">red</span>, your current market value is below what you paid — you're holding at a loss.
        </p>

        <p>
          <strong>"Unrealized" means you haven't sold yet.</strong> No tax event has occurred. The gain or loss only becomes real (and potentially taxable) when you sell, trade, or otherwise dispose of the coins.
        </p>

        <p>
          This is the same cost basis methodology used on the Bookkeeping page under "Still in Wallet." The more complete your transaction history (CSV uploads, connected wallets), the more accurate this number will be.
        </p>`,
  },
  {
    id: "faq-sync",
    q: "How often should I sync my portfolio?",
    a: `<p>
          It depends on how current you want your numbers to be. Here's a practical guide:
        </p>

        <ul>
          <li>
            <strong>After every CSV upload</strong> — whenever you import a new exchange file, hit Sync right after. This ensures the Portfolio tile reflects your latest computed balances immediately.
          </li>
          <li>
            <strong>Before making decisions</strong> — if you're about to trade, rebalance, or just want to see where you stand, sync first so the numbers are fresh.
          </li>
          <li>
            <strong>Weekly is fine for most people</strong> — the portfolio tile is meant to give you a general picture, not tick-by-tick tracking. Once a week keeps things reasonably up to date without any extra effort.
          </li>
        </ul>

        <p>
          <strong>What the Sync button actually does:</strong><br />
          It runs three things in sequence:
        </p>
        <ol style="line-height: 1.9; margin: 0.5rem 0 1rem 1.25rem;">
          <li><strong>Recalculates exchange balances</strong> — writes a fresh snapshot from all your imported CSV transactions so the Portfolio tile shows current numbers.</li>
          <li><strong>Refreshes on-chain wallet values</strong> — pulls the latest balances from your connected EVM wallets (Ethereum, Polygon, Avalanche, Arbitrum), Sui, Solana, Bitcoin, Litecoin, Tron and XPR Network wallets.</li>
          <li><strong>Rebuilds the bookkeeping engine</strong> — re-runs the FIFO cost basis calculation across every transaction you've ever imported, from every source. This is what keeps the Bookkeeping page accurate after a new CSV upload. If a coin was showing in "Needs Attention" because a purchase record was missing, syncing after uploading the correct CSV will resolve it.</li>
        </ol>

        <p>
          <strong>What it doesn't do:</strong><br />
          Syncing does not pull new data from your exchange. It only recalculates based on what you've already imported. If you made new trades or deposits, upload a fresh CSV first, then sync.
        </p>

        <p>
          <strong>Sync now on the Bookkeeping page:</strong><br />
          It pulls each wallet's transaction history with that chain's own sync: Ethereum, Polygon, Avalanche, Bitcoin, Litecoin, Solana, Tron and XPR Network. Then it rebuilds your cost basis. If you have many wallets, it may run out of time before the last ones; it says how many are left, and pressing Sync now again picks them up.
        </p>

        <p>
          <strong>Sync addresses now, on the Addresses page:</strong><br />
          It does the same reading and the same rebuild, then tells you whether a new look-alike turned up. The Address Book answer below explains what it says.
        </p>

        <p>
          <strong>What Almstins updates on its own:</strong><br />
          If you've used Almstins in the last 30 days, it reads the new transactions of each of those wallets about once a day, then brings your cost basis up to date. If you've been away longer, it reads them about once a week, and catches up when you come back: a line at the top of the Vault, Addresses and Bookkeeping pages shows how far it has got. Each wallet's <strong>Details</strong> on the Addresses page shows the date it was read through. If a wallet couldn't be read, that date stays where it was and Almstins tries again a few hours later. Sui and Rootstock wallets, and transactions on Arbitrum, are not part of this. Exchange records still come from the files you upload.
        </p>`,
  },
  {
    id: "faq-unauthorized",
    q: "Why does my CSV import say \"Unauthorized\"?",
    a: `<p>
          This error means the app could not verify your identity when you tried to upload the file. It is almost never a problem with the CSV itself. Here are all the known causes:
        </p>

        <ol style="line-height: 2; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>Your session expired.</strong> The most common cause. If you left the tab open for a while without activity, your login session timed out. Sign out, sign back in, and try the upload again.
          </li>
          <li>
            <strong>You are signed into the wrong account.</strong> If you have multiple accounts (personal and a business account for example), make sure you are signed into the correct one before uploading.
          </li>
          <li>
            <strong>Demo mode interference.</strong> If you were browsing the demo and then signed in, the session can occasionally get confused. Sign out fully, clear your browser cookies for this site, and sign back in fresh.
          </li>
          <li>
            <strong>Browser blocked the cookie.</strong> Some browsers in strict privacy mode or with certain extensions block session cookies. Try a different browser or disable tracking protection for this site.
          </li>
          <li>
            <strong>You opened the upload page in a new tab.</strong> Session cookies can behave differently across tabs if you opened a fresh tab rather than navigating within the app. Go back to the main app and navigate to the upload from there.
          </li>
          <li>
            <strong>The server restarted mid-session.</strong> Occasionally a deployment or server restart will invalidate active sessions. Sign out and sign back in to get a fresh session.
          </li>
        </ol>

        <p>
          <strong>The fix in almost every case:</strong> sign out, sign back in, and try again. If the error persists after that, use the Flag for Support option on the Reconciliation page and Donnie will look into it directly.
        </p>`,
  },
  {
    id: "faq-earned-symbols",
    q: "What do the symbols ⚡ 🪂 🎓 ∞ mean next to my coin's age?",
    a: `<p>
          The <strong>Days</strong> column on your exchange tin shows how long ago you last acquired a coin — which matters for determining whether a future sale would be taxed as a short-term or long-term capital gain.
        </p>

        <p>
          When a coin was <em>earned or received</em> rather than purchased outright, a symbol appears alongside the age (or in place of it) to let you know how it came in:
        </p>

        <ul style="line-height: 2; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>⚡ Staking reward</strong> — the coin was earned through staking, not purchased. The age shown is the date of your last real buy; staking income does not reset the clock.</li>
          <li><strong>🪂 Airdrop</strong> — the coin was received as an airdrop. The age reflects when the airdrop was received.</li>
          <li><strong>🎓 Learning reward</strong> — earned through a learn-and-earn program such as Coinbase Earn.</li>
          <li><strong>∞ Unknown origin</strong> — no purchase record was found. The coin was likely earned, gifted, or transferred in from a source the tracker hasn't seen yet.</li>
        </ul>

        <p>
          <strong>Why doesn't staking reset the clock?</strong><br />
          Staking income arrives as tiny micro-deposits on a regular basis. If each one reset your holding-period timer, a coin you bought years ago could appear to be only days old just because it earned a fraction of a cent overnight. That would unfairly disqualify it from long-term capital gains treatment. The tracker intentionally ignores staking income when calculating the Days value so your original purchase date is preserved.
        </p>

        <p>
          <strong>Does earning a coin change my tax situation?</strong><br />
          Yes — coins received through staking, airdrops, or learn-and-earn programs are generally treated as <em>ordinary income</em> at the time of receipt (based on their fair market value that day), not as a purchase. Talk to your accountant about how to report them correctly.
        </p>`,
  },
  {
    id: "faq-staked-coins",
    q: "Why does my exchange tin show more coins than my available balance?",
    a: `<p>
          The <strong>Coins</strong> column on your exchange tin shows your <em>total</em> holdings — liquid balance plus any coins you have locked in staking. Your exchange may only show your "available" balance, which excludes staked coins.
        </p>

        <p>
          For example: if you have 0.11 ETH available and 0.208 ETH staked, the tracker shows 0.318 ETH because all of it is yours — it's just temporarily locked earning rewards.
        </p>

        <p>
          The <strong>🔒 Staked</strong> line directly below the coin quantity shows the locked portion separately so you can see exactly how much is liquid versus staked at a glance.
        </p>

        <p>
          <strong>Why does this matter for taxes?</strong><br />
          Staked coins are still your property — you just can't spend them until the unbonding period ends. Their cost basis and holding period carry over from when you originally bought them, so the tracker keeps them in your total rather than treating them as gone.
        </p>`,
  },
  {
    id: "faq-account-identity",
    q: "How is my account tied to my email address?",
    a: `<p>
          Your Almstins account has one true identity: a permanent, unique ID that never changes. Your email address is the key that unlocks it. No matter how you sign in — email and password, Google, or GitHub — as long as the sign-in method can confirm the same email address, you land in the same account every time.
        </p>

        <p>
          <strong>How it works step by step:</strong>
        </p>

        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>First sign-in creates your account.</strong> The moment you sign in for the first time, the system creates a permanent ID tied to your email address and provisions a private data vault (your "tenant") just for you.
          </li>
          <li>
            <strong>Layer 1 — email matching.</strong> Every subsequent sign-in checks whether that email already exists. If you signed up with Google and later try GitHub, and both providers confirm the same email, the system recognizes you and drops you straight into your existing vault. No duplicate account is created.
          </li>
          <li>
            <strong>Layer 2 — provider ID fallback.</strong> In rare cases a provider returns no email at all (for example, a GitHub user with a private email before proper scopes are configured). When that happens the system falls back to matching your provider's numeric account ID against our records. If we've seen that GitHub ID before, you're reunited with your account automatically. This is the backstop — it's safe because your numeric GitHub ID is unique and only you can sign in with it.
          </li>
        </ol>

        <p>
          <strong>What this means in practice:</strong> you can sign in from a new browser, a new device, or a new OAuth provider and your wallets, transactions, and tax history are all waiting for you — because your email address is what ties everything together.
        </p>`,
  },
  {
    id: "faq-password-signin-failed",
    q: "My password sign-in failed. What now?",
    a: `<p>
          The password form only works for an account created on the sign-up page with a password. If you usually sign in with Google, GitHub or an emailed link, your account may have no password at all, and the form will refuse any password you type. Sign in the way you normally do instead.
        </p>

        <p>
          The message is the same whether the address has no account, the account has no password, or the password is wrong. That is on purpose: it keeps anyone from finding out how a given address signs in.
        </p>

        <p>
          New to Almstins and want to use a password? <a href="/signup">Create an account</a>, then open the verification link we email you before you sign in.
        </p>`,
  },
  {
    id: "faq-research-page",
    q: "What is the Research page?",
    a: `<p>
          The Research page is a dedicated investigation tool for understanding your full transaction history across every exchange and wallet you have connected. Think of it as a command center — you can search, identify, and resolve questions about where your coins came from and where they went.
        </p>

        <p>
          <strong>The page has two panels:</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>
            <strong>Needs Attention (left).</strong> This panel automatically surfaces transactions that are unresolved — outgoing transfers with no matching deposit found anywhere in your history, and incoming deposits whose source is unknown. It also shows any transfer pairs that the matching engine has flagged for your review. Nothing here requires you to act immediately, but working through it gives you a cleaner, more complete picture of your holdings.
          </li>
          <li>
            <strong>Search Results (right).</strong> A flexible search panel lets you look up transactions by keyword, coin symbol, date range, or note. You can also click any row in the Needs Attention panel and the system pre-fills the search for you — so investigating a mystery deposit is one click away.
          </li>
        </ul>

        <p>
          <strong>Symbol chips</strong> run across the top of the search card. Clicking a coin instantly loads every transaction for that symbol — a fast way to audit a single asset across all your sources at once.
        </p>

        <p>
          <strong>Re-run Matching</strong> button at the top lets you trigger the transfer matching engine manually at any time. This is useful after importing new CSV files so any newly uploaded transactions are immediately checked against your existing history.
        </p>

        <p>
          <strong>Address lookup.</strong> Paste any blockchain address into the search field and the page will identify it — showing whether it belongs to one of your tracked wallets, a known exchange, or an address you have labeled yourself. If it is not yet in your account, you can add it as a tracked wallet and give it a label right there. You can also mark an address as belonging to a specific exchange, so that whenever it appears in future transactions it is immediately recognized rather than showing as unknown.
        </p>

        <p>
          The Research page does not change any of your raw transaction data — it only surfaces information and lets you label or confirm relationships between records.
        </p>`,
  },
  {
    id: "faq-transfer-matching",
    q: "How does transfer matching work?",
    a: `<p>
          When you move coins between two accounts you own — for example, withdrawing from Coinbase and depositing into Kraken — each platform records only its half of the move. Your CSV imports will show an outgoing transaction on one side and an incoming transaction on the other, with no obvious link between them.
        </p>

        <p>
          The transfer matching engine automatically finds these pairs and links them together, so your portfolio is not double-counted and your history tells a coherent story.
        </p>

        <p>
          <strong>How it scores a potential match:</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Transaction hash (100 pts) —</strong> if the withdrawal and deposit share the same on-chain hash, it is a certain match. No further signals are needed.</li>
          <li><strong>Known address (50 pts) —</strong> if the destination address of the withdrawal is already recorded as belonging to the receiving exchange, the engine awards strong credit.</li>
          <li><strong>Amount match (up to 40 pts) —</strong> the received amount is compared to the sent amount minus a reasonable network fee. Amounts within 1% of each other score the maximum. Amounts within 2% still score partial credit.</li>
          <li><strong>Timing (up to 30 pts) —</strong> the deposit must arrive after the withdrawal. Pairs within an hour score the maximum; pairs within 72 hours score partial credit. A deposit that arrives before the withdrawal is automatically disqualified.</li>
          <li><strong>Exact amount bonus (10 pts) —</strong> awarded when sent and received amounts are identical to the coin, common in same-network transfers with no fee.</li>
        </ul>

        <p>
          <strong>What happens with the score:</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>90 pts or above —</strong> the pair is matched automatically and silently. No action required.</li>
          <li><strong>60–89 pts —</strong> the pair is matched automatically but flagged so you can review it on the Research page.</li>
          <li><strong>35–59 pts —</strong> the pair appears as a suggestion in the Needs Attention panel. You can confirm or reject it with one click.</li>
          <li><strong>Below 35 pts —</strong> the pair is not recorded. Both transactions remain in the unresolved pool.</li>
        </ul>

        <p>
          <strong>Your raw data is never modified.</strong> Every CSV row you upload is stored exactly as imported and never changes. Matches are stored separately as annotations that link two transaction IDs together. If you reject a match or if the engine made a mistake, you can dismiss it and the original records are untouched.
        </p>

        <p>
          <strong>Address labels are built automatically.</strong> When a medium-confidence or higher match is made, the engine records the connection between the two accounts. Future imports from those same sources benefit immediately — the address is already known, so matches score higher and resolve faster.
        </p>

        <p>
          The engine runs automatically every time you import a new CSV, and you can also trigger it manually from the Research page using the Re-run Matching button.
        </p>`,
  },
  {
    id: "faq-cost-basis-history",
    q: "Why does cost basis only go back one year?",
    a: `<p>
          To show you what a transaction was worth in US dollars on the day it happened, Almstins looks up the historical price of that asset from CoinGecko — one of the most trusted price data sources in the industry. That lookup is what populates the dollar figures you see next to your transactions.
        </p>

        <p>
          <strong>The free tier has a 365-day limit.</strong> CoinGecko's public API only allows historical price queries going back one year. Ask for a price from two years ago on the free plan and the request is rejected. This is a deliberate restriction — CoinGecko charges for deeper access because maintaining years of clean, timestamped price data across thousands of assets is genuinely expensive.
        </p>

        <p>
          <strong>What this means in practice:</strong> if you imported transactions from 2021 or 2022, Almstins can still track the amounts and movements correctly — it just may not be able to attach a historical dollar value to those older rows automatically. Any exchange that included a USD value in its CSV export (Crypto.com and Coinbase both do) will already have the correct figure stored regardless of age.
        </p>

        <p>
          <strong>How to unlock full history:</strong> upgrading to a CoinGecko Pro API key removes the 365-day restriction entirely and lets Almstins price every transaction back to the beginning of each asset's trading history. If you manage a large portfolio with significant pre-2024 activity, this is the recommended path. Contact your account administrator or add <code>COINGECKO_API_KEY</code> to your environment to enable it.
        </p>

        <p>
          <strong>What about the Needs Attention list?</strong> For deposits that are older than 2024 and came from exchanges that have since left the US market — such as Binance.US or Bittrex — there may be no matching counterpart transaction available at all. For those cases, Almstins lets you label the transaction manually to explain its origin. Once labeled, it is removed from the Needs Attention list automatically. The 2024 boundary is intentional: it covers the period when most regulatory-driven exchange departures occurred, while keeping recent unexplained deposits visible so nothing slips through unnoticed.
        </p>`,
  },
  {
    id: "faq-annotate",
    q: "How do I label a disposal — gift, sale, or lost coin?",
    a: `<p>
          Not every outgoing transaction is a sale. Crypto can leave your wallet as a gift, a charitable donation, a trade, or a loss — and each of those is treated differently for tax purposes. Almstins lets you label any transaction with its disposal type so your records are accurate and your tax preparer has everything they need.
        </p>

        <p><strong>How to annotate a transaction:</strong></p>
        <ol style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>Go to the <strong>Research</strong> page.</li>
          <li>Find the transaction in the <strong>Needs Attention</strong> panel or search for it in the right panel.</li>
          <li>Click the <strong>📝 Add note</strong> button at the bottom of the transaction card.</li>
          <li>Choose a disposal type from the dropdown and optionally add a free-text note.</li>
          <li>Click <strong>Save</strong>.</li>
        </ol>

        <p>The note and category are written directly onto the transaction record, so they follow the transaction everywhere it appears — Bookkeeping, Research, and any future exports.</p>

        <p><strong>Available disposal types:</strong></p>
        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Sell</strong> — a straightforward sale for fiat or stablecoin. Capital gain or loss applies.</li>
          <li><strong>Trade (crypto → crypto)</strong> — exchanging one cryptocurrency for another. Also a taxable disposal in the US — the gain or loss is calculated at the time of the trade.</li>
          <li><strong>Gift out</strong> — crypto sent to another person as a gift. Not a taxable event for the sender at the time of the gift, but the recipient inherits your cost basis. Gifts above the annual exclusion limit ($18,000 in 2024) may require a gift tax return.</li>
          <li><strong>Gift in</strong> — crypto received as a gift. Not taxable income. Your cost basis is the donor's original cost basis.</li>
          <li><strong>Lost / stolen</strong> — coins that are permanently inaccessible. Whether this is deductible as a loss depends on your jurisdiction and when it occurred. Consult a tax professional.</li>
          <li><strong>Donation</strong> — crypto sent to a registered charity. If held for more than one year, you may deduct the fair market value at the time of donation without recognizing a capital gain. If held for less than one year, the deduction is limited to your cost basis.</li>
          <li><strong>Other / explained</strong> — for anything that doesn't fit the above categories. Use the free-text note to describe it.</li>
        </ul>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>⚠️ This is not tax advice.</strong> Almstins helps you organize and label your transaction history — it does not file returns or provide legal or tax guidance. Tax treatment of crypto varies by jurisdiction and individual circumstances. Always consult a qualified tax professional before making decisions based on this data.
        </p>`,
  },
  {
    id: "faq-custodial-address",
    q: "If an exchange sends crypto from an address, does that address belong to me?",
    a: `<p>
          Not necessarily. When an exchange like Venmo, Coinbase, or Kraken sends you crypto, the transaction originates from <em>their</em> wallet — not yours. Exchanges pool funds across thousands of users into shared hot wallets. The address in the "From" field belongs to the exchange's infrastructure, not to your personal account.
        </p>

        <p>
          There are two fundamentally different ways to hold crypto:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Custodial (exchange accounts)</strong> — the exchange holds your private keys. You have a balance in their system and they move funds on your behalf. The on-chain addresses belong to them. Venmo, Coinbase, Kraken, and Gemini all work this way.</li>
          <li><strong>Self-custody (your own wallet)</strong> — you hold the private keys. The address is yours and yours alone. No one else can send from it. MetaMask, hardware wallets (Ledger, Trezor), and similar tools work this way.</li>
        </ul>

        <p>
          This matters when using the Research page's address lookup. If you paste an address from an exchange transaction, you will see <em>that exchange's</em> activity — all transfers in and out of their shared pool — not just your personal history. To track your own funds accurately, use the addresses from wallets you personally control.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Tip:</strong> If you received crypto through Venmo and then sold it, your transaction is recorded in Venmo's internal ledger. The on-chain address is just their backend — tracking it won't show your personal balance.
        </p>`,
  },
  {
    id: "faq-address-labels",
    q: "How does the Address Book work?",
    a: `<p>
          When money moves on a blockchain, it moves between addresses — long strings of letters and numbers like <code style="font-size: 0.82em; background: rgba(255,255,255,0.08); padding: 0.1rem 0.35rem; border-radius: 4px;">0x794a61…</code>. By themselves those addresses mean nothing. The Address Book is how you turn them into names like <strong>"Aave V3 Pool · Ethereum"</strong> or <strong>"Crypto.com Deposit"</strong> — so that everywhere an address appears in your history, you see a name instead.
        </p>

        <p>
          The Address Book is the <strong>Addresses</strong> page. It holds your own wallets and everyone you deal with: people, exchanges, apps and bridges. Naming an address there does not add it to your Vault.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">How the page is arranged</h2>

        <p>
          Every address in your history is listed, the ones you use most first in each section. From the top:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Your wallets:</strong> your own wallets, each with its name, its short address, when it was last used and three buttons: <strong>Copy</strong>, <strong>QR</strong> and <strong>Details</strong>. On a phone they come first, so you can copy an address or show its QR code right away. <strong>Add a wallet</strong> is at the top; paste the address there, or press the camera button to scan its QR code.</li>
          <li><strong>Exchanges and imported accounts:</strong> beside your wallets on a computer, below them on a phone. Any address that belongs to an exchange sits under its name in a red border, because coins sent there are in the exchange's hands. An address that only ever paid you says <em>Never send here</em>. Exchanges change deposit addresses, so get the current one from the exchange before you send. Each exchange shows the address used most recently; <em>Show more</em> opens the rest, with any address Almstins asks you to confirm.</li>
          <li><strong>People and wallets you've named:</strong> everyone else you gave a name to, with Copy and QR. Each card shows how many transfers you have with the address, and which of your own wallets and named addresses it deals with.</li>
          <li><strong>Not named yet</strong> (closed until you open it): addresses you sent to or were paid from and never saved. Press <strong>Add a name</strong> on the ones you know, and they move up to the named ones.</li>
          <li><strong>Apps and contracts</strong> (closed until you open it): not for sending coins to directly. Use the app itself.</li>
          <li><strong>Danger zone:</strong> always last on the page, in a red border. Addresses made to look like ones you saved or sent money to, addresses you quarantined, and addresses you marked Do not send. A look-alike is shown in full, with the characters it copied from the real address in red. Nothing here has Copy or a QR code.</li>
        </ul>

        <p>
          <strong>Details</strong>, or a click on a wallet's name, opens everything about that wallet: whose account it is, any security warning, how far its history has been read, its approvals or its other addresses, its quarantine, and the buttons to rename or delete it. A wallet with a red security warning has only the Details button, so you read the warning before you copy the address.
        </p>

        <p>
          For any other address, click its name, the address or <strong>QR</strong> to open its window. The QR code, the full address and <strong>Copy</strong> are at the top; below them you can change its name and notes, mark it Do not send, move it to quarantine or remove it. Addresses that belong to an exchange, apps and contracts, and everything in the Danger zone have no QR code.
        </p>

        <p>
          Addresses on other pages lead here too. Click one in your Transactions, in the details of a transaction on the Bookkeeping page or in a Research address lookup, and its window opens, where you can give it a name. In Bookkeeping, the small arrow beside an address still goes to the block explorer. An address in the Danger zone opens there, with the warning and no QR code.
        </p>

        <p>
          Almstins finds an exchange's address when your wallet and the exchange's file both list the same transaction. When only the coin, the amount and the time agree, it asks <em>Is this your Coinbase address?</em> and saves nothing until you say yes. All of it comes from your own records. Almstins never works out who is behind an address; the names are the ones you give. If your history has more than 20,000 rows, saved addresses are listed without dates, counts and connections, and the page says so.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Sync addresses now</h2>

        <p>
          The button at the top of the page reads your wallets' new transactions right away instead of waiting for the daily update, then loads the page again with the result. It can take up to a minute.
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Up to date. No new look-alikes:</strong> every wallet was read, and nothing in the history looks like an address you saved or sent money to, apart from any look-alikes the page already showed you.</li>
          <li><strong>1 new look-alike found:</strong> the link beside it takes you to the Danger zone, where the address is shown in full.</li>
          <li><strong>Anything else:</strong> it says what is missing, such as a wallet that couldn't be read, one it had no time to finish, or a network it doesn't read. Press the button again to go on with wallets that aren't finished.</li>
        </ul>

        <p>
          It can only find what is already in your history: a look-alike that arrives after you press it shows up at the next update. It does not read Sui or Rootstock wallets, or transactions on Arbitrum. If your history has more than 20,000 rows, it can't check for look-alikes, and it says so.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">How an address gets a name</h2>

        <p>There are four ways an address ends up labeled:</p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Pre-seeded contracts</strong> — well-known DeFi protocol addresses (Aave V3 on Ethereum, Polygon, and Avalanche) come pre-labeled. You do not need to add these yourself.</li>
          <li><strong>From your history</strong> — press <strong>Add a name</strong> on an address under <em>Not named yet</em>.</li>
          <li><strong>Manual entry</strong> — press <strong>Add an address</strong>, type or paste an address, give it a name, pick a category (Exchange, DeFi Protocol, Personal Wallet, Bridge, etc.) and optionally a chain. Hit Save.</li>
          <li><strong>📷 Scan Screenshot</strong> — some exchanges (like Crypto.com) don't let you copy wallet addresses. Take a screenshot of the address on your phone or desktop, upload it with the Scan Screenshot button, and Claude Vision reads the address out of the image and pre-fills the form for you automatically.</li>
        </ul>

        <p>Almstins may also label an address automatically when it matches a transfer between your own accounts.</p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">How it connects to mystery transactions</h2>

        <p>
          Every transaction in your history has a <strong>from address</strong> and a <strong>to address</strong>. When one of those addresses is in your Address Book, Almstins shows the name instead of raw hex — in the transaction drawer, in the Needs Attention panel, and anywhere addresses appear in your history.
        </p>

        <p>
          This is especially useful for <strong>Needs Attention</strong> items — transactions that couldn't be automatically classified. If the counterparty address is labeled "Aave V3 Pool · Polygon," you immediately know this was a DeFi deposit or withdrawal rather than a mysterious unknown transfer. That context helps you decide the right classification quickly.
        </p>

        <p style="background: rgba(167,139,250,0.08); border: 1px solid rgba(167,139,250,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 0.5rem;">
          <strong>Tip:</strong> The more addresses you label, the fewer mystery transactions you will have. Start with your exchange deposit addresses — those are the most common source of unresolved transfers.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Warnings for possible address poisoning</h2>

        <p>
          Address poisoning is a trick: someone sends you a tiny amount from an address that starts and ends like one you really use, hoping you copy it from your history next time. In the transaction drawer and on the Transactions page, Almstins marks two patterns:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Amber:</strong> an address that has only ever sent you tiny amounts (under $1, a zero-value transfer, a spam token, or a token with no price) and that you have never paid. A payment counts only when the coin is the real one or your own wallet sent the transaction: anyone can make a token called "USDC" and have it write a payment from you into your history, and that line does not clear the warning. Well-known token contracts and the protocols Almstins labels (such as the Aave pool) are not counted, since scam airdrops fake them as the sender.</li>
          <li><strong>Red:</strong> an address whose first 4 and last 4 characters match an address you saved in your Address Book, or one you have sent money to, but which is a different address. If it has also only ever sent you tiny amounts, the drawer does not offer to add it to your book.</li>
        </ul>

        <p>
          When you save a new address that starts and ends like one already in your Address Book, Almstins asks <em>Did you mean …?</em> first and shows the two addresses one above the other, with the different characters highlighted. You can still save it.
        </p>

        <p>
          In Almstins Agentics, an agent that asks about an address that is not on its list, but looks like one on your agents' lists, is answered flagged, and you get an email about it.
        </p>

        <p>
          When you are signed in, the free checker also warns if the address you check looks like one in your Address Book. The comparison happens in your browser; the check itself still sends only the address, never who you are.
        </p>

        <p>
          Flagged addresses are also kept apart from your Address Book, in <strong>Quarantine</strong>. Each wallet's <strong>Details</strong> window on the Addresses page has a quiet <strong>Quarantine</strong> button: it stays grey when nothing is there, and shows a red number only when an address looks like one you saved or sent money to. It opens that wallet's list, look-alikes first, with the characters they copied in red, the reason and the date each address first appeared, and a link to the list for all your wallets. To release one into your Address Book, use <strong>Release to address book</strong>: you will be asked if you are sure, shown the differences, and asked to give it a name, and the entry is marked as released from quarantine. You can also quarantine an address yourself with <strong>To quarantine</strong>, in its window in the Address Book, on the Transactions page or in a transaction's details on the Bookkeeping page. A small window asks why: pick a reason, add a note, or skip both. Your answer stays in your account. Those addresses are marked with ☠ wherever they appear in your history, and Quarantine shows your reason, your note, the date and the name the address had in your Address Book. If you release one, that name is filled in for you, and its notes and any <em>Do not send</em> mark come back with it. Your own wallets can't be quarantined. On the Bookkeeping page, Needs Attention sets aside anything that sent nothing, or less than $1, to a quarantined address, behind a <em>Show</em> line where each one is still marked; a real payment to a quarantined address is always listed.
        </p>

        <p>
          When a new look-alike turns up in a wallet's history, you get an email. It says which of your contacts the address imitates, in which wallet and when it arrived, and it says first if you have sent money to it. The address itself is never in the email, so nobody can copy it from there; you see it in the Danger zone. Wallets are read about once a day, so it can take that long; <strong>Sync addresses now</strong> on the Addresses page looks right away. Each look-alike gets one email, and the ones already in your history when a wallet is added get none. You can turn these emails off on the <a href="/dashboard/alerts">Alerts page</a>. Every change of that switch is listed there with the sign-in that made it, and emailed to you. In Almstins Agentics the email has its own switch, with the report emails.
        </p>

        <p>
          These are warnings, not verdicts: an ordinary airdrop can look the same, and nothing is hidden, blocked or deleted. Addresses are compared with the ones you saved yourself and the ones you really sent money to, and an address you saved is never flagged. The safest habit is to copy an address from your Address Book, not from your history.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Marking an address Do not send</h2>

        <p>
          If an address should never get your money, such as an exchange's payout wallet that sent you coins but is not your account, tick <strong>Do not send here</strong> when you save it, or open it and press <strong>Mark do not send</strong>. It moves to the Danger zone with a Do not send pill, its window opens with a red banner and shows no QR code, and when you are signed in the Wallet &amp; Site Checker shows a red reminder if you check that exact address. The category stays as you set it, so an exchange stays an exchange. <strong>Remove mark</strong> takes it off.
        </p>

        <p>
          The mark is a reminder to you, nothing more. Almstins never sends money, so it can't stop a send from your wallet or exchange: check the address there before you send.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Your labels stay private</h2>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>A label you save stays in your account only. Other users never see it, and it is never combined with anyone else's labels.</li>
          <li>The names Almstins shows for well-known contracts and exchanges come from its own list, not from other users' labels.</li>
        </ul>`,
  },
  {
    id: "faq-find-my-addresses",
    q: "My Bitcoin wallet uses many addresses. How do I find the rest of them?",
    a: `<p>
          Most Bitcoin and Litecoin wallets (Exodus, hardware wallets, most phone wallets) make a new address for every receipt and for the change of every payment. If you added only the address you first shared, Almstins sees that address alone: the change from a payment reads as money that left, and when a change address spends later, that reads as money from nowhere. That is where an orphaned receipt in Needs Attention, or a holding with no acquisition history in the Dataset Health Check, usually comes from.
        </p>

        <p>
          <strong>Finding them:</strong> on the Addresses page, open a wallet's <strong>Details</strong>. Each Bitcoin or Litecoin wallet has an <strong>Other addresses</strong> section. Press <strong>Find my other addresses</strong>. Almstins reads the transactions that wallet signed from the public explorer, by address, with no wallet connection, and applies two rules:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Spent together (sure)</strong>: when your wallet was one input of a transaction, the same keys signed every input, so the other input addresses are yours too. A CoinJoin, which mixes strangers on purpose, is skipped.</li>
          <li><strong>Looks like change (probable)</strong>: an output of a payment you made that goes to a brand-new address of the same type as your inputs, and is not the round amount, is probably your change.</li>
        </ul>

        <p>
          Each address found is read the same way, up to four steps out, 60 addresses and 150 explorer calls per search; a long history may take Keep looking. The list shows each address with the rule and the transaction that found it, so you can check it on an explorer. <strong>Nothing is added until you press Add as my wallet.</strong> An added address becomes a tin on the Vault, with its own history, and transfer matching and Needs Attention pick it up. Not mine keeps a suggestion from coming back.
        </p>

        <p>
          <strong>The tin limit holds.</strong> Searching is free on every plan. Adding goes through the same limit as the Vault's Add Asset box: at your plan's limit the address is not added, a popup says so, and the Vault keeps a reminder until you add it after an upgrade, dismiss it, or close the reminder.
        </p>

        <p>
          <strong>What it cannot find:</strong> a receiving address that has never spent and never received change. Add those by hand. An address labeled as an exchange stops the search. The search only ever reads transactions your own wallets signed, and only tells you.
        </p>`,
  },
  {
    id: "faq-recognized-tokens",
    q: "Which tokens are automatically priced and recognized?",
    a: `<p>
          Almstins maintains a list of known, verified tokens. Tokens on this list get a live price, show up correctly in your Vault and Bookkeeping pages, and are never flagged as potential spam — regardless of which wallet they appear in.
        </p>

        <p><strong>Currently recognized tokens:</strong></p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem; columns: 2;">
          <li><strong>BTC</strong> — Bitcoin</li>
          <li><strong>ETH</strong> — Ethereum</li>
          <li><strong>WETH</strong> — Wrapped Ether</li>
          <li><strong>WBTC</strong> — Wrapped Bitcoin</li>
          <li><strong>USDC</strong> — USD Coin</li>
          <li><strong>USDT</strong> — Tether</li>
          <li><strong>SOL</strong> — Solana</li>
          <li><strong>BNB</strong> — BNB</li>
          <li><strong>XRP</strong> — XRP</li>
          <li><strong>ADA</strong> — Cardano</li>
          <li><strong>LINK</strong> — Chainlink</li>
          <li><strong>XLM</strong> — Stellar</li>
          <li><strong>ZEC</strong> — Zcash</li>
          <li><strong>SUI</strong> — Sui</li>
          <li><strong>AVAX</strong> — Avalanche</li>
          <li><strong>WAVAX</strong> — Wrapped AVAX</li>
          <li><strong>SAVAX</strong> — Staked AVAX</li>
          <li><strong>POL / MATIC</strong> — Polygon</li>
          <li><strong>AAVE</strong> — Aave</li>
          <li><strong>ARB</strong> — Arbitrum</li>
          <li><strong>STETH</strong> — Lido Staked ETH</li>
          <li><strong>WSTETH</strong> — Wrapped stETH</li>
          <li><strong>QUICK</strong> — QuickSwap</li>
        </ul>

        <p>
          Wrapped and bridged variants (WETH, WBTC, WAVAX, etc.) are automatically mapped to their underlying asset for pricing — so your wrapped tokens show the correct market value without any manual setup.
        </p>

        <p style="background: rgba(167,139,250,0.08); border: 1px solid rgba(167,139,250,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 0.5rem;">
          <strong>Don't see your token?</strong> Any token not on this list will show as unpriced in your Vault. This is intentional — unverified contracts are a common vector for spam airdrops. If you hold a legitimate token that's missing, use the <em>Flag for Support</em> option and it will be reviewed for addition.
        </p>`,
  },
  {
    id: "faq-wallet-total-aave",
    q: "Why does my wallet app show a different total than the Vault?",
    a: `<p>
          Often it's money in Aave. When you deposit a coin in Aave, your wallet holds a receipt token for it, and many wallet apps count that token as if it were the coin. If you also borrowed against the deposit, the app may not subtract the loan, so its total looks higher than what you'd keep after paying the loan back.
        </p>

        <p>
          The Vault keeps the two apart. The wallet tin counts the coins the address holds directly. The tin next to it shows your Aave deposits, your loan and your health factor. For a wallet with money in Aave, a line above both adds them up: the coins in the wallet, plus the Aave deposits, minus the Aave loan.
        </p>

        <p>
          If an Aave amount has no price, the line says the total is incomplete. The total covers one wallet; the Portfolio tile adds up all of them.
        </p>`,
  },
  {
    id: "faq-health-alerts",
    q: "How do Aave health factor alerts work?",
    a: `<p>
          If you have an active Aave loan, your <strong>health factor</strong> is the single most important number to watch. It measures how safely your collateral covers your debt. When it drops too close to 1.0, Aave can liquidate your collateral to repay the loan — which usually happens at a bad price for you.
        </p>

        <p>
          Almstins checks your health factor every 15 minutes, every minute once it is within 0.2 of the threshold you set, and every 30 minutes while it sits at 2.0 or higher. It emails you when it crosses that threshold, at most once every 4 hours per wallet. You choose:
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Direction</strong> — alert when the health factor falls <em>below</em> your threshold (most common) or rises <em>above</em> it.</li>
          <li><strong>Threshold</strong> — the number that triggers the alert. A value of 1.5 is a reasonable early-warning level; many people set a second alert at 1.2 as a final warning.</li>
        </ul>

        <p>
          To set an alert, open any Aave DeFi position on your Vault page and click the <strong>🔔 Set Alert</strong> pill next to your health factor. Once active, the pill turns yellow and shows your current setting — for example, <strong>🔔 HF &lt; 1.5</strong>.
        </p>

        <p>
          Alerts are sent to your <strong>alert email</strong>, which can be different from your account login email. You can set or change it in the <strong>Account</strong> menu at the top of any page. If no alert email is set, the pill will prompt you to add one before the alert can fire.
        </p>

        <p style="background: rgba(251,191,36,0.08); border: 1px solid rgba(251,191,36,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Rate limit:</strong> To avoid inbox noise, alerts are sent at most once every 4 hours per wallet, even if your health factor stays below the threshold the entire time. Once the situation is resolved and the health factor recovers, the clock resets.
        </p>`,
  },
  {
    id: "faq-reconciliation-delta",
    q: "Why does my monthly reconciliation show a delta even when nothing went wrong?",
    a: `<p>
          The monthly checkbook works in <strong>dollar amounts</strong> — opening balance, inflows, outflows, and closing balance are all in USD. That means even a perfectly clean month with zero missing transactions will show a delta, because the dollar value of your coins changes with the market every single day.
        </p>

        <p>
          <strong>Example:</strong> You open January with $10,000 in Bitcoin. You buy nothing, sell nothing, and move nothing. But Bitcoin rises 20% during the month. Your closing balance is $12,000. The checkbook formula says:
        </p>

        <blockquote style="background: rgba(255,255,255,0.05); border-left: 3px solid #e8a020; padding: 0.75rem 1rem; margin: 0.75rem 0; border-radius: 0 8px 8px 0;">
          Expected closing = $10,000 + $0 − $0 = $10,000<br />
          Actual closing = $12,000<br />
          Delta = +$2,000
        </blockquote>

        <p>
          That $2,000 delta is not a problem. It is unrealized appreciation — exactly what you want to see. The dollar-based checkbook cannot distinguish between "coins appeared from nowhere" and "coins you already had became more valuable."
        </p>

        <p>
          <strong>The right way to check for missing data is to count coins, not dollars.</strong>
        </p>

        <p>
          If you held 0.10 BTC at the start of the month, bought nothing, sold nothing, and still hold 0.10 BTC at the end — the books balance perfectly regardless of price. A coin-quantity reconciliation is immune to market movements because price does not affect how many coins you own.
        </p>

        <p>
          <strong>How to use this in practice:</strong>
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li>A <strong>dollar delta</strong> on a quiet month is almost always price appreciation or depreciation. Normal.</li>
          <li>A <strong>coin-count discrepancy</strong> — where your expected quantity and actual quantity don't match — always means something is missing: a transaction wasn't imported, a transfer lost one side, or an exchange isn't connected yet.</li>
          <li>The <strong>Reconciliation view</strong> on the Bookkeeping page works in coin quantities for exactly this reason. Use it to find data gaps. Use the monthly checkbook to see cash-flow trends over time.</li>
          <li>If your dollar delta is large and <em>negative</em> in a month where prices were flat or up, that is worth investigating — it suggests coins left your portfolio without a matching transaction record.</li>
        </ul>

        <p>
          The monthly checkbook also separately tracks <strong>unmatched transfer halves</strong> — transactions classified as transfers that have no matching counterpart in your data. Those are flagged with a warning and broken out by asset so you can trace exactly which transaction disappeared.
        </p>`,
  },
  {
    id: "faq-wallet-error",
    q: "A wallet tin is showing an error and a ref code — what does that mean?",
    a: `<p>
          The app couldn't retrieve balance data for this wallet — usually a temporary network or service issue. We can't confirm your current balance until the connection is restored. Use Try again, or check a block explorer directly for real-time confirmation.
        </p>

        <p>
          <strong>What the ref code is:</strong><br />
          The short code you see (for example <code style="font-size: 0.85em; background: rgba(255,255,255,0.08); padding: 0.1rem 0.4rem; border-radius: 4px;">FA5B-1K2M9</code>) is a unique incident ID generated the moment the error occurred. It encodes which wallet failed and when, so that if you contact support, we can find the exact failure in the logs without needing to ask you a dozen questions.
        </p>

        <p>
          <strong>What to do first — try again:</strong><br />
          Click the <strong>Try again</strong> button directly in the tin. Most errors are transient (the upstream API was briefly unreachable) and resolve on the next attempt. If the balance loads successfully, you're done.
        </p>

        <p>
          <strong>If the error keeps coming back:</strong><br />
          An alert has already been sent automatically — you don't need to report it manually. If you want to follow up, email <a href="mailto:hello@almstins.com">hello@almstins.com</a> and include the ref code. That code is the fastest way to trace exactly what failed.
        </p>

        <p style="background: rgba(239,68,68,0.08); border: 1px solid rgba(239,68,68,0.2); border-radius: 10px; padding: 0.9rem 1rem; margin-top: 1rem;">
          <strong>Note:</strong> The ref code is click-to-select — tap or click it once to highlight the whole code, then copy it before reaching out.
        </p>`,
  },
  {
    id: "faq-standing-approvals",
    q: "What are standing approvals, and how do I check them?",
    a: `<p>
          An approval is permission you gave a contract to move your tokens or NFTs, usually the first time you used a site: a swap, a marketplace listing, a lending app. Most approvals have no end date. They keep working after you stop using the site, and if that contract is hacked later, the attacker can use your approval to take what it covers with no new signature from you.
        </p>

        <p>
          <strong>Checking:</strong> on the Addresses page, open a wallet's <strong>Details</strong>. Each Ethereum, Polygon, Avalanche or Arbitrum wallet has an <strong>Approvals</strong> section. Press <strong>Check approvals</strong>. Almstins reads the approvals written to the chain for that address, then asks each token contract whether the approval still stands. There is no wallet connection and nothing to sign. A busy wallet can take a while; the list fills in as each network finishes.
        </p>

        <ul style="line-height: 1.9; margin: 0.75rem 0 0.75rem 1.25rem;">
          <li><strong>Revoke first</strong>: an unlimited amount or a whole NFT collection, a contract with no transactions in 12 months or more, or a contract the wallet checker's sources flag.</li>
          <li><strong>Still a risk</strong>: none of those flags applies. Each one still lets the contract take what it covers until you cancel it.</li>
          <li><strong>Couldn't check</strong>: an approval Almstins found but couldn't read the current state of. Look it up on revoke.cash.</li>
        </ul>

        <p>No approval is ever shown as safe.</p>

        <p>
          <strong>Canceling:</strong> each approval links to revoke.cash for that wallet on that network, and to the explorer's Token Approval Checker. Canceling needs a signature in your own wallet there and a small network fee. Almstins never asks you to sign anything.
        </p>

        <p>
          <strong>What no tool can see:</strong> a permit, Permit2 signature or NFT listing you signed that nobody has used yet. It isn't on the chain until it's used, so neither Almstins nor revoke.cash can list it. The list is as of the time shown at the top; the <strong>How it works</strong> tab has the details.
        </p>`,
  },
  {
    id: "faq-delegation",
    q: "What is a delegation (EIP-7702), and how do I check for one?",
    a: `<p>
          A delegation makes a wallet run a contract's code. Since Ethereum's 2025 upgrade, a wallet can sign one authorization that points its address at a contract; from then on, a call or payment to the wallet runs that contract's code. Wallet apps use it to turn an ordinary wallet into a smart account. Drainers use it too: a wallet delegated to a sweeper contract loses whatever arrives. An approval covers one token, while a delegation reaches everything the wallet holds on that network.
        </p>

        <p>
          <strong>On your own wallets:</strong> the <strong>Approvals</strong> section on each Ethereum, Polygon, Avalanche or Arbitrum wallet reads it in the same check. A delegation it finds is listed above the approvals, with the contract it points to. It goes under <strong>Revoke first</strong> when the wallet checker's sources flag that contract, and it is shown as a risk either way. No delegation is ever shown as safe.
        </p>

        <p>
          <strong>On any address:</strong> the Wallet &amp; Site Checker shows a notice when the address you check has a delegation. The notice names the contract and says whether the checker's sources flag it, and the Activity tab lists the networks that were read. It is a fact about the address, not part of the result.
        </p>

        <p>
          <strong>Clearing one:</strong> use the wallet app that set it up and switch the account back to a standard account. That takes a signature in your own wallet; Almstins never asks you to sign anything. If you didn't set it up, treat the wallet's key as exposed. Clearing the delegation won't fix that, so move what you can to a new wallet you created and stop using the old one.
        </p>

        <p>
          <strong>What no tool can see:</strong> an authorization you signed that nobody has submitted yet. It isn't on the chain until it's used. A delegation is set per network, and Almstins reads Ethereum, Polygon, Arbitrum and Avalanche. When a network can't be read, the page says so and never shows it as "none".
        </p>`,
  },
  {
    id: "faq-wallet-warnings",
    q: "Why does one of my wallets say not to send coins to it yet?",
    a: `<p>
          Because Almstins found a security risk on that wallet, and coins you send there could be lost. The warning says what the risk is and what to do. On the Addresses page the wallet has a red border, and its <strong>Details</strong> window opens with the warning, above the address. Signed in, you also see it in the Wallet &amp; Site Checker when you check one of your own wallets. If the wallet holds coins now, the warning is at the top of your Vault too, with the amount, until the risk is gone.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Red: fix this first</h2>

        <p>
          <strong>The wallet runs a flagged contract's code.</strong> Coins you send there could be taken as they arrive. Clear the delegation in your own wallet app first, or use another wallet. <strong>A flagged contract has an approval.</strong> It can still take the tokens you approved. Cancel it on revoke.cash. <strong>You told us an old Bitcoin or Litecoin wallet was made on a website or in a browser.</strong> Some of that software made keys that can be guessed. Make a new wallet and move the coins there.
        </p>

        <p>
          While a wallet has a red warning, its card has only a <strong>Details</strong> button. The QR code and Copy stay hidden until you open the address from there and press <strong>Show it anyway</strong>.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">Amber: fix this when it suits you</h2>

        <p>
          Approvals listed under <strong>Revoke first</strong> whose contract nobody has flagged, and Bitcoin or Litecoin addresses whose public key is already on the chain while coins are still there. A public key shows once you have spent from an address, and from the start on addresses beginning with bc1p or ltc1p. No public method can use it to take coins. If one is ever found, addresses like these would be exposed first. Amber never hides the QR code: when you press <strong>QR</strong>, the code comes first and the warning is below it, with its list closed until you press <strong>Show the list</strong>. The amber pill on the wallet's card says which it is, such as <strong>3 approvals to cancel</strong> or <strong>Public key visible</strong>. Hold the pointer over it to see who holds each approval, or open <strong>Details</strong> for the full list: the contract's public name (or its address when it has none), what it can take and on which network, why it should be canceled first, and when it was given. The name is the contract's, never a person's.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">The question about old wallets</h2>

        <p>
          If a Bitcoin or Litecoin wallet was first used before 2016, Almstins asks whether it was made on a website or in a browser. The address doesn't show how it was made, so only you can say. Until you answer, the wallet says nobody has checked this. You can change your answer later.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">How often it checks</h2>

        <p>
          On Ethereum, Polygon, Arbitrum and Avalanche, Almstins looks for a delegation about once a day and reads your approvals about once a week. If you haven't used Almstins for 30 days, both are weekly. <strong>Check approvals</strong> still checks right away. Bitcoin and Litecoin warnings come from the balance and history Almstins already reads. Solana, Sui, Tron and XPR Network have no check like this, and the wallet says so. If a network doesn't answer, the wallet says which one, and an earlier warning stays until a full check clears it.
        </p>

        <h2 style="font-size: 1rem; margin: 1.25rem 0 0.5rem;">The email</h2>

        <p>
          You get one email for each flagged contract on a wallet that holds coins. Your own answer about an old wallet sends none. Turn the emails off on the <strong>Alerts</strong> page, under <em>Wallet security warnings</em>. The warnings on the pages stay.
        </p>

        <p>
          No warning is not an all-clear: these checks look for a few known risks. Almstins only reads public data and what you tell it. It can't stop a transfer, and it never asks for your keys, your recovery words or a signature.
        </p>`,
  },
  {
    id: "faq-bitcoin-address-format",
    q: "Does Almstins catch a mistyped Bitcoin address?",
    a: `<p>
          Bitcoin and Litecoin addresses that start with bc1 or ltc1 carry a checksum, so almost any typo makes the address fail it. Wherever you enter one of these addresses, Almstins reads its checksum, its version and its length.
        </p>

        <p>
          <strong>In the Wallet &amp; Site Checker and on Scan before you pay:</strong> a red warning appears above the result when the address has a typo, when it isn't a valid address even though it starts like one, or when its format lets anyone take coins sent to it without a key. That last case is a bc1p address whose data is not the 32 bytes Taproot needs; Bitcoin's rules leave such an output open to anyone. A version Bitcoin doesn't use yet gets an amber notice instead. The warning comes from the address alone and doesn't change the scam score.
        </p>

        <p>
          <strong>In Verify:</strong> a business can't register an address with any of those three problems, and the form shows the warning while you paste. The dashboard's "Verify a sign" check shows the same warning when you scan or paste an address from one of your own signs. A payment agent that calls the check API gets the result in an <code>addressFormat</code> field.
        </p>

        <p>
          <strong>Adding a wallet:</strong> the same three are refused, and so is a version Bitcoin doesn't use yet, since no wallet makes those addresses today.
        </p>

        <p>
          A valid address that belongs to someone else still passes: the checksum shows the address is well formed, not that it's the right one. Compare it with the source before you send. Addresses that start with 1 or 3 have their own checksum, which Almstins already checked.
        </p>`,
  },
  {
    id: "faq-agent-list-changes",
    q: "How do I change an address my AI agent is allowed to pay, and what is recorded?",
    a: `<p>
          In Almstins Agentics, open the agent's page, find the address in its list and press <strong>Change address</strong>. Paste the new address, say how you confirmed it and write a short reason. The old address comes off the list and the new one goes on in one step. The network and the label stay, and the change doesn't use another place on your plan. We check the new address the same way as one you add. If a check flags it, the change still goes through and the new address is marked flagged, so a person can look at it before anything is sent there.
        </p>

        <p>
          <strong>Confirm it first.</strong> A message saying "we have a new wallet" is a common way to steal a payment. Call a number you already had, or ask in person. Don't use the contact details in the message. If you haven't confirmed it, choose <strong>Not confirmed</strong> and the record will say so.
        </p>

        <p>
          <strong>What is recorded.</strong> The agent's ledger gets a line with both addresses, the time in UTC, the email of the sign-in that made the change, how the new address was confirmed, the reason and what our checks said. Adding and removing an address get a line too, and so does an address our checks flag. Nobody can edit or remove a line while the account exists, so leave private details out of the reason. If you make a mistake, correct it with another change.
        </p>

        <p>
          <strong>What it doesn't show.</strong> A line names the sign-in, not the person who used it, and it isn't proof that the change was right. Addresses added or removed before this record began, in December 2026, show their dates only. These lines are on the agent's page and are not in the signed file, the CSV or the reports yet.
        </p>`,
  },
  {
    id: "faq-tron-checks",
    q: "What do your checks look at on a Tron address, and can my AI agent pay one?",
    a: `<p>
          <strong>In the Wallet &amp; Site Checker</strong>, a Tron address is checked against the sanctions list and against Tether's own list of frozen addresses. Tether is the company behind USDT. If it has frozen an address, USDT there can't move, and that would include any USDT you send. Tether's contract doesn't say why it froze one.
        </p>

        <p>
          <strong>In Almstins Agentics</strong>, a Tron address can go on an agent's approved list. It gets those two checks and a look in Almstins Verify for a website that vouches for it. If one of the three can't run, the result is <strong>Limited</strong>. If all three ran and found nothing, it reads <strong>Pass, fewer checks</strong>, because no scam service we use screens Tron. Your agent's lookup says the same.
        </p>

        <p>
          <strong>What this misses.</strong> Tether's list only has addresses it has already acted on. A brand-new scam address won't be there, and we won't catch it unless it looks like an address on your agents' lists. Confirm the address with the person you are paying, through a contact you already had.
        </p>

        <p>
          <strong>Copy it exactly.</strong> A Tron address starts with T and its capital letters are part of it. One that was mistyped or changed to small letters is refused. An agent's own Tron wallet can't be added, because Agentics doesn't watch Tron wallets yet.
        </p>`,
  },
  {
    id: "faq-website-check-colors",
    q: "What do red, yellow and green mean when I check a website?",
    a: `<p>
          <strong>Red</strong> means at least one source we ask has flagged the site. <strong>Green</strong> means none of them has, yet. It doesn't mean the site is safe: the lists mostly cover phishing, the fake copies of real sites, and an investment scam with its own name and website is often missing from them.
        </p>

        <p>
          <strong>Yellow</strong> means we can't clear the site, and the headline says why. A source raised a warning, the site is less than six months old, a source could not be reached, or nobody has scanned it before. If only one or two security companies flagged it, that could be a mistake, but treat it as a warning. Don't connect a wallet or send money until you've checked the site another way.
        </p>

        <p>
          <strong>The age.</strong> Every answer shows when the site's name was registered, if its registry publishes the date. An older name clears nothing, because names get sold and reused.
        </p>

        <p>
          <strong>Regulators.</strong> Each answer has a link to I-SCAN, the public list where financial regulators share their warnings, with the site's name filled in. We don't read that list ourselves, so open it before you invest. A warning there can mean a scam, or only that a company has no license in that country.
        </p>`,
  },
];
