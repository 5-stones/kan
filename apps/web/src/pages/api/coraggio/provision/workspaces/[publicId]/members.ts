// Coraggio provision API (see packages/api/src/utils/coraggio/provision.ts)
//   GET  /api/coraggio/provision/workspaces/:publicId/members  members and pending invitations
//   POST /api/coraggio/provision/workspaces/:publicId/members  add someone (no email is sent)
import {
  addMember,
  addMemberInput,
  listMembers,
} from "@kan/api/coraggio/provision";
import { provisionRoute, queryParam } from "@kan/api/coraggio/provisionRoute";

export default provisionRoute({
  GET: async ({ req, db }) => ({
    body: { members: await listMembers(db, queryParam(req, "publicId") ?? "") },
  }),
  POST: async ({ req, db }) => {
    const result = await addMember(
      db,
      queryParam(req, "publicId") ?? "",
      addMemberInput.parse(req.body),
    );
    return { status: result.created ? 201 : 200, body: result };
  },
});
