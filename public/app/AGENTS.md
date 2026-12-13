- Keep student grade forms in grades.js and pure validation in grades-utils.js; ownership-checked RPCs in ../downloads/orbita-notas-estudantes.sql serialize configuration and grade writes and reject incomplete signature exports, so a browser bypass cannot release missing grades.

- Keep Secretariat forms and reports in secretaria.js and pure rules in secretaria-utils.js; external ownership-checked RPCs in orbita-secretaria.sql handle writes atomically and preserve historical attendance while denying unrelated access.
 - Secretariat spreadsheet imports select an existing class and reuse orbita_secretaria_salvar_estudante per student; validate and preview before writing, skip existing names, and require revalidation after interruption to avoid accidental duplicate registrations. Generate the blank Excel template with the already-loaded SheetJS library.

- Scope login presentation to login selectors in orbita.css and preserve the existing form names, IDs and handlers in index.html, so visual changes do not alter authentication or signed-in screens.
 - Both the static entry page and the TanStack shell reference /favicon.svg; keep the tab icon derived from the existing orbital brand mark so both deployments share the same identity.
