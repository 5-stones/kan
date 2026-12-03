// Coraggio provision API (see packages/api/src/utils/coraggio/provision.ts)
//   GET   /api/coraggio/provision/workspaces/:publicId  the workspace, organization and billing
//   PATCH /api/coraggio/provision/workspaces/:publicId  link an organization, set billing status
import {
  findWorkspace,
  ProvisionError,
  updateWorkspace,
  updateWorkspaceInput,
} from "@kan/api/coraggio/provision";
import { provisionRoute, queryParam } from "@kan/api/coraggio/provisionRoute";

export default provisionRoute({
  GET: async ({ req, db }) => {
    const workspace = await findWorkspace(db, {
      publicId: queryParam(req, "publicId") ?? "",
    });
    if (!workspace) throw new ProvisionError(404, "Workspace not found");
    return { body: { workspace } };
  },
  PATCH: async ({ req, db }) => {
    const workspace = await updateWorkspace(
      db,
      queryParam(req, "publicId") ?? "",
      updateWorkspaceInput.parse(req.body),
    );
    return { body: { workspace } };
  },
});
