# Bridge AI Roadmap

Internal Now / Next / Later roadmap board for Leo and Julien.

**Live:** https://bridge-ai-roadmap.vercel.app

---

## One-time setup (do this before first use)

### 1. Disable public sign-up in Supabase

Go to [supabase.com](https://supabase.com) → project `bridge-ai-roadmap` → **Authentication → Providers → Email** → toggle off **"Enable sign-up"**.

This prevents anyone from creating their own account. All accounts are created manually.

### 2. Create user accounts

Go to **Authentication → Users → Invite user** and invite both:
- leo@bridgeaimena.com (or whichever email Leo uses)
- julien@... (Julien's email)

Each person will receive an email to set their password.

---

## Local development

```bash
# Clone and install
npm install

# Copy env vars (fill in with real values from Supabase project settings)
cp .env.example .env

# Run dev server
npm run dev
```

Env vars needed:
- `VITE_SUPABASE_URL` — from Supabase project settings
- `VITE_SUPABASE_ANON_KEY` — from Supabase project settings → API

---

## Deploying

```bash
npx vercel --prod
```

Env vars are already saved in the Vercel project. No need to pass them again.

---

## Notes

- **No realtime.** If Leo and Julien are both on the board at the same time, refresh to see each other's changes.
- **Drag and drop** saves immediately. If save fails, the card reverts and shows an error.
- **Detail panel** auto-saves on every field change. No save button.
- **Signals** cycle through: Strong → Watch → Weak → unset on each click.

---

## Stack

- React + Vite
- Supabase (Postgres + Auth) — project `fbsbqqstmixjqxomrvtc`
- @dnd-kit/core for drag and drop
- Vercel for hosting
- Plumb Neon Playroom design system
