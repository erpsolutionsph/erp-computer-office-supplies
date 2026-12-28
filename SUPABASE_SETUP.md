# ERP Supabase setup

## Project and database

- Supabase project: `gmundtqdesmliwmeuhkx`
- Project URL: `https://gmundtqdesmliwmeuhkx.supabase.co`
- The migration `supabase/migrations/202612290001_admin_erp.sql` has been applied to this project.
- The three administrator Auth users and corresponding `admin_profiles` have been provisioned. Their passwords are private and must not be written in this repository or sent in chat.

## Browser client configuration

`assets/supabase-config.js` contains the project URL and the **publishable** key. Publishable keys are expected to be visible in a static site; table security is enforced by the SQL migration's Row Level Security (RLS) policies.

Never put a Supabase secret/service-role key, database password, or admin password into browser code, GitHub, or this repository.

## Auth settings to verify

In Supabase Dashboard → Authentication → Sign-in / Providers → Email:

- Keep email/password sign-in enabled.
- Disable public sign-ups; only the three manually provisioned admins should be able to access the application.
- The internal `@admins.erp.invalid` identities cannot receive mail, so keep users auto-confirmed. Admin password resets must be performed by a project owner through Supabase Dashboard.

No OAuth redirect is needed for this password-only flow. The frontend requests a direct password session and does not use URL auth callbacks.

## Verification before deployment

1. Verify Authentication → Users lists all three admins and SQL Editor confirms there is one active `admin_profiles` row for each.
2. Serve the site locally over HTTP. A wrong password must keep the entire site hidden; a valid admin should see the app and shared dashboard.
3. Create a test quotation and verify the PDF uses the ERP logo and the signed-in administrator's full name in the server-controlled, non-editable **Conformed By** field.
4. Verify another admin can see the saved inquiry, quote, inventory item, and activity record.
5. Only after these checks, deploy the committed files to GitHub Pages.

The dashboard uses Supabase shared tables with RLS, not per-browser storage. The conformed-by name and quotation number are server-controlled.
