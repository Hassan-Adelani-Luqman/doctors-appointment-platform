# Deploying MediMeet to Vercel

This guide takes the app from a GitHub repository to a production deployment
on Vercel. Allow about an hour the first time, mostly for setting up Clerk
and your domain.

## What you need

- A Vercel account with access to this repository on GitHub
- A domain name (Clerk production instances require one)
- A PostgreSQL database that Vercel can reach. [Neon](https://neon.tech) is
  recommended; it is available from the Vercel Marketplace.
- A [Clerk](https://clerk.com) account
- A [Vonage](https://www.vonage.com/communications-apis/video/) account with
  Video API access
- Optional: a [Resend](https://resend.com) account, for email notifications

## Before you deploy this branch over an existing database

This release includes 7 database migrations, several of which change data:
they convert payout amounts to cents, mark previously suspended doctors as
`SUSPENDED`, and drop the stored video token column. Migrations only move
forward, so **take a backup first** (in Neon: create a branch of the
production database).

## 1. Database

1. Create a Neon project in the region closest to your users. If you use the
   Vercel Marketplace integration, it adds the connection strings to your
   Vercel project for you; check the variable names it created.
2. Note two connection strings:
   - The **pooled** one (its host contains `-pooler`). Use it as
     `DATABASE_URL`: serverless functions open many short-lived connections,
     and the pooler keeps that within the database's limits.
   - The **direct** one. Use it as `DIRECT_URL`: Prisma Migrate needs a direct
     connection. The integration may call it `DATABASE_URL_UNPOOLED`.
3. In Vercel, set the function region (Project Settings → Functions) to the
   same region as the database. Every request makes several database
   queries, so a distant region slows every page.

**Preview deployments.** Migrations run automatically for production
deployments only (see `scripts/vercel-build.mjs`), so a pull request can never
change the production database before it is merged. If you want working
previews, give the Preview environment its own database (a Neon branch works
well), point its `DATABASE_URL` and `DIRECT_URL` at it, and set
`MIGRATE_ON_BUILD=true` for Preview. Never point Preview at the production
database with `MIGRATE_ON_BUILD=true`.

## 2. Clerk

1. Create a **production instance** for the application and add your domain.
   Clerk lists DNS records to add at your domain registrar.
2. From the instance's API keys page, copy the publishable key (`pk_live_…`)
   and the secret key (`sk_live_…`).
3. **Billing.** Enable Clerk Billing and create plans whose keys are exactly
   `free_user`, `standard` and `premium`. Patients receive 0, 10 and 24
   credits a month on those plans; other keys receive nothing.
4. **Webhook.** Add an endpoint at `https://<your-domain>/api/webhooks/clerk`,
   subscribed to `user.created`, `user.updated` and `user.deleted`, and copy
   its signing secret (`whsec_…`). Without it the app still works, but profile
   changes and account deletions are not synced.

## 3. Vonage Video

1. Create an application with the Video capability.
2. Copy the application ID, and download the private key file.
3. You will paste the whole key, including the `-----BEGIN PRIVATE KEY-----`
   and `-----END PRIVATE KEY-----` lines, into `VONAGE_PRIVATE_KEY`. Either
   multi-line or one line with `\n` escapes works.

## 4. Email (optional)

1. In Resend, add and verify the domain you will send from.
2. Create an API key.
3. Choose a sender address on that domain, for example
   `MediMeet <notifications@your-domain.com>`.

Without these settings, the app runs normally and simply sends no emails.

## 5. Create the Vercel project

1. In Vercel, choose **Add New → Project** and import the repository.
2. Leave the build settings as detected. `vercel.json` sets the build command
   to `npm run vercel-build`, which applies migrations before building, and
   `package.json` selects Node.js 24.
3. Add the environment variables below for the **Production** environment
   (and Preview, if you set it up as described in step 1).

| Variable | Value | Required |
|---|---|---|
| `DATABASE_URL` | Pooled connection string | Yes |
| `DIRECT_URL` | Direct connection string | Yes, with a pooled `DATABASE_URL` |
| `NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY` | `pk_live_…` | Yes |
| `CLERK_SECRET_KEY` | `sk_live_…` | Yes |
| `NEXT_PUBLIC_CLERK_SIGN_IN_URL` | `/sign-in` | Yes |
| `NEXT_PUBLIC_CLERK_SIGN_UP_URL` | `/sign-up` | Yes |
| `CLERK_WEBHOOK_SIGNING_SECRET` | `whsec_…` | Recommended |
| `NEXT_PUBLIC_VONAGE_APPLICATION_ID` | Vonage application ID | Yes |
| `VONAGE_PRIVATE_KEY` | Vonage private key | Yes |
| `RESEND_API_KEY` | `re_…` | For emails |
| `EMAIL_FROM` | Sender address on your verified domain | For emails |
| `NEXT_PUBLIC_APP_URL` | `https://<your-domain>`, used in email links | Optional: defaults to the Vercel production URL |
| `NEXT_PUBLIC_SUPPORT_EMAIL` | Support address shown to users | Optional: support links are hidden without it |
| `CRON_SECRET` | A long random string, e.g. from `openssl rand -hex 32` | Yes, for the daily auto-complete job |
| `MIGRATE_ON_BUILD` | `true` | Preview only, with its own database |

Variables starting with `NEXT_PUBLIC_` are built into the pages, so after
changing one, redeploy for it to take effect.

4. Deploy. The build log shows the migrations being applied, then the
   Next.js build.
5. Add your domain to the Vercel project (Settings → Domains), the same
   domain you configured in Clerk.

## 6. After the first deploy

1. **Create your admin account.** Sign in to the live site once with the
   account you want to use as admin, without choosing a role. Then, from your
   machine, run:

   ```bash
   DATABASE_URL="<direct connection string>" npm run make-admin -- you@example.com
   ```

   Use a separate account from any you use as a patient or doctor; the
   script refuses to convert those.

2. **Do not run `npx prisma db seed` against production.** It creates
   fictional demo doctors that patients could book.

3. **Try the main flows** with two browsers or two people:
   - Sign up as a patient, and subscribe to a plan to receive credits.
   - Sign up as a doctor and apply; approve the application as admin.
   - As the doctor, set availability. As the patient, book a slot.
   - Join the video call from both sides. This is the first test of the video
     integration with real Vonage credentials, so check camera, microphone
     and that each side sees the other.
   - After the end time, mark the appointment complete as the doctor, and
     check the doctor's earnings and a payout request.
   - Cancel a different booking and check the patient's credits come back.
   - If email is configured, check the booking and cancellation emails.

## Things to know in production

- **Doctors are paid when an appointment is completed.** Doctors can mark
  it complete after it ends; if they don't, a daily cron job
  (`vercel.json`, 03:00 UTC) completes it and pays them 24 hours after the
  end. Vercel only runs cron jobs on production deployments, and sends
  `CRON_SECRET` with each call; you can see the runs under Settings → Cron
  Jobs. Patients can't cancel once an appointment has started, so a doctor
  who never showed up is still paid after 24 hours unless an admin or the
  doctor cancels it first.
- **Clerk webhook deliveries** can be inspected and replayed in the Clerk
  dashboard if one fails.
- **Logs.** Server errors, including failed emails and webhooks, appear in
  the Vercel project's Logs tab.
- **CI.** `.github/workflows/ci.yml` runs lint, the type check, the tests and
  a build on every pull request. Consider requiring it to pass before
  merging (GitHub → Settings → Branches).
