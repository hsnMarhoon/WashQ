# WashQ Phase 6 deployment

WashQ runs as one Render web service backed by MongoDB Atlas. Render terminates
HTTPS. Express serves the Vite build and the `/api` routes, including
`/api/health`. Browser navigation and API requests use the same origin.

## Deploy

1. Create a dedicated Atlas database for the course demo, such as `washq_demo`,
   and a database user with `readWrite` on that database. Use the Drivers
   connection string with the database name in its path.
2. In Render, select **New → Blueprint**. Connect the WashQ GitHub repository,
   select the branch containing `render.yaml`, and create the Blueprint.
3. Enter `MONGODB_URI` directly in Render. Render generates `JWT_SECRET`.
   Keep both values out of Git, screenshots and evidence files.
4. In the Render service, open **Connect → Outbound**. Add the displayed ranges
   to the Atlas project's IP access list. If the first deployment could not
   connect to Atlas, redeploy it after updating the list.
5. Open the service's HTTPS URL and then `/api/health`. The expected health
   response is `{"data":{"status":"ok","database":"connected"}}`.

The Blueprint builds the frontend from the Git repository root and launches
Express with `SERVE_FRONTEND=true`. Leave `VITE_API_URL` unset to use relative
`/api` requests. The empty `CORS_ORIGINS` value disallows cross-origin browser
requests. The server creates declared indexes before startup without dropping
existing indexes.

`SEED_ON_START=true` creates sample accounts and data on the first boot of the
empty demo database. `ENABLE_DEMO=false` keeps the demo-control API disabled.
Use the seeded instance exclusively for sample data. For a deployment with
real residents, use a separate database without the demo seed and provision
accounts with private credentials.

| Demo role | Email | Password |
| --- | --- | --- |
| Student | `s202312345@kfupm.edu.sa` | `student123` |
| Staff | `ahmed.k@kfupm.edu.sa` | `staff123` |
| Admin | `admin@kfupm.edu.sa` | `admin123` |

## Live acceptance checks

| Check | Expected result |
| --- | --- |
| Open the HTTPS URL in a private window | The sign-in screen is publicly accessible. |
| Open `/api/health` | HTTP 200 and MongoDB reports connected. |
| Open and refresh `/staff/overview` directly | The browser loads the app and applies its sign-in/role guard. |
| Open `/api/does-not-exist` | HTTP 404 with an API JSON error. |
| Sign in as a student, select an open machine slot, then open **My Bookings** | The booking appears and persists after refresh. |
| Schedule staff maintenance over a demo booking | Staff see the cancellation count and the student sees the cancellation. |
| Sign in as admin, open **Statistics**, and export CSV | The page loads data and the CSV downloads. |
| Repeat sign-in and navigation at mobile and desktop widths | Forms remain usable and page-level controls stay within the viewport. |

Share the HTTPS root URL and demo account details through Blackboard. Render's
free instance sleeps when idle, so open the health endpoint before the live demo.

- [Render Blueprints](https://render.com/docs/blueprint-spec)
- [Render outbound IP addresses](https://render.com/docs/outbound-ip-addresses)
- [MongoDB Atlas IP access list](https://www.mongodb.com/docs/atlas/security/add-ip-address-to-list/)
