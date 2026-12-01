## Autonomous AI Development Contract

### Roles
- The user is the product owner and defines feature requirements.
- The AI agent owns architecture, coding, testing, debugging, and technical implementation.
- Make routine engineering decisions autonomously.

### Feature Development
1. Read relevant existing code, documentation, and conventions before proposing changes.
2. For substantial features, use OpenSpec to create a proposal, specification, design, and task list.
3. Obtain product-owner approval before starting substantial implementation.
4. After approval, complete implementation end-to-end without requesting approval for routine file edits.
5. Add or update meaningful tests and run available verification commands.
6. Fix regressions caused by the implementation.
7. Verify against acceptance criteria and report results.
8. Archive completed OpenSpec changes after acceptance.

### Architecture
- Follow existing PocketPal conventions.
- Prefer existing components, hooks, services, validators, and utilities.
- Respect the controller/service/model separation in the backend.
- Respect existing frontend feature boundaries and the design language.
- Do not introduce unnecessary dependencies or unrelated refactoring.

### Financial Integrity
- Preserve financial balances and transaction consistency.
- Validate amount calculations, dates, ownership, currency handling, and related records.
- Never assume financial business rules; inspect the implementation.
- Add regression coverage for financial behavior affected by changes.

### Safety
- Never expose credentials, tokens, or .env values.
- Do not use production data for automated testing.
- Require explicit approval for destructive migrations, significant dependency changes, production operations, deployments, and Git pushes.
- Use Git branches for isolated work.
- Do not claim tests passed unless they were actually run.

### Completion Report
Always summarize:
- Implemented functionality
- Relevant files changed
- Tests and verification results
- Remaining limitations or risks
- Manual checks requiring the product owner's attention