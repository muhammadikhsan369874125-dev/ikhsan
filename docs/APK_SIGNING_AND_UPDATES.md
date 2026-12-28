# Android APK signing and update policy

This repository is public. Never commit the signing keystore, its password, or Base64-encoded keystore content.

## Permanent signing configuration

The GitHub Actions workflow `.github/workflows/main.yml` reads these repository Actions secrets:

- `NAGA_KEYSTORE_BASE64`
- `NAGA_KEYSTORE_PASSWORD`
- `NAGA_KEY_ALIAS`
- `NAGA_KEY_PASSWORD`

The expected key alias is `naga-swalayan-upload`. The workflow decodes the keystore into the ephemeral runner, applies it to both Android build variants, builds the release APK, and verifies its signing-certificate SHA-256 fingerprint before uploading the artifact.

Expected certificate fingerprint:

`73:3C:B5:6F:98:FB:4A:3E:93:3C:93:E6:33:59:08:57:EB:A4:96:A4:A8:E2:AF:DE:8F:35:DC:12:6E:F9:1B:F8`

Do not replace this key after rollout. Losing it prevents future APKs from updating installations signed with it.

## Versioning and package identity

- Android application ID remains `com.nagaswalayan.app`.
- Each GitHub Actions run sets a monotonically increasing `versionCode` based on the workflow run number.
- The displayed version uses `2.6.<run number>`.
- Keep the signing key and application ID unchanged for every future APK update.

## One-time migration from previous debug APKs

Older builds were produced using Gradle's automatically generated debug signing key on GitHub-hosted runners. A hosted runner is ephemeral, so its generated debug signing key is not a reliable long-term update identity. The old private key cannot be reconstructed from an APK. The previous build #87 APK certificate fingerprint was `77:10:CF:BB:2C:59:2C:D6:CA:AE:E1:99:1A:4C:B1:C4:47:C2:72:66:F7:87:7A:34:54:29:FB:FA:63:C6:8A:D1`, which differs from the permanent key above. Moving to the permanent key therefore requires a one-time app replacement for installations signed by the previous temporary key. Export/backup local app data first and confirm the required data is available in Supabase or can be imported again.

After installing the first APK signed with this permanent key, subsequent APKs signed by this same key can be installed over the existing app without uninstalling it; Android preserves app-private data for a normal in-place update.
