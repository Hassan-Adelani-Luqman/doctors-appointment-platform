# 🏥 Doctors Appointment Platform

A full-stack telemedicine platform that connects patients with verified doctors through video consultations. Built with Next.js 15, featuring a credit-based payment system, real-time video calls, and comprehensive admin management.

<img width="1470" alt="Screenshot 2025-05-27 at 1 18 06 PM" src="https://github.com/user-attachments/assets/a0d3d443-f5e1-433a-85a7-a76a3866858d" />

## ✨ Features

### For Patients
- 🔐 **Secure Authentication** - Sign up/sign in with Clerk authentication
- 👨‍⚕️ **Doctor Discovery** - Browse doctors by 15 medical specialties (Cardiology, Dermatology, Neurology, etc.)
- 📅 **Smart Booking System** - View real-time doctor availability and book appointments
- 💳 **Credit-Based System** - Purchase credit packages through Clerk Billing (2 credits per appointment)
- 🎥 **Video Consultations** - Secure HD video calls powered by Vonage Video API
- 📊 **Appointment Management** - Track scheduled, completed, and cancelled appointments
- 🌙 **Dark Mode** - Beautiful dark theme throughout the platform

### For Doctors
- ✅ **Verification System** - Upload credentials for admin verification
- ⏰ **Availability Management** - Set and manage consultation time slots
- 📞 **Video Sessions** - Conduct appointments via integrated video calls
- 💰 **Earnings Dashboard** - Track earnings from completed appointments
- 💵 **Payout System** - Request payouts via PayPal ($8 per credit, $2 platform fee)
- 📋 **Appointment Tracking** - View patient details and appointment history

### For Administrators
- 🔍 **Doctor Verification** - Review and approve/reject doctor applications with credential verification
- 👥 **User Management** - Manage verified doctors and their profiles
- 💸 **Payout Processing** - Review and process doctor payout requests
- 📈 **Platform Oversight** - Monitor platform activity and user base

## 🛠️ Tech Stack

### Frontend
- **Framework**: [Next.js 15](https://nextjs.org/) with React 19
- **Styling**: [Tailwind CSS 4](https://tailwindcss.com/) with custom dark theme
- **UI Components**: [shadcn/ui](https://ui.shadcn.com/) (Radix UI primitives)
- **Forms**: React Hook Form with Zod validation
- **Icons**: Lucide React
- **Date Handling**: date-fns with `@date-fns/tz`
- **Language**: TypeScript on the server (`lib/`, `actions/`), JavaScript in the UI (being migrated)

### Backend & Infrastructure
- **Database**: PostgreSQL with [Prisma ORM](https://www.prisma.io/)
- **Authentication**: [Clerk](https://clerk.com/) - User management and auth
- **Video Calls**: [Vonage Video API](https://www.vonage.com/communications-apis/video/) (formerly TokBox/OpenTok)
- **Payments**: Clerk Billing for credit purchases
- **Server Actions**: Next.js Server Actions for API routes
- **Email**: [Resend](https://resend.com/) for notifications (optional)
- **Testing**: [Vitest](https://vitest.dev/) integration tests against PostgreSQL, run in GitHub Actions

### Database Schema
- **Users** - Multi-role system (Patient, Doctor, Admin)
- **Appointments** - With video session integration
- **Availability** - Doctor time slot management
- **Credit Transactions** - Credit purchase and usage tracking
- **Payouts** - Doctor payment processing

## 🚀 Getting Started

### Prerequisites
- Node.js 20+ and npm
- PostgreSQL database (recommend [Neon](https://neon.tech/) for serverless Postgres)
- [Clerk](https://clerk.com/) account
- [Vonage](https://www.vonage.com/) Video API account
- Docker, to run the tests locally (optional)

### Environment Variables

Copy `.env.example` to `.env` and fill it in. It documents every variable:

- `DATABASE_URL`: PostgreSQL connection string
- Clerk keys, plus `CLERK_WEBHOOK_SIGNING_SECRET` for the user-sync webhook
- Vonage application ID and private key
- Optional: `RESEND_API_KEY` and `EMAIL_FROM` for email notifications,
  `NEXT_PUBLIC_APP_URL` for links in emails, and `NEXT_PUBLIC_SUPPORT_EMAIL`
  for the support address shown to users

### Installation

1. **Clone the repository**
```bash
git clone https://github.com/Hassan-Adelani-Luqman/doctors-appointment-platform.git
cd doctors-appointment-platform
```

2. **Install dependencies**
```bash
npm install
# or
yarn install
# or
pnpm install
```

3. **Set up the database**
```bash
# Apply migrations
npx prisma migrate deploy

# (Optional) Add demo doctors
npx prisma db seed

# Make your account an admin (sign in to the app once first)
npm run make-admin -- you@example.com
```

The seed creates six fictional, verified doctors with daily hours so you can
try booking straight away. They can't sign in, so nobody joins their calls.

4. **Set up the Clerk webhook** (recommended)

In the Clerk dashboard, add a webhook endpoint at
`https://<your-domain>/api/webhooks/clerk` subscribed to `user.created`,
`user.updated` and `user.deleted`, and put its signing secret in
`CLERK_WEBHOOK_SIGNING_SECRET`. Users are also created on their first visit,
so the app works without it, but profile changes and account deletions are
only synced through the webhook.

5. **Run the development server**
```bash
npm run dev
```

Open [http://localhost:3000](http://localhost:3000) to see the application.

### Testing

The tests run the real server actions against a real PostgreSQL database;
only Clerk, Vonage, email and Next's cache are replaced. They empty every
table, so they use their own database, `TEST_DATABASE_URL`, never
`DATABASE_URL`.

```bash
npm run test:db    # starts a disposable Postgres in Docker on port 55432
TEST_DATABASE_URL=postgresql://postgres:test@localhost:55432/medimeet_test npm test
```

Other checks:

```bash
npm run lint
npm run typecheck
```

GitHub Actions runs lint, the type check, the tests (in two server time
zones), a migrations-vs-schema check and a production build on every push
to `main` and every pull request.

### Deploying

The app is set up for Vercel: migrations are applied on production deploys,
and [DEPLOYMENT.md](DEPLOYMENT.md) walks through the database, Clerk, Vonage,
email and environment variables step by step.

## 📁 Project Structure

```
doctors-appointment-platform/
├── app/                          # Next.js 15 App Router
│   ├── (auth)/                   # Sign in and sign up
│   ├── (main)/
│   │   ├── admin/                # Doctor review, suspension, payouts
│   │   ├── appointments/         # Patient appointments
│   │   ├── doctor/               # Doctor dashboard, verification, update application
│   │   ├── doctors/              # Doctor listing and profiles by specialty
│   │   ├── onboarding/           # Role selection
│   │   ├── pricing/              # Credit packages
│   │   └── video-call/[appointmentId]/  # Video consultation
│   ├── api/webhooks/clerk/       # Clerk user-sync webhook
│   ├── layout.js                 # Root layout with Clerk provider
│   └── page.js                   # Landing page
├── actions/                      # Server Actions (TypeScript)
├── components/                   # Shared components and shadcn/ui
├── hooks/use-fetch.js            # Calls a server action and shows its errors
├── lib/                          # Server logic (TypeScript): credits, booking
│                                 # helpers, video access, users, email
├── prisma/
│   ├── schema.prisma
│   ├── migrations/
│   └── seed.mjs                  # Demo data
├── scripts/                      # Vercel build (with migrations), make-admin
├── tests/                        # Vitest integration tests
├── .github/workflows/ci.yml      # CI
├── vercel.json                   # Vercel build settings
└── proxy.ts                      # Clerk auth (Next.js proxy, formerly middleware)
```

## 💡 Key Workflows

### Patient Journey
1. **Sign Up** → Choose "Patient" role in onboarding
2. **Receive Credits** → Get 2 free credits on signup
3. **Browse Doctors** → Filter by specialty, view profiles
4. **Book Appointment** → Select time slot (costs 2 credits)
5. **Join Video Call** → Attend consultation at scheduled time
6. **Purchase More Credits** → Buy credit packages via Clerk Billing

### Doctor Journey
1. **Sign Up** → Choose "Doctor" role in onboarding
2. **Submit Credentials** → Upload medical credentials for verification
3. **Wait for Approval** → Admin reviews and verifies credentials (rejected applications can be updated and resubmitted)
4. **Set Availability** → Create time slots for consultations
5. **Conduct Appointments** → Join video calls with patients, then mark them complete to receive the credits (appointments left unmarked are completed automatically a day after they end)
6. **Request Payout** → Cash out earnings via PayPal ($8 per credit)

### Admin Journey
1. **Review Applications** → Verify doctor credentials
2. **Approve/Reject** → Manage doctor verification status
3. **Process Payouts** → Review and approve payout requests
4. **Monitor Platform** → Oversee verified doctors and payouts

## 💳 Credit System

- **Patient Credits**: Purchase through Clerk Billing subscription
- **Cost per Appointment**: 2 credits
- **Escrow**: credits are taken from the patient at booking and paid to the doctor when the appointment is marked complete; cancellations refund the patient
- **Doctor Earnings**: $10 per credit total
  - Platform fee: $2 per credit
  - Doctor receives: $8 per credit
- **Payout Method**: PayPal
- **Minimum Payout**: 1 credit ($8)

## 🎥 Video Integration

The platform uses **Vonage Video API** for secure, high-quality video consultations:

- **Session Creation**: Generated for each appointment via server action
- **Video Controls**: Toggle camera and microphone
- **Multi-participant**: Support for 1-on-1 consultations
- **Session Tokens**: Generated on the server for each participant, only around the appointment time, and never stored or put in URLs
- **Real-time Communication**: WebRTC-based video streaming

## 🔒 Security Features

- **Clerk Authentication**: Industry-standard auth with session management
- **Protected Routes**: Middleware-based route protection
- **Role-Based Access**: Patient, Doctor, Admin roles with specific permissions
- **Secure Video Sessions**: Token-based video access
- **Doctor Verification**: Credential review before platform access
- **Server Actions**: Backend logic protected from client manipulation

## 🎨 UI/UX Features

- **Responsive Design**: Mobile-first approach with Tailwind CSS
- **Dark Theme**: Professional dark mode throughout
- **Loading States**: Skeleton loaders and spinners for better UX
- **Toast Notifications**: User feedback for all actions (Sonner)
- **Form Validation**: Client and server-side validation with Zod
- **Accessible Components**: Radix UI primitives for accessibility

## 📋 Available Specialties

- General Medicine
- Cardiology
- Dermatology
- Endocrinology
- Gastroenterology
- Neurology
- Obstetrics & Gynecology
- Oncology
- Ophthalmology
- Orthopedics
- Pediatrics
- Psychiatry
- Pulmonology
- Radiology
- Urology

## 🤝 Contributing

Contributions are welcome! Please feel free to submit a Pull Request.

1. Fork the repository
2. Create your feature branch (`git checkout -b feature/AmazingFeature`)
3. Commit your changes (`git commit -m 'Add some AmazingFeature'`)
4. Push to the branch (`git push origin feature/AmazingFeature`)
5. Open a Pull Request

## 📄 License

This project is licensed under the MIT License - see the [LICENSE](LICENSE) file for details.

## 👤 Author

**Hassan Adelani Luqman**

- GitHub: [@Hassan-Adelani-Luqman](https://github.com/Hassan-Adelani-Luqman)

## 🙏 Acknowledgments

- [Next.js](https://nextjs.org/) - The React Framework
- [Clerk](https://clerk.com/) - Authentication and user management
- [Vonage](https://www.vonage.com/) - Video API
- [shadcn/ui](https://ui.shadcn.com/) - Beautiful UI components
- [Prisma](https://www.prisma.io/) - Next-generation ORM
- [Tailwind CSS](https://tailwindcss.com/) - Utility-first CSS framework

---

**Built with ❤️ using Next.js 15, Prisma, Clerk, and Vonage Video API**
