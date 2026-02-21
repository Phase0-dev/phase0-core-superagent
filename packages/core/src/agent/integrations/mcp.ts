/**
 * Model Context Protocol (MCP) — Phase 6 (Future Stub).
 *
 * MCP is a universal protocol for connecting AI agents to external
 * services, data sources, and tools. It follows a client-server model
 * with standardized transports (stdio, HTTP/SSE).
 *
 * Architecture (planned):
 *   - MCP servers expose tools, resources, and prompts
 *   - PhaseZero acts as an MCP client, connecting to configured servers
 *   - Server-provided tools are merged into the agent's skill registry
 *   - Resources (files, databases) are accessible via MCP resource URIs
 *   - Prompts (templates) can be invoked for structured interactions
 *
 * This file contains interface definitions only. Implementation is deferred.
 */

// ─── Transport ───────────────────────────────────────────────────────────────

export type MCPTransportType = "stdio" | "sse" | "streamable-http";

export interface MCPTransport {
    type: MCPTransportType;
    /** For stdio: command to start the server process. */
    command?: string;
    /** For stdio: arguments to the server process. */
    args?: string[];
    /** For HTTP/SSE: server URL. */
    url?: string;
    /** Environment variables to set for the server process. */
    env?: Record<string, string>;
}

// ─── MCP Server Configuration ────────────────────────────────────────────────

export interface MCPServerConfig {
    /** Unique identifier for this server. */
    id: string;
    /** Human-readable name. */
    name: string;
    /** Transport configuration. */
    transport: MCPTransport;
    /** Whether this server is enabled. */
    enabled: boolean;
    /** Timeout for server operations in ms. */
    timeoutMs?: number;
    /** Tool namespace prefix (to avoid ID collisions). */
    toolPrefix?: string;
}

// ─── MCP Tool (exposed by server) ────────────────────────────────────────────

export interface MCPTool {
    /** Tool name (as declared by the server). */
    name: string;
    /** Tool description. */
    description?: string;
    /** JSON Schema for input parameters. */
    inputSchema?: Record<string, unknown>;
}

// ─── MCP Resource (exposed by server) ────────────────────────────────────────

export interface MCPResource {
    /** Resource URI. */
    uri: string;
    /** Human-readable name. */
    name: string;
    /** MIME type. */
    mimeType?: string;
    /** Description. */
    description?: string;
}

// ─── MCP Prompt (template exposed by server) ─────────────────────────────────

export interface MCPPrompt {
    /** Prompt name. */
    name: string;
    /** Description. */
    description?: string;
    /** Arguments the prompt accepts. */
    arguments?: Array<{
        name: string;
        description?: string;
        required?: boolean;
    }>;
}

// ─── MCP Server (connected instance) ─────────────────────────────────────────

export interface MCPServer {
    /** Server configuration. */
    config: MCPServerConfig;
    /** Connection status. */
    status: "disconnected" | "connecting" | "connected" | "error";
    /** Tools exposed by this server. */
    tools: MCPTool[];
    /** Resources exposed by this server. */
    resources: MCPResource[];
    /** Prompts exposed by this server. */
    prompts: MCPPrompt[];
    /** Error message if status is "error". */
    error?: string;
}

// ─── MCP Manager ─────────────────────────────────────────────────────────────

export interface MCPManager {
    /** All configured servers. */
    servers: MCPServer[];
    /** Connect to a server. */
    connect(serverId: string): Promise<void>;
    /** Disconnect from a server. */
    disconnect(serverId: string): Promise<void>;
    /** Call a tool on a connected server. */
    callTool(serverId: string, toolName: string, args: Record<string, unknown>): Promise<unknown>;
    /** Read a resource from a connected server. */
    readResource(serverId: string, uri: string): Promise<string>;
    /** Get all tools across all connected servers. */
    getAllTools(): MCPTool[];
}

// ─── Stubs ───────────────────────────────────────────────────────────────────

/**
 * Connect to an MCP server.
 * @stub Not implemented — returns error.
 */
export async function connectMCP(
    _config: MCPServerConfig,
): Promise<MCPServer> {
    throw new Error(
        "[MCP] Not implemented. MCP integration is a planned feature for a future release.",
    );
}

/**
 * Load MCP server configurations from .phasezero/mcp.json.
 * @stub Not implemented — returns empty array.
 */
export async function loadMCPConfigs(
    _projectRoot: string,
): Promise<MCPServerConfig[]> {
    return [];
}
