// Coraggio provision API (see packages/api/src/utils/coraggio/provision.ts)
//   POST /api/coraggio/provision/workspaces                 create a diocese's workspace
//   GET  /api/coraggio/provision/workspaces?organization=…  the workspace linked to an organization
import {
  createWorkspace,
  createWorkspaceInput,
  findWorkspace,
  ProvisionError,
} from "@kan/api/coraggio/provision";
import { provisionRoute, queryParam } from "@kan/api/coraggio/provisionRoute";

export default provisionRoute({
  GET: async ({ req, db }) => {
    const organization = queryParam(req, "organization");
    if (!organization)
      throw new ProvisionError(400, "organization is required");
    const workspace = await findWorkspace(db, { organization });
    if (!workspace)
      throw new ProvisionError(404, "No workspace for that organization");
    return { body: { workspace } };
  },
  POST: async ({ req, db }) => {
    const result = await createWorkspace(
      db,
      createWorkspaceInput.parse(req.body),
    );
    return { status: result.created ? 201 : 200, body: result };
  },
});
