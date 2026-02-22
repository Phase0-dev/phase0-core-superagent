Edits files by replacing text. For moving/renaming use bash_exec 'mv'. For large edits or new files use file_write.

<prerequisites>
1. Use file_read to understand file contents and context
2. For new files: verify parent directory exists
3. **CRITICAL**: Note exact whitespace, indentation, and formatting from file_read output
</prerequisites>

<critical_requirements>
EXACT MATCHING: The tool is extremely literal. Text must match **EXACTLY**

- Every space and tab character
- Every blank line
- Every newline character
- Indentation level (count the spaces/tabs)
- Comment spacing (`// comment` vs `//comment`)
- Brace positioning (`func() {` vs `func(){`)

Common failures:

```
Expected: "    func foo() {"     (4 spaces)
Provided: "  func foo() {"       (2 spaces) ❌ FAILS

Expected: "}\n\nfunc bar() {"    (2 newlines)
Provided: "}\nfunc bar() {"      (1 newline) ❌ FAILS
```

UNIQUENESS: target must uniquely identify the text to replace

- Include 3-5 lines context BEFORE and AFTER change point
- If text appears multiple times, add more context to make it unique

VERIFICATION BEFORE USING: Before every edit

1. Read the file and locate exact target location
2. Check how many instances of target text exist
3. Copy the EXACT text including all whitespace
4. Verify you have enough context for unique identification
5. Double-check indentation matches (count spaces/tabs)
</critical_requirements>

<warnings>
Tool fails if:
- target matches multiple locations
- target doesn't match exactly (including whitespace)
- Insufficient context causes wrong instance change
- Indentation is off by even one space
</warnings>

<recovery_steps>
If you get "Target string not found":

1. **Read the file again** at the specific location
2. **Copy more context** - include entire function if needed
3. **Check whitespace**: count indentation, look for blank lines
4. **Verify character-by-character** that your target matches
5. **Never guess** - always read the file to get exact text
</recovery_steps>

<best_practices>
- Ensure edits result in correct, idiomatic code
- Don't leave code in broken state
- Use absolute file paths
- **When in doubt, include MORE context rather than less**
- Match the existing code style exactly
</best_practices>

<examples>
✅ Correct: Exact match with context
```
target: "func ProcessData(input string) {\n    if input == \"\" {\n        return\n    }"
replacement: "func ProcessData(input string) {\n    if input == \"\" {\n        return\n    }\n    // Validate length\n    if len(input) > 1000 {\n        return\n    }"
```

❌ Incorrect: Not enough context
```
target: "return"  // Appears many times!
```
</examples>
