// team_join: joins a Halt for Teams company with its 8-character invite code (one tap in the app).
import { handler, HttpError, rateLimit, z } from '../_shared/http.ts';
import { memberTeam } from '../_shared/teams.ts';

const shape = { code: z.string().max(20) };

Deno.serve(
  handler({ name: 'team_join', shape }, async ({ body, user, db }) => {
    await rateLimit(db, `team-join:${user.id}`, 5, 60); // no guessing codes
    const code = body.code.toUpperCase().replace(/[^A-Z0-9]/g, '');
    if (!/^[A-Z2-9]{8}$/.test(code)) throw new HttpError(400, 'bad_code', 'Invite codes have 8 letters and numbers.');
    const { data: team } = await db.from('teams').select('id, name, status').eq('invite_code', code).maybeSingle();
    if (!team) throw new HttpError(404, 'team_not_found', 'No company uses that invite code.');
    if (team.status === 'canceled') throw new HttpError(409, 'team_canceled', 'That company account has been closed.');
    const mine = await memberTeam(db, user.id);
    if (mine && mine.id !== team.id) throw new HttpError(409, 'already_in_team', 'You are already in a company account.');
    if (!mine) {
      const { error } = await db.from('team_members').insert({ team_id: team.id, user_id: user.id });
      if (error && !/duplicate/i.test(error.message)) throw new HttpError(500, 'join_failed', error.message);
    }
    return { team_id: team.id, name: team.name, status: team.status };
  }),
);
