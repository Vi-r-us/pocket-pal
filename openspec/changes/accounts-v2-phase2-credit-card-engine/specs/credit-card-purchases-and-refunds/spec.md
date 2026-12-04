# credit-card-purchases-and-refunds Specification

## Purpose

Defines the authoritative signed credit-card ledger convention, expense purchase accounting on credit-card accounts, and explicit linked merchant refund semantics ensuring accurate category budgets, contra-expense summaries, and safe credit overpayment handling.

## ADDED Requirements

### Requirement: Credit-card accounts follow one authoritative signed balance convention
Credit-card `balance_minor` SHALL represent zero debt at `0`, outstanding debt when negative (`outstanding_debt = -balance_minor`), and credit overpayment when positive (`overpayment = balance_minor`), without maintaining a separate competing debt counter or modifying legacy account rows.

#### Scenario: Purchases, repayments, and overpayments derive debt from one balance
- **WHEN** a credit-card account records purchases, refunds, or repayments
- **THEN** purchases subtract from `balance_minor`, repayments and refunds add to `balance_minor`, available credit increases toward or above the credit limit on positive balances, and utilization never reports negative percentages

### Requirement: Credit-card purchases record expenses in purchase periods without debiting bank cash
Recording an `expense` transaction on an active credit-card account SHALL increase card liability and count once toward monthly expenses and budgets in the purchase's effective accounting period while leaving all bank and savings balances untouched.

#### Scenario: November ₹20,000 purchase, December ₹5,000 repayment, and December ₹3,000 purchase reconciliation
- **WHEN** a bank account starts at ₹50,000 and a credit card starts at ₹0, the user records a ₹20,000 November credit-card purchase, repays ₹5,000 from the bank account in December, and records a ₹3,000 December card purchase
- **THEN** the bank balance becomes ₹45,000, the credit-card signed balance becomes −₹18,000 (₹18,000 outstanding debt), November expenses reflect ₹20,000, December expenses reflect ₹3,000 (not ₹8,000), December repayments reflect ₹5,000 separately from spending, and repayment alone leaves net financial position unchanged

### Requirement: Merchant refunds reduce card liability as contra-expenses rather than ordinary income
Credit-card merchant refunds SHALL be recorded with an explicit `refund` classification and positive `amount_minor` that adds to the card's signed `balance_minor`, offsets expenses in reporting and category budgets on the refund's effective accounting date, and never increments ordinary income totals.

#### Scenario: Full, partial, and post-repayment refunds validate cumulative limits cleanly
- **WHEN** the user records a merchant refund linked to an eligible non-amortized credit-card purchase (or an unlinked card merchant credit)
- **THEN** cumulative linked refunds exceeding the original purchase amount are rejected, category and monthly expense summaries deduct the refund amount without inflating income, and if the original purchase was already repaid the card's signed balance moves cleanly into a positive credit balance

#### Scenario: Amortized purchase linked refund respects series integrity
- **WHEN** a user attempts a linked partial refund referencing an individual spread-expense amortization slice
- **THEN** the server rejects the slice-linked partial refund clearly and preserves series integrity unless an unlinked merchant credit or full series deletion is used
