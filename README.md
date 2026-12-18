# Tailwind Bin

A lightweight, self-hosted paste service for sharing and previewing Tailwind snippets instantly in the browser.

## Features

### Creating and sharing pastes

- **Instant preview** see your Tailwind HTML rendered live as soon as you save it, no setup needed
- **File upload** drag and drop an HTML file onto the page, or click to pick one from your computer
- **Paste editor** prefer typing? Just paste your code directly into the built-in editor
- **Shareable links** every paste gets its own short link you can send to anyone
- **View the source** see the original HTML code behind any paste
- **Open in a new tab** pop the preview out into its own full-screen tab
- **Paste info** each paste shows how many lines it has, how large the file is, and how long until it expires
- **Automatic expiry** pastes are deleted after 1 year so old ones don't pile up forever
- **Self-cleaning** the app quietly removes expired pastes in the background so you don't have to

### Admin

- **Admin area** log in at `/admin` with a username and password to manage all pastes in one place
- **Paste list** see every paste at a glance with key details, browsable across multiple pages
- **Delete pastes** remove any paste right from the list; a quick two-click confirmation stops accidental deletions
- **Trash all** delete every paste at once with Trash all in the header, after a second click on "Delete all N?", with a cancel option
- **Stay logged in** your admin session is remembered until you sign out
- **Brute-force protection** too many wrong password attempts will temporarily lock out the login page
- **Address limit** set `ADMIN_ALLOWED_IPS` to restrict the admin area and snippet creation to chosen addresses; everyone else gets an "Access denied" page there, while shared snippets stay public

## Limiting the Admin Area by IP Address

Set `ADMIN_ALLOWED_IPS` to a comma-separated list of IPv4 or IPv6 addresses and ranges to restrict the admin sign in, dashboard, and delete actions to those addresses. Anyone else gets an "Access denied" page. Leave it unset to open the admin area to everyone.

```
ADMIN_ALLOWED_IPS=203.0.113.4, 192.168.1.0/24, 2001:db8::/32, ::1, 127.0.0.1
```

`TRUST_PROXY` must also be set when you use a list, otherwise the app only sees the proxy's address and refuses to start. This is only safe behind a proxy that overwrites `X-Forwarded-For` rather than passing the visitor's own value through. If the proxy does not, visitors can fake an allowed address.

To reach the admin area through an SSH tunnel, add `127.0.0.1, ::1` to the list.

The same list also limits who can open the create page and create snippets. Anyone else gets the "Access denied" page there too, and viewing shared snippets stays public. If the list is empty or unset, creating snippets is disabled for everyone, and the app logs a warning at startup. The admin area stays open in that case.
