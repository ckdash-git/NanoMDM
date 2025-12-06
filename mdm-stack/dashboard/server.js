const express = require('express');
const { Pool } = require('pg');
const axios = require('axios');
const bodyParser = require('body-parser');
const plist = require('plist');
const { v4: uuidv4 } = require('uuid');

const app = express();
app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());
app.set('view engine', 'ejs');
app.set('views', './views');

const pool = new Pool({
  host: process.env.DB_HOST || 'localhost',
  user: process.env.DB_USER || 'nanomdm',
  password: process.env.DB_PASS || 'password',
  database: process.env.DB_NAME || 'nanomdm',
  port: 5432
});

const NANOMDM_URL = process.env.NANOMDM_URL || 'http://nanomdm:9000';
const NANOMDM_API_KEY = process.env.NANOMDM_API_KEY || 'nanomdm';

// Helper: Send command to NanoMDM
async function sendCommand(deviceId, commandDict) {
  const plistData = plist.build(commandDict);
  try {
    const response = await axios.put(
      `${NANOMDM_URL}/v1/enqueue/${deviceId}`,
      plistData,
      {
        headers: { 'Content-Type': 'application/x-apple-aspen-mdm' },
        auth: { username: 'nanomdm', password: NANOMDM_API_KEY }
      }
    );
    return { success: true, data: response.data };
  } catch (error) {
    console.error('Command error:', error.message);
    return { success: false, error: error.message };
  }
}

// Helper: Send push notification
async function sendPush(deviceId) {
  try {
    const response = await axios.get(
      `${NANOMDM_URL}/v1/push/${deviceId}`,
      { auth: { username: 'nanomdm', password: NANOMDM_API_KEY } }
    );
    return response.data;
  } catch (error) {
    console.error('Push error:', error.message);
    return null;
  }
}

// List Devices
app.get('/', async (req, res) => {
  try {
    const result = await pool.query('SELECT id, serial_number, updated_at FROM devices ORDER BY updated_at DESC');
    res.render('index', { devices: result.rows });
  } catch (err) {
    res.status(500).send(err.message);
  }
});

// Device Details
app.get('/device/:id', async (req, res) => {
  try {
    const deviceId = req.params.id;
    const result = await pool.query('SELECT * FROM devices WHERE id = $1', [deviceId]);
    
    // Get command results for this device
    const cmdResults = await pool.query(`
      SELECT cr.command_uuid, cr.status, cr.result, cr.created_at, c.request_type
      FROM command_results cr
      JOIN commands c ON cr.command_uuid = c.command_uuid
      WHERE cr.id = $1
      ORDER BY cr.created_at DESC
      LIMIT 20
    `, [deviceId]);
    
    // Parse device info from the most recent DeviceInformation response
    let deviceInfo = null;
    const infoResult = cmdResults.rows.find(r => r.request_type === 'DeviceInformation' && r.status === 'Acknowledged');
    if (infoResult && infoResult.result) {
      try {
        const parsed = plist.parse(infoResult.result);
        if (parsed.QueryResponses) {
          deviceInfo = parsed.QueryResponses;
        }
      } catch (e) {
        console.error('Failed to parse device info:', e);
      }
    }
    
    // Parse installed apps list
    let installedApps = null;
    const appResult = cmdResults.rows.find(r => r.request_type === 'InstalledApplicationList' && r.status === 'Acknowledged');
    if (appResult && appResult.result) {
      try {
        const parsed = plist.parse(appResult.result);
        if (parsed.InstalledApplicationList) {
          installedApps = parsed.InstalledApplicationList;
        }
      } catch (e) {
        console.error('Failed to parse app list:', e);
      }
    }
    
    // Parse profile list
    let profileList = null;
    const profileResult = cmdResults.rows.find(r => r.request_type === 'ProfileList' && r.status === 'Acknowledged');
    if (profileResult && profileResult.result) {
      try {
        const parsed = plist.parse(profileResult.result);
        if (parsed.ProfileList) {
          profileList = parsed.ProfileList;
        }
      } catch (e) {
        console.error('Failed to parse profile list:', e);
      }
    }
    
    res.render('device', {
      device: result.rows[0],
      commands: cmdResults.rows,
      deviceInfo,
      installedApps,
      profileList,
      message: req.query.msg || null
    });
  } catch (err) {
    console.error('Device page error:', err);
    res.status(500).send(err.message);
  }
});

// ==================== MDM COMMANDS ====================

// Device Lock
app.post('/command/:id/lock', async (req, res) => {
  const command = {
    CommandUUID: uuidv4(),
    Command: {
      RequestType: 'DeviceLock',
      PIN: req.body.pin || undefined,
      Message: req.body.message || 'Device locked by MDM'
    }
  };
  const result = await sendCommand(req.params.id, command);
  await sendPush(req.params.id);
  res.redirect(`/device/${req.params.id}?msg=${result.success ? 'Lock command sent!' : 'Error: ' + result.error}`);
});

// Erase Device
app.post('/command/:id/erase', async (req, res) => {
  const command = {
    CommandUUID: uuidv4(),
    Command: { RequestType: 'EraseDevice' }
  };
  const result = await sendCommand(req.params.id, command);
  await sendPush(req.params.id);
  res.redirect(`/device/${req.params.id}?msg=${result.success ? 'Erase command sent!' : 'Error: ' + result.error}`);
});

// Get Device Information
app.post('/command/:id/device-info', async (req, res) => {
  const command = {
    CommandUUID: uuidv4(),
    Command: {
      RequestType: 'DeviceInformation',
      Queries: [
        'DeviceName', 'OSVersion', 'BuildVersion', 'ModelName', 'Model',
        'ProductName', 'SerialNumber', 'UDID', 'WiFiMAC', 'BluetoothMAC',
        'BatteryLevel', 'AvailableDeviceCapacity', 'DeviceCapacity'
      ]
    }
  };
  const result = await sendCommand(req.params.id, command);
  await sendPush(req.params.id);
  res.redirect(`/device/${req.params.id}?msg=${result.success ? 'Device info requested!' : 'Error: ' + result.error}`);
});

// List Installed Applications
app.post('/command/:id/app-list', async (req, res) => {
  const command = {
    CommandUUID: uuidv4(),
    Command: { RequestType: 'InstalledApplicationList' }
  };
  const result = await sendCommand(req.params.id, command);
  await sendPush(req.params.id);
  res.redirect(`/device/${req.params.id}?msg=${result.success ? 'App list requested!' : 'Error: ' + result.error}`);
});

// ==================== RESTRICTION PROFILES ====================

// Install Device-Wide Restriction Profile
app.post('/command/:id/install-restrictions', async (req, res) => {
  const profileUUID = uuidv4();
  const payloadUUID = uuidv4();

  // Build restrictions based on form input
  const restrictions = {};
  if (req.body.allowScreenShot !== undefined) restrictions.allowScreenShot = req.body.allowScreenShot === 'true';
  if (req.body.allowCamera !== undefined) restrictions.allowCamera = req.body.allowCamera === 'true';
  if (req.body.allowAppInstallation !== undefined) restrictions.allowAppInstallation = req.body.allowAppInstallation === 'true';
  if (req.body.allowSafari !== undefined) restrictions.allowSafari = req.body.allowSafari === 'true';
  if (req.body.allowPasscodeModification !== undefined) restrictions.allowPasscodeModification = req.body.allowPasscodeModification === 'true';
  if (req.body.allowFingerprintModification !== undefined) restrictions.allowFingerprintModification = req.body.allowFingerprintModification === 'true';
  if (req.body.forcedSoftwareUpdateDelay !== undefined) restrictions.forcedSoftwareUpdateDelay = parseInt(req.body.forcedSoftwareUpdateDelay) || 0;

  const profile = {
    PayloadContent: [{
      PayloadType: 'com.apple.applicationaccess',
      PayloadVersion: 1,
      PayloadIdentifier: `com.nanomdm.restrictions.${payloadUUID}`,
      PayloadUUID: payloadUUID,
      PayloadDisplayName: 'MDM Restrictions',
      ...restrictions
    }],
    PayloadDisplayName: 'NanoMDM Device Restrictions',
    PayloadIdentifier: `com.nanomdm.profile.${profileUUID}`,
    PayloadOrganization: 'NanoMDM',
    PayloadRemovalDisallowed: false,
    PayloadType: 'Configuration',
    PayloadUUID: profileUUID,
    PayloadVersion: 1
  };

  const command = {
    CommandUUID: uuidv4(),
    Command: {
      RequestType: 'InstallProfile',
      Payload: Buffer.from(plist.build(profile)).toString('base64')
    }
  };

  const result = await sendCommand(req.params.id, command);
  await sendPush(req.params.id);
  res.redirect(`/device/${req.params.id}?msg=${result.success ? 'Restrictions installed!' : 'Error: ' + result.error}`);
});

// Remove Profile
app.post('/command/:id/remove-profile', async (req, res) => {
  const command = {
    CommandUUID: uuidv4(),
    Command: {
      RequestType: 'RemoveProfile',
      Identifier: req.body.profileId
    }
  };
  const result = await sendCommand(req.params.id, command);
  await sendPush(req.params.id);
  res.redirect(`/device/${req.params.id}?msg=${result.success ? 'Profile removal sent!' : 'Error: ' + result.error}`);
});

// List Installed Profiles
app.post('/command/:id/profile-list', async (req, res) => {
  const command = {
    CommandUUID: uuidv4(),
    Command: { RequestType: 'ProfileList' }
  };
  const result = await sendCommand(req.params.id, command);
  await sendPush(req.params.id);
  res.redirect(`/device/${req.params.id}?msg=${result.success ? 'Profile list requested!' : 'Error: ' + result.error}`);
});

// ==================== APP-SPECIFIC CONFIGURATION ====================

// Send Managed App Configuration
app.post('/command/:id/managed-app-config', async (req, res) => {
  const bundleId = req.body.bundleId;
  const config = {};

  // Parse custom config from form
  if (req.body.screenshotPrevention !== undefined) config.screenshotPrevention = req.body.screenshotPrevention === 'true';
  if (req.body.copyPasteEnabled !== undefined) config.copyPasteEnabled = req.body.copyPasteEnabled === 'true';
  if (req.body.customConfig) {
    try {
      Object.assign(config, JSON.parse(req.body.customConfig));
    } catch (e) {
      console.error('Invalid JSON config:', e);
    }
  }

  const command = {
    CommandUUID: uuidv4(),
    Command: {
      RequestType: 'Settings',
      Settings: [{
        Item: 'ApplicationConfiguration',
        Identifier: bundleId,
        Configuration: config
      }]
    }
  };

  const result = await sendCommand(req.params.id, command);
  await sendPush(req.params.id);
  res.redirect(`/device/${req.params.id}?msg=${result.success ? 'App config sent!' : 'Error: ' + result.error}`);
});

// ==================== ENROLLMENT PROFILE ====================

app.get('/enroll.mobileconfig', (req, res) => {
  const domain = req.get('host');
  const baseUrl = `https://${domain}`;

  const scepUuid = uuidv4();
  const mdmUuid = uuidv4();
  const profileUuid = uuidv4();
  const topic = 'com.apple.mgmt.External.dd70620e-4aea-45b0-83e2-7597d2f2fb57';

  const profile = {
    PayloadContent: [
      // SCEP Payload
      {
        PayloadContent: {
          URL: `${baseUrl}/scep`,
          Name: 'MDM SCEP',
          Subject: [[['O', 'NanoMDM']], [['CN', 'MDM Device']]],
          Challenge: 'MDM_SCEP_b3294a2f6e5f97b9',
          Keysize: 2048,
          KeyType: 'RSA',
          KeyUsage: 5
        },
        PayloadIdentifier: `com.nanomdm.scep.${scepUuid}`,
        PayloadType: 'com.apple.security.scep',
        PayloadUUID: scepUuid,
        PayloadVersion: 1
      },
      // MDM Payload
      {
        AccessRights: 8191,
        CheckInURL: `${baseUrl}/mdm`,
        CheckOutWhenRemoved: true,
        IdentityCertificateUUID: scepUuid,
        ServerCapabilities: ['com.apple.mdm.per-user-connections'],
        ServerURL: `${baseUrl}/mdm`,
        SignMessage: true,
        Topic: topic,
        PayloadIdentifier: `com.nanomdm.mdm.${mdmUuid}`,
        PayloadType: 'com.apple.mdm',
        PayloadUUID: mdmUuid,
        PayloadVersion: 1
      }
    ],
    PayloadDisplayName: 'NanoMDM Enrollment',
    PayloadIdentifier: `com.nanomdm.profile.${profileUuid}`,
    PayloadOrganization: 'NanoMDM',
    PayloadRemovalDisallowed: false,
    PayloadType: 'Configuration',
    PayloadUUID: profileUuid,
    PayloadVersion: 1
  };

  res.set('Content-Type', 'application/x-apple-aspen-config');
  res.set('Content-Disposition', 'attachment; filename=enroll.mobileconfig');
  res.send(plist.build(profile));
});

const PORT = process.env.PORT || 3000;
app.listen(PORT, () => {
  console.log(`Dashboard listening at http://localhost:${PORT}`);
});
