<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->
- The original static app lives in public/app and is shown full-screen at / via iframe; it talks to the user's existing external backend, so keep it intact unless asked.
- Bulk operations reuse the static app's authenticated browser client and existing tables; do not replace the user's external backend.
- Keep list-selection and schedule-data helpers in public/app/bulk-utils.js so rules can be tested without a live backend.
- Export the timetable with a token-colored, wrapped-text canvas at 2× resolution; this avoids screenshot clipping and third-party image services.
- Keep rebranding in public/app/orbita.css, loaded after the legacy stylesheet; isolated semantic overrides preserve the functioning static application's behavior.
- Implement operational and calendar persistence against the existing authenticated external backend only after inspecting its actual constraints and RLS; inferred browser fields do not establish database authorization.

- Keep planning resource forms in public/app/requests.js and reuse the authenticated static client; the original app remains intact.
- Install resource persistence through public/downloads/orbita-integracao-2-1.sql on the existing external database; ownership-checked RPCs write requests and history atomically, and a database exclusion constraint prevents double booking.
- Database integration tests must explicitly target a disposable local cluster and never use project credentials; this allows safe authorization and concurrency validation.
- Create plans with optional materials through the ownership-checked orbita_criar_planejamento RPC installed by public/downloads/orbita-planejamento-materiais.sql; one transaction prevents orphan plans if the resource request fails.
- Resolve the static requests script relative to document.baseURI so the same app works under /app in Lovable and / on the external Vercel deployment.
- Keep planning filters and queues in requests.js and the institutional calendar and academic periods in calendar.js; validate periods in bulk-utils.js. Install persistence through orbita-calendario-institucional.sql and orbita-periodos-letivos.sql; derive blocked totals without rewriting plan dates.

- Keep stock forms in public/app/inventory.js and pure stock validation in inventory-utils.js; install stock tables and ownership-checked RPCs through orbita-estoque-institucional.sql on the existing external backend. Reserve quantities on approval and debit only on pickup, with row locks and cancellation triggers, so concurrent requests cannot oversell or erase audit history.

- Keep academic forms and DOCX workflow in public/app/academics.js and validation in academics-utils.js; keep weekly schedule-selection helpers in bulk-utils.js to reuse the original schedule. Install agenda, roles, versioned exams and storage policies through orbita-agenda-avaliacoes.sql on the existing external backend. Native private Storage uploads are immutable, and only current approved versions are printable, so resubmissions cannot inherit approval.
- The external Vercel site publishes the repository's `public/` folder, so every delivery must write each changed file into `public/` as well as the repository-root copy; a partial `public/` ships a page whose styles and screens return 404.
- Keep the external deployment's root URL redirected to /app/ in root vercel.json; the static app needs its directory base for relative assets.
- Compute automatic Brazilian holiday and weekend markings through pure helpers in bulk-utils.js; display them without database inserts or changing institutional blocking rules, so calendar navigation works independently of persistence.
- Derive notifications and dashboard signals from already-authorized exam and request rows through pure helpers in academics-utils.js; read state stays per device, so no new table or broader read access is needed.
- Install print completion through orbita-impressao-reprografia.sql; only the Reprografia RPC sets it, and any later status change clears it so a re-decided exam cannot appear printed.

- Reuse the existing private DOCX upload pipeline from both Agenda and Avaliações; select only active evaluation lessons owned by the teacher, so navigation never broadens upload permissions.

- Create evaluation days through the existing aulaForm and orbita_salvar_aula operation, defaulting the evaluation flag only for the dedicated admin action; list scheduled evaluation days independently of submitted files so successful scheduling stays visible.
- Qualify SQL columns and use positional parameters in the Reprografia role RPC; preserve its named API arguments so existing callers work even when tables have same-named columns.
- Keep class-day plan organization and the signature PDF writer as pure helpers in bulk-utils.js (OrbitaBulk); the PDF is hand-built Helvetica/WinAnsi so no external library or service is needed.
- Reuse OrbitaBulk.availablePlanningDays for teacher dashboard dates and form validation; one rule prevents inconsistent availability.
- Scope teacher dashboard styling by role to preserve the admin layout.
