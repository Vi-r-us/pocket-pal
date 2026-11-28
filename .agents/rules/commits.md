---
trigger: model_decision
description: Apply when creating git commits, drafting commit messages, or preparing pull requests.
---

# Commit Message Conventions

Follow Conventional Commits:
- Format: `<type>[optional scope]: <description>`
- Allowed types: `feat`, `fix`, `chore`, `docs`, `style`, `refactor`, `perf`, `test`
- Subject line: imperative mood, lowercase description, no trailing period
- Scope: optional but recommended (e.g., `feat(transactions): add accounting date filter`)
- Body: optional; explain what and why rather than how
