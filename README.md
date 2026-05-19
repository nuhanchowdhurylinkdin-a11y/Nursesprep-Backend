# NursesPrep — Backend API

<p align="center">
  <img src="https://img.shields.io/badge/NestJS-11-E0234E?style=for-the-badge&logo=nestjs&logoColor=white" />
  <img src="https://img.shields.io/badge/TypeScript-5.7-3178C6?style=for-the-badge&logo=typescript&logoColor=white" />
  <img src="https://img.shields.io/badge/PostgreSQL-Supabase-4169E1?style=for-the-badge&logo=postgresql&logoColor=white" />
  <img src="https://img.shields.io/badge/Redis-7-DC382D?style=for-the-badge&logo=redis&logoColor=white" />
  <img src="https://img.shields.io/badge/Docker-Compose-2496ED?style=for-the-badge&logo=docker&logoColor=white" />
  <img src="https://img.shields.io/badge/Stripe-Payments-635BFF?style=for-the-badge&logo=stripe&logoColor=white" />
</p>

A production-grade REST API powering a nurse licensing exam preparation platform. Download the live app:

<p align="center">
  <a href="https://apps.apple.com/us/app/nursesprep/id6764493468">
    <img src="https://img.shields.io/badge/App_Store-Download-0D96F6?style=for-the-badge&logo=apple&logoColor=white" />
  </a>
  &nbsp;
  <a href="https://play.google.com/store/apps/details?id=com.nursesprep.app">
    <img src="https://img.shields.io/badge/Google_Play-Download-3DDC84?style=for-the-badge&logo=google-play&logoColor=white" />
  </a>
</p> Built with NestJS and TypeScript, the backend handles everything from JWT-based authentication and subscription billing to a multi-mode question-practice engine and real-time upload progress via WebSockets.

---

## Table of Contents

- [Features](#features)
- [Architecture Overview](#architecture-overview)
- [Tech Stack](#tech-stack)
- [Project Structure](#project-structure)
- [Getting Started](#getting-started)
  - [Prerequisites](#prerequisites)
  - [Environment Variables](#environment-variables)
  - [Running Locally](#running-locally)
  - [Running with Docker](#running-with-docker)
- [API Modules](#api-modules)
- [Testing](#testing)
- [CI/CD](#cicd)

---

## Features

### Authentication & Security
- Email/password signup with OTP email verification
- Google and Apple social sign-in via Firebase ID token
- Dual JWT strategy — short-lived access tokens + rotating refresh tokens
- Forgot password / OTP-based reset flow
- Role-based access control (`Student`, `Admin`)
- IP-aware session tracking

### Questions & Practice Engine
- Admin question bank with categories, topics, difficulty levels, and nursing license types
- Bulk CSV/PDF import processed asynchronously via BullMQ job queues
- Real-time upload progress streamed to the client over Socket.IO WebSockets
- Three practice modes with per-session analytics
- Streak tracking, daily goals, topic mastery, and performance trends
- Full exam simulation with timed sessions and detailed results

### Subscriptions & Payments
- Stripe-powered subscription plans (monthly / annual)
- Stripe Webhook handler for subscription lifecycle events
- RevenueCat webhook integration for mobile in-app purchases
- Automated refund processing with failure tracking

### Notifications & Messaging
- Firebase Admin SDK push notifications
- Nodemailer transactional emails with admin-editable HTML templates stored in the database

### Library
- Educational material management (PDFs, videos, articles)
- User bookmarks, versioned content, and search history
- Cloudinary media upload and storage

### Caching & Background Jobs
- Redis 7 used as both a cache layer (`@nestjs/cache-manager`) and a BullMQ job queue backend
- API responses cached in Redis to reduce database round-trips
- Asynchronous job queues for bulk question imports (CSV/PDF), keeping HTTP responses instant
- Nightly scheduled jobs: subscription expiry cleanup, automated free-plan migration
- Daily practice reminder cron job dispatched via queue workers

### Admin Dashboard APIs
- Student performance analytics
- Question performance metrics
- User management (filter, search, view exam history)
- App settings, feature toggles, trial management
- Legal documents and email template management

---

## Architecture Overview

```
┌─────────────────────────────────────────────────────────────┐
│                       Mobile / Web Client                   │
└─────────────────────────┬───────────────────────────────────┘
                          │ REST + WebSocket
┌─────────────────────────▼───────────────────────────────────┐
│                   NestJS Application                         │
│                                                             │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌───────────┐  │
│  │   Auth   │  │Questions │  │ Practice │  │   Exam    │  │
│  └──────────┘  └──────────┘  └──────────┘  └───────────┘  │
│  ┌──────────┐  ┌──────────┐  ┌──────────┐  ┌───────────┐  │
│  │  Users   │  │ Library  │  │  Subs.   │  │  Refund   │  │
│  └──────────┘  └──────────┘  └──────────┘  └───────────┘  │
│  ┌──────────┐  ┌──────────┐  ┌──────────────────────────┐  │
│  │  Notif.  │  │   Mail   │  │    Admin (settings,       │  │
│  └──────────┘  └──────────┘  │    reports, users)        │  │
│                              └──────────────────────────┘  │
│                  ┌────────────────────────────┐            │
│                  │   BullMQ (Job Queue)        │            │
│                  │   Socket.IO Gateway         │            │
│                  └────────────────────────────┘            │
└────────┬─────────────────┬───────────────────┬─────────────┘
         │                 │                   │
   ┌─────▼─────┐    ┌──────▼──────┐    ┌──────▼──────┐
   │ PostgreSQL │    │    Redis    │    │  Cloudinary  │
   │ (Supabase) │    │(Cache+Queue)│    │   (Media)   │
   └───────────┘    └─────────────┘    └─────────────┘
         │                                    │
   ┌─────▼─────┐    ┌─────────────┐    ┌──────▼──────┐
   │  Firebase  │    │   Stripe    │    │  RevenueCat  │
   │  (Push)    │    │ (Payments)  │    │  (Mobile IAP)│
   └───────────┘    └─────────────┘    └─────────────┘
```

---

## Tech Stack

| Layer | Technology |
|---|---|
| Framework | NestJS 11, TypeScript 5.7 |
| Database | PostgreSQL via TypeORM (Supabase self-hosted) |
| Caching & Queues | Redis 7, BullMQ, `@nestjs/cache-manager` |
| Authentication | Passport.js, JWT (access + refresh), Firebase Admin SDK |
| Payments | Stripe, RevenueCat |
| Media Storage | Cloudinary |
| Email | Nodemailer (Gmail SMTP) |
| Push Notifications | Firebase Cloud Messaging |
| Real-time | Socket.IO WebSockets |
| Containerisation | Docker, Docker Compose |
| CI/CD | GitHub Actions → SSH deploy to VPS |
| Validation | `class-validator`, `class-transformer` |
| Testing | Jest, Supertest |

---

## Project Structure

```
src/
├── app.module.ts              # Root module — wires all modules together
├── main.ts                   # Bootstrap, CORS, global pipes & filters
│
├── auth/                     # JWT auth, OTP, Google/Apple login
├── users/                    # User profile management
├── questions/                # Question bank, bulk import, WebSocket gateway
├── practice/                 # Practice sessions, history, analytics
├── exam/                     # Exam simulation and results
├── library/                  # Educational materials and bookmarks
├── subscription/             # Stripe subscription plans and lifecycle
├── refund/                   # Refund and failed payment management
├── notification/             # Firebase push notifications
├── mail/                     # Email service with DB-backed templates
│
├── admin-settings/           # App settings, email templates, legal docs
├── admin-user-manage/        # Admin user management and analytics
├── admin-report/             # Question and student performance reports
│
├── common/                   # Guards, decorators, interceptors, filters, enums
│   ├── decorator/
│   ├── enums/
│   ├── filters/
│   ├── guard/
│   ├── interceptors/
│   └── strategy/             # JWT access + refresh strategies
│
└── config/                   # Service configuration factories
    ├── database.config.ts
    ├── redis.config.ts
    ├── mail.config.ts
    ├── stripe.config.ts
    ├── firebase.config.ts
    ├── cloudinary.provider.ts
    └── jwt-*.config.ts
```

---

## Getting Started

### Prerequisites

- Node.js 20+
- npm
- Docker & Docker Compose (for containerised setup)
- A running PostgreSQL instance (or Supabase project)
- A running Redis instance

### Environment Variables

Copy `.env.example` and fill in your credentials:

```bash
cp .env.example .env
```

See [`.env.example`](.env.example) for all required variables and descriptions.

### Running Locally

> **Redis is required.** The app uses Redis for caching and the BullMQ job queue. It will crash on startup if Redis is not reachable at the host/port configured in `.env`. Start Redis before running the app:
>
> ```bash
> # macOS (Homebrew)
> brew services start redis
>
> # Ubuntu / Debian
> sudo systemctl start redis
>
> # Or run directly
> redis-server
> ```
>
> Verify it is up with `redis-cli ping` — you should see `PONG`.

```bash
# 1. Install dependencies
npm install

# 2. Start in development (watch) mode
npm run start:dev

# 3. Build for production
npm run build
npm run start:prod
```

The API will be available at `http://localhost:3000`.

### Running with Docker

The `docker-compose.yml` spins up the NestJS application and a Redis container. It expects the database to be available at the host configured in `.env` (Supabase or any external PostgreSQL).

```bash
# Build and start all services
docker-compose up --build -d

# Tail logs
docker-compose logs -f app

# Stop all services
docker-compose down
```

---

## API Modules

| Module | Base Path | Description |
|---|---|---|
| Auth | `/auth` | Signup, login, OTP verification, token refresh, Google/Apple SSO, password management |
| Users | `/users` | Profile retrieval and updates, avatar upload |
| Questions | `/questions` | CRUD, bulk CSV/PDF import, category/topic/difficulty management |
| Practice | `/practice` | Start/resume sessions, submit answers, history, performance trends |
| Exam | `/exam` | Create and submit timed exams, view results |
| Library | `/library` | Browse/upload materials, bookmarks, search |
| Subscription | `/subscription` | View and manage subscription plans, Stripe checkout |
| Refund | `/refund` | Initiate and track refund requests |
| Notification | `/notification` | Send and list push notifications |
| Admin — Settings | `/admin-settings` | App settings, feature flags, email templates, legal docs |
| Admin — Users | `/admin-user-manage` | List, filter, and inspect user accounts |
| Admin — Reports | `/admin-report` | Student and question performance analytics |

> A full Postman collection covering all 16 API groups is available at [`/postman/nursesprep-api.postman_collection.json`](./postman/nursesprep-api.postman_collection.json). Additional per-module collections are in the [`/postman`](./postman/) directory.

---

## Testing

```bash
# Unit tests
npm run test

# Unit tests in watch mode
npm run test:watch

# End-to-end tests
npm run test:e2e

# Coverage report
npm run test:cov
```

---

## CI/CD

On every push to `main`, a GitHub Actions workflow:

1. Connects to the VPS over SSH
2. Pulls the latest code
3. Rebuilds the Docker image
4. Restarts the containers with zero-downtime via `docker-compose`

Secrets (`VPS_HOST`, `VPS_PASSWORD`) are stored securely in GitHub repository settings — no credentials are committed to the repository.

---

## Author

**MD Ali Nuhan Chowdhury**
Full-Stack Developer — Fully designed and developed this project end-to-end.

| | |
|---|---|
| Email | [nuhanchowdhurylinkdin@gmail.com](mailto:nuhanchowdhurylinkdin@gmail.com) |
| Website | [www.nursesprep.com](https://www.nursesprep.com) |
| GitHub | [github.com/nuhanchowdhurylinkdin-a11y](https://github.com/nuhanchowdhurylinkdin-a11y) |
| LinkedIn | [linkedin.com/in/nuhanchowdhury](https://linkedin.com/in/nuhanchowdhury) |

---

## License

Copyright © 2026 NursesPrep LLC. All rights reserved.

This repository is shared publicly for portfolio purposes. The source code may not be copied, modified, or redistributed without explicit written permission from the copyright holder.
