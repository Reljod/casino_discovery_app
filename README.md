# Casino Discovery Dashboard

A full-stack Next.js dashboard application with widgets, charts, and an AI pipeline router.

## Tech Stack

- **Next.js 16** - React framework with App Router
- **TypeScript** - Type safety
- **Tailwind CSS** - Styling
- **shadcn/ui** - UI components
- **Supabase** - Backend as a service
- **Drizzle ORM** - Database ORM
- **Recharts** - Chart library

## Getting Started

### Prerequisites

- Node.js 18+ 
- npm or yarn
- Supabase account (optional for now)

### Installation

1. Install dependencies:
```bash
npm install
```

2. Set up environment variables:
Create a `.env.local` file in the root directory:
```env
NEXT_PUBLIC_SUPABASE_URL=your_supabase_url
NEXT_PUBLIC_SUPABASE_ANON_KEY=your_supabase_anon_key
DATABASE_URL=your_database_connection_string
```

3. Run the development server:
```bash
npm run dev
```

4. Open [http://localhost:3000](http://localhost:3000) in your browser.

The app will automatically redirect to `/dashboard`.

## Features

### Dashboard Widgets

- **Stats Widgets** - Display key metrics (Total Casinos, Active Users, Revenue)
- **Line Chart** - Monthly trends visualization
- **Pie Chart** - Game distribution
- **Bar Chart** - Weekly activity
- **Data Table** - Top casinos listing

All widgets currently use mock data.

### AI Pipeline Router

The AI pipeline can be triggered via a POST request to `/api/ai-pipeline`:

```bash
curl -X POST http://localhost:3000/api/ai-pipeline \
  -H "Content-Type: application/json" \
  -d '{"data": "your data here"}'
```

The endpoint returns immediately (202 Accepted) and processes the request asynchronously in the background.

## Project Structure

```
├── app/
│   ├── api/
│   │   └── ai-pipeline/
│   │       └── route.ts          # AI pipeline POST endpoint
│   ├── dashboard/
│   │   └── page.tsx              # Dashboard page
│   ├── layout.tsx                # Root layout
│   ├── page.tsx                  # Home (redirects to dashboard)
│   └── globals.css               # Global styles
├── components/
│   ├── ui/                       # shadcn/ui components
│   └── widgets/                  # Dashboard widgets
├── lib/
│   ├── db/                       # Drizzle ORM setup
│   ├── supabase.ts               # Supabase client
│   └── utils.ts                  # Utility functions
└── drizzle.config.ts             # Drizzle configuration
```

## Database Setup

To set up the database with Drizzle:

1. Configure your `DATABASE_URL` in `.env.local`
2. Generate migrations:
```bash
npx drizzle-kit generate
```
3. Apply migrations:
```bash
npx drizzle-kit push
```

## Development

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm run start` - Start production server
- `npm run lint` - Run ESLint

## Notes

- Authentication is not implemented - the app automatically goes to the dashboard
- All widget data is currently mocked
- The AI pipeline endpoint is a template and can be extended with actual AI processing logic

