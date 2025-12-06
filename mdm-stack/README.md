# NanoMDM Stack for hashmap.online

Complete MDM solution using NanoMDM, SCEP, PostgreSQL, and a Dashboard.

## Quick Deployment

### 1. Upload to VPS (72.61.235.229)

```bash
# From your Mac
scp -r /Users/cachatto/Desktop/Nano\ MDM/mdm-stack root@72.61.235.229:/opt/nanomdm
```

### 2. Run Deployment Script

```bash
# SSH to VPS
ssh root@72.61.235.229

# Deploy
cd /opt/nanomdm
chmod +x deploy.sh
./deploy.sh
```

### 3. Verify Services

```bash
docker compose ps
docker compose logs -f
```

## Configuration Details

| Setting | Value |
|---------|-------|
| **Domain** | hashmap.online |
| **API Key** | `MDM_API_b3294a2f6e5f97b9b6095f6c` |
| **SCEP Challenge** | `MDM_SCEP_b3294a2f6e5f97b9` |
| **APNs Topic** | `com.apple.mgmt.External.dd70620e-4aea-45b0-83e2-7597d2f2fb57` |
| **DB Password** | `b3294a2f6e5f97b9` |

## Endpoints

| Endpoint | URL |
|----------|-----|
| Dashboard | https://hashmap.online |
| Enrollment Profile | https://hashmap.online/enroll.mobileconfig |
| MDM Endpoint | https://hashmap.online/mdm |
| SCEP Endpoint | https://hashmap.online/scep |
| Push Cert API | https://hashmap.online/v1/pushcert |
| Push API | https://hashmap.online/v1/push/{device_id} |
| Enqueue Command | https://hashmap.online/v1/enqueue/{device_id} |

## iOS Device Enrollment

1. Open Safari on your iPhone
2. Go to: `https://hashmap.online/enroll.mobileconfig`
3. Download and install the profile
4. Go to Settings → General → VPN & Device Management
5. Tap the profile and install

## API Examples

```bash
# Push notification to device
curl -u nanomdm:MDM_API_b3294a2f6e5f97b9b6095f6c \
  'https://hashmap.online/v1/push/DEVICE_UDID'

# Send DeviceInformation command
cat <<EOF | curl -T - -u nanomdm:MDM_API_b3294a2f6e5f97b9b6095f6c \
  'https://hashmap.online/v1/enqueue/DEVICE_UDID'
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
    <key>Command</key>
    <dict>
        <key>RequestType</key>
        <string>DeviceInformation</string>
        <key>Queries</key>
        <array>
            <string>DeviceName</string>
            <string>OSVersion</string>
            <string>SerialNumber</string>
        </array>
    </dict>
    <key>CommandUUID</key>
    <string>$(uuidgen)</string>
</dict>
</plist>
EOF
```

## Certificate Renewal

APNs certificate expires: **December 6, 2026**

To renew, use the same Apple ID at https://identity.apple.com/pushcert/

## Troubleshooting

```bash
# Check logs
docker compose logs nanomdm
docker compose logs scep
docker compose logs caddy

# Restart services
docker compose restart

# Full reset (WARNING: deletes data)
docker compose down -v
docker compose up -d
```
