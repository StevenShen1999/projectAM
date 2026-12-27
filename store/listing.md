# Publish Region Check for Apple Music as an unlisted Chrome Web Store item

**Decision.** Publish as **unlisted**. Anyone with the store link can install it. It does not appear in store search.
**Status.** Ready to submit. Not submitted.

## Steps

1. Register at <https://chrome.google.com/webstore/devconsole>. Google charges a one-time fee and requires two-step verification on the account.
2. Run `npm run package`. It writes `dist/region-check-for-apple-music-<version>-chrome.zip`.
3. In the dashboard, choose **New item** and upload the `-chrome.zip` file.
4. Fill in the **Store listing** tab from the table below.
5. Fill in the **Privacy** tab from the answers below.
6. On the **Distribution** tab choose **Unlisted**, free, all regions.
7. Submit for review. Google emails the result.

To ship an update: raise `version` in `manifest.json`, run `npm run package`, upload the new `-chrome.zip` to the same item.

## Store listing tab

| Field | Value |
| --- | --- |
| Name | Taken from `manifest.json`: Region Check for Apple Music |
| Summary | Taken from `manifest.json` (102 characters, limit 132) |
| Description | The text under "Description" below |
| Category | `[TBD: Steven, at submission]` |
| Language | English |
| Store icon | `icons/icon128.png` |
| Screenshots | The three files in `store/screenshots/`, each 1280x800 |
| Small promo tile | `store/promo-small-440x280.png` |

### Description

```text
Region Check for Apple Music tells you whether a song or album can be played in another country before you share it.

Choose your friend's country once. Then, on music.apple.com:

- The toolbar icon shows a tick, a cross or a question mark for the song or album you have open.
- Every track on an album page gets its own tick or cross.
- The popup shows the result, copies the link for your friend's country, and checks any Apple Music link you paste.

HOW IT WORKS
The extension asks Apple two questions about the song. Is it in the catalogue for that country? Does its page for that country load? Both answers must agree.

LIMITS
- A song released under a different id in that country shows a cross.
- The result reflects Apple's catalogue. It does not prove a particular subscription can play the song.

PRIVACY
No account. No tracking. No data goes to the developer. The extension contacts only music.apple.com and itunes.apple.com.

Not affiliated with or endorsed by Apple. Apple Music is a trademark of Apple Inc.
```

## Privacy tab

| Question | Answer |
| --- | --- |
| Single purpose | Shows whether an Apple Music song or album can be played in a chosen country. |
| `storage` justification | Saves the chosen country and caches check results for six hours. |
| `https://music.apple.com/*` justification | Reads song links on Apple Music pages to mark each track, and requests a song's page for the chosen country to see whether it exists. |
| `https://itunes.apple.com/*` justification | Calls Apple's public lookup API to ask whether a song or album is in the chosen country's catalogue. |
| Remote code | No. All code ships in the package. |
| Data collected | None. Tick no category. |

What the extension sends, and where:

- Song and album ids go from the user's browser to Apple's servers.
- The chosen country goes to Chrome sync storage.
- Nothing goes to the developer or any third party.

The dashboard also asks you to certify three data-use statements. All three hold for this extension.

## Open questions

- The screenshots show Apple Music's interface and album artwork. Are you comfortable publishing them, or should they be cropped to the track list? Steven
- The region defaults to `ru` and the popup says "Friend's region". Keep both for people outside your circle? Steven
- Does the dashboard demand a privacy policy link when no data is collected? If it does, a section in `README.md` on GitHub can serve. Steven, at submission

## Not confirmed

- **Fee.** US$5 comes from community threads, not Google's registration page.
- **Name.** Google documents the "for <brand>" pattern only for its own trademarks. A reviewer could still object to "Apple Music" in the name.
- **Mandatory images.** The dashboard marks which images it requires. The promo tile may be optional.
