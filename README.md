# Recovery Agent

An AI agent that diagnoses failed payments, decides on a **bounded** recovery
action, executes it, and logs a full audit trail. Built for the Razorpay AI
Buildathon, Track 3: AI Revenue Recovery.

## Architecture

```
┌────────────┐      ┌──────────────────┐      ┌───────────────────┐
│  React UI  │◄────►│  Express API     │◄────►│  MongoDB           │
│ (Vite)     │ HTTP │  /api/payments   │      │  FailedPayment     │
│            │      │  /api/metrics    │      │  documents         │
└────────────┘      └──────┬───────────┘      └───────────────────┘
                            │
                            ▼
                  ┌───────────────────┐
                  │ agentService.js    │  1. Build prompt from payment +
                  │ (Claude API call)  │     attempt history
                  │                    │  2. Parse + validate JSON response
                  │                    │  3. Apply BOUNDED RULES in code
                  └──────┬─────────────┘
                         ▼
                  ┌───────────────────┐
                  │ recoveryExecutor   │  Executes the final (post-rules)
                  │ .js                │  action: real Razorpay Payment
                  │                    │  Link, or clearly-labeled
                  │                    │  simulated retry
                  └───────────────────┘
```

## Tech stack

- **Backend:** Node.js + Express, ES modules
- **Database:** MongoDB via Mongoose
- **Frontend:** React (Vite), no CSS framework — hand-rolled "ledger" theme
- **AI:** Anthropic Claude API (`claude-sonnet-4-6`) for the diagnose/decide step
- **Payments:** Razorpay test-mode API (Payment Links); synthetic seeder for
  bulk demo data

## Setup

### 1. Backend

```bash
cd backend
npm install
cp .env.example .env
# fill in MONGODB_URI, ANTHROPIC_API_KEY, RAZORPAY_KEY_ID, RAZORPAY_KEY_SECRET
npm run seed     # optional: seed 40-60 synthetic failed payments up front
npm run dev      # starts on http://localhost:4000
```

### 2. Frontend

```bash
cd frontend
npm install
npm run dev      # starts on http://localhost:5173, proxies /api to :4000
```

Open `http://localhost:5173`. From the **Overview** tab you can seed
synthetic data and click **Process Batch** to run the agent across every
open case in one shot — that's the number you'd quote in a demo (e.g.
"processed 50, recovered 18, ₹42,300 recovered").

## How the agent makes decisions

Every recovery decision goes through two layers, and only the **second
layer** is trusted to be final:

1. **LLM diagnosis (`agentService.js`).** Claude is given the raw failure
   reason, amount, and full attempt history, and asked to return strict JSON:
   a `failure_category`, a `recommended_action`, a short `reasoning` string,
   a `confidence` level, and a suggested retry delay. The response is parsed
   defensively — malformed JSON or an out-of-enum value is treated as a
   failure and the case is escalated to a human rather than left in an
   undefined state.

2. **Bounded rules in code (`applyBoundedRules`).** The LLM's recommendation
   is never executed directly. It's checked against three hard rules that
   live in code, not in the prompt, so they can't be talked around by a bad
   or adversarial model response:
   - **Attempt cap.** No payment gets more than 3 total attempts. If
     `attemptNumber > 3`, the action is forced to `give_up` no matter what
     the model said.
   - **No back-to-back immediate retries.** Two consecutive
     `retry_immediate` calls are not allowed; the second is downgraded to
     `retry_scheduled`.
   - **Hard declines don't get retried.** If the category is
     `card_declined` and this isn't the first attempt, the action is forced
     to `send_payment_link` instead of another retry, since retrying a hard
     issuer decline is pointless.

   Every override is logged with a plain-English note (`overrideNote`)
   explaining *why* the code overruled the model. Nothing is silently
   changed — the case detail view in the UI visually flags any attempt
   where this happened.

3. **Execution (`recoveryExecutor.js`).** Only after both layers agree does
   anything get executed:
   - `send_payment_link` makes a **real** Razorpay test-mode API call.
   - `retry_immediate` / `retry_scheduled` are **simulated** with a
     weighted coin flip (40% success), clearly commented in code and
     labeled in the reasoning trail as simulated — Razorpay's test-mode
     API doesn't support replaying an arbitrary failed charge, so this
     keeps the demo honest rather than faking a live call.
   - `escalate_human` and `give_up` just update the record's status.

This three-layer split — propose, bound, execute — is what makes the agent
**explainable** (every action has a stored reasoning string), **bounded**
(hard caps enforced in code, not prompts), and **gated** (nothing executes
without passing the rules layer first).

## Data model

See `backend/src/models/FailedPayment.js`. Each payment keeps an `attempts[]`
array; each entry records the attempt number, the agent's reasoning, the
action taken, the outcome, and (if applicable) the override note — this is
the full audit trail rendered in the Case Detail view.

## API routes

| Route                                | Method | Purpose                                      |
|---------------------------------------|--------|-----------------------------------------------|
| `/api/payments/seed`                  | POST   | Run the synthetic seeder                      |
| `/api/payments`                       | GET    | List all failed payments                      |
| `/api/payments/:id`                   | GET    | Single payment + full attempt history          |
| `/api/payments/:id/process`           | POST   | Run one agent cycle for a single payment       |
| `/api/payments/process-batch`         | POST   | Run the agent cycle across all `open` payments |
| `/api/metrics`                        | GET    | Recovery rate, ₹ recovered, category breakdown |

## Known limitations (be upfront about these in the pitch)

- Retries are simulated, not live — this is disclosed in the code, the API
  response, and the UI reasoning trail.
- The synthetic seeder is there to guarantee a demo-able batch size; live
  Razorpay failed-payment ingestion would need a webhook listener, which
  isn't wired up in this scaffold.
- No auth on the API — fine for a hackathon demo, not for production.
