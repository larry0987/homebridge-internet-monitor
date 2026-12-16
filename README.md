# homebridge-internet-monitor

A Homebridge platform plugin that exposes internet, DNS, and optional gateway reachability as HomeKit Contact Sensors. Checks run locally from the Homebridge host; no cloud account or external monitoring service is required.

## HomeKit behavior

Each monitor appears as a Contact Sensor:

- **Contact detected / Closed:** the monitored service is reachable.
- **Contact not detected / Open:** the monitor has declared the service unreachable.

HomeKit Contact Sensor notifications can be enabled in the Home app. Apple's remote push notifications still depend on Apple's notification infrastructure and an internet connection; during a complete ISP outage, the Home app on a device connected to the local Wi-Fi can still read accessory state locally, but remote push delivery is not guaranteed.

## Installation

Install through Homebridge UI by searching for `homebridge-internet-monitor`, or run:

```sh
npm install -g homebridge-internet-monitor
```

Add the platform to the Homebridge configuration:

```json
{
  "platform": "InternetMonitor",
  "name": "InternetMonitor",
  "intervalSeconds": 30,
  "timeoutMs": 5000,
  "failureThreshold": 2,
  "recoveryThreshold": 1,
  "dnsHostname": "example.com",
  "gatewayHost": "192.168.1.1",
  "internetTargets": [
    "https://www.google.com/generate_204",
    "https://www.cloudflare.com/cdn-cgi/trace"
  ]
}
```

The `gatewayHost` setting is optional. Set it to the LAN address of the upstream modem/router if you want a separate gateway sensor. Do not set it to the Homebridge host itself.

## Configuration

| Option | Default | Description |
| --- | --- | --- |
| `intervalSeconds` | `30` | Check interval, 5–3600 seconds. |
| `timeoutMs` | `5000` | Per-check timeout, 1000–30000 ms. |
| `failureThreshold` | `2` | Consecutive failures before an outage is reported. |
| `recoveryThreshold` | `1` | Consecutive successes before recovery is reported. |
| `internetTargets` | Google and Cloudflare URLs | HTTPS endpoints; at least one must respond successfully. |
| `dnsHostname` | `example.com` | Hostname used to test DNS resolution. |
| `gatewayHost` | unset | Optional address tested with ICMP ping. |
| `internetName` | `Internet Connection` | HomeKit display name for the internet sensor. |
| `dnsName` | `DNS Resolution` | HomeKit display name for the DNS sensor. |
| `gatewayName` | `WAN Gateway` | HomeKit display name for the gateway sensor. |

## Notes and limitations

- Internet status is based on HTTPS reachability from the Homebridge host, not on the router's WAN link state.
- DNS is checked independently using Node.js system DNS resolution.
- The optional gateway check uses the operating system `ping` command. The host/container must have permission to send ICMP packets and a `ping` executable.
- A captive portal, firewall rule, endpoint outage, or DNS interception can affect results. Use multiple independent HTTPS targets.
- Checks are performed in parallel and do not overlap; a slow cycle is skipped rather than started concurrently.
- The plugin does not send SMS or create an alternate notification path. If the ISP connection is down and there is no independent cellular connection, external notifications cannot be delivered.

## Development

```sh
npm test
npm run lint
```

## License

MIT
