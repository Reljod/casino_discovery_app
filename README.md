# Casino Discovery Dashboard

A full-stack Next.js dashboard application with widgets, charts, and an AI pipeline router for discovering and ranking casino offers.

## Tech Stack

- **Next.js 16** - React framework with App Router
- **TypeScript** - Type safety
- **Tailwind CSS** - Styling
- **shadcn/ui** - UI components
- **Supabase** - Backend as a service
- **Drizzle ORM** - Database ORM
- **Recharts** - Chart library
- **Trigger.dev** - Background job processing
- **LangChain** - AI/LLM integration
- **Perplexity AI** - AI search capabilities
- **XAI/Grok** - AI ranking capabilities

## Prerequisites

- **Node.js 18+** 
- **npm** or **yarn**
- **Supabase account** - For database and backend services
- **Trigger.dev account** - For background job processing
- **AI API Keys**:
  - Perplexity API key (or PPLX API key)
  - XAI API key or Grok API key (for ranking)

## Getting Started

### 1. Clone the Repository

```bash
git clone <repository-url>
cd casino_discovery_app
```

### 2. Install Dependencies

```bash
npm install
```

### 3. Set Up Environment Variables

Create a `.env.local` file in the root directory with the following variables:

```env
# Supabase Configuration
NEXT_PUBLIC_SUPABASE_URL=your_supabase_project_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key

# Database Connection
DATABASE_URL=postgresql://user:password@host:port/database

# AI API Keys (at least one of each pair is required)
# Perplexity API (use either PPLX_API_KEY or PERPLEXITY_API_KEY)
PPLX_API_KEY=your_perplexity_api_key
# OR
PERPLEXITY_API_KEY=your_perplexity_api_key

# XAI or Grok API (use either XAI_API_KEY or GROK_API_KEY)
XAI_API_KEY=your_xai_api_key
# OR
GROK_API_KEY=your_grok_api_key

# Trigger.dev (optional - for local development)
TRIGGER_SECRET_KEY=your_trigger_secret_key
```

**Note:** You can get your Supabase credentials from your [Supabase Dashboard](https://app.supabase.com). The Trigger.dev project ID is already configured in `trigger.config.ts`.

### 4. Set Up the Database

#### Option A: Using Drizzle Migrations (Recommended)

1. Ensure your `DATABASE_URL` is set in `.env.local`
2. Generate migrations from your schema:
```bash
npx drizzle-kit generate
```
3. Apply migrations to your database:
```bash
npx drizzle-kit push
```

#### Option B: Manual Migration

If you prefer to run migrations manually, you can find SQL migration files in the `drizzle/` directory. Run them in order against your PostgreSQL database.

### 5. Set Up Trigger.dev (Optional for Local Development)

If you want to run Trigger.dev tasks locally:

1. Install Trigger.dev CLI:
```bash
npm install -g @trigger.dev/cli
```

2. Login to Trigger.dev:
```bash
npx trigger.dev@latest login
```

3. Link your project:
```bash
npx trigger.dev@latest link
```

### 6. Run the Development Server

```bash
npm run dev
```

The application will be available at [http://localhost:3000](http://localhost:3000) and will automatically redirect to `/dashboard`.

### 7. Run Trigger.dev Tasks (Optional)

If you want to run background tasks locally, start the Trigger.dev dev server in a separate terminal:

```bash
npx trigger.dev@latest dev
```

## Available Scripts

- `npm run dev` - Start Next.js development server
- `npm run build` - Build the application for production
- `npm run start` - Start the production server
- `npm run lint` - Run ESLint to check for code issues

## Project Structure

```
├── app/
│   ├── api/                      # API routes
│   │   ├── ai-pipeline/          # AI pipeline endpoint
│   │   ├── casino-offers/        # Casino offers endpoints
│   │   ├── casinos/              # Casino endpoints
│   │   └── dashboard/            # Dashboard data endpoints
│   ├── dashboard/
│   │   └── page.tsx              # Main dashboard page
│   ├── layout.tsx                # Root layout
│   ├── page.tsx                  # Home page (redirects to dashboard)
│   └── globals.css                # Global styles
├── components/
│   ├── modals/                   # Modal components
│   ├── providers/                # React providers (Query, etc.)
│   ├── ui/                       # shadcn/ui components
│   └── widgets/                  # Dashboard widgets
├── lib/
│   ├── db/                       # Drizzle ORM setup and schema
│   ├── queries/                  # Database query functions
│   ├── supabase.ts               # Supabase client
│   └── utils.ts                  # Utility functions
├── trigger/                      # Trigger.dev background tasks
│   ├── cron-pipeline.ts          # Scheduled daily pipeline
│   ├── discover-casinos.ts       # Casino discovery task
│   ├── fetch-casino-offers.ts    # Casino offers fetching task
│   └── rank-casino-offers.ts     # Casino offers ranking task
├── drizzle/                      # Database migrations
├── drizzle.config.ts             # Drizzle configuration
└── trigger.config.ts             # Trigger.dev configuration
```

## Features

### Dashboard Widgets

- **Stats Widgets** - Display key metrics (Total Casinos, Active Users, Revenue)
- **Line Chart** - Monthly trends visualization
- **Bar Chart** - Weekly activity
- **US Map** - Geographic distribution visualization
- **Data Table** - Top casinos and offers listing
- **Recent Activities** - Recent discovery activities

### Background Tasks

The application includes several Trigger.dev background tasks:

- **Cron Pipeline** - Runs daily at 3:00 AM UTC to discover casinos, fetch offers, and rank them
- **Discover Casinos** - Uses AI to discover new casinos
- **Fetch Casino Offers** - Fetches offers for discovered casinos
- **Rank Casino Offers** - Ranks casino offers using AI

### API Endpoints

- `POST /api/ai-pipeline` - Trigger the AI pipeline asynchronously
- `GET /api/dashboard` - Get dashboard statistics
- `GET /api/casinos/[id]` - Get casino details
- `GET /api/casino-offers/[id]` - Get casino offer details
- `GET /api/top-offers` - Get top casino offers
- `GET /api/weekly-activity` - Get weekly activity data
- `GET /api/recent-activities` - Get recent activities

## Database Schema

The application uses Drizzle ORM with PostgreSQL. Key tables include:

- `casinos` - Casino information
- `casino_offers` - Casino offers and promotions
- `casino_offers_ranking` - Rankings for casino offers
- `cron_runs` - Tracking of scheduled pipeline runs

See `lib/db/schema.ts` for the complete schema definition.

## Troubleshooting

### Database Connection Issues

- Verify your `DATABASE_URL` is correctly formatted: `postgresql://user:password@host:port/database`
- Ensure your database is accessible from your network
- Check that migrations have been applied

### Trigger.dev Tasks Not Running

- Ensure you're logged into Trigger.dev: `npx trigger.dev@latest login`
- Verify your project is linked: `npx trigger.dev@latest link`
- Check that the Trigger.dev dev server is running if testing locally

### AI API Issues

- Verify your API keys are correctly set in `.env.local`
- Check that at least one API key from each pair (Perplexity and XAI/Grok) is provided
- Ensure your API keys have sufficient credits/quota

### Build Errors

- Clear `.next` directory and rebuild: `rm -rf .next && npm run build`
- Ensure all dependencies are installed: `npm install`
- Check Node.js version matches requirements (18+)

## Production Deployment

1. Build the application:
```bash
npm run build
```

2. Set all environment variables in your hosting platform

3. Run database migrations:
```bash
npx drizzle-kit push
```

4. Deploy Trigger.dev tasks:
```bash
npx trigger.dev@latest deploy
```

5. Start the production server:
```bash
npm run start
```

## Notes

- Authentication is not implemented - the app automatically goes to the dashboard
- The application uses real data from Supabase when properly configured
- Background tasks run on Trigger.dev's infrastructure
- The cron pipeline runs automatically daily at 3:00 AM UTC

