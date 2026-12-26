import { createCfdashWorker } from "./router.js";
import { createCfdashStoreClass } from "./store/cfdash-store.js";

export class BaseDurableObject {
  constructor(ctx, env) {
    this.ctx = ctx;
    this.env = env;
  }
}

export const CfdashStore = createCfdashStoreClass(BaseDurableObject);
export { createCfdashWorker };
export { CFDASH_VERSION, CFDASH_SERVICE } from "./version.js";
export {
  authenticateRequest,
  verifyAccessJwt,
  clearAccessJwksCache,
  validateSameOriginAndJson,
} from "./auth/access.js";
export {
  extractParameterNames,
  normalizeParameterDefinitions,
  compileForBigQuery,
  compileForCloudflareSql,
  compileForLogExplorerSql,
} from "./sql/parameters.js";
export { executeBigQuery, getBigQuerySchema, normalizeBigQueryResult } from "./datasources/bigquery.js";
export {
  executeCloudflareSql,
  executeCloudflareLogExplorer,
  getCloudflareSchema,
} from "./datasources/cloudflare-sql.js";
export { createNodeDurableObjectNamespace, createNodeSqlStorage } from "./store/node-sqlite-adapter.js";

export default createCfdashWorker();
