# AIE-A Section Portal (plain HTML / CSS / JavaScript)

Students download lab timetables, subject PPTs, PDF notes and lab materials without logging in.
Only the one admin account can sign in to manage subjects, files, the timetable and announcements.

## Files
- `index.html` – page structure
- `style.css` – styling
- `script.js` – Firebase, admin dashboard, uploads, routing

## 1. Set up Firebase (console.firebase.google.com)
1. **Add project**, then **Project settings → Your apps → Web** and copy the config values.
2. **Authentication → Sign-in method → Email/Password → Enable.**
3. **Authentication → Users → Add user**: your email and a strong password. This is the only admin. Copy its **User UID**.
4. **Firestore Database → Create database** (production mode).
5. **Storage → Get started.** Newer projects may need the Blaze plan.

## 2. Connect the site
Open `script.js` and set:
- every `YOUR_...` value in `FIREBASE_CONFIG`
- `ADMIN_UID` to the admin User UID

In the project-root files `firestore.rules` and `storage.rules`, replace `REPLACE_WITH_ADMIN_UID` with the same UID.

## 3. Publish the security rules
From the project folder (the one containing `firebase.json`):

```powershell
npm install -g firebase-tools
firebase login
firebase use --add
firebase deploy --only firestore:rules,storage
```

## 4. Run locally
Open this folder in VS Code, install the **Live Server** extension, and choose **Open with Live Server** on `index.html`. Do not double-click the file, because the browser blocks the script when a page is opened from disk.

Without step 2, the site runs in demo mode: sample data is shown and uploads and login are disabled.

## 5. Put it online (optional)
```powershell
firebase deploy --only hosting
```
`firebase.json` already serves this folder. Add the site's domain under **Authentication → Settings → Authorized domains**.

## Using the admin page
Go to `#admin/login` (for example `index.html#admin/login`) and sign in. Tabs:
- **Subjects**: add, edit, delete (deleting a subject also deletes its files)
- **Files (PPT / PDF)**: upload, replace, view, delete. PPTs accept `.ppt`/`.pptx`, notes accept `.pdf`, lab materials accept `.pdf`/`.ppt`/`.pptx`. Maximum 20 MB.
- **Timetable**: add, edit, delete lab slots
- **Announcements**: publish or delete. Nothing is posted automatically; uploads do not create announcements.
