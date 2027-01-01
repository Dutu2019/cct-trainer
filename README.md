# Card counting trainer

A Next.js + Tailwind web app for getting good at Hi-Lo card counting in blackjack.

| Section | What it does |
| --- | --- |
| Basic strategy drills | Starting hand vs dealer up card. Instant correction, score and missed hands at the end. |
| Deviation charts | Easy / medium / hard index charts. Learn mode, and a fill-the-chart quiz checked at the end. |
| Deviation drills | Hands with the true count, or running count + decks left, played by the index chart. |
| Count and decks trainer | Auto-dealt rounds with a shoe and discard tray picture. Play your hand by auto-deal, basic strategy, or deviations (easy–expert), and answer running count / decks left (1 or ½ deck precision) questions on a schedule. |
| All-in-one table | A table with other players: bet by the count, insure and play by the indices. |
| EV and risk of ruin | Game rules + spread (hands and units per true count from ≤-4 to ≥+6, optional negative-count sit-out with ghost hands) + bankroll → EV/hour, SD, risk of ruin, true count frequencies. |

Table rules (decks, H17/S17, DAS, surrender) are set from the gear in the header and saved in the browser.

Index plays live in `src/lib/deviations.ts` (Hi-Lo, multi-deck). Basic strategy is in `src/lib/strategy.ts`.
Cards are from [letele/playing-cards](https://github.com/letele/playing-cards).

```bash
npm install
npm run dev
```

## Accounts (Supabase)

Sign-in (Google), settings and session history live in Supabase. The project URL
and publishable key are in `src/lib/supabase.ts` (override with
`NEXT_PUBLIC_SUPABASE_URL` and `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY`).

- Tables, access rules and the admin flag: run `supabase/schema.sql` in the Supabase SQL editor.
- Supabase > Authentication > URL Configuration: add `https://<site>/**` and `http://localhost:3000/**` to Redirect URLs.
- Make someone an admin: `update public.profiles set is_admin = true where email = '...';`
