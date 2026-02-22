Search for a pattern in files using ripgrep, git grep, or grep (first available).

<usage>
- Returns matching lines with file paths and line numbers
- Supports regex patterns, case-insensitive search, and file type filtering
- Use for finding code references, function definitions, imports
- Prefer this over bash_exec with grep/find commands
</usage>

<search_strategy>
Uses a fallback chain for maximum compatibility:
1. ripgrep (rg) — fastest, auto-respects .gitignore
2. git grep — fast, available in any git repo
3. grep -rn — universal fallback
</search_strategy>

<tips>
- Use 'include' parameter to filter by file extension (e.g., "*.ts", "*.py")
- Use case_insensitive=true for flexible matching
- Start with specific patterns, broaden if no results found
- For function names: search for "function_name("
- For imports: search for "import.*module_name"
- For class definitions: search for "class ClassName"
</tips>

<output>
- Output is truncated at 30,000 characters with head+tail preservation
- Match count shown in header when >20 matches
- Each line shows: filepath:line_number:matching_content
</output>
