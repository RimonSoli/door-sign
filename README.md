# Door Sign

An always-on status sign for each office door, controlled from a desk touchscreen and a phone.

Everyone has their own account. Their door tablet, desk touchscreen and phone all sign in with it,
and nobody can see or change anyone else's sign.

- **docs/**: the website, served by GitHub Pages. Changes here reach every device automatically.
  - `index.html`: the sign the door tablet shows. Signs in once with the owner's account.
  - `edit.html`: the phone and browser app. The main page is just the status buttons (one tap puts a status on the door); **Edit statuses** and **Settings** open on top. Saves to an iPhone home screen as an app.
  - `strip.html`: the desk touchscreen page (built for 1920×480). One tap sends a status to the door, and the one on the door glows; swipe for more.
- **desktop/**: the Windows app **Door Sign Desk**. Shows `strip.html` full screen on the touchscreen strip, starts with Windows, sends the mouse back to the main screen if it wanders onto the strip (touch still works), and has a tray menu (choose screen, reload, open the editor, sign out, keep the mouse off, quit).
- **.github/workflows/build-desk.yml**: builds `DoorSignDesk-Setup.exe` and posts it on the Releases page (tags `desk-v…`).
- **android/**: the Door Sign app. On first launch it asks whether it's the door tablet or your phone.
  - Tablet: shows the sign full screen, keeps the screen on, pins itself, and sends Back to the lock keypad. The tablet menu (after the code) can open the editor; it returns to the sign after saving, on Back, or after 2 idle minutes.
  - Phone: opens straight into the editor, stays signed in, no lock code.
- **firestore.rules**: who can read and change the status. Paste it into Firebase → Firestore Database → Rules.
- **.github/workflows/build-app.yml**: builds the app automatically and posts `DoorSign.apk` on the Releases page.

## Adding a person

1. Firebase console → Authentication → Users → **Add user** (their email and a password).
2. Door tablet: install `DoorSign.apk`, choose **This is the tablet on the door**, sign in with their account.
3. Windows PC: run `DoorSignDesk-Setup.exe` from the latest `desk-v…` release, sign in on the strip.
4. Samsung phone: install `DoorSign.apk`, choose **This is my phone**, sign in.
5. iPhone: in Safari open `https://rimonsoli.github.io/door-sign/edit.html` → Share → **Add to Home Screen** → open it from the home screen and sign in.

## Using it

- Open `https://rimonsoli.github.io/door-sign/edit.html` (or the app) and sign in.
- **Main page**: tap a status and it's on the door right away; the one on the door glows. A tap only counts if your finger lifts without moving, so scrolling never changes the door. Press and hold a status, then drag it, to change the order (shared with the desk touchscreen).
- **Office** (top of the main page): every colleague's door as a live mini sign, with their name, position, and when it was updated or how long a schedule runs. Each door is copied to `board/{id}` (readable by anyone signed in) whenever any of that person's devices has it open.
- **Edit** under a status changes just its second line. Nothing reaches the door while typing; **Save** keeps it, and if that status is on the door, the door changes at the same moment. **Full edit** jumps to that status in Edit statuses.
- **Edit statuses**: tap a status to change everything about it (text, second line, emoji, font, background, text color, text shadow, name tag on or off, company logo on or off and then white or black), **+ New status** to add one, the round × in a status's corner (or **Delete** inside it) to remove one; a pop-up asks first. Save, Cancel and Delete sit right under the preview. Saving a status that's on the door updates the door too. Leaving with unsaved changes asks Save or Discard.
- Background: a color, a gradient (two colors), or a picture: one of your two saved pictures (Settings → Background pictures), or a new upload. Pictures are shrunk in the browser to fit the tablet (1920×1200). Changing a saved picture updates every status that uses it.
- Uploading (pictures and logos) works in a browser (computer or iPhone home-screen app). The Android app hides the upload buttons because it can't pick files.
- Colors: tap a color to open the color picker (the same one as the Financial Tracker). **Save to palette** keeps a color for later on every device.
- **Settings**: name tag (top right of the door sign), their own logo in white (for dark backgrounds) and black (for light ones), and their own two background pictures; everyone uploads their own, automatic schedules, tablet lock code, sign out.
- Automatic schedule: **+ Create schedule** opens a pop-up: pick a status and either daily times (with days) or a date range, then Save. Tap a schedule in the list to change or delete it. While the time is running the door shows that status (and its button glows), then goes back to the last status tapped. Date ranges win over daily times, and tapping a status during a scheduled time overrides it until that time ends.
- The door sign shows the logo top left, the name tag (and position, if set) top right, centered on the logo, the status in the middle and the clock bottom left.
- Edit from the tablet: press Back, enter the lock code, choose **Edit the status**.
- Change a device's type: tablet menu → **Use this device as my phone instead**, or on the phone **App settings** → **Use this device as the door tablet**.
- Screen schedule (tablet): press Back, enter the code, choose **Screen schedule**. Set the on and off times and whether the screen stays off on weekends. Outside those hours the screen stays awake but completely black at the lowest brightness (so it never has to be woken up in the morning); tap it to show the sign for a minute.
- Leave the tablet app: press Back, enter the 4-digit lock code, then choose **Exit and unlock the tablet**.
- If the tablet has no internet and a lock code is set, Back does nothing. Hold **Back** and **Recents** together and enter the tablet's own PIN to unpin it.

## Notes

- `tools/stamp.py` stamps a new build number into the pages and `docs/version.txt` (a local git hook runs it on every commit that touches docs/). Each page checks `version.txt` when it opens and reloads itself if a newer version is out, so phones and tablets never sit on an old saved copy.

- `docs/reorder.js` is the press-and-hold drag-to-reorder used by the editor and the desk touchscreen.
- `docs/color-picker.js` is the shared color picker, ported from the Financial Tracker. Copy it into future apps and call `createColorPicker({ getPalette, setPalette })`, then `picker.open(currentHex, hex => …)`.

- Pictures and logos live in each person's account at `users/{id}/images/…` (logoWhite, logoBlack, fav1, fav2, and one-off uploads); pictures no status uses any more are removed automatically. Everything stays well inside Firebase's free plan.
- The lock code is stored scrambled, but it is a 4-digit code. It keeps passers-by out; it is not bank-grade security.
- The app's signing key is in `android/app/door-sign.keystore` so updates install over older versions. It's only for this personal app.
