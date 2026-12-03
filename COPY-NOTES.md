# STRIDE: P005 Focus Deploy

Independent source copy of Focus Community Hub for focus-resource-hub-v1.

Original source commit: a25e8eb7e4d4ebc3feb529f78f151d1552b8b9ed
Original site: https://focus-community-resource-hub.ursulamartin05.chatgpt.site

SOURCE-FILES.txt lists all 137 tracked original source files. Source files and executable modes are preserved, except the new Site identity in .openai/hosting.json. Git history, runtime credentials, live database state and uploaded objects are not copied.

Schema: db/schema.ts
Migrations, applied in order by Sites on deployment:
1. drizzle/0000_lame_namor.sql — audit_log and entries
2. drizzle/0001_violet_the_watchers.sql — source_imports

Both migrations were validated against an empty SQLite database. Existing bundled Omagh import data and its import logic are preserved. New storage is isolated from the original. The new administrator allowlist contains the site owner's email; the original secret allowlist cannot be read.
