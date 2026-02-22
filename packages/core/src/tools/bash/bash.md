Executes shell commands with automatic background conversion for long-running tasks.

<cross_platform>
Uses Node.js child_process for command execution.
Use forward slashes for paths: "ls C:/foo/bar" not "ls C:\foo\bar".
</cross_platform>

<execution_steps>
1. Directory Verification: If creating directories/files, use file_read to verify parent exists
2. Security Check: Banned commands return error. Safe read-only commands execute without prompts
3. Command Execution: Execute with proper quoting, capture output
4. Auto-Background: Commands exceeding 1 minute automatically move to background
5. Output Processing: Truncate if exceeds limit, preserving head + tail
6. Return Result: Include errors, metadata with <cwd></cwd> tags
</execution_steps>

<usage_notes>
- Command required, working_dir optional (defaults to current directory)
- IMPORTANT: Use file_grep/file_glob tools instead of 'find'/'grep'. Use file_read instead of 'cat'/'head'/'tail'
- Chain with ';' or '&&', avoid newlines except in quoted strings
- Each command runs in independent shell (no state persistence between calls)
- Prefer absolute paths over 'cd' (use 'cd' only if user explicitly requests)
</usage_notes>

<background_execution>
- Set run_in_background=true to run commands in a separate background shell
- Commands that should run in background:
  * Long-running servers (e.g., `npm start`, `python -m http.server`, `node server.js`)
  * Watch/monitoring tasks (e.g., `npm run watch`, `tail -f logfile`)
  * Any command expected to run indefinitely
- Commands that should NOT run in background:
  * Build commands (e.g., `npm run build`, `go build`)
  * Test suites (e.g., `npm test`, `pytest`)
  * Git operations
  * File operations
</background_execution>

<git_commits>
When user asks to create git commit:

1. Single message with three tool_use blocks:
   - git status (untracked files)
   - git diff (staged/unstaged changes)
   - git log (recent commit message style)

2. Add relevant untracked files to staging

3. Analyze staged changes:
   - List changed/added files, summarize nature
   - Draft concise message focusing on "why" not "what"
   - Use clear, accurate language

4. Create commit using HEREDOC format

5. If pre-commit hook fails, retry ONCE

6. Run git status to verify

Notes: Use "git commit -am" when possible, don't stage unrelated files
</git_commits>

<examples>
Good: pytest /foo/bar/tests
Bad: cd /foo/bar && pytest tests
</examples>
