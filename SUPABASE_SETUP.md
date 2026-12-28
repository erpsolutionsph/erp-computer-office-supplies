# ERP Supabase setup (required before deployment)

The site intentionally stays locked until Supabase is configured. Do not place admin passwords or a Supabase `service_role` key in website files.

## 1. Create the project and database

1. Create a Supabase project and keep its database password private.
2. Open **SQL Editor** and run `supabase/migrations/202612290001_admin_erp.sql`.
3. In **Authentication → Settings**, disable public sign-ups. This site only signs in existing admins.
4. Under **Authentication → URL Configuration**, add these redirect URLs:
   - `https://erpsolutionsph.github.io/erp-computer-office-supplies/`
   - `http://localhost:4174/` (local testing)

## 2. Provision the three administrator accounts

The username list is in the browser UI, but the passwords are never stored in the repository. The previously shared passwords should be considered exposed and replaced with new, unique passwords.

In **Authentication → Users**, manually create and auto-confirm these accounts with newly chosen passwords:

| Display name / username | Internal sign-in email |
| --- | --- |
| Emmark Reyes | `emmark.reyes@admins.erp.invalid` |
| Jeffrey Ponce | `jeffrey.ponce@admins.erp.invalid` |
| Ralph Frisnedi | `ralph.frisnedi@admins.erp.invalid` |

These non-deliverable aliases are used only to let the name dropdown sign into Supabase email/password auth. Disable email confirmation because these aliases cannot receive messages. Do not enable public account creation.

After creating the three users, copy each user UUID from the Auth users list and run this SQL, replacing the three `PASTE-...-UUID` values:

```sql
insert into public.admin_profiles (id, username, full_name, is_active) values
  ('PASTE-EMMARK-USER-UUID', 'Emmark Reyes', 'Emmark Reyes', true),
  ('PASTE-JEFFREY-USER-UUID', 'Jeffrey Ponce', 'Jeffrey Ponce', true),
  ('PASTE-RALPH-USER-UUID', 'Ralph Frisnedi', 'Ralph Frisnedi', true);
```

Never reuse credentials that were sent in chat. Each admin should use a new password and store it in an approved password manager.

## 3. Add the public client configuration

In **Project Settings → API**, copy the project URL and the **anon/public** key (not the service-role key) into `assets/supabase-config.js`:

```js
window.ERP_SUPABASE_CONFIG = {
  url: 'https://YOUR-PROJECT-REF.supabase.co',
  anonKey: 'YOUR-SUPABASE-ANON-PUBLIC-KEY'
};
```

The anon key is expected to be visible in a static site. Row Level Security in the migration is what protects the records. The service-role key must never be placed in this repository or browser.

## 4. Verify before publishing

1. Serve the site locally over HTTP (not by opening `index.html` as a file).
2. Confirm the login gate blocks the whole site with a wrong password.
3. Sign in as each admin and verify the dashboard activity log shows their full name and database timestamp.
4. Create a test quote. Confirm its PDF has the exact ERP logo and signed-in admin name in **Conformed By**.
5. Confirm another signed-in admin can see the saved inquiry, quote, inventory item, and activity record.
6. Only after these checks, commit `assets/supabase-config.js` and deploy to GitHub Pages.

The quotation dashboard and login activity now use shared Supabase tables protected by RLS rather than per-browser storage. The PDF conformed-by name is obtained from the authenticated administrator profile and is not an editable form field.
