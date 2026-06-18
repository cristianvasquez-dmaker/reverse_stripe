# Reverse Proxy with Request Inspector

A lightweight Ruby Sinatra application that acts as a reverse proxy, recording all HTTP requests to a SQLite database and providing an ngrok-style web interface to inspect and replay them.

## Features

- **Reverse Proxy**: All requests are forwarded to a configurable target domain
- **Request Recording**: Every request/response is stored in SQLite (method, path, headers, body, response)
- **Inspector UI**: Web interface at `/_inspector` to browse and inspect all recorded requests
- **Replay**: Re-send any recorded request to the target domain with one click
- **Two Modes**:
  - `forward` (default): Proxy requests to target and record everything
  - `record_only`: Just record requests and return 200 OK (useful for testing webhooks)

## Installation

```bash
bundle install
```

## Usage

### Forward Mode (Proxy + Record)

Forwards all requests to the target domain and records both request and response:

```bash
TARGET_DOMAIN=https://app.dealmaker-dev.com bundle exec rackup
```

### Record-Only Mode

Records requests but doesn't forward them - just returns 200 OK. Useful for capturing webhook payloads without hitting the real endpoint:

```bash
TARGET_DOMAIN=https://api.stripe.com PROXY_MODE=record_only bundle exec rackup
```

### Access the Inspector

Once running, open your browser to:

```
http://localhost:4567/_inspector
```

## Configuration

| Environment Variable | Required | Default | Description |
|---------------------|----------|---------|-------------|
| `TARGET_DOMAIN` | Yes | - | Full URL to proxy requests to (e.g., `https://api.stripe.com`) |
| `PROXY_MODE` | No | `forward` | `forward` = proxy + record, `record_only` = record and return 200 |

## Example: Testing Stripe Webhooks

1. Start the proxy in record-only mode:
   ```bash
   TARGET_DOMAIN=https://api.stripe.com PROXY_MODE=record_only bundle exec rackup
   ```

2. Configure Stripe to send webhooks to `http://your-server:4567/webhook`

3. Trigger events in Stripe (test mode)

4. View captured webhooks at `http://localhost:4567/_inspector`

5. When ready to test your actual webhook handler, use the "Replay" button to re-send any captured request

## API Endpoints

### Inspector Routes

| Route | Method | Description |
|-------|--------|-------------|
| `/_inspector` | GET | Web UI for browsing requests |
| `/_inspector/requests` | GET | JSON list of all requests |
| `/_inspector/requests/:id` | GET | JSON details of a single request |
| `/_inspector/requests/:id/replay` | POST | Replay a request to the target domain |
| `/_inspector/requests/:id` | DELETE | Delete a single request |
| `/_inspector/requests` | DELETE | Clear all recorded requests |

### Proxy Routes

All other routes (`/*`) are proxied to the target domain.

## Project Structure

```
reverse_stripe/
├── Gemfile              # Dependencies
├── config.ru            # Rack configuration
├── app.rb               # Main Sinatra application
├── lib/
│   ├── database.rb      # SQLite schema & Request model
│   └── proxy_client.rb  # HTTP client for forwarding
├── views/
│   └── inspector.erb    # Inspector UI template
└── public/
    └── inspector.js     # UI interactivity (vanilla JS)
```

## Technical Details

- **Host Header**: Automatically replaced with the target domain's host when forwarding
- **Hop-by-hop Headers**: Removed when forwarding (Connection, Transfer-Encoding, etc.)
- **Database**: SQLite file `requests.db` created in the project directory
- **UI**: Bootstrap 5 from CDN, vanilla JavaScript (no build step required)
- If you want to replay request for a long period of time (may debuging purposes), maybe increasing the default tolerancce is useful:

```ruby
# on application/app/controllers/stripe/base_webhooks_controller.rb
module Stripe
  module Webhook
    DEFAULT_TOLERANCE = 30_000
  end
end
```

## License

MIT
