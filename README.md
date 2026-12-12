# Gatherly

Gatherly uses Supabase Auth and PostgreSQL. Use Node.js 22 or newer.

1. Create a Supabase project. Apply the SQL files in supabase/migrations in filename order.
2. Copy .env.example to .env and populate SUPABASE_URL and SUPABASE_PUBLISHABLE_KEY from the project Connect panel.
3. Run npm start and open http://127.0.0.1:3001. Register, verify your email, sign in, and submit onboarding.
4. In Supabase SQL Editor, promote the intended account once using its UUID from Authentication > Users:

   UPDATE public.gatherly_members SET role = 'admin', state = 'active'
   WHERE id = '<verified owner UUID>';

5. Reload /admin. Approve or block participant accounts there.

The app serves one outing. New accounts are pending until an admin approves them. The Supabase project controls email confirmation, password rules and Auth rate limits. Local sessions expire after the access token expires and require another sign-in. Keep this loopback build local. Hosting and production session handling are pending.

npm run check and npm test verify the Node source and demo RSVP regression tests. The migration and hosted auth flows require a provisioned Supabase project for integration testing. The RSVP regression tests exercise fixtures only. Optional Tailwind build: npm install && npm run build.

See SRS_STATUS.md for the implementation and verification status.


Web Push requires the GATHERLY_PUSH_PUBLIC, GATHERLY_PUSH_PRIVATE and GATHERLY_PUSH_WORKER variables
and the SHA-256 digest of the worker secret provisioned by the project admin in the worker-secret table.
Configure GATHERLY_PUSH_SUBJECT with a contact URI when publishing. Keep the worker and private keys
server side. The worker is part of the local Node process and processes pending jobs while it is running.
Recap files are generated on the host and expire from memory after 15 minutes or on restart.
