# Master Implementation Plan: PhaseZero Expansion

## Objective
Surpass OpenClaw in Tooling, Memory, Policy, and Robustness by implementing a structural expansion of PhaseZero.

## Section 1: Memory System (Deep & Vectorized)
- [ ] **1.1 LLM Provider Update**
  - [ ] Add `embed(text: string): Promise<number[]>` to `LLMProvider` interface.
  - [ ] Implement `embed` in `OllamaProvider` (using `nomic-embed-text` or similar model).
  - [ ] Implement `embed` in `OpenAIProvider`.
- [ ] **1.2 Vector Infrastructure**
  - [ ] Create `VectorStore` interface (add/search/delete).
  - [ ] Implement `LocalVectorStore` (JSON-based with cosine similarity for portability).
  - [ ] Implement `EmbeddingCache` with content hashing to save tokens/time.
- [ ] **1.3 Memory Manager Upgrade**
  - [ ] Unify Long-term (JSON) and Vector memory.
  - [ ] Implement `HybridRetriever`: Combine keyword (TF-IDF/search) + Vector + Recency.
  - [ ] Add limits: Max memory injection %, token-aware chunking.
- [ ] **1.4 Memory Tools**
  - [ ] `memory_search`: Expose search to agent.
  - [ ] `memory_store`: Allow agent to save explicit memories.
  - [ ] `memory_forget`: Policy-controlled deletion.
  - [ ] `memory_get`: Retrieve specific ID.

## Section 2: Tool Ecosystem (Sub-Agents & Core)
- [ ] **2.1 Core Tool Suite**
  - [ ] `sessions_spawn`, `sessions_list`, `sessions_kill`, `sessions_send`.
  - [ ] Ensure all tools return `usage` (tokens) and `duration` metadata.
- [ ] **2.2 Sub-Agents as Tools**
  - [ ] Refactor `spawnSubAgent` to specific tool: `subagent_spawn`.
  - [ ] Implement `SubAgentRegistry` (persistent JSON).
  - [ ] Enforce depth limits and token budgets per sub-agent.
- [ ] **2.3 Skill/Plugin System**
  - [ ] Create `SkillRegistry` for dynamic loading.
  - [ ] Add `risk_level` to `SkillDescriptor`.

## Section 3: Policy Pipeline (Strict Enforcement)
- [ ] **3.1 Policy Engine**
  - [ ] Define `Policy` interface (allow/deny/modify/log).
  - [ ] Implement 5-stage pipeline:
    1. Pre-decision (Prompt blocking)
    2. Tool Selection (Can I use this?)
    3. Argument Validation (Are these args safe?)
    4. Pre-Execution Hook (Just-in-time check)
    5. Post-Execution Validator (Did it leak secrets?)
- [ ] **3.2 Dangerous Tool Framework**
  - [ ] Classify tools: `safe`, `side-effect`, `dangerous`.
  - [ ] Add confirmation requirement for `dangerous` tools.

## Section 4: Token & Context Governance
- [ ] **4.1 Global Limits**
  - [ ] Track `total_tokens` across session + sub-agents.
  - [ ] Implement `max_tool_result_share` (e.g., 50% of context).
- [ ] **4.2 Adaptive Compression**
  - [ ] Trigger compression when context > 85%.
  - [ ] Implement `TokenBucket` for strict budgeting.

## Section 5: Observability & Registries
- [ ] **5.1 Persistent Registries**
  - [ ] `ToolLogRegistry`: Log every call to detailed JSON/JSONL.
  - [ ] `MemoryLogRegistry`: Log every write.
  - [ ] `SubAgentRegistry`: Log hierarchy and status.

## Section 6: Failure & Resilience
- [ ] **6.1 Circuit Breakers**
  - [ ] Detect loops (existing).
  - [ ] Detect repetitive errors (tool circuit breaker).
  - [ ] Global Meltdown Protection (stop all if error rate > X%).

## Execution Strategy
1.  **Foundation**: Update LLM provider and create Vector Store.
2.  **Memory**: Build the full memory manager.
3.  **Policy**: Build the policy engine.
4.  **Tools**: Refactor sub-agents and add core tools.
5.  **Integration**: Wire it all into the `Agent` class and `runLoop`.
