# Flow improvements plan (changes 3–9)

From the flow research doc (recommendations 1–9). Changes 1 (who hasn't answered) and 2 (Remind button,
`docs/remind-design.md`) shipped 2026-12-07. On 2026-12-07 the user decided to ship the rest too, in the batches below.

## How each batch ships

1. Mock-up on the design canvas, light and dark. The weather card keeps its look and place.
2. The user approves the mock-up.
3. Build: `rafter-secure-design` first when the batch touches the server. Then code, tests, `tsc`, Jest, and
   `rafter-code-review` with `rafter secrets .`.
4. Backend changes (migration, edge function, cron job) only after the user's go-ahead. Verify them on the live project.
5. Commit, push and the `testflight` OTA only on "ship it". The user tests on the phone. Web: `npx vercel deploy --prod`.

One batch at a time, smallest risk first. Every batch except E's background answering is JS plus database, so it ships
over the air to build 1.0.4.

## Batch A: answering and setup (UI only) — built 2026-12-07

**3. Answer from Home.** Going / Maybe / Not going on the Home "Next up" card. A tap saves right away
(the existing `setResponse`, as the Schedule card does), with a success haptic. "Change" opens the event for guests
and a note. The event screen order stays as it is (decision below).

**4. Next steps for a new team.** On the group screen and Home, a team you organize gets a "Finish setting up · 1 of 3"
card: team created (done), invite people (opens the invite sheet), add the first event. It goes away once both are
done, or when dismissed (per device). Worked out from member and event counts; no new tables.

## Batch B: automatic reminders and deadlines (server) — built 2026-12-08

As built (mock-up approved 2026-12-08): the switch is for admins and co-managers (`set_group_auto_remind`), on for new
teams and off for existing ones. "Answer by" is stored as whole days before the start (`events.answer_days`, 1–7; the
form offers none / 1 / 2 / 3, games default to 2), set through `set_event_answer_days` after `create_event_series` /
`update_event` so their signatures stay. The hourly `auto-remind` cron job (`app.auto_remind_tick`) writes an
`event_reminders` row with no sender. Late = `responded_at` after the deadline, shown to organizers only. Logic in
`lib/answerBy.ts` (tested); UI: `AnswerByChip` on Home, Schedule and the event screen, `AutoRemindSection` on the team
screen, "Answer by" in `EventEditor`.


**5. Automatic reminders.** A per-team switch (admins, group settings; on by default for new teams):
"Remind people who haven't answered, 2 days before." An hourly cron job finds events starting in 47–49 h with a team
switch on, and sends the same `event_remind` notice. It reuses `event_reminders` with `sent_by` null (wording:
"Riverside Hawks U12 is asking"). The once-a-day per-event limit covers manual and automatic reminders together.

**9. Answer deadline.** An optional "Answer by" on events (games by default). The event screen and cards show
"Answer by Wed 8 PM". The automatic reminder goes 24 h before the deadline instead of 48 h before the start. After the
deadline, members can still answer; their answer is marked late for the organizer (decision below).

## Batch C: default answer (server, changes counting) — built 2026-12-08

As built (one shot, no separate mock-up, at the user's request): `events.assume_going` per event (and "this and
following"), set by organizers through `set_event_assume_going` after create/update; the form's "Default answer" is
Ask everyone / Count everyone as going. People with no answer count as going in the counts ("12 going (4 assumed)"),
the Schedule badge "Going (assumed)", the Live Activity, and an organizer-only "Going (assumed)" list on the event
screen. Decision changed from the table below: assumed people do **not** take capacity spots (otherwise an explicit
"Going" could be waitlisted behind silent members); with a capacity, cards show "8/10 going · 4 more assumed".
Reminders: `remind_unanswered` refuses (P0030 `counted_as_going`) and the automatic reminder skips these events.
"Answer by" is hidden while it's on. Logic in `lib/assumeGoing.ts` (tested).


**8. "Everyone's going unless they say no."** A per-event (and per-series) switch for organizers. With it on,
members with no answer count as Going in the count, the list ("Going (assumed)") and Live Activity, and aren't
reminded. Capacity counts them too (decision below). Touches: response counts, `unansweredMembers`, the reminder
recipients in SQL and notify, Schedule and Home cards, and the calendar feed (no change: the feed has no answers).

## Batch D: invites (server, public lookup) — built 2026-12-08

As built (one shot with E, at the user's request): design in `docs/invite-preview-design.md`. Public `invite-preview`
edge function + service-role RPC with 30/hour per visitor and 3000/hour global caps. Sign-in shows "You're invited to"
for a kept invite code; the join screen for links shows the preview and one Join / Ask to join button, then "You're in!".


**7. Show the team before sign-in.** An invite link opened while signed out shows "You're invited to
Riverside Hawks U12 · Soccer" on the sign-in screen. Lookup through an edge function, without sign-in, rate-limited
per IP and globally. It returns only the name, sport and cover photo, and nothing for a wrong code. Join codes are
6 characters from 32, so the per-IP limit is what stops guessing. Needs the full security design pass.

**Revisit: one-tap join** (decision below). After sign-in, the preview's "Join" button joins right away and shows
"You're in!" with Go to events, replacing the separate join screen for invite links. Typed codes keep the join screen.

## Batch E: answer from the notification — built 2026-12-08 (open-the-app version)

As built: `lib/notificationActions.ts` registers the `event_answer` category (Going / Can't go, both open the app) at
launch; notify adds `categoryId: 'event_answer'` to new-event and reminder pushes; the root layout saves the answer
(keeping guests and note) and opens the event, once per response. Background answering is deferred (see below).


**6. Going / Not going on the push.** Register an iOS notification category with expo-notifications (JS API). Add
`categoryId` to new-event and reminder pushes. Each button opens the app, saves the answer and shows the event. That
part should work over the air on 1.0.4; first check that category registration is in the installed module.
Answering *without opening the app* needs a background notification task (expo-task-manager, a native module).
That waits for the next native build (1.0.5), which also has to move to Xcode 27 before April 2027.
Update 2026-12-08: expo-notifications runs its background task on iOS only for silent pushes, never for action taps
(docs say Android only; confirmed in the 57.0.18 native code), so this needs custom Swift that saves the answer itself.
Deferred; build 1.0.5 is on hold until there is other native work.

## Batch F: custom join codes (server, added 2026-12-07) — built 2026-12-08

**Pick your own code.** Group admins can change the join code to something memorable ("HAWKS12") from the invite
sheet, next to New code. Links and QR codes use the new code, and the old one stops working, as New code does today.

- Through a new RPC `set_join_code(group, code)` (admins only, SECURITY DEFINER), replacing `regenerate_join_code`'s
  random code with the chosen one. This also closes the known gap in `docs/invite-design.md`: admins can still
  `update groups.join_code` directly today, so the migration adds column grants to stop that.
- Rules: 6–12 letters and numbers, no spaces, case-insensitive, unique across all teams. Look-alike characters
  (O/0, I/1/L) are mapped when matching, so a typed code still works. The word filter (`app.moderate_text`) and a
  reserved list (TEAMIN, ADMIN, SUPPORT…) apply.
- "That code is taken" must not become a way to find teams. Set-code attempts are capped (for example 10 an hour per
  admin), and the reply never says which team has the code.
- **The trade-off:** a random code is one of about a billion; "HAWKS" is easy to guess. Anyone who guesses it joins.
  The 10-wrong-codes-an-hour limit slows guessing, but a common name gets found. So the screen says
  "Anyone with this code can join", and admins can switch back to a random code at any time.
  The stronger answer is "approve new members" (the private-group request in `docs/invite-design.md`), which could
  be built alongside (decision below).

## Decisions to confirm when each batch is mocked

| Batch | Question | Proposed default |
| --- | --- | --- |
| A | Move the answer picker above map and weather on the event screen? | No. Home gets the picker; the event screen stays as is. |
| B | Automatic reminders on by default for existing teams? | Off for existing teams, on for new teams. |
| B | After the deadline, can members still answer? | Yes, marked "late" for organizers. |
| C | Do assumed-going members count toward capacity? | Yes, otherwise the event looks emptier than it is. |
| D | One-tap join from an invite link? | Yes for links; typed codes keep the join screen. |
| E | Ship the open-the-app version now, background answering with 1.0.5? | Yes. |
| F | Minimum length for a custom code? | 6 characters, at least one number (cuts down on plain team names). |
| F | Build "admins approve new members" with it? | Yes, as an option per team, off by default. Recommended if teams with kids use simple codes. |
