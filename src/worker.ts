import { createMfWorker } from '@mf/core/worker';
import { SITE } from './config/site';
import { SITE_MCP_QUERIES, SITE_MCP_TOOLS } from './lib/mcp-tools';

export default createMfWorker({
  site: SITE,
  mcpTools: SITE_MCP_TOOLS,
  mcpQueries: SITE_MCP_QUERIES,
});
