# Announcements — how to add, change, or remove the top banner

The top banner is the only place for urgent and important community notices.
It is **not** for routine news. If everything is urgent, residents stop reading it.

**Source of truth:** the `announcements` collection in Firestore — managed from
the Announcements section of the Board Admin page (`admin.html`). There is no
JSON file and no hardcoded copy anymore. If nothing is switched on and inside
its dates, no banner shows. If an announcement's expiration date has passed,
it hides itself.

## Add or change a banner — no code, no GitHub edit

1. Open the Board Admin page and sign in with your board Google account.
2. Find the **Announcements** section (near the top).
3. Fill in the message, pick Urgent or Info, and set start and expiration
   dates if you want. Add a link if the notice points somewhere (for example,
   link text "View the Guide", link address `guide.html#community-calendar`).
4. Click **Add announcement**. It goes live on the site right away.
5. To change one later, click **Edit** next to it in the list, change the
   fields, and click **Save changes**. **Switch off** hides it without
   deleting it. **Delete** removes it from the site right away.

**Quick add:** the **Quick add: Annual Meeting** button adds the HOA Annual
Meeting announcement (Thursday, December 10 at 6:30 PM, Urgent, linking to
the Community Calendar on the Guide page) in one click. It will not add a
second copy if that announcement is already in the list.

**Draft with AI:** type what the announcement is about in **What is it
about?**, pick the Type, then click **Draft with AI**. It writes a short
draft into the Message box — edit it freely before saving. It only uses
the facts you typed, and it never publishes anything on its own.

## What each field means

- **Message** — the one line on the banner. Keep it short.
- **Type** — Urgent shows in the red/orange banner and cannot be fully
  dismissed (it collapses to a "1 Urgent Alert" pill); Info shows in the
  normal banner and a resident can dismiss it on their own device.
- **Display order** — lowest number shows first when more than one is live.
- **Start showing** — leave blank to show right away.
- **Stop showing** — leave blank for no end date; otherwise the banner
  disappears on its own after that date and time.
- **Show this announcement** — the on/off switch. Off means hidden even
  inside its dates.

## If the banner does not show

1. Check the announcement is switched on in the admin list and its status
   says "Live now" (not Scheduled or Expired).
2. Check you did not dismiss it earlier on that same browser — Info banners
   stay dismissed on that device. Try a private/incognito window.
3. Hard-refresh (Ctrl+Shift+R / Cmd+Shift+R).

## For the developer

- Public site reads Firestore (`announcements` collection) in `app.js`
  (`initAnnouncementsFromFirestore`). Filter and sort happen in the browser:
  only `active == true` and now between `startAt` and `expiresAt`, ordered
  by `sortOrder` then `createdAt`. A failed read shows no banner, never a
  stale one. No composite Firestore index is needed.
- Firestore rules (`firebase/firestore.rules`): public read, board-only
  write — same pattern as `vendors`. The repo rules file does **not**
  auto-deploy: after changing it, apply it in the Firebase console
  (Firestore Database → Rules → paste the file → Publish), or run
  `firebase deploy --only firestore:rules` from the repo if the Firebase
  CLI is set up for project `stone-creek-townhomes`.
- Fields per document: `message`, `type` ("Urgent" or "Info"), `linkText`,
  `linkUrl`, `startAt`, `expiresAt`, `sortOrder`, `active`, `createdAt`,
  `createdBy`.
