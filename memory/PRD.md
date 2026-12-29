# CoinQuest - Financial Literacy Learning App for Children

## Original Problem Statement
A gamified financial literacy learning application for children (K-5) with distinct user roles (Teacher, Parent, Child, Admin). Features include a digital wallet, virtual store, gamified investment modules (Money Garden & Stock Market), dynamic quests, achievements, and hierarchical content system. Currency: Indian Rupees (₹).

## What's Been Implemented

### Core MVP ✅
- User authentication (Custom Google OAuth + Admin login + School login). Public entry points are split: **Login** (`/login`, existing users, email-or-username + password or Google) and **Register** (`/register`, new users → plan selection → Razorpay → `/complete-signup` where the account is created). A login attempt with an unknown identifier returns 404 and the UI tells the user to Register.
- Role-based dashboards (Admin, Teacher, Parent, Child)
- **Email-less child accounts** — children without email IDs can be onboarded via **username + password**:
  - Admin: dedicated "Add Child (No Email)" button with auto-suggest username + auto-generated password (one-time display)
  - Parent: "Add Child (No Email)" button that creates the child and auto-links it to the parent
  - School CSV bulk upload: new optional `username` and `password` columns; when both are blank along with `email`, the system auto-generates credentials and surfaces them in the upload result (downloadable as CSV)
  - Login already supported username + password — children sign in with their username
- Test users — admin can create or flag any existing child as a `test_user`; all topics, subtopics and content are visible and unlocked for them. Any active **1-day subscription** auto-treats the user as a test user (longer plans keep progressive unlock).
- **Download anti-piracy throttle** — paid 1-day-plan subscribers are capped at **5 downloadable assets per account**; the 6th request returns HTTP 403 with an upgrade prompt. Admin-flagged test users are exempt. Each download is recorded in `user_downloads` for auditing.
- **Trial UX (1-day plan)**:
  - Persistent slim banner at the top of every authenticated page showing `X of 5 downloads left` with a one-click **Upgrade** button that opens the full pricing flow inline.
  - First-time educational toast when a trial user opens any downloadable content explaining the remaining allowance.
  - When the user hits 5/5, a focused modal explains the trial cap with the exact copy *"As part of the 1-day subscription plan, you can download up to 5 pieces of content so you get a chance to explore the platform. To access all content without any restrictions, please subscribe to a longer plan."* — the dialog has a "See Upgrade Plans" CTA and an explicit Close action (can't dismiss by clicking outside).
  - Download button on the content viewer becomes a locked-orange "5/5" badge that opens the same modal on click.
- Content management system with drag-and-drop reordering — fully **grade-specific** when a grade filter is applied. Per-grade overrides on topics/subtopics (orders, parents, titles/descriptions/thumbnails).
- **Grade-scoped "Move to" for content items (fixed June 11, 2026)**: when a grade filter is active, moving a content item to another subtopic via the Move dialog now sends `grade` to `POST /api/admin/content/items/{id}/move`, writing to `grade_parents.<grade>`/`grade_orders.<grade>` only — other grades keep the original placement. Both Move dialogs (subtopic + content) now show an amber note when a grade filter is active (`data-testid="move-content-grade-note"`, `move-subtopic-grade-note`).
- Multi-admin background sync — every admin management page polls every 15s and on window focus.
- Virtual store with categories and items
- Wallet system (Spending, Savings, Gifting jars)
- User connections (Parent-Child, Teacher-Classroom)
- Dynamic quest system (Admin, Teacher, Parent chores)
- Shopping list system for parents
- Notification center with navigation

### Money Garden System (Grade 1-2) ✅
- Farm-based investment simulation for younger children
- 2x2 starting grid (expandable at ₹20/plot)
- Plant seeds, watering system, growth stages
- Market system with daily price fluctuations
- Market hours: 7 AM - 5 PM IST
- Harvest and sell produce at market
- **Grade visibility controls** for plants (Admin can set min/max grade per plant)
- **All sections on one page**: My Money Jar, The Market, My Garden, My Shop
- **Malli the Gardener** - floating mascot (bottom-right) with contextual tips
- **First-time intro** - Malli introduces himself and explains each section in simple language
- **Whole numbers only** - no decimals, percentages, or fractions
- **Child-friendly terminology** - "earnings" instead of "profit"

### Stock Market System (Grade 3-5) ✅
- Complete trading system with buy/sell during market hours
- Industry categories (Tech, Healthcare, Food, etc.)
- Stocks with ticker symbols, volatility, risk levels
- News & Events system affecting prices
- Portfolio with P/L tracking
- Transfer funds between accounts

### Content Management ✅
- Hierarchical content (Topics → Subtopics → Content Items)
- Drag-and-drop reordering using @dnd-kit
- Move subtopics/content between categories
- Grade-level filtering
- Role-based visibility (Child, Parent, Teacher)
- Progressive unlock system for children


### Content Management — Multi-Curriculum Placement (Aug 26, 2026) ✅
- Topics/Subtopics/Content items can belong to 2+ curricula. The FIRST ticked curriculum is the item's "home" (uses its own `parent_id`/`topic_id` + `min_grade`/`max_grade`). Every OTHER ticked curriculum gets a `curriculum_overrides.<curriculum_id> = { parent_id, min_grade, max_grade }` entry via a new "Placement for &lt;Curriculum&gt;" box in the admin dialogs (Topic: grade range only; Subtopic: Topic picker + grade range; Content: cascading Topic→Subtopic picker + grade range). Placement pickers only list topics/subtopics already tagged with that curriculum (with an amber warning if none exist yet), and saving is blocked with a toast until a placement is chosen.
- Admin Content Management tree view (`ContentManagement.jsx`), when filtered by the Curriculum dropdown, grafts subtopics/content under their curriculum-specific placement instead of the default one (mirrors the existing per-grade `grade_parents` grafting pattern).
- Backend (`routes/content.py`): `curriculum_overrides` persisted on create/update for `content_topics` and `content_items`, treated as a structural field (always saved globally, like `min_grade`/`max_grade`, even when a per-grade override save is in progress).
- **Scope note**: this is Phase 1 (admin authoring + admin tree only). The live child/parent/teacher-facing delivery pipeline (`get_all_topics`/`get_topic_detail` in `content.py`) does NOT yet resolve `curriculum_overrides` — real learners still see items at their default/home placement regardless of secondary-curriculum placement. Phase 2 (making live delivery curriculum-aware) is a deferred follow-up, flagged to the user as higher-risk since it touches the progressive-unlock/grade-gating query logic.

### Parent "Add Child" Grade Cap (Sep 3, 2026) ✅
- Financial Literacy content is currently live only up to Grade 3. Parent's "Link a Child" → "New (no email)" tab (`ParentDashboard.jsx`) now only offers Kindergarten–3rd Grade, with a note explaining why.
- Backend (`routes/parent.py` `/parent/create-child`) rejects grade 4+ with 400 "Financial Literacy content is currently live only up to 3rd Grade" — enforced server-side, not just UI.
- Scope: parent-only flow. Admin/school child creation and Money Masters batch grade pickers (K-9) are untouched per user's explicit instruction. Existing children already at grade 4/5 are unaffected.
- Self-tested via curl (grade 4 rejected, grade 3 accepted) + screenshot of the capped dropdown; test data cleaned up.

### Referral Codes (Aug 31, 2026) ✅
- Admin → Subscription Management → "Referral Codes" tab: create/list/edit/toggle-active/delete codes. Each code has a discount % (dropdown: 10/15/20/25/30/35/50 only) and applies to one or more targets — platform subscription plans (`plan_type`+`duration` combos) and/or Money Masters batches. One code can span multiple plans/batches at once.
- Backend (`routes/subscriptions.py`): `db.referral_codes` collection; `_resolve_referral_discount()` re-validates the code server-side (never trusts client-computed amounts) inside both `/subscriptions/create-order` and `/subscriptions/money-masters/create-order`. Wrong/nonexistent code → 400 "This referral code does not exist"; valid code not applicable to the chosen plan/batch → 400 "This referral code isn't valid for this plan". `usage_count` increments only on successful `/verify-payment` (not on order creation) so it reflects paid conversions.
- Checkout UX: platform checkout (`PricingSection.jsx`) and Money Masters purchase (`MoneyMastersPurchase.jsx`, inside Parent Dashboard) both have an optional referral code field; invalid/inapplicable codes surface the exact backend error via toast before Razorpay opens.
- Tested by testing_agent (iteration_106): 34/34 backend pytest cases pass + full frontend flow verified (admin CRUD, both checkout paths, cross-target code applying to a platform plan AND a batch simultaneously). Minor unaddressed enhancement: the built `/validate-referral-code` endpoint isn't wired to a live "Apply"/discount-preview button pre-payment (deferred, optional UX polish).

### Homepage Polish — Scroll, Badge, Exit-Intent Popup (Sep 6, 2026) ✅
- Nav "Pricing"/"How It Works" scroll now uses a custom eased scroll (`utils/smoothScroll.js`, 1100ms duration, easeInOutQuad) instead of native `scrollIntoView({behavior:'smooth'})` — feels like a natural glide instead of an instant jump.
- Removed the "FINANCIAL LITERACY PLATFORM" pill badge from the hero section (redundant now that this page IS the homepage).
- New `ExitIntentPopup.jsx` on the homepage: shows a "Wait — Don't Miss Out! Try for ₹49" modal once per browser session, triggered by `mouseleave` at the top of the viewport (desktop exit-intent) with a 45s time-based fallback for mobile (no mouse events). CTA dispatches the existing `coinquest:buy-now` event (same mechanism as "Start for ₹49") to open the 1-day checkout directly.
- Self-tested via screenshots: badge gone, scroll visibly gradual (partial-scroll frame captured mid-animation), popup fires on exit-intent, "Try for ₹49" opens checkout pre-filled with the 1-day/₹49 plan, popup doesn't re-trigger twice per session.
- **Popup redesign (Feb 2026)**: Rebuilt from a plain white dialog into a colorful split-layout card per `design_agent` guidelines (`/app/design_guidelines.json`) — left panel: purple/mint organic blob background with `hero-earner.png` + rotated "₹49 / 1 Day" price pill; right panel: purple "Wait! Before you go" eyebrow pill, Fredoka headline "Give Your Child the Gift of Money Smarts!", 3-point checkmark benefit list, offset-shadow coral CTA "Try for ₹49 Today". New data-testids: `exit-intent-eyebrow`, `exit-intent-headline`, `exit-intent-price-tag`, `exit-intent-features`. Self-tested via screenshot: renders correctly, CTA opens checkout, doesn't re-trigger same session.
- **Popup illustration swap (Feb 2026)**: Replaced `hero-earner.png` with a user-provided cutout illustration (`/app/frontend/src/public/exit-popup-girl.png` — girl holding a coin and piggy bank, transparent PNG) and enlarged it (w-48→w-64 responsive) to properly fill the left blob panel top-to-bottom. Left panel widened to 44% and min-height increased (260px mobile / 420px desktop) to fit the taller portrait image. Self-tested via screenshot.

### Marketing Site Restructure — Platform as Homepage (Sep 6, 2026) ✅
- Retired the old dual-chooser `LandingPage.jsx` as the homepage (file kept on disk, unrouted — not deleted). `/` now renders `FinancialLiteracyPage.jsx` directly; `/financial-literacy` is a client-side redirect (`<Navigate to="/" replace />`) for old links.
- `SiteHeader.jsx`: removed the Workshop/Platform/For Schools nav buttons (those two pages are now footer-only, reachable but hidden from nav). Nav order: "How It Works" then "Pricing" (swapped Feb 2026 per user request) — scroll to `#how-it-works` (the "CoinQuest in Action" video section) / `#pricing` on the home page; from other pages (Workshop, For Schools) clicking them navigates home first, then scrolls. CTA stays contextual per path.
- New shared `SiteFooter.jsx` (replacing 3 duplicated inline `<footer>` blocks in FinancialLiteracyPage/EntrepreneurshipWorkshopPage/ForSchoolsPage) with a "Quick Links" column linking to all 3 public pages — this is where Workshop & For Schools now live for discovery.
- Session-expired toast + `no_subscription` handling moved from the old `LandingPage.jsx` into `FinancialLiteracyPage.jsx` since that logic's redirect target is now the homepage.
- Tested by testing_agent (iteration_107): 25+ checks passed, no bugs. Minor note (not fixed): header's cross-page scroll uses a fixed 400ms timeout rather than a mount-detection retry — acceptable for now.

### Coins → XP Rebrand (Feb 2026)
- Renamed the in-game play currency ("coins") to "XP" across the entire app, display-layer only (backend field names like `reward_coins`, `coins_earned`, `wallet_source='coinquest'`, `account_type='spending'` intentionally left unchanged — text/label/icon rename only, confirmed with user).
- Scope: XP is now the ONLY currency shown for `spending` + `investing` wallet_accounts — Store purchases, Money Garden (seeds/harvest/garden money), Lending/Borrowing (100% XP), Stock Market (portfolio/trades), lesson/quiz/quest/streak/badge/teacher-challenge rewards. "CoinQuest Wallet" UI label renamed to "My XP" (icon 🎮/Coins→⚡/Zap, HandCoins→Handshake for Lending).
- Real money (`my_wallet` — parent chores, payday jobs, allowances, parent gifts) stays ₹ and is UNCHANGED. Piggy Bank (savings) & Giving Jar (gifting) stay ₹ (funded primarily from real money) except the Giving Jar's "spending" transfer-source option which shows "My XP" + XP unit.
- QuestsPage.jsx has a MIX: parent-created chores (`quest.creator_type === 'parent'`) credit `my_wallet` and display ₹; all other quests (admin/teacher/"CoinQuest") credit `spending` and display XP — conditional logic added per-quest.
- MyJobsPage.jsx: swapped Coins icon → IndianRupee icon for Payday Jobs since those are real money, not XP.
- Tested: backend regression suite `/app/backend/tests/test_xp_relabel_regression.py` (10/10 pass) + testing_agent (iteration_108) found 3 display bugs (MoneyGardenPage, LessonPage toast, QuestsPage non-conditional pills) — all fixed and self-verified via screenshots + pytest rerun.

### Parent Chore Reward Type Choice (Feb 2026)
- Added a "Reward Type" toggle (₹ Real Money / ⚡ XP) to the parent's Create Chore flow (both the Quick Add modal's Chore tab and the full-page Create Chore dialog in ParentDashboard.jsx), defaulting to "Real Money" to preserve prior behavior.
- Backend: `ChoreCreate` model gained `reward_type: str = "money"`; `/parent/chores-new` stores it on the chore doc; `/parent/chore-requests/{id}/validate` (approval) now branches — `reward_type == "xp"` credits the child's `spending` account (My XP) with `wallet_source: "coinquest"`, otherwise credits `my_wallet` (real money, pending settlement) exactly as before. Recurring chore re-creation carries `reward_type` forward automatically (full doc spread).
- Notification message and QuestsPage.jsx display now correctly show "₹{amount}" for money chores and "{amount} XP" for XP chores — added a `formatReward(quest, amount)` helper (checks `creator_type === 'parent' && reward_type !== 'xp'`) replacing the old blanket `creator_type === 'parent'` check; same helper pattern applied to Dashboard.jsx's Quests preview widget.
- Verified end-to-end via curl: created one XP chore (+30) and one money chore (+15), approved both — `coinquest_balance` (XP) increased by exactly 30 and `my_wallet_balance` (₹) increased by exactly 15, with no cross-contamination. UI toggle screenshot-verified (label/helper text swap correctly between "₹ Real Money" and "⚡ XP" modes).
- NOTE (not in scope, pre-existing, unrelated bug spotted): the separate one-off "Give Reward/Penalty" tool (different feature, `RewardPenaltyCreate`) always credits real money (`my_wallet`) but its helper text says "to their spending wallet" — mislabeled copy, left untouched since user's request was specifically about chores/quests.
- Follow-up fix: Dashboard.jsx's "My Money" jar-grid card for the `spending` account type was still labeled "Wallet" with a 💳 icon on the OUTSIDE of the card while showing "X XP" inside — inconsistent. Renamed the card label to "My XP" with a ⚡ icon (matches "My Wallet"/₹ card's consistent inside/outside labeling). Same fix applied to WalletPage.jsx's shared `getAccountMeta().spending` label for consistency (was unused in that page's jar-grid since spending is shown separately as the top "My XP" card, but fixed for correctness anyway).

### Subtopic Progress Bars (Feb 2026)
- `TopicPage.jsx`'s subtopic grid (the "📌 Subtopics" section shown when viewing a topic like "Understanding Money") now shows, per card: a "Part N" label, a green "NEXT UP" badge on the first unlocked-but-incomplete subtopic, a progress bar, and "{completed} of {total} done" text — using the already-existing `subtopic.completed_count`/`content_count`/`is_completed`/`is_unlocked` fields returned by `GET /content/topics/{id}` (routes/content.py). Locked subtopics keep the existing grayed-out lock overlay (no progress bar). Non-child viewers (parent/teacher/admin) keep the old "{content_count} items" text instead of a progress bar, since completion tracking is per-child.
- Verified via screenshot with a real child account + completing a content item live: bar goes from empty ("0 of 1 done", NEXT UP badge) to full green ("1 of 1 done", checkmark badge, green border) exactly as expected.

### Learning-First Dashboard — Grade K-3 (Feb 2026) ✅ [Iterated through 4 rounds based on user visual feedback]
- New `GET /api/content/next-lesson` backend endpoint (`routes/content.py`, children only, 403 otherwise): walks the curriculum tree (topics → subtopics → content items) using the same helpers as `GET /content/topics` and returns the first incomplete, unlocked content item — the child's real "next lesson". For a brand-new user this resolves to the very first item of the first subtopic of the first topic. Also returns `completed_today` (real count) and `daily_goal: 3`.
- Final Dashboard.jsx layout for grade ≤ 3 (pixel-matched to user-supplied reference screenshots, cream/green palette — NOT the app's usual light-blue/neobrutalist style):
  - Root wrapper uses `bg-[#F1ECE2]` (cream) for grade≤3 vs `bg-[#E0FBFC]` for grade 4-5 (unchanged).
  - Dark green (`#2F5D45`) hero card: real next-lesson title/reward, cream "LESSON IMAGE" placeholder box, gold "Start Learning"/"Continue Learning" button deep-linking to `/learn/topic/{subtopic_id}?highlight={content_id}`.
  - White "Today's goal" card: horizontal layout, SVG ring (left) + title/subtitle/3-pip indicator (right), real `completed_today`/`daily_goal`.
  - `ChildHomework` component gained a `variant="banner"` prop — single most-urgent pending homework item, red-left-border white card, OVERDUE/DUE TODAY pill, real `teacher_name` + `reward_coins` (new fields added to `GET /child/homework`, resolved from `homework_assignment.teacher_id`→`users.name` and the live `content_items.reward_coins`). Grade 4-5 keeps the original multi-item list `variant="list"` (default, unchanged).
  - Exactly 4 soft white nav-cards (emoji icon + colored top border + real dynamic subtitle): My Money (`₹{my_wallet} to spend`), My Garden/Stocks (`{thirsty} plants thirsty` / `₹{invested} invested`), Quests (`{n} quests left`), Money Words. No Badges/Calendar/Store cards on this view (Rewards is reachable via the bottom nav instead).
  - Exactly 2 detail cards: Savings (`ClassmatesSection`-style empty/progress card) + either "My classroom" (new `ClassmatesSection` `variant="leaderboard"` — ranks child + classmates by `spending_balance`/XP, "You" row highlighted, gift-icon per row, capped to 3 rows to stay compact) if `hasClassroom`, else "My jobs" (real family/payday job list). Grid uses `items-start` so both cards size to their own content instead of CSS-grid-stretching to match each other's height.
  - Fixed pill bottom-nav bar (Home/Learn/Quests/Money/Rewards, Home active in green) — grade≤3 only.
  - Grade 4-5 dashboard is **byte-for-byte unchanged** (all old sections wrapped in `{grade > 3 && (...)}`).
- **Grade 3 moved from Stocks to Garden**: `getInvestmentItem()` threshold changed `grade<=2`→`grade<=3`. Backend gates swapped: `GET /garden/farm` + `POST /garden/buy-plot` now block `grade>=4` (was `>=3`); `GET /investments` now blocks `grade<=3` (was `<=2`). 5 seed-catalog docs (Red Chilli, Tomato, Eggplant, Wheat, Strawberry) had `max_grade` widened 2→3 so Grade 3 doesn't see an empty seed shop.
- Tested across 4 rounds by testing_agent (iterations 109-112): 100% pass each round, zero unresolved bugs. New regression suite: `/app/backend/tests/test_round4_garden_investments.py`. QA account `classmate_g4_qa`/`testpass123` added for grade-4 regression baseline (see test_credentials.md).

### Mobile Sticky CTA Bar on Homepage (Nov 2026) ✅
- Mobile-only (`md:hidden`) fixed bottom bar on `FinancialLiteracyPage.jsx` — appears only on <768 px screens.
- Visibility logic via `IntersectionObserver`: shows when hero "Try a day" button scrolls out of view; hides when the `#pricing` section or footer enters the viewport.
- Hides whenever the checkout modal is open (via `coinquest:checkout-change` custom event dispatched by `PricingSection` on `showCheckout` state change) — also covers virtual-keyboard-open state.
- Tapping bar dispatches `coinquest:buy-now` with `{duration:'1_day'}` → same InitiateCheckout event path as the hero button (no duplicate Pixel event).
- Design: cream `#F5F0E8` background, thin `border-[#1D3557]/15` top border, `shadow-[0_-4px_16px]`, `min-h-[64px]` + `env(safe-area-inset-bottom)`. Left: Fredoka "Try a day · ₹{price}" + small "No auto-renewal". Right: `btn-primary` "Start" button.
- Slide-up `transition-transform duration-300 ease-out`; `motion-reduce:transition-none` respects `prefers-reduced-motion`.
- `pb-20 md:pb-0` added to page root so bar never obscures footer or content.
- Tested (iteration_132): 9/9 frontend tests pass at 360×640 and 390×844.

### Video Walkthrough Section Enhancements (Oct 2026) ✅
- Moved video section directly below the hero on the landing page (before "Everything Kids Need to Learn About Money")
- Updated heading default to "See exactly what your child will do"
- Updated subtext to "A 2-minute look inside CoinQuest: the stories and games your child plays, and what you see on your dashboard."
- Renamed video tabs: "Child" → "What your child does" (default), "Parent" → "What you see", "Teacher" → "For teachers"
- Added `preload="metadata"` and `playsInline` attributes to video element
- Added `poster` field support to `GET/PUT /api/admin/settings/walkthrough-video` (no breaking change)
- Added new `POST /api/upload/walkthrough-poster?user_type=child|parent|teacher` endpoint for poster image uploads
- Admin walkthrough video page (`/admin/video`) now shows a "Poster / Thumbnail Image" section per tab with click-to-select dropzone, "Upload Poster" button, and a "Remove" delete button

## Current Architecture Snapshot (Aug 23, 2026)
- Roles: child, parent, teacher, school (admin), admin.
- Learning hierarchy: Topic → Subtopic → Content Item, grade-scoped, progressive unlock.
- Curricula: `financial_literacy` (default) and `money_entrepreneurship` (Money Masters & Entrepreneurship). Schools enable curricula via `enabled_curricula`; D2C users' curricula are derived from their own active subscriptions (`services/curricula.py get_active_curricula`).
- Subscriptions (`db.subscriptions`): base plans (`single_parent`/`two_parents`/`admin_granted`, duration-based, keyed by `parent_emails`) and standalone Money Masters batch subscriptions (`plan_type='money_masters'`, keyed by `child_user_ids` + `parent_emails`, `end_date` = the batch's own end date). Razorpay create-order/verify-payment shared across both.
- Money Masters batches (`db.money_masters_batches`): admin-managed, per-grade, dated, priced cohorts — buying one includes that batch's live classes and curriculum content, no base plan required.
- Live Classes (`db.live_classes`): admin-managed dated sessions, grade-range + curriculum scoped, visible to child/parent only.
- **Admin Password Reset (Dec 9, 2026)**: Admin can reset any user's password from the Users tab. Key icon button opens a dialog with New Password + Confirm Password fields (show/hide toggle). Backend endpoint `PUT /api/admin/users/{user_id}/reset-password` hashes with SHA-256 (matching existing convention) and invalidates all active sessions for that user so they must re-login with the new password. Non-admin calls are rejected 403.
- **School credentials (Dec 2026)**: Bulk upload generates usernames `firstname_lastname` and the standard password `coinquest@123` (students, parents; teachers random; replaced the earlier `firstname@123`). `GET /api/school/credentials` + "Download Credentials" on the School Dashboard export one row per student (class, teacher, student login, linked parent logins). Passwords stay hashed only: the export shows one only while it still matches the standard or earlier name-based default; custom passwords appear only in the browser session that uploaded them.
- **Unified upload matching (Dec 2026)**: students with no email/username are matched by name + parent email (no duplicates on re-upload); class names match case-insensitively per teacher; the parent is resolved before the student is created, so a parent error creates no orphan student.
- **Delete a bulk upload (Dec 2026)**: each unified upload is a `school_upload_batches` record; users/classrooms it creates carry `upload_batch_id`. Endpoints: `GET /api/school/uploads`, `GET .../{id}/deletion-preview`, `DELETE .../{id}`. Pre-existing accounts are never deleted; teachers/classes/parents still used by students outside the upload are kept and the upload stays listed. Uploads made before this feature are not tracked. UI: "Past Uploads" (`SchoolUploadHistory.jsx`).
- **First sign-in password (Dec 2026)**: school students/parents holding a school-issued password (`must_change_password` flag, or hash still equals a default) see `FirstPasswordGate` before anything else and set their own via `PUT /api/auth/first-password`. New sessions are stamped `password_change_required`, which makes other user APIs return 403 until done. Applies to Google sign-in too; teachers and non-school users unaffected.
- **Admin user list (Dec 2026)**: `GET /api/admin/users` has no row cap; the Users tab draws 100 per page, while filters, select-all and CSV cover every matching user.
- **One child dashboard design (Dec 2026)**: Grades 4-5 use the same dashboard as Grades K-3 (lesson hero, today's goal, four cards, savings + leaderboard/jobs). My Garden is Grades 1-5 (Grade 4-5 share Grade 3 seeds); Stocks are Grades 6-9 (`services/grade_features.py`, `config/features.js`). 
- **Word Bank (Dec 2026)**: no word cap on the child page, admin page or word of the day (`limit=0` means all).
- **Grades up to 9 (Dec 2026)**: every grade picker and check allows K-9 (sign-up, parent, school, teacher, admin). Existing lessons, quests and store items keep their K-5 ranges (words that reached Grade 5 were extended to 9 by a one-time startup migration); Grades 6-9 see "Lessons coming soon!" until content is added. Public pages still say KG to Class 5.
- **Stock save fix (Dec 2026)**: admin stock create/update now store ticker, base price, min purchase, story, risk and dividend. Stock news stores every form field, Apply moves prices for the stock, industry or all stocks once, and children only get active news dated today (IST) or earlier. Known gap: stock category emoji is still dropped on save.
- **Automatic badges (Dec 2026)**: target badges use `services/badge_rules.py` (`trigger` + `requirement_value`), editable in admin Badge Management; checked after each action and when badges are opened. The unchecked claim endpoint was removed.
- **Admin stats (Dec 2026)**: schools, store items, farms and completions count the live collections.
- **Subscriptions**: `is_active` is the admin on/off switch, not expiry; every access check also requires `end_date` in the future.
- **Child access (Dec 2026)**: a child is active when any linked parent has an active base plan (`services/subscription_access.py`), used by `/auth/me` and Google sign-in.
- **Child plan-ended screen (Dec 2026)**: `AskParentGate` (no prices); parents still get the pricing gate.
- **Daily stock prices (Dec 2026)**: `.emergent/crons.yml` calls `/api/cron/stock-prices/{opening,midday,closing}` at 7:15, 12:00, 16:30 IST (`WEBHOOK_CRON_SECRET`). `services/stock_prices.py` records every price move with its `open_price`, which gives today's change.
- **Automatic stock news (Dec 2026)**: each cron session publishes the admin's saved stories (`services/stock_news.py`, no AI), 2-3 a day, no company twice a day, never-used first then longest unused. Excludes predictions, hidden, future-dated and no-impact stories; a market-wide story counts separately (max one a day). Skips stories that would push a price beyond 3x or below 1/3 of base. On/off switch in Admin > Stocks > News (`/api/admin/stock-news/auto`). Children's feed hides stories not yet published.
- **Price move reasons (Dec 2026)**: stock cards and details show today's story (`today_stories`, via `news_id` on price moves), or "normal daily ups and downs".
- **Quest marking (Dec 2026)**: `services/quest_marking.py` is shared by child submit and teacher responses; Number Entry compares as numbers. Child quest lists never include `correct_answer`.
- **Repository questions and drafts (Dec 2026)**: resources have `questions` (`services/repository_questions.py`) and `is_published` (new = Draft; missing = Published; teachers see Published only). Shared editor `QuestionsEditor.jsx`; picker `RepositoryPicker.jsx` with preview; selecting a resource copies questions into the teacher's quest (add/replace/keep prompt).
- Open (not fixed, reported to user): `/child/quests-new/{id}/submit` stub rewards without marking; teacher quest create/update does not validate question shape; blank option rows in teacher answer analytics; upload endpoints have no auth.
- Preview repository access is `specific` with no schools, so the test teacher sees no repository button until changed.
- **Add a child to a plan (Dec 2026)**: parents with an active plan cannot link/create more children than paid for (`services/child_seats.py`; also child-initiated add-parent). Extra child = admin's 2nd-5th child price for the plan, pro-rated to days left, ending with the plan. Razorpay `/api/subscriptions/child-seats` (`routes/child_seats.py`, orders in `child_seat_orders`); success increments `num_children` and `amount`. UI `ChildSeats.jsx` in Link Child dialog and Profile. Preview Razorpay keys are LIVE: never create real orders in tests.
- Open: no Razorpay webhook (payment completed with browser closed is not credited); renewing with fewer children than linked is not limited.
- **Grades 10-12 (Dec 2026)**: grades run K(0)-12 everywhere. Grades 10-12 behave like 6-9 (stocks, `hasStocks`/`STOCK_GRADES` 6-12). The shared stock companies were extended to 12 (`migrate_stocks_to_grade_12`); lessons, words, quests, store items etc. were NOT extended: admin creates them. Workshop "Teenpreneur" track is 6-12. Grade lists are duplicated per page (no shared constant).
- **Content Repository search crash (Dec 2026)**: a content item/lesson with no title crashed `ContentManagement.jsx` search (white page). Fixed with `matchesSearch`; live needs a redeploy. UPDATE: deployer found ALL production titles/descriptions valid, so this is NOT the confirmed cause of the user's live white screen (still open). Added `ErrorScreen.jsx` around the router so a live crash shows its message; awaiting a screenshot after redeploy.
- See `CHANGELOG.md` for the full chronological implementation log and `ROADMAP.md` for the prioritized backlog.

## Performance Architecture (Oct–Nov 2026)
- Self-hosted fonts: `/public/fonts/fredoka-latin.woff2` + `/public/fonts/outfit-latin.woff2` (variable fonts, Latin subset, ~30 KB each). `@font-face` declared inline in `index.html`; preloaded with `<link rel="preload" as="font">`. No Google Fonts dependency. → eliminated FCP bottleneck (was 2.7s → now 1.7s).
- Hero image: AVIF 400/800w (`/public/hero-child-400.avif`, `hero-child-800.avif`). `<picture>` with AVIF→WebP fallback. `<link rel="preload" as="image">` in head with AVIF `imagesrcset`.
- Social proof images: Local WebP in `/public/images/` (converted from external CDN PNGs, saves ~59 KB + external CDN requests eliminated).
- Route-level code splitting: all authenticated/admin/teacher routes lazy-loaded via `React.lazy()` in App.js.
- PricingSection: eagerly imported in both FinancialLiteracyPage and RegisterPage (webpack keeps it in main.js; Suspense wrapper removed to avoid hydration gap).
- FAQSection, ExitIntentPopup: lazy-loaded in FinancialLiteracyPage.
- `react-snap` postbuild is non-fatal (`react-snap || true`); crawls /, /register, /for-schools, /terms, /refunds, /entrepreneurship-workshop.
- Browserslist: `defaults, not dead, Android >= 7, Samsung >= 14`.
- LCP fix: walkthrough video section (previously conditional on `walkthroughVideos?.child?.url`) now always rendered when data exists; poster image uses `fetchPriority="high"` (not `loading="lazy"`). Eliminates API-gated LCP element appearing at 8.7s.
- Cache headers: `/api/uploads/*` now returns `Cache-Control: public, max-age=31536000, immutable`.
- Static JS/CSS cache headers require platform-level nginx config (not in application code). JS/CSS filenames contain content hashes so long-lived caching is safe once platform is configured.

## /zain Landing Page (Oct 31, 2026 — updated Nov 2026)
- New public route `/zain` — Meta-ad landing page for "Zain's big dreams" story; no login required.
- `ZainPage.jsx` in `src/pages/`: eagerly imported (not lazy) for immediate render on `/zain`.
- Backend: `GET /api/public/story/zain` — searches DB for Zain story (case-insensitive), returns html_url + thumbnail (no auth).
- Story displayed in iframe (html_url from API); graceful "Story coming soon" fallback when not found.
- Story iframe confirmed lightweight standalone HTML (NOT main React bundle) — same format as Sia/Mia stories.
- **postMessage tracking (Nov 2026):** `injectStoryTracker` injects JS on iframe load; hooks next/prev button clicks and sends:
  - `{type:'cq_story', event:'page', page:N, story:'zain_story'}` on each navigation
  - `{type:'cq_story', event:'started', story:'zain_story'}` once when page >= 2
  - `{type:'cq_story', event:'completed', story:'zain_story'}` once on last page (nextBtn.disabled)
  - Target origin `'*'`; parent listener validates `e.origin === window.location.origin`
- Parent message listener fires Meta `ViewContent` (once per visit) on started/page≥2, `StoryComplete` custom event on completed; GA4 `story_started` / `story_completed` events.
- After-story section (learning points + ₹29 CTA) revealed only on `completed` message.
- 3-min timer fallback for StoryComplete if injection fails (cross-origin iframe).
- Meta Pixel: PageView on load, ViewContent (postMessage or button-click), StoryComplete (postMessage), InitiateCheckout, Purchase, StartTrial.
- **Pricing (Nov 2026):** 1-day plan updated to ₹29 (DEFAULT_PLANS code + preview DB via admin API). Production DB may need admin-panel update if previous ₹49 override exists.
- Razorpay checkout inline: modal with name/email/phone → /api/subscriptions/create-order → Razorpay SDK → verify → /complete-signup.
- Sticky bar: appears after 60s OR when story section exits viewport (IntersectionObserver).
- Dashboard screenshot at `/public/images/zain-dashboard.webp` (real user-provided screenshot).
