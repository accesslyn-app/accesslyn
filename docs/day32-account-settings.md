# Day 32 — Account settings

Day 2 of the improvement plan, continuing the project's sequential day numbering.

## Delivered

- Account settings linked from community and administrator profiles.
- Current-password verification before password changes; matching new passwords,
  eight-character minimum, distinct-password validation, and cleared password
  fields after success. Verification uses the authenticated account email, not
  an editable client-supplied identity.
- Password reset email addressed to the signed-in account. Inbox/spam guidance
  and actionable throttling/error notices.
- Email-change review and explicit confirmation before sending the request.
  The current address remains displayed until Supabase confirms the change.
  Pending-address guidance explains that both inboxes may require confirmation.
- Sign-out on the current device, protected account routes, and consistent
  loading, disabled, error and success states.
- Resend signup confirmation from sign-in, with non-enumerating responses.

## Validation

App tests cover credential verification, error handling, email confirmation
requests, current-device logout, invalid and mismatched input, email-change
review/cancellation, field clearing, reset destinations and signed-out route
protection. TypeScript, lint and production web/Android exports are required.
No database migration or new server credential is needed.

## Owner acceptance

At https://accesslyn.vercel.app open Profile → Account settings:

1. Try mismatched new passwords and an incorrect current password; no change
   should be saved. Save a valid password, sign out, and sign in with it.
2. Request a reset email, open its latest link in the requesting browser, choose
   a new password, and sign in again. Passwords and email links remain private.
3. Review and cancel an email-change request. Then, if desired, submit a real
   replacement address you control, complete the requested confirmations in
   both inboxes, and verify the new sign-in address.
4. Sign out and revisit account settings; the app should show sign-in.

Actual mailbox delivery, real credential changes and physical-device acceptance
require the account owner. Automated validation does not mark them complete.
