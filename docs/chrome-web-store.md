# Chrome Web Store

Correspondence is listed on the Chrome Web Store as **Unlisted**: anyone with the link can install it, and it doesn't show up in store search. Chrome then installs updates on its own.

The store won't accept a first version through its API, so the first upload is done by hand. Every release after that is uploaded by the release workflow.

## One-time setup

1. **Register as a developer.** Go to the [Developer Dashboard](https://chrome.google.com/webstore/devconsole), sign in with the Google account you want to publish from, accept the developer agreement and pay the one-time US$5 fee. Turn on 2-Step Verification for that account; the store requires it.
2. **Upload the first package.** In the dashboard choose **New item** and upload `correspondence-chrome-<version>.zip` from the latest [release](https://github.com/azereki/m20-correspondence/releases).
3. **Fill in the listing** with the text below. Upload the store icon (`docs/store/icon-128.png`, 128×128 with the transparent padding Chrome asks for), the screenshots and the small promo tile from `docs/store/`.
4. **Privacy tab:** paste the single-purpose description and permission justifications below. Under data usage, tick nothing (Correspondence collects no user data) and certify the three statements. Privacy policy URL: `https://azereki.github.io/m20-correspondence/privacy.html`.
5. **Distribution tab:** Visibility **Unlisted**, all regions. Submit for review.
6. **Note the IDs:** the item ID (32 letters, on the item's page and in its store URL) and the Publisher ID (Account page).

## Automatic uploads from the release workflow

1. In [Google Cloud Console](https://console.cloud.google.com/), create a project (or pick one), search for **Chrome Web Store API** and enable it.
2. Under IAM & Admin → Service Accounts, create a service account. It needs no roles. Open it → Keys → Add key → **JSON**, and download the key file.
3. In the Chrome Web Store Developer Dashboard → **Account**, add the service account's email address.
4. In the GitHub repository → Settings → Secrets and variables → Actions, add three repository secrets:
   - `CWS_SERVICE_ACCOUNT`: the whole contents of the JSON key file
   - `CWS_PUBLISHER_ID`: the Publisher ID
   - `CWS_EXTENSION_ID`: the item ID
5. Delete the downloaded key file from your computer once the secret is saved.

From then on, each release uploads the Chrome package and submits it for review. If the secrets aren't set, the workflow skips this step and the release still goes out.

## Listing text

**Name:** Correspondence

**Summary** (from the manifest): Roll Mage: The Ascension (M20) dice from your character sheet straight into your Roll20 game chat.

**Category:** Entertainment (or Fun). **Language:** English.

**Description:**

> Correspondence connects a Mage: The Ascension (20th Anniversary) character sheet to your Roll20 game.
>
> Click an Attribute and an Ability, a saved dice pool, a weapon or a rote, and press Roll. Correspondence posts the roll to your Roll20 chat as a card with one box per die. Roll20 rolls every die, and the result comes back to your sheet: successes, failures and botches counted by M20 rules, including specialties, Willpower, wound penalties, magick difficulty, Quintessence, damage, soak and initiative.
>
> Works with Correspondence character sheets (open source, free). Your sheet stays yours; nothing is sent anywhere except the chat messages you ask for.
>
> Unofficial fan project. Not affiliated with or endorsed by Paradox Interactive, Onyx Path Publishing or Roll20.

## Privacy answers

**Single purpose:** Sends dice rolls from a Mage: The Ascension character sheet to the user's Roll20 game chat and returns the results to the sheet.

**storage:** Saves three user settings (enabled, post the outcome line, whisper rolls to the GM by default).

**Host permission app.roll20.net:** Types the requested roll into the user's own Roll20 chat and reads the dice result Roll20 displays for that roll.

**Host permission \*.claudeusercontent.com:** Claude artifact character sheets are served from this domain; the extension relays roll requests from the sheet and results back to it.

**Remote code:** No. All code ships in the package.
