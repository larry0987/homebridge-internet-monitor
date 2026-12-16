# Homebridge Internet Monitor

A Homebridge platform plugin that exposes internet, DNS, and optional WAN-gateway reachability as HomeKit Contact Sensors. Monitoring runs on your Homebridge server; no cloud account or external monitoring service is required.

## Install

This project is distributed through **GitHub Releases**, not the npm registry. Install the release archive directly on the Homebridge server.

For a standard Homebridge service installation using `/var/lib/homebridge`:

```sh
cd /tmp
curl -L -o homebridge-internet-monitor-1.0.0.tgz https://github.com/larry0987/homebridge-internet-monitor/releases/download/v1.0.0/homebridge-internet-monitor-1.0.0.tgz
npm install --prefix /var/lib/homebridge/ /tmp/homebridge-internet-monitor-1.0.0.tgz
sudo hb-service restart
```

If your Homebridge installation uses a different plugin directory, replace `/var/lib/homebridge/` with that directory. The archive is attached to the GitHub release; do not use `npm install -g homebridge-internet-monitor` because this package has not been published to npm.

After restarting, add **Internet Monitor** in Homebridge Config UI X as a platform. The plugin's configuration form will be available there.

## Configuration

Example platform configuration:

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

The `gatewayHost` option is optional. Set it to the local address of the upstream modem/router or WAN next-hop if you want a separate gateway sensor. Do not set it to the Homebridge host itself.

### Options

| Option | Default | Description |
| --- | --- | --- |
| `intervalSeconds` | `30` | Check interval in seconds (5–3600). |
| `timeoutMs` | `5000` | Timeout for each check in milliseconds (1000–30000). |
| `failureThreshold` | `2` | Consecutive failures before a sensor reports an outage. |
| `recoveryThreshold` | `1` | Consecutive successes before a sensor reports recovery. |
| `internetTargets` | Google and Cloudflare URLs | HTTPS endpoints; at least one must respond successfully. |
| `dnsHostname` | `example.com` | Hostname used for DNS resolution testing. |
| `gatewayHost` | unset | Optional IP/hostname checked with the system ping command. |
| `internetName` | `Internet Connection` | HomeKit display name for the internet sensor. |
| `dnsName` | `DNS Resolution` | HomeKit display name for the DNS sensor. |
| `gatewayName` | `WAN Gateway` | HomeKit display name for the gateway sensor. |

## HomeKit behavior

Each monitor is exposed as a Contact Sensor:

- **Closed / Contact Detected:** the monitored destination is reachable.
- **Open / Contact Not Detected:** the monitor has declared the destination unreachable.

Enable Contact Sensor notifications for the accessories in the Apple Home app. HomeKit can read accessory state locally while your iPhone is connected to the same working LAN/Wi-Fi. Apple's remote push notifications still require Apple's notification infrastructure and an internet path; they cannot be guaranteed during a complete ISP outage when there is no independent cellular connection.

## How monitoring works

- **Internet:** probes the configured HTTPS URLs. At least one successful response means internet connectivity is available.
- **DNS:** independently resolves the configured hostname using the operating system's DNS configuration.
- **WAN Gateway:** optionally pings the configured address using the host's `ping` executable.

Checks run locally from the Homebridge host and are independent. The plugin waits for the configured number of consecutive failures before declaring an outage, helping avoid false alarms from a single dropped probe.

## Limitations

- Internet status reflects HTTPS reachability from the Homebridge host, not the router's WAN link indicator.
- DNS status tests the host's configured resolver path.
- The gateway check requires an available `ping` executable and permission to send ICMP packets.
- Captive portals, firewall rules, DNS interception, and endpoint outages can affect results. Multiple independent HTTPS targets are recommended.
- This plugin does not provide SMS or cellular failover. Without an independent internet/cellular path, it cannot deliver an external notification during an ISP outage.

## Development

Requires Node.js 20 or newer.

```sh
npm test
npm run lint
npm pack --dry-run
```

GitHub Actions runs the test and package checks on Node.js 20, 22, and 24. Pushing a version tag such as `v1.0.0` builds the installable tarball and publishes it as a GitHub Release.

## License

MIT
