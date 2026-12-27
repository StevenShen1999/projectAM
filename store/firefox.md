# Sign Region Check for Apple Music for Firefox and share it yourself

**Decision.** Distribute as **unlisted**. Mozilla signs the file and you share it. It does not appear on addons.mozilla.org.
**Status.** Ready to submit. Not submitted.

Release Firefox installs only add-ons that Mozilla has signed. Signing happens at addons.mozilla.org (AMO).

## Steps

1. Run `npm run package`. It writes `dist/region-check-for-apple-music-<version>-firefox.zip`.
2. Sign in at <https://addons.mozilla.org/developers/> with a Mozilla account.
3. Choose **Submit a New Add-on**.
4. When asked how to distribute, choose **On your own**. The other choice, "On this site", is a public listing.
5. Upload the `-firefox.zip` file. Expect no errors and one warning; see "Validation" below.
6. For compatibility, tick Firefox and leave Firefox for Android unticked.
7. When asked for source code, answer no. The code is not minified, bundled or generated.
8. Wait for Mozilla's email. Mozilla says signing "can take up to 24 hours".
9. Open the add-on's version page in the hub and download the signed `.xpi` file.

## Sharing the signed file

| Route | What the other person does |
| --- | --- |
| Send the `.xpi` file | Drag it onto a Firefox window, or **Add-ons and themes** -> cog -> **Install Add-on From File** |
| Link to the file | Click the link in Firefox. The server must send it as `application/x-xpinstall`, or Firefox downloads it instead of installing it |

A GitHub release on this repo can hold the file.

## Updates

1. Raise `version` in `manifest.json`.
2. Run `npm run package`.
3. Upload the new `-firefox.zip` as a new version of the same add-on.
4. Download the new `.xpi` and share it again.

Installed copies do not update themselves. That needs an `update_url` in the manifest and an updates file hosted at that address. Neither is set up.

## What the build declares

| Key | Value | Why |
| --- | --- | --- |
| `browser_specific_settings.gecko.id` | `region-check-for-apple-music@stevenshen1999.github.io` | Identifies the add-on to AMO. Keep it: a build with another id is a separate add-on |
| `data_collection_permissions` | `required: ["none"]` | The extension sends nothing to the developer |
| `strict_min_version` | `140.0` | First Firefox that reads the data collection key |

The id is set in `scripts/build-firefox.mjs`. Change it only before the first upload.

## Validation

`npm run lint:firefox` runs the same checks AMO runs on upload. Result on version 0.1.0: 0 errors, 1 warning.

The warning says Firefox for Android reads the data collection key only from version 142. It applies to Android alone. The extension targets desktop Firefox.

## Open questions

- Should installed copies update themselves? It needs an `update_url` and a hosted updates file. Steven
- Should the signed `.xpi` go on a GitHub release? Steven, after signing

## Not confirmed

- **Fee.** Mozilla's submission pages mention none.
- **Listing details.** The pages do not say whether an unlisted add-on must have a description. The text in `store/listing.md` can be reused if the hub asks.
- **Two-step verification.** The pages do not say whether the account needs it.
- **GitHub release links.** Not checked whether GitHub serves `.xpi` files as `application/x-xpinstall`. If it does not, the file downloads and installs through **Install Add-on From File**.
- **Firefox for Android.** Not tested.
- **Signed install.** Tested with the unsigned build in Firefox 162, loaded by automation. The signed file has not been installed.
