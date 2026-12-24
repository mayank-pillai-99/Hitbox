# 6. The home page is served from a snapshot, not kept awake by pings

## Context
The API runs on Render's free tier, which sleeps after 15 idle minutes. A scheduled GitHub Action was meant to ping it every 10 minutes. GitHub ran it 251 times in 60 days, never less than 107 minutes apart, so the server slept anyway, and then GitHub disabled it because the repository was inactive.

## Decision
Vercel caches the rendered home page with its data. A visitor gets that page at once, and a visit to a page older than 5 minutes triggers a rebuild in the background. If the rebuild fails, the last good page stays. The browser also refreshes each section quietly, which wakes the server for the visitor's next click. Requests that do meet a sleeping server retry for about 90 seconds.

## Alternatives
- **An external pinger** (such as UptimeRobot): keeps every page fast, but needs about 744 of the 750 free hours a Render workspace shares between all its services. Running out suspends all of them.
- **A job that commits a heartbeat**: stops GitHub disabling the schedule, but not GitHub running it hours apart.
- **A paid Render instance**: the only option with no cold starts anywhere. It costs money every month.

## Consequences
- The home page shows real data while the API sleeps, with no pinger, extra account or cost.
- After a quiet spell the first visitor may briefly see old figures before the refresh lands.
- Other pages still wait for a cold start (about 16 to 24 seconds when measured), with a notice.
- If the API is unreachable during a deploy, the page ships without a snapshot and the browser loads the data until the next rebuild.
