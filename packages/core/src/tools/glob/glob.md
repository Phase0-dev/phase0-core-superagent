Find files matching a pattern in the project.

<usage>
- Use to discover files before reading or editing them
- Supports glob patterns like '*.ts', 'src/**/*.tsx', 'test/*.spec.js'
- Results are relative to project root, capped at 1000 matches
- Prefer this over bash_exec with 'find' or 'dir' commands
</usage>

<search_strategy>
Uses a fallback chain for cross-platform compatibility:
1. fd — fastest, auto-respects .gitignore
2. find (Unix) or dir /s /b (Windows) — universal fallback
</search_strategy>

<tips>
- Use specific patterns to narrow results
- Combine with file_grep to search within found files
- Use path parameter to scope search to a subdirectory
- For finding test files: pattern "*.test.ts" or "*.spec.js"
- For finding config files: pattern "*.config.*" or "*.json"
</tips>
