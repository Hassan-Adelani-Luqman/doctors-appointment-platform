# 🏥 Doctors Appointment Platform

A full-stack telemedicine platform that connects patients with verified doctors through video consultations. Built with Next.js 15, featuring a credit-based payment system, real-time video calls, and comprehensive admin management.

<img width="1470" alt="Screenshot 2025-05-27 at 1 18 06 PM" src="https://github.com/user-attachments/assets/a0d3d443-f5e1-433a-85a7-a76a3866858d" />

## ✨ Features

### For Patients
- 🔐 **Secure Authentication** - Sign up/sign in with Clerk authentication
- 👨‍⚕️ **Doctor Discovery** - Browse doctors by 14+ medical specialties (Cardiology, Dermatology, Neurology, etc.)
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
- **Date Handling**: date-fns

### Backend & Infrastructure
- **Database**: PostgreSQL with [Prisma ORM](https://www.prisma.io/)
- **Authentication**: [Clerk](https://clerk.com/) - User management and auth
- **Video Calls**: [Vonage Video API](https://www.vonage.com/communications-apis/video/) (formerly TokBox/OpenTok)
- **Payments**: Clerk Billing for credit purchases
- **Server Actions**: Next.js Server Actions for API routes

### Database Schema
- **Users** - Multi-role system (Patient, Doctor, Admin)
- **Appointments** - With video session integration
- **Availability** - Doctor time slot management
- **Credit Transactions** - Credit purchase and usage tracking
- **Payouts** - Doctor payment processing

## 🚀 Getting Started

### Prerequisites
- Node.js 18+ and npm/yarn/pnpm
- PostgreSQL database (recommend [Neon](https://neon.tech/) for serverless Postgres)
- [Clerk](https://clerk.com/) account
- [Vonage](https://www.vonage.com/) Video API account

### Environment Variables

Create a `.env` file in the root directory:

```env
# Database
DATABASE_URL="postgresql://..."

# Clerk Authentication
NEXT_PUBLIC_CLERK_PUBLISHABLE_KEY=pk_test_...
CLERK_SECRET_KEY=sk_test_...
NEXT_PUBLIC_CLERK_SIGN_IN_URL=/sign-in
NEXT_PUBLIC_CLERK_SIGN_UP_URL=/sign-up

# Vonage Video API
NEXT_PUBLIC_VONAGE_APPLICATION_ID=your_app_id
VONAGE_PRIVATE_KEY="-----BEGIN PRIVATE KEY-----\n...\n-----END PRIVATE KEY-----"
```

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
# Generate Prisma client
npx prisma generate

# Run migrations
npx prisma migrate deploy

# (Optional) Seed the database
npx prisma db seed
```

4. **Run the development server**
```bash
npm run dev
# or
yarn dev
# or
pnpm dev
```

Open [http://localhost:3000](http://localhost:3000) to see the application.

### Build for Production

```bash
npm run build
npm start
```

## 📁 Project Structure

```
doctors-appointment-platform/
├── app/                          # Next.js 15 App Router
│   ├── (auth)/                   # Authentication routes
│   │   ├── sign-in/              # Sign in page
│   │   └── sign-up/              # Sign up page
│   ├── (main)/                   # Protected routes
│   │   ├── admin/                # Admin dashboard
│   │   ├── appointments/         # Patient appointments
│   │   ├── doctor/               # Doctor dashboard
│   │   │   ├── _components/      # Earnings, availability, appointments
│   │   │   └── verification/     # Doctor verification page
│   │   ├── doctors/              # Doctor listing and profiles
│   │   │   ├── [specialty]/      # Filter by specialty
│   │   │   └── components/       # Doctor cards
│   │   ├── onboarding/           # User role selection
│   │   ├── pricing/              # Credit packages
│   │   └── video-call/           # Video consultation interface
│   ├── globals.css               # Global styles
│   ├── layout.js                 # Root layout with Clerk provider
│   └── page.js                   # Landing page
├── actions/                      # Server Actions
│   ├── admin.js                  # Admin operations
│   ├── appointments.js           # Booking and management
│   ├── credits.js                # Credit transactions
│   ├── doctor.js                 # Doctor operations
│   ├── doctors-listing.js        # Doctor listings
│   ├── onboarding.js             # User onboarding
│   ├── patient.js                # Patient operations
│   └── payout.js                 # Payout processing
├── components/                   # Reusable components
│   ├── ui/                       # shadcn/ui components
│   ├── appointment-card.jsx      # Appointment display
│   ├── header.jsx                # Navigation header
│   ├── page-header.jsx           # Page titles
│   └── pricing.jsx               # Clerk pricing table
├── hooks/                        # Custom React hooks
│   └── use-fetch.js              # Server action wrapper
├── lib/                          # Utilities
│   ├── checkUser.js              # User verification
│   ├── data.js                   # Static content (features, testimonials)
│   ├── prisma.js                 # Prisma client singleton
│   ├── schema.js                 # Zod validation schemas
│   ├── specialities.js           # Medical specialties list
│   └── utils.js                  # Helper functions
├── prisma/                       # Database
│   ├── schema.prisma             # Database schema
│   └── migrations/               # Migration history
├── public/                       # Static assets
├── middleware.js                 # Clerk auth middleware
└── package.json                  # Dependencies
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
3. **Wait for Approval** → Admin reviews and verifies credentials
4. **Set Availability** → Create time slots for consultations
5. **Conduct Appointments** → Join video calls with patients
6. **Request Payout** → Cash out earnings via PayPal ($8 per credit)

### Admin Journey
1. **Review Applications** → Verify doctor credentials
2. **Approve/Reject** → Manage doctor verification status
3. **Process Payouts** → Review and approve payout requests
4. **Monitor Platform** → Oversee verified doctors and payouts

## 💳 Credit System

- **Patient Credits**: Purchase through Clerk Billing subscription
- **Cost per Appointment**: 2 credits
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
- **Session Tokens**: Secure token-based authentication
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
