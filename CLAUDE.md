# Git / GitHub account rules (MANDATORY)

This repo must ALWAYS use the **Parvpaigwar** GitHub account (`parvpaigwar@gmail.com`).

- Commit identity for this repo is set in the **repo-local** git config only:
  - `user.name = Parvpaigwar`
  - `user.email = parvpaigwar@gmail.com`
- Before any commit/push, verify with `git config user.email` → must print `parvpaigwar@gmail.com`. If not, fix it with `git config user.email "parvpaigwar@gmail.com"` (local, no `--global`).
- Push/pull only over SSH: `git@github.com:Parvpaigwar/zoro-store.git` (authenticates via `~/.ssh/id_ed25519_abc`, the Parvpaigwar key). `ssh -T git@github.com` should greet "Hi Parvpaigwar!".
- NEVER use the `epparvpaigwar` account (`parv@engineerphilosophy.com`) for this repo — not for commits, author/committer, pushes, or PRs.
- NEVER modify the global git config (`git config --global ...`), `~/.gitconfig`, `~/.ssh/config`, SSH keys, or GitHub Desktop settings. The epparvpaigwar setup used by GitHub Desktop must stay untouched.
- Do not pass `--author` or set `GIT_AUTHOR_*` / `GIT_COMMITTER_*` env vars to any other identity.

---

# Code style for ZORO STORE (MANDATORY)

The owner reads this code and must be able to understand it. Write simple code, and keep it technically efficient.

**Every file**

- One line does one thing. No packed lines like `a, b = f(x), g(y)`, no `x and y or z` tricks, no nested comprehensions, no chained `a if b else c if d else e`.
- Use full, clear names: `company_user`, `checkout_key`, `order_items`. Not `d`, `r`, `cu`.
- Write small functions that each do one job. Return or raise early instead of nesting `if`s.
- Add a short comment above each step (`# Check the password`), and explain why when the reason is not obvious.
- Do not add a library, layer or helper unless it makes the code easier to read.

**Backend (Django + Django REST Framework)**

- Every API is a class-based view named `...View` (`LoginView`, `CreateOrderView`) with `get` / `post` / `put` / `patch` / `delete` methods.
- Public APIs extend `APIView`. Admin APIs extend `AdminView`, or `SuperAdminView` when only a super admin may use them (`accounts/auth.py`).
- Each view has a docstring: what it does, the method and URL, and an example request (and response when it helps).
- A view reads top to bottom: read `request.data` → check it → do the work → `return Response(...)`.
- For errors, `raise ApiError(status, 'Message for the user')` (`core/errors.py`).
- Longer business logic goes in its own file in the app (`orders/checkout.py`, `orders/payments.py`), not in the view.
- Each app has `views.py`, `admin_views.py` if needed, and `urls.py`. All tables stay in the `store` app.
- Efficient means: no query inside a loop (use `select_related` / `prefetch_related` / `in_bulk`), and `transaction.atomic` with row locks wherever stock or money changes.
- Never weaken the safety checks to make code shorter: prices from the database, payment signatures, stock locks, rate limits.
- Existing data must never be lost. Any table change needs a migration that keeps the data.
- After a backend change, run the tests: `npm test`.
