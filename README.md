# tempmail — disposable inbox web app

5 provider, OTP + link extraction, stateless — account client-side localStorage-e thake, API routes shudhu proxy kore. Vercel-e deploy korlei cholbe.

## Providers

| Provider | Type | TTL |
|---|---|---|
| Mail.tm | JWT account | 30m |
| GuerrillaMail | session token | 60m |
| Maildrop | GraphQL | 60m |
| Temp-Mail.io | tokenless | 60m |
| Inboxes.com | tokenless | 60m |

## Local run

```bash
npm install
npm run dev
# http://localhost:3000
