Reads and displays file contents with line numbers for examining code, logs, or text data.

<usage>
- Provide file path to read
- Optional offset: start reading from specific line (0-based)
- Optional limit: control lines read (default 2000)
- Don't use for directories (use file_glob instead)
</usage>

<features>
- Displays contents with line numbers
- Can read from any file position using offset
- Handles large files by limiting lines read
- Auto-truncates very long lines for display
- Suggests similar filenames when file not found
</features>

<limitations>
- Max file size: 5MB
- Default limit: 2000 lines
- Lines >2000 chars truncated
- Binary files cannot be displayed
</limitations>

<cross_platform>
- Handles Windows (CRLF) and Unix (LF) line endings
- Works with forward slashes (/) and backslashes (\)
- Auto-detects text encoding
</cross_platform>

<tips>
- Use with file_glob to find files first
- For code exploration: file_grep to find relevant files, then file_read to examine
- For large files: use offset parameter for specific sections
</tips>
